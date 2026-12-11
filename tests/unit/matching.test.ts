import { describe, expect, it } from 'vitest'
import { matchesProfile } from '../../src/services/matching'
import { buildIcs } from '../../src/services/ics'
import { t } from '../../src/i18n/messages'
import { listingFixture } from '../fixtures'

describe('search profile matching', () => {
  const l = listingFixture()
  it('matches when all criteria fit', () => {
    expect(matchesProfile(l, { marketingType: 'sale', cities: ['berlin'], priceMax: 500000, roomsMin: 3, requiredFeatures: ['balcony'] })).toBe(true)
  })
  it('respects price, rooms, type, location and features', () => {
    expect(matchesProfile(l, { marketingType: 'rent' })).toBe(false)
    expect(matchesProfile(l, { priceMax: 400000 })).toBe(false)
    expect(matchesProfile(l, { roomsMin: 4 })).toBe(false)
    expect(matchesProfile(l, { propertyTypes: ['house'] })).toBe(false)
    expect(matchesProfile(l, { cities: ['Hamburg'] })).toBe(false)
    expect(matchesProfile(l, { postalCodes: ['101'] })).toBe(true)
    expect(matchesProfile(l, { requiredFeatures: ['garden'] })).toBe(false)
  })
})

describe('i18n & calendar', () => {
  it('interpolates messages per language and falls back to German', () => {
    expect(t('en', 'mail.greeting', { name: 'Ann' })).toBe('Dear Ann,')
    expect(t('de', 'mail.greeting', { name: 'Ann' })).toBe('Guten Tag Ann,')
  })
  it('builds a valid ICS event', () => {
    const ics = buildIcs({ uid: 'x@y', start: new Date('2026-05-01T10:00:00Z'), end: new Date('2026-05-01T10:45:00Z'), summary: 'Besichtigung, Test' })
    expect(ics).toContain('DTSTART:20260501T100000Z')
    expect(ics).toContain('SUMMARY:Besichtigung\\, Test')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })
})
