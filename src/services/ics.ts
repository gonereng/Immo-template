/** Minimal RFC 5545 calendar file for a single event. */
export function buildIcs(event: {
  uid: string
  start: Date
  end: Date
  summary: string
  description?: string
  location?: string
  organizerName?: string
  organizerEmail?: string
  status?: 'CONFIRMED' | 'CANCELLED'
}): string {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
  const fold = (line: string) => line.match(/.{1,73}/g)!.join('\r\n ')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//immo-backend//viewings//DE',
    'CALSCALE:GREGORIAN',
    `METHOD:${event.status === 'CANCELLED' ? 'CANCEL' : 'REQUEST'}`,
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(event.start)}`,
    `DTEND:${fmt(event.end)}`,
    `SUMMARY:${esc(event.summary)}`,
    event.description ? `DESCRIPTION:${esc(event.description)}` : '',
    event.location ? `LOCATION:${esc(event.location)}` : '',
    event.organizerEmail ? `ORGANIZER;CN=${esc(event.organizerName ?? '')}:mailto:${event.organizerEmail}` : '',
    `STATUS:${event.status ?? 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean)
  return lines.map(fold).join('\r\n') + '\r\n'
}
