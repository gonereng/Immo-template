/** RFC 5545 calendar files: single invitations and subscription feeds. */
export type IcsEvent = {
  uid: string
  start: Date
  end: Date
  summary: string
  description?: string
  location?: string
  organizerName?: string
  organizerEmail?: string
  status?: 'CONFIRMED' | 'CANCELLED' | 'TENTATIVE'
  url?: string
  /** all-day event on the start date (used for tasks) */
  allDay?: boolean
}

const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const fmtDate = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '')
export const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const fold = (line: string) => line.match(/.{1,73}/g)?.join('\r\n ') ?? ''

function eventLines(e: IcsEvent): string[] {
  const next = new Date(e.start.getTime() + 86_400_000)
  return [
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `DTSTAMP:${fmt(new Date())}`,
    e.allDay ? `DTSTART;VALUE=DATE:${fmtDate(e.start)}` : `DTSTART:${fmt(e.start)}`,
    e.allDay ? `DTEND;VALUE=DATE:${fmtDate(next)}` : `DTEND:${fmt(e.end)}`,
    `SUMMARY:${icsEscape(e.summary)}`,
    e.description ? `DESCRIPTION:${icsEscape(e.description)}` : '',
    e.location ? `LOCATION:${icsEscape(e.location)}` : '',
    e.url ? `URL:${e.url}` : '',
    e.organizerEmail ? `ORGANIZER;CN=${icsEscape(e.organizerName ?? '')}:mailto:${e.organizerEmail}` : '',
    `STATUS:${e.status ?? 'CONFIRMED'}`,
    'END:VEVENT',
  ].filter(Boolean)
}

export function buildCalendar(events: IcsEvent[], opts: { method?: 'PUBLISH' | 'REQUEST' | 'CANCEL'; name?: string } = {}): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//immo-backend//calendar//DE',
    'CALSCALE:GREGORIAN',
    `METHOD:${opts.method ?? 'PUBLISH'}`,
    ...(opts.name ? [`X-WR-CALNAME:${icsEscape(opts.name)}`, 'X-PUBLISHED-TTL:PT15M', 'REFRESH-INTERVAL;VALUE=DURATION:PT15M'] : []),
    ...events.flatMap(eventLines),
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** A single invitation (attached to viewing e-mails). */
export function buildIcs(event: IcsEvent): string {
  return buildCalendar([event], { method: event.status === 'CANCELLED' ? 'CANCEL' : 'REQUEST' })
}
