import type { PayloadRequest } from 'payload'
import { DEFAULT_LOCALE } from '../i18n/config'
import { relId } from '../lib/http'
import type { Contact, Lead, Listing, Task, User, Viewing } from '../payload-types'
import { logActivity } from './activity'

/**
 * Data and actions for the mobile agent app (/agent): the agent's viewings, tasks and new leads,
 * quick status changes and notes. Everything is scoped to the logged-in user.
 */

const DAY = 86_400_000
const TZ = () => process.env.TZ_DISPLAY || 'Europe/Berlin'

/** Start of "today" in the display time zone, as an instant. */
export function startOfLocalDay(now: Date, timeZone = TZ()): Date {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((p) => [p.type, p.value]))
  const sinceMidnight = (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000
  return new Date(Math.floor(now.getTime() / 1000) * 1000 - sinceMidnight)
}

const name = (c: Contact | null | undefined) => (c ? c.displayName || [c.firstName, c.lastName].filter(Boolean).join(' ') || c.company || c.email || `#${c.id}` : null)
const obj = <T,>(v: unknown) => (v && typeof v === 'object' ? (v as T) : null)

/** Maps link for an address (only what the agent may see). */
export function mapsUrl(a: Listing['address'] | undefined | null): string | null {
  const q = [[a?.street, a?.houseNumber].filter(Boolean).join(' '), [a?.postalCode, a?.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null
}

export const telHref = (n?: string | null) => (n ? `tel:${n.replace(/[^\d+]/g, '')}` : null)

function contactCard(c: Contact | null) {
  if (!c) return null
  return { id: c.id, name: name(c), phone: c.mobile || c.phone || null, tel: telHref(c.mobile || c.phone), email: c.email ?? null }
}

function listingCard(l: Listing | null) {
  if (!l) return null
  const a = l.address
  return {
    id: l.id,
    title: l.title,
    reference: l.referenceNumber,
    address: [[a?.street, a?.houseNumber].filter(Boolean).join(' '), [a?.postalCode, a?.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null,
    maps: mapsUrl(a),
  }
}

export async function agentToday(req: PayloadRequest, now = new Date()) {
  const user = req.user as User
  const { payload } = req
  const today = startOfLocalDay(now)
  const common = { depth: 2, overrideAccess: true, req, locale: DEFAULT_LOCALE, pagination: false as const }
  const [viewings, tasks, leads] = await Promise.all([
    payload.find({
      collection: 'viewings',
      where: { and: [{ agent: { equals: user.id } }, { start: { greater_than_equal: today.toISOString() } }, { start: { less_than: new Date(today.getTime() + 7 * DAY).toISOString() } }, { status: { in: ['scheduled', 'confirmed', 'done', 'noShow'] } }] },
      sort: 'start',
      limit: 100,
      ...common,
      context: { fullAddress: true },
    }),
    payload.find({
      collection: 'tasks',
      where: { and: [{ assignedTo: { equals: user.id } }, { status: { not_equals: 'done' } }, { or: [{ dueDate: { less_than: new Date(today.getTime() + DAY).toISOString() } }, { dueDate: { exists: false } }] }] },
      sort: 'dueDate',
      limit: 50,
      ...common,
      depth: 1,
    }),
    payload.find({
      collection: 'leads',
      where: { and: [{ assignedTo: { equals: user.id } }, { or: [{ status: { equals: 'new' } }, { nextFollowUp: { less_than: new Date(today.getTime() + DAY).toISOString() } }] }, { status: { not_in: ['won', 'lost'] } }] },
      sort: '-createdAt',
      limit: 50,
      ...common,
      depth: 1,
    }),
  ])
  return {
    me: { id: user.id, name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email, language: user.language ?? DEFAULT_LOCALE },
    generatedAt: now.toISOString(),
    timeZone: TZ(),
    today: today.toISOString(),
    viewings: (viewings.docs as Viewing[]).map((v) => ({
      id: v.id,
      start: v.start,
      end: v.end ?? null,
      status: v.status,
      type: v.type ?? 'single',
      meetingPoint: v.meetingPoint ?? null,
      notes: v.notes ?? null,
      feedback: { interest: v.feedback?.interest ?? null, comment: v.feedback?.comment ?? null },
      lead: relId(v.lead) ?? null,
      contact: contactCard(obj<Contact>(v.contact)),
      listing: listingCard(obj<Listing>(v.listing)),
    })),
    tasks: (tasks.docs as Task[]).map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description ?? null,
      dueDate: t.dueDate ?? null,
      overdue: Boolean(t.dueDate && new Date(t.dueDate) < today),
      priority: t.priority ?? 'normal',
      lead: relId(t.lead) ?? null,
      contact: contactCard(obj<Contact>(t.contact)),
      listing: listingCard(obj<Listing>(t.listing)),
    })),
    leads: (leads.docs as Lead[]).map((l) => ({
      id: l.id,
      subject: l.subject ?? null,
      status: l.status,
      source: l.source ?? null,
      message: l.message ? l.message.slice(0, 300) : null,
      createdAt: l.createdAt,
      nextFollowUp: l.nextFollowUp ?? null,
      contact: contactCard(obj<Contact>(l.contact)),
      listing: listingCard(obj<Listing>(l.listing)),
    })),
  }
}

export class AgentAppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const isBackOffice = (u: User) => u.role === 'admin' || u.role === 'assistant'

async function own<T extends 'viewings' | 'tasks' | 'leads'>(req: PayloadRequest, collection: T, id: number) {
  const doc = (await req.payload.findByID({ collection, id, depth: 0, overrideAccess: true, req }).catch(() => null)) as (Viewing | Task | Lead) | null
  if (!doc) throw new AgentAppError(404, 'Not found')
  const user = req.user as User
  const owner = collection === 'viewings' ? relId((doc as Viewing).agent) : relId((doc as Task | Lead).assignedTo)
  if (owner !== user.id && !isBackOffice(user)) throw new AgentAppError(403, 'Forbidden')
  return doc
}

export type ViewingUpdate = { status?: 'confirmed' | 'done' | 'noShow' | 'cancelled'; interest?: 'high' | 'medium' | 'low' | 'none'; comment?: string }

export async function updateViewing(req: PayloadRequest, id: number, input: ViewingUpdate) {
  const v = (await own(req, 'viewings', id)) as Viewing
  const data: Record<string, unknown> = {}
  if (input.status) data.status = input.status
  if (input.interest !== undefined || input.comment !== undefined) data.feedback = { interest: input.interest ?? v.feedback?.interest, comment: input.comment ?? v.feedback?.comment }
  if (!Object.keys(data).length) return v
  // confirming or cancelling sends the usual e-mail to the prospect (if the viewing has it on)
  return req.payload.update({ collection: 'viewings', id, data, overrideAccess: true, req, locale: DEFAULT_LOCALE })
}

export async function completeTask(req: PayloadRequest, id: number, done = true) {
  await own(req, 'tasks', id)
  return req.payload.update({ collection: 'tasks', id, data: { status: done ? 'done' : 'open', completedAt: done ? new Date().toISOString() : null }, overrideAccess: true, req, locale: DEFAULT_LOCALE })
}

export async function updateLead(req: PayloadRequest, id: number, input: { status?: Lead['status']; nextFollowUp?: string | null }) {
  await own(req, 'leads', id)
  const data: Record<string, unknown> = {}
  if (input.status) data.status = input.status
  if (input.nextFollowUp !== undefined) data.nextFollowUp = input.nextFollowUp
  return req.payload.update({ collection: 'leads', id, data, overrideAccess: true, req, locale: DEFAULT_LOCALE, context: { skipNotifications: true } })
}

export type NoteInput = {
  text?: string
  kind?: 'note' | 'call'
  lead?: number
  viewing?: number
  listing?: number
  contact?: number
  audio?: { name: string; mimetype: string; data: Buffer }
}

/** A note (dictated or typed), optionally with the voice recording, on the timeline. */
export async function addNote(req: PayloadRequest, input: NoteInput) {
  const text = input.text?.trim() ?? ''
  if (!text && !input.audio) throw new AgentAppError(400, 'text or audio required')
  let lead = input.lead
  let listing = input.listing
  let contact = input.contact
  if (input.viewing) {
    const v = (await own(req, 'viewings', input.viewing)) as Viewing
    lead ??= (relId(v.lead) as number) ?? undefined
    listing ??= relId(v.listing) as number
    contact ??= relId(v.contact) as number
  }
  if (lead) {
    const l = (await own(req, 'leads', lead)) as Lead
    contact ??= relId(l.contact) as number
    listing ??= (relId(l.listing) as number) ?? undefined
  }
  if (!lead && !listing && !contact) throw new AgentAppError(400, 'lead, viewing, listing or contact required')
  let documentId: number | undefined
  if (input.audio) {
    if (input.audio.data.length > 15 * 1024 * 1024) throw new AgentAppError(413, 'recording too large (max. 15 MB)')
    if (!/^audio\//.test(input.audio.mimetype)) throw new AgentAppError(400, 'audio file expected')
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
    const ext = input.audio.mimetype.includes('mp4') ? 'm4a' : input.audio.mimetype.includes('ogg') ? 'ogg' : 'webm'
    const doc = await req.payload.create({
      collection: 'documents',
      data: { title: `Sprachnotiz / voice note ${stamp}`, type: 'voiceNote', listing, contact, notes: text || undefined },
      file: { name: `voice-note-${stamp}.${ext}`, mimetype: input.audio.mimetype, data: input.audio.data, size: input.audio.data.length },
      overrideAccess: true,
      req,
    })
    documentId = doc.id
  }
  const summary = (input.kind === 'call' ? '📞 ' : documentId ? '🎙️ ' : '📝 ') + (text.split('\n')[0] || (input.kind === 'call' ? 'Anruf / call' : 'Sprachnotiz / voice note'))
  const activity = await req.payload.create({
    collection: 'activities',
    data: { type: input.kind === 'call' ? 'call' : 'note', summary: summary.slice(0, 250), body: text || undefined, lead, listing, contact, user: (req.user as User).id, attachment: documentId },
    overrideAccess: true,
    req,
  })
  if (input.viewing && text) {
    // also keep it on the viewing, so the feedback is in one place
    const v = (await req.payload.findByID({ collection: 'viewings', id: input.viewing, depth: 0, overrideAccess: true, req })) as Viewing
    await req.payload.update({ collection: 'viewings', id: input.viewing, data: { notes: [v.notes, text].filter(Boolean).join('\n\n') }, overrideAccess: true, req, locale: DEFAULT_LOCALE, context: { skipNotifications: true } })
  }
  return { activity: activity.id, document: documentId ?? null }
}

