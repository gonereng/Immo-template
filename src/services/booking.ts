/**
 * Online viewing booking: bookable slots, booking, self-cancellation and reminders.
 */
import type { PayloadRequest } from 'payload'
import { DEFAULT_LOCALE, resolveLocale } from '../i18n/config'
import { formatDateTime, t } from '../i18n/messages'
import { relId } from '../lib/http'
import type { Contact, Listing, User, Viewing, ViewingSlot } from '../payload-types'
import { logActivity } from './activity'
import { findConflicts } from './calendar'
import { queueEmail, renderEmail } from './email'
import { sendViewingEmail, viewingCancelUrl } from './notifications'
import { isLikelyMobile, sendSms, toE164 } from './sms'

const HOUR = 3_600_000
const ACTIVE = ['scheduled', 'confirmed']
export const minLeadHours = () => Number(process.env.BOOKING_MIN_LEAD_HOURS ?? 12)

/** Offset of a time zone at a given instant, in minutes (e.g. +60 for Berlin in winter). */
function tzOffsetMinutes(instant: Date, timeZone: string): number {
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' }).formatToParts(instant).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  const m = name.match(/GMT([+-])(\d{2}):?(\d{2})?/)
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0
}

/** "2027-01-05" + "10:30" in a time zone → UTC Date. */
export function zonedDate(day: string, hhmm: string, timeZone = process.env.TZ_DISPLAY || 'Europe/Berlin'): Date {
  const [y, mo, d] = day.split('-').map(Number)
  const [h, mi] = hhmm.split(':').map(Number)
  const guess = Date.UTC(y, mo - 1, d, h, mi)
  const offset = tzOffsetMinutes(new Date(guess), timeZone)
  const result = guess - offset * 60_000
  // around DST changes the offset at the result may differ from the guess
  const offset2 = tzOffsetMinutes(new Date(result), timeZone)
  return new Date(offset2 === offset ? result : guess - offset2 * 60_000)
}

async function bookedCount(req: PayloadRequest, slotId: number) {
  const r = await req.payload.count({ collection: 'viewings', where: { slot: { equals: slotId }, status: { in: ACTIVE } }, overrideAccess: true, req })
  return r.totalDocs
}

/** Free places of a slot, also checking the agent's other appointments and external calendars. */
export async function freePlaces(req: PayloadRequest, slot: ViewingSlot): Promise<number> {
  const booked = await req.payload.find({ collection: 'viewings', where: { slot: { equals: slot.id }, status: { in: ACTIVE } }, depth: 0, limit: 500, overrideAccess: true, req })
  const free = (slot.capacity ?? 1) - booked.totalDocs
  if (free <= 0) return 0
  const agent = relId(slot.agent)
  if (agent && slot.end) {
    const ownIds = new Set(booked.docs.map((v) => v.id))
    const conflicts = (await findConflicts(req, agent as number, new Date(slot.start), new Date(slot.end))).filter((c) => !(c.type === 'viewing' && ownIds.has(c.id)))
    if (conflicts.length) return 0
  }
  return free
}

/** Bookable slots of a public listing (future, at least BOOKING_MIN_LEAD_HOURS ahead, with free places). */
export async function publicSlots(req: PayloadRequest, listing: Listing) {
  if (!listing.onlineBooking) return []
  const slots = await req.payload.find({
    collection: 'viewing-slots',
    where: { listing: { equals: listing.id }, start: { greater_than: new Date(Date.now() + minLeadHours() * HOUR).toISOString() } },
    sort: 'start',
    limit: 200,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const out: { id: number; start: string; end: string; free: number; openHouse: boolean }[] = []
  for (const s of slots.docs as ViewingSlot[]) {
    const free = await freePlaces(req, s)
    if (free > 0) out.push({ id: s.id, start: s.start, end: s.end ?? s.start, free, openHouse: (s.capacity ?? 1) > 1 })
  }
  return out
}

export type GenerateSlotsInput = { days: string[]; from: string; to: string; duration?: number; gap?: number; capacity?: number; meetingPoint?: string }

/** Create slots for a listing on the given days between `from` and `to` (local time), skipping busy times. */
export async function generateSlots(req: PayloadRequest, listingId: number, input: GenerateSlotsInput) {
  const listing = (await req.payload.findByID({ collection: 'listings', id: listingId, depth: 0, overrideAccess: true, req })) as Listing
  const agent = relId(listing.agent) as number | undefined
  const duration = Math.max(10, input.duration ?? 30)
  const step = duration + Math.max(0, input.gap ?? 0)
  const created: string[] = []
  const skipped: string[] = []
  for (const day of input.days) {
    const dayStart = zonedDate(day, input.from)
    const dayEnd = zonedDate(day, input.to)
    for (let start = dayStart.getTime(); start + duration * 60_000 <= dayEnd.getTime(); start += step * 60_000) {
      const s = new Date(start)
      const e = new Date(start + duration * 60_000)
      const exists = await req.payload.count({ collection: 'viewing-slots', where: { listing: { equals: listingId }, start: { equals: s.toISOString() } }, overrideAccess: true, req })
      const busy = agent ? await findConflicts(req, agent, s, e) : []
      if (exists.totalDocs || busy.length || s.getTime() < Date.now()) {
        skipped.push(s.toISOString())
        continue
      }
      await req.payload.create({
        collection: 'viewing-slots',
        data: { listing: listingId, agent, start: s.toISOString(), end: e.toISOString(), capacity: input.capacity ?? 1, meetingPoint: input.meetingPoint },
        overrideAccess: true,
        req,
      })
      created.push(s.toISOString())
    }
  }
  return { created, skipped }
}

export class BookingError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message)
  }
}

/** Book a slot for a contact: creates a confirmed viewing (+ lead) and tells the agent. */
export async function bookSlot(req: PayloadRequest, slotId: number, contact: Contact, opts: { message?: string; leadId?: number } = {}) {
  const slot = (await req.payload.findByID({ collection: 'viewing-slots', id: slotId, depth: 0, overrideAccess: true, req }).catch(() => null)) as ViewingSlot | null
  if (!slot) throw new BookingError('Slot not found', 404)
  const listing = (await req.payload.findByID({ collection: 'listings', id: relId(slot.listing)!, depth: 0, overrideAccess: true, req })) as Listing
  if (!listing.onlineBooking || !['active', 'reserved'].includes(listing.status)) throw new BookingError('Online booking is not available for this listing', 404)
  if (new Date(slot.start).getTime() < Date.now() + minLeadHours() * HOUR) throw new BookingError('This slot can no longer be booked')
  const already = await req.payload.count({
    collection: 'viewings',
    where: { slot: { equals: slot.id }, contact: { equals: contact.id }, status: { in: ACTIVE } },
    overrideAccess: true,
    req,
  })
  if (already.totalDocs) throw new BookingError('You have already booked this slot')
  if ((await freePlaces(req, slot)) <= 0) throw new BookingError('This slot is fully booked')

  const leadId =
    opts.leadId ??
    (
      await req.payload.create({
        collection: 'leads',
        data: {
          contact: contact.id,
          listing: listing.id,
          type: listing.marketingType === 'rent' ? 'rent' : 'buy',
          source: 'website',
          status: 'viewing',
          message: opts.message || undefined,
        },
        overrideAccess: true,
        req,
        context: { skipNotifications: true },
      })
    ).id
  const viewing = (await req.payload.create({
    collection: 'viewings',
    data: {
      listing: listing.id,
      contact: contact.id,
      lead: leadId,
      agent: relId(slot.agent) as number | undefined,
      slot: slot.id,
      start: slot.start,
      end: slot.end,
      meetingPoint: slot.meetingPoint,
      status: 'confirmed',
      type: (slot.capacity ?? 1) > 1 ? 'group' : 'single',
      bookedOnline: true,
      sendConfirmation: true,
      // the slot itself was checked above; open-house slots overlap by design
      ignoreConflicts: true,
      notes: opts.message,
    } as any,
    overrideAccess: true,
    req,
  })) as Viewing

  // tell the agent
  const agent = relId(slot.agent) ? ((await req.payload.findByID({ collection: 'users', id: relId(slot.agent)!, depth: 0, overrideAccess: true, req })) as User) : null
  if (agent?.email) await notifyAgent(req, agent, viewing, listing, contact, 'mail.booking.agent.subject')
  return viewing
}

async function notifyAgent(req: PayloadRequest, agent: User, viewing: Viewing, listing: Listing, contact: Contact, key: 'mail.booking.agent.subject' | 'mail.booking.agent.cancelled') {
  const locale = resolveLocale(agent.language)
  const vars = { name: contact.displayName ?? '', listing: listing.referenceNumber ?? listing.title, date: formatDateTime(viewing.start, locale) }
  const { html, text } = await renderEmail(req.payload, locale, {
    name: agent.firstName,
    paragraphs: [t(locale, key, vars), [contact.email, contact.phone].filter(Boolean).join(' · '), viewing.notes ? `„${viewing.notes}“` : ''].filter(Boolean),
    button: { label: 'Besichtigung öffnen / Open viewing', url: `${process.env.PAYLOAD_PUBLIC_SERVER_URL || ''}/admin/collections/viewings/${viewing.id}` },
  })
  await queueEmail(req, { to: agent.email, subject: t(locale, key, vars), html, text, replyTo: contact.email ?? undefined })
}

/** Cancel by the prospect via the link in the e-mail. */
export async function cancelByToken(req: PayloadRequest, token: string): Promise<{ ok: boolean; reason?: 'invalid' | 'past'; viewing?: Viewing }> {
  if (!token || token.length < 16) return { ok: false, reason: 'invalid' }
  const found = await req.payload.find({ collection: 'viewings', where: { cancelToken: { equals: token } }, depth: 0, limit: 1, overrideAccess: true, req })
  const viewing = found.docs[0] as Viewing | undefined
  if (!viewing || !ACTIVE.includes(viewing.status)) return { ok: false, reason: 'invalid' }
  if (new Date(viewing.start) < new Date()) return { ok: false, reason: 'past', viewing }
  const updated = (await req.payload.update({
    collection: 'viewings',
    id: viewing.id,
    data: { status: 'cancelled' },
    overrideAccess: true,
    req,
    context: { skipConflictCheck: true },
  })) as Viewing
  const [listing, contact] = await Promise.all([
    req.payload.findByID({ collection: 'listings', id: relId(viewing.listing)!, depth: 0, overrideAccess: true, req }) as Promise<Listing>,
    req.payload.findByID({ collection: 'contacts', id: relId(viewing.contact)!, depth: 0, overrideAccess: true, req }) as Promise<Contact>,
  ])
  const agentId = relId(viewing.agent)
  if (agentId) {
    const agent = (await req.payload.findByID({ collection: 'users', id: agentId, depth: 0, overrideAccess: true, req })) as User
    if (agent?.email) await notifyAgent(req, agent, viewing, listing, contact, 'mail.booking.agent.cancelled')
  }
  return { ok: true, viewing: updated }
}

/** Scheduled job: e-mail (and SMS) reminders about 24 hours before a viewing. */
export async function runViewingReminders(req: PayloadRequest) {
  const hours = Number(process.env.VIEWING_REMINDER_HOURS ?? 24)
  const now = Date.now()
  const due = await req.payload.find({
    collection: 'viewings',
    where: {
      status: { in: ACTIVE },
      reminderSentAt: { exists: false },
      start: { greater_than: new Date(now + HOUR).toISOString(), less_than_equal: new Date(now + hours * HOUR).toISOString() },
      // booked in the last few hours → the confirmation is recent enough
      createdAt: { less_than: new Date(now - 6 * HOUR).toISOString() },
    },
    depth: 0,
    limit: 200,
    overrideAccess: true,
    req,
  })
  const smsEnabled = process.env.SMS_REMINDERS !== 'false'
  let emails = 0
  let sms = 0
  for (const v of due.docs as Viewing[]) {
    try {
      if (v.sendConfirmation !== false) {
        await sendViewingEmail(req, v, 'reminder')
        emails++
      }
      const contact = (await req.payload.findByID({ collection: 'contacts', id: relId(v.contact)!, depth: 0, overrideAccess: true, req })) as Contact
      const number = toE164(contact.mobile || contact.phone)
      if (smsEnabled && number && isLikelyMobile(number)) {
        const locale = resolveLocale(contact.preferredLanguage ?? DEFAULT_LOCALE)
        const listing = (await req.payload.findByID({ collection: 'listings', id: relId(v.listing)!, depth: 0, locale, overrideAccess: true, req, context: { fullAddress: true } })) as Listing
        const location = v.meetingPoint || [listing.address?.street, listing.address?.houseNumber, listing.address?.city].filter(Boolean).join(' ')
        const date = new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: process.env.TZ_DISPLAY || 'Europe/Berlin' }).format(new Date(v.start))
        const text = t(locale, 'sms.viewing.reminder', { listing: listing.title.slice(0, 40), date, location, url: viewingCancelUrl(v, locale) ?? '' })
        await sendSms(req, number, text)
        sms++
      }
      await req.payload.update({
        collection: 'viewings',
        id: v.id,
        data: { reminderSentAt: new Date().toISOString() },
        overrideAccess: true,
        req,
        context: { skipConflictCheck: true, skipNotifications: true },
      })
      await logActivity(req, { type: 'system', summary: 'Erinnerung gesendet / reminder sent', contact: relId(v.contact), listing: relId(v.listing), lead: relId(v.lead) })
    } catch (err) {
      req.payload.logger.error({ err, msg: `Viewing reminder ${v.id} failed` })
    }
  }
  return { emails, sms }
}
