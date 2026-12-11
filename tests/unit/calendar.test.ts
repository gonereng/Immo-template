import { describe, expect, it } from 'vitest'
import { parseIcsBusy } from '../../src/services/calendar'
import { buildCalendar } from '../../src/services/ics'

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:test
BEGIN:VTIMEZONE
TZID:Europe/Berlin
BEGIN:STANDARD
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:single
DTSTART;TZID=Europe/Berlin:20270105T100000
DTEND;TZID=Europe/Berlin:20270105T110000
SUMMARY:Zahnarzt
END:VEVENT
BEGIN:VEVENT
UID:free
DTSTART:20270105T120000Z
DTEND:20270105T130000Z
TRANSP:TRANSPARENT
SUMMARY:Reminder
END:VEVENT
BEGIN:VEVENT
UID:weekly
DTSTART;TZID=Europe/Berlin:20270104T090000
DTEND;TZID=Europe/Berlin:20270104T093000
RRULE:FREQ=WEEKLY;COUNT=4
SUMMARY:Team
END:VEVENT
BEGIN:VEVENT
UID:weekly
RECURRENCE-ID;TZID=Europe/Berlin:20270111T090000
DTSTART;TZID=Europe/Berlin:20270111T140000
DTEND;TZID=Europe/Berlin:20270111T143000
SUMMARY:Team (moved)
END:VEVENT
END:VCALENDAR`

describe('external calendar import', () => {
  it('parses single, recurring and moved events in their time zone and skips free time', () => {
    const blocks = parseIcsBusy(ICS, new Date('2027-01-01T00:00:00Z'), new Date('2027-01-20T00:00:00Z'))
    const iso = blocks.map((b) => `${b.start.toISOString()} ${b.summary}`)
    expect(iso).toEqual([
      '2027-01-04T08:00:00.000Z Team',
      '2027-01-05T09:00:00.000Z Zahnarzt',
      '2027-01-11T13:00:00.000Z Team (moved)',
      '2027-01-18T08:00:00.000Z Team',
    ])
  })

  it('builds a subscription feed with several events', () => {
    const ics = buildCalendar(
      [
        { uid: 'a', start: new Date('2027-01-05T09:00:00Z'), end: new Date('2027-01-05T10:00:00Z'), summary: 'A; B' },
        { uid: 'b', start: new Date('2027-01-06T12:00:00Z'), end: new Date('2027-01-06T12:00:00Z'), summary: 'Task', allDay: true },
      ],
      { name: 'Immo' },
    )
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(ics).toContain('SUMMARY:A\; B')
    expect(ics).toContain('DTSTART;VALUE=DATE:20270106')
    expect(ics).toContain('X-WR-CALNAME:Immo')
  })
})

describe('phone numbers for SMS', async () => {
  const { toE164, isLikelyMobile } = await import('../../src/services/sms')
  it('normalises German numbers', () => {
    expect(toE164('0171 / 123 45 67')).toBe('+491711234567')
    expect(toE164('0049 171 1234567')).toBe('+491711234567')
    expect(toE164('+43 664 1234567')).toBe('+436641234567')
    expect(toE164('12')).toBeNull()
    expect(isLikelyMobile('+491711234567')).toBe(true)
    expect(isLikelyMobile('+4930123456')).toBe(false)
  })
})
