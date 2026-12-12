import { describe, expect, it } from 'vitest'
import { listingFacts, redactor } from '../../src/services/aiAssist'
import { listingFixture } from '../fixtures'

describe('AI help: listing facts', () => {
  it('lists the facts in the target language', () => {
    const de = listingFacts(listingFixture(), 'de')
    expect(de).toContain('Zimmer: 3')
    expect(de.join('\n')).toMatch(/Kaufpreis: 450\.000\s€/)
    expect(de.join('\n')).toContain('Balkon')
    const en = listingFacts(listingFixture(), 'en')
    expect(en).toContain('Rooms: 3')
    expect(en.join('\n')).toContain('Balcony')
  })

  it('mentions the street only when the full address is released', () => {
    expect(listingFacts(listingFixture(), 'de').join('\n')).toContain('Hauptstr. 1')
    const hidden = listingFixture({ address: { ...listingFixture().address, showFullAddress: false } })
    const facts = listingFacts(hidden, 'de').join('\n')
    expect(facts).not.toContain('Hauptstr')
    expect(facts).toContain('10115 Berlin')
  })

  it('says "price on request" instead of the price', () => {
    const l = listingFixture({ prices: { ...listingFixture().prices, priceOnRequest: true } })
    const facts = listingFacts(l, 'en').join('\n')
    expect(facts).toContain('Price: on request')
    expect(facts).not.toContain('450')
  })
})

describe('AI help: redaction', () => {
  const contact = { firstName: 'Mia', lastName: 'Schneider-Wolf', displayName: 'Mia Schneider-Wolf', company: null }
  const text = 'Hallo, hier Mia Schneider-Wolf (mia.sw@example.org, Tel. +49 171 5550100 oder 030/1234567). Frau Schneider-Wolf hat Interesse.'

  it('replaces names, e-mail addresses and phone numbers', () => {
    const out = redactor(false, contact)(text)
    expect(out).not.toMatch(/Mia|Schneider|example\.org|5550100|1234567/)
    expect(out).toContain('[Name]')
    expect(out).toContain('[E-Mail]')
    expect(out).toContain('[Telefon]')
    expect(out).toContain('hat Interesse')
  })

  it('keeps prices, years and sizes', () => {
    expect(redactor(false, contact)('Budget 450.000 €, Baujahr 2010, 80 m², 3 Zimmer')).toBe('Budget 450.000 €, Baujahr 2010, 80 m², 3 Zimmer')
  })

  it('passes text through when the agency allows personal data', () => {
    expect(redactor(true, contact)(text)).toBe(text)
    expect(redactor(true, contact)(null)).toBe('')
  })
})
