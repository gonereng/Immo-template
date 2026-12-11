/**
 * Calendar sync for agents:
 *  - outgoing: a private ICS feed per user (viewings + tasks) to subscribe to in Google/Outlook/Apple
 *  - incoming: external ICS calendars are imported as busy times every 15 minutes
 *  - conflict check for viewings against other viewings and busy times
 */
import crypto from 'crypto'
import ICAL from 'ical.js'
import type { PayloadRequest, Where } from 'payload'
import type { CalendarBusy, Contact, Listing, Task, User, Viewing } from '../payload-types'
import { buildCalendar, type IcsEvent } from './ics'

const DAY = 86_400_000
export const newCalendarToken = () => crypto.randomBytes(24).toString('base64url')
const serverUrl = () => process.env.PAYLOAD_PUBLIC_SERVER_URL || ''
export const calendarFeedUrl = (token: string) => `${serverUrl()}/api/calendar/feed/${token}.ics`

const address = (l?: Listing | null) =>
  [l?.address?.street, l?.address?.houseNumber, l?.address?.postalCode, l?.address?.city].filter(Boolean).join(' ')

/** ICS feed for one user: their viewings (−30 … +365 days) and open tasks with a due date. */
export async function buildUserFeed(req: PayloadRequest, user: User): Promise<string> {
  const from = new Date(Date.now() - 30 * DAY).toISOString()
  const to = new Date(Date.now() + 365 * DAY).toISOString()
  const [viewings, tasks] = await Promise.all([
    req.payload.find({
      collection: 'viewings',
      where: { agent: { equals: user.id }, start: { greater_than_equal: from, less_than_equal: to } },
      depth: 1,
      limit: 2000,
      overrideAccess: true,
      req,
      context: { fullAddress: true },
    }),
    req.payload.find({
      collection: 'tasks',
      where: { assignedTo: { equals: user.id }, status: { not_equals: 'done' }, dueDate: { exists: true } },
      depth: 0,
      limit: 2000,
      overrideAccess: true,
      req,
    }),
  ])
  const events: IcsEvent[] = []
  for (const v of viewings.docs as Viewing[]) {
    const listing = typeof v.listing === 'object' ? (v.listing as Listing) : null
    const contact = typeof v.contact === 'object' ? (v.contact as Contact) : null
    events.push({
      uid: `viewing-${v.id}@immo-backend`,
      start: new Date(v.start),
      end: new Date(v.end ?? new Date(new Date(v.start).getTime() + 45 * 60_000)),
      summary: `🏠 ${contact?.displayName ?? ''} – ${listing?.referenceNumber ?? ''}`.trim(),
      description: [listing?.title, contact?.phone, contact?.email, v.notes, `${serverUrl()}/admin/collections/viewings/${v.id}`].filter(Boolean).join('\n'),
      location: v.meetingPoint || address(listing),
      status: v.status === 'cancelled' || v.status === 'noShow' ? 'CANCELLED' : v.status === 'scheduled' ? 'TENTATIVE' : 'CONFIRMED',
      url: `${serverUrl()}/admin/collections/viewings/${v.id}`,
    })
  }
  for (const task of tasks.docs as Task[]) {
    if (!task.dueDate) continue
    events.push({
      uid: `task-${task.id}@immo-backend`,
      start: new Date(task.dueDate),
      end: new Date(task.dueDate),
      allDay: true,
      summary: `✔ ${task.title}`,
      description: [task.description, `${serverUrl()}/admin/collections/tasks/${task.id}`].filter(Boolean).join('\n'),
    })
  }
  return buildCalendar(events, { name: `Immo – ${user.name ?? user.email}` })
}

export type BusyBlock = { start: Date; end: Date; summary?: string | null }

/** Parse an ICS file into busy blocks inside [from, to] (recurring events expanded, free/cancelled skipped). */
export function parseIcsBusy(text: string, from: Date, to: Date, maxOccurrences = 2000): BusyBlock[] {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz)
  const out: BusyBlock[] = []
  for (const vevent of root.getAllSubcomponents('vevent')) {
    if (String(vevent.getFirstPropertyValue('transp') ?? '').toUpperCase() === 'TRANSPARENT') continue
    if (String(vevent.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') continue
    // overridden occurrences of recurring events are handled through their master event
    if (vevent.hasProperty('recurrence-id')) continue
    const event = new ICAL.Event(vevent)
    // register overrides (RECURRENCE-ID) belonging to this series
    for (const other of root.getAllSubcomponents('vevent')) {
      if (other.hasProperty('recurrence-id') && other.getFirstPropertyValue('uid') === event.uid) event.relateException(other)
    }
    const summary = event.summary ?? null
    if (!event.isRecurring()) {
      const start = event.startDate.toJSDate()
      const end = event.endDate ? event.endDate.toJSDate() : start
      if (end > from && start < to) out.push({ start, end, summary })
      continue
    }
    const it = event.iterator()
    let next: ICAL.Time | null
    let n = 0
    while ((next = it.next()) && n++ < maxOccurrences) {
      const occ = event.getOccurrenceDetails(next)
      const start = occ.startDate.toJSDate()
      if (start >= to) break
      const end = occ.endDate.toJSDate()
      if (end <= from) continue
      if (String(occ.item.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') continue
      out.push({ start, end, summary: occ.item.summary ?? summary })
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime())
}

/** Import every external calendar of one user (replaces their imported busy times). */
export async function importExternalCalendars(req: PayloadRequest, userId: number): Promise<{ imported: number; errors: string[] }> {
  const user = (await req.payload.findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true, req, showHiddenFields: true })) as User
  const calendars = user.externalCalendars ?? []
  const from = new Date(Date.now() - DAY)
  const to = new Date(Date.now() + 120 * DAY)
  const errors: string[] = []
  let imported = 0
  for (const cal of calendars) {
    if (!cal.url) continue
    const source = cal.label || 'extern'
    try {
      const url = cal.url.replace(/^webcal:/i, 'https:')
      const res = await fetch(url, { headers: { Accept: 'text/calendar' }, signal: AbortSignal.timeout(20_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blocks = parseIcsBusy(await res.text(), from, to)
      await req.payload.delete({ collection: 'calendar-busy', where: { user: { equals: userId }, source: { equals: source } }, overrideAccess: true, req })
      for (const b of blocks) {
        await req.payload.create({
          collection: 'calendar-busy',
          data: { user: userId, start: b.start.toISOString(), end: b.end.toISOString(), summary: cal.showTitles ? (b.summary ?? '').slice(0, 200) : null, source },
          overrideAccess: true,
          req,
        })
      }
      imported += blocks.length
    } catch (err) {
      errors.push(`${source}: ${(err as Error).message}`)
    }
  }
  return { imported, errors }
}

/** Scheduled job: import external calendars of all active users that have some. */
export async function importAllExternalCalendars(req: PayloadRequest) {
  const users = await req.payload.find({
    collection: 'users',
    where: { 'externalCalendars.url': { exists: true }, active: { not_equals: false } },
    depth: 0,
    limit: 500,
    overrideAccess: true,
    req,
  })
  let imported = 0
  const errors: string[] = []
  for (const u of users.docs) {
    const r = await importExternalCalendars(req, u.id as number)
    imported += r.imported
    errors.push(...r.errors.map((e) => `user ${u.id} ${e}`))
  }
  return { imported, errors }
}

export type Conflict = { type: 'viewing' | 'busy'; id: number; start: string; end: string; summary: string }

/** Viewings and external busy times of an agent that overlap [start, end). */
export async function findConflicts(
  req: PayloadRequest,
  agentId: number,
  start: Date,
  end: Date,
  excludeViewingId?: number | string,
): Promise<Conflict[]> {
  const overlap = { start: { less_than: end.toISOString() }, end: { greater_than: start.toISOString() } }
  const viewingWhere: Where = { and: [{ agent: { equals: agentId } }, { status: { in: ['scheduled', 'confirmed'] } }, overlap as Where] }
  if (excludeViewingId) (viewingWhere.and as Where[]).push({ id: { not_equals: excludeViewingId } })
  const [viewings, busy] = await Promise.all([
    req.payload.find({ collection: 'viewings', where: viewingWhere, depth: 0, limit: 50, overrideAccess: true, req }),
    req.payload.find({ collection: 'calendar-busy', where: { and: [{ user: { equals: agentId } }, overlap as Where] }, depth: 0, limit: 50, overrideAccess: true, req }),
  ])
  return [
    ...(viewings.docs as Viewing[]).map((v) => ({ type: 'viewing' as const, id: v.id, start: v.start, end: v.end ?? v.start, summary: v.title ?? 'Besichtigung' })),
    ...(busy.docs as CalendarBusy[]).map((b) => ({ type: 'busy' as const, id: b.id, start: b.start, end: b.end, summary: b.summary || b.source || 'busy' })),
  ]
}

/** Busy blocks of an agent between two dates (viewings + imported calendars). Used for booking slots. */
export async function busyBlocks(req: PayloadRequest, agentId: number, from: Date, to: Date): Promise<BusyBlock[]> {
  const c = await findConflicts(req, agentId, from, to)
  return c.map((x) => ({ start: new Date(x.start), end: new Date(x.end) }))
}
