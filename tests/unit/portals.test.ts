import { describe, expect, it } from 'vitest'
import { buildKyeroFeed, kyeroType } from '../../src/portals/feeds'
import { IDX_FIELDS, idxLine, idxRecord, idxText, latin1 } from '../../src/portals/homegate'
import { buildOpenImmoFeed } from '../../src/portals/openimmo'
import { listingFixture } from '../fixtures'

const agency = { name: 'Muster Immobilien', email: 'info@example.com', openimmoProviderId: 'P1', technicalEmail: null, phone: '+49 30 1', openimmoAnid: null }

describe('OpenImmo pull feed', () => {
  it('contains every listing in one full transfer with remote pictures', () => {
    const xml = buildOpenImmoFeed({
      agency,
      providerId: 'P1',
      items: [
        { listing: listingFixture(), attachments: [{ path: 'https://cdn.example.com/a.jpg', mime: 'image/jpeg', group: 'TITELBILD', remote: true }] },
        { listing: listingFixture({ id: 43, referenceNumber: 'IM-2026-0043', title: 'Zweites Objekt' }) },
      ],
    })
    expect(xml).toContain('umfang="VOLL"')
    expect(xml.match(/<immobilie>/g)).toHaveLength(2)
    expect(xml).toContain('<anhang location="REMOTE" gruppe="TITELBILD">')
    expect(xml).toContain('<pfad>https://cdn.example.com/a.jpg</pfad>')
    expect(xml).toContain('<objektnr_extern>IM-2026-0043</objektnr_extern>')
  })

  it('is a valid empty document without listings', () => {
    const xml = buildOpenImmoFeed({ agency, providerId: 'P1', items: [] })
    expect(xml).toContain('<anbieternr>P1</anbieternr>')
    expect(xml).not.toContain('<immobilie>')
  })
})

describe('Kyero feed', () => {
  it('maps types', () => {
    expect(kyeroType({ propertyType: 'apartment', subtype: 'apartment_penthouse' })).toBe('Penthouse')
    expect(kyeroType({ propertyType: 'house', subtype: 'house_terraced' })).toBe('Town House')
    expect(kyeroType({ propertyType: 'land', subtype: null })).toBe('Land')
  })

  it('writes v3 properties with descriptions per language and hides the location unless released', () => {
    const de = listingFixture({ description: '<p>Helle Wohnung</p>' })
    const en = listingFixture({ title: 'Bright flat', description: 'Bright flat with view' })
    const xml = buildKyeroFeed([{ byLocale: { de, en }, urls: { de: 'https://x.de/de/1', en: 'https://x.de/en/1' } }], { agency })
    expect(xml).toContain('<feed_version>3</feed_version>')
    expect(xml).toContain('<ref>IM-2026-0042</ref>')
    expect(xml).toContain('<price>450000</price>')
    expect(xml).toContain('<price_freq>sale</price_freq>')
    expect(xml).toContain('<type>Penthouse</type>')
    expect(xml).toMatch(/<desc>\s*<en>Bright flat\s+Bright flat with view<\/en>\s*<de>Schöne 3-Zimmer-Wohnung\s+Helle Wohnung<\/de>/)
    expect(xml).toContain('<latitude>52.5</latitude>')
    expect(xml).toContain('<feature>Balcony</feature>')
    const hidden = buildKyeroFeed([{ byLocale: { de: listingFixture({ address: { city: 'Berlin', showFullAddress: false, latitude: 52.5, longitude: 13.4 } as any }) }, urls: {} }], { agency })
    expect(hidden).not.toContain('<latitude>')
    const rent = buildKyeroFeed([{ byLocale: { de: listingFixture({ marketingType: 'rent', prices: { coldRent: 1200 } as any }) }, urls: {} }], { agency })
    expect(rent).toContain('<price>1200</price>')
    expect(rent).toContain('<price_freq>month</price_freq>')
  })
})

describe('Homegate IDX 3.01', () => {
  const record = () =>
    idxRecord({
      listing: listingFixture({ description: 'Zeile 1\nZeile 2 #3', address: { street: 'Bahnhofstr.', houseNumber: '5', postalCode: '8001', city: 'Zürich', country: 'CH', showFullAddress: false } as any, prices: { purchasePrice: 1250000, currency: 'CHF' } as any }),
      agency: { name: 'Muster AG', email: 'info@muster.ch', phone: '+41 44 1' },
      senderId: 'MUSTER',
      agencyId: 'A123',
      pictures: [{ filename: 'IM-2026-0042_01.jpg', title: 'Wohnzimmer' }],
      url: 'https://muster.ch/de/1',
    })

  it('fills the record field by field', () => {
    const r = record()
    expect(r.VERSION).toBe('IDX3.01')
    expect(r.OBJECT_CATEGORY).toBe('APPT')
    expect(r.OFFER_TYPE).toBe('SALE')
    expect(r.REF_PROPERTY).toBe('IM-2026-0042')
    expect(r.SELLING_PRICE).toBe('1250000')
    expect(r.CURRENCY).toBe('CHF')
    expect(r.OBJECT_STREET).toBe('') // address not released
    expect(r.OBJECT_ZIP).toBe('8001')
    expect(r.OBJECT_DESCRIPTION).toBe('Zeile 1<br>Zeile 2  3')
    expect(r.PROP_ELEVATOR).toBe('Y')
    expect(r.PICTURE_1_FILENAME).toBe('IM-2026-0042_01.jpg')
    expect(r.AGENCY_ID).toBe('A123')
  })

  it('writes one "#"-separated line per record ending with "#"', () => {
    const line = idxLine(record())
    expect(line.split('#')).toHaveLength(IDX_FIELDS.length + 1)
    expect(line.startsWith('IDX3.01#MUSTER#APPT#')).toBe(true)
    expect(line.endsWith('#')).toBe(true)
    expect(line).not.toMatch(/[\r\n]/)
  })

  it('cleans text and encodes ISO-8859-1', () => {
    expect(idxText('<b>Fett</b>\nneu # Zeile')).toBe('Fett neu   Zeile')
    const buf = latin1('Zürich – 5 € „gut“')
    expect(buf.toString('latin1')).toBe('Zürich - 5 EUR "gut"')
  })
})
