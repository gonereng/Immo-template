import type { PayloadRequest } from 'payload'
import type { Contact, Lead, Listing, User, Viewing } from '../payload-types'
import { DEFAULT_LOCALE, resolveLocale } from '../i18n/config'
import { formatDateTime, t } from '../i18n/messages'
import { relId } from '../lib/http'
import { queueEmail, renderEmail } from './email'
import { buildIcs } from './ics'
import { listingUrl } from './listingUrl'

const adminUrl = (path: string) => `${process.env.PAYLOAD_PUBLIC_SERVER_URL || ''}/admin${path}`

async function load<T>(req: PayloadRequest, collection: 'contacts' | 'listings' | 'users', id: unknown, locale?: string): Promise<T | null> {
  const key = relId(id)
  if (key === undefined) return null
  try {
    return (await req.payload.findByID({ collection, id: key, depth: 0, overrideAccess: true, req, locale: locale as any })) as T
  } catch {
    return null
  }
}

/** Tell the responsible agent (or all admins, if unassigned) about a new lead. */
export async function notifyNewLead(req: PayloadRequest, lead: Lead) {
  const [contact, listing] = await Promise.all([
    load<Contact>(req, 'contacts', lead.contact),
    load<Listing>(req, 'listings', lead.listing),
  ])
  let recipients: User[] = []
  const agent = await load<User>(req, 'users', lead.assignedTo)
  if (agent) recipients = [agent]
  else {
    const admins = await req.payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, overrideAccess: true, depth: 0, req })
    recipients = admins.docs as User[]
  }
  for (const user of recipients) {
    if (user.notifyOnNewLead === false || user.active === false) continue
    const locale = resolveLocale(user.language)
    const listingPart = listing ? ` – ${listing.referenceNumber}` : ''
    const { html, text } = await renderEmail(req.payload, locale, {
      name: user.firstName,
      paragraphs: [
        t(locale, 'mail.newLead.body', { source: lead.source ?? '-' }),
        [contact?.displayName, contact?.email, contact?.phone].filter(Boolean).join(' · '),
        lead.message ? `„${lead.message}“` : '',
      ].filter(Boolean),
      button: { label: 'Lead öffnen / Open lead', url: adminUrl(`/collections/leads/${lead.id}`) },
    })
    await queueEmail(req, {
      to: user.email,
      subject: t(locale, 'mail.newLead.subject', { name: contact?.displayName ?? '', listing: listingPart }),
      html,
      text,
      replyTo: contact?.email ?? undefined,
    })
  }
}

/** Auto-reply to the prospect in their language. */
export async function sendLeadAcknowledgement(req: PayloadRequest, lead: Lead) {
  const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })
  if (settings?.leadAutoReply === false) return
  const contact = await load<Contact>(req, 'contacts', lead.contact)
  if (!contact?.email) return
  const locale = resolveLocale(contact.preferredLanguage)
  const listing = await load<Listing>(req, 'listings', lead.listing, locale)
  const listingPart = listing ? (locale === 'de' ? ` zu „${listing.title}“` : ` about "${listing.title}"`) : ''
  const { html, text } = await renderEmail(req.payload, locale, {
    name: [contact.firstName, contact.lastName].filter(Boolean).join(' ') || null,
    paragraphs: [t(locale, 'mail.leadAck.body', { listing: listingPart })],
    button: listing ? { label: t(locale, 'mail.details'), url: await listingUrl(req.payload, listing, locale) } : undefined,
  })
  await queueEmail(req, { to: contact.email, subject: t(locale, 'mail.leadAck.subject', { listing: listingPart }), html, text })
}

export const viewingCancelUrl = (viewing: Viewing, locale: string) =>
  viewing.cancelToken ? `${process.env.PAYLOAD_PUBLIC_SERVER_URL || ''}/api/public/bookings/cancel?token=${viewing.cancelToken}&locale=${locale}` : null

export async function sendViewingEmail(req: PayloadRequest, viewing: Viewing, kind: 'confirmed' | 'cancelled' | 'reminder') {
  const contact = await load<Contact>(req, 'contacts', viewing.contact)
  if (!contact?.email) return
  const locale = resolveLocale(contact.preferredLanguage ?? DEFAULT_LOCALE)
  const [listing, agent] = await Promise.all([
    load<Listing>(req, 'listings', viewing.listing, locale),
    load<User>(req, 'users', viewing.agent),
  ])
  const title = listing?.title ?? ''
  const date = formatDateTime(viewing.start, locale)
  const location =
    viewing.meetingPoint ||
    [listing?.address?.street, listing?.address?.houseNumber, listing?.address?.postalCode, listing?.address?.city].filter(Boolean).join(' ')
  const ics = buildIcs({
    uid: `viewing-${viewing.id}@immo-backend`,
    start: new Date(viewing.start),
    end: new Date(viewing.end ?? viewing.start),
    summary: `${locale === 'de' ? 'Besichtigung' : 'Viewing'}: ${title}`,
    location,
    organizerName: agent ? [agent.firstName, agent.lastName].filter(Boolean).join(' ') : undefined,
    organizerEmail: agent?.email,
    status: kind === 'cancelled' ? 'CANCELLED' : 'CONFIRMED',
  })
  const isCancel = kind === 'cancelled'
  const cancelUrl = !isCancel && new Date(viewing.start) > new Date() ? viewingCancelUrl(viewing, locale) : null
  const bodyKey = isCancel ? 'mail.viewing.cancelled.body' : kind === 'reminder' ? 'mail.viewing.reminder.body' : 'mail.viewing.body'
  const subjectKey = isCancel ? 'mail.viewing.cancelled.subject' : kind === 'reminder' ? 'mail.viewing.reminder.subject' : 'mail.viewing.subject'
  const { html, text } = await renderEmail(req.payload, locale, {
    name: [contact.firstName, contact.lastName].filter(Boolean).join(' ') || null,
    button: cancelUrl ? { label: t(locale, 'mail.viewing.cancelButton'), url: cancelUrl } : undefined,
    paragraphs: [
      t(locale, bodyKey, { listing: title, date }),
      location && !isCancel ? `${locale === 'de' ? 'Treffpunkt' : 'Meeting point'}: ${location}` : '',
      agent && !isCancel ? `${locale === 'de' ? 'Ihr Ansprechpartner' : 'Your contact'}: ${[agent.firstName, agent.lastName].filter(Boolean).join(' ')} ${agent.mobile ?? agent.phone ?? ''}` : '',
      cancelUrl ? t(locale, 'mail.viewing.cancelHint') : '',
    ].filter(Boolean),
  })
  await queueEmail(req, {
    to: contact.email,
    subject: t(locale, subjectKey, { listing: title }),
    html,
    text,
    replyTo: agent?.email,
    attachments: [{ filename: 'besichtigung.ics', content: ics, contentType: 'text/calendar; charset=utf-8' }],
  })
}
