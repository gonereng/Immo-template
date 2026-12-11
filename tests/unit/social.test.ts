import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import type { Listing } from '../../src/payload-types'
import { buildCaption, renderSocialImage, socialEventFor, wrapWords } from '../../src/services/social'

const l = {
  id: 1,
  title: 'Helle 3-Zimmer-Wohnung mit Balkon',
  status: 'active',
  marketingType: 'sale',
  propertyType: 'apartment',
  prices: { purchasePrice: 450000 },
  areas: { rooms: 3, livingArea: 78 },
  address: { city: 'Köln' },
  shortDescription: 'Ruhig gelegen, frisch saniert.',
} as unknown as Listing

describe('social posts', () => {
  it('writes a caption with facts, link and hashtags', () => {
    const c = buildCaption(l, 'new', 'de', 'https://x.de/de/immobilien/a', '#muster #koeln').replace(/\u00a0/g, ' ')
    expect(c.split('\n')[0]).toBe('✨ Neu im Angebot!')
    expect(c).toContain('📍 450.000 € · 3 Zi. · 78 m² · Köln')
    expect(c).toContain('👉 https://x.de/de/immobilien/a')
    expect(c.trim().split('\n').pop()).toBe('#immobilien #koeln #wohnung #kaufen #muster')
    const en = buildCaption({ ...l, marketingType: 'rent', prices: { coldRent: 1200 } } as Listing, 'priceDrop', 'en', 'u')
    expect(en).toContain('€1,200 / month')
    expect(en).toContain('#forrent')
  })

  it('detects listing events', () => {
    const prev = { ...l } as Listing
    expect(socialEventFor({ ...l, status: 'active' } as Listing, { ...l, status: 'draft' } as Listing)).toBe('new')
    expect(socialEventFor({ ...l, status: 'reserved' } as Listing, prev)).toBe('reserved')
    expect(socialEventFor({ ...l, status: 'active' } as Listing, { ...l, status: 'reserved' } as Listing)).toBeNull()
    expect(socialEventFor({ ...l, status: 'sold' } as Listing, { ...l, status: 'reserved' } as Listing)).toBe('sold')
    expect(socialEventFor({ ...l, prices: { purchasePrice: 430000 } } as Listing, prev)).toBe('priceDrop')
    expect(socialEventFor({ ...l, prices: { purchasePrice: 470000 } } as Listing, prev)).toBeNull()
  })

  it('wraps long titles into two lines', () => {
    expect(wrapWords('Einfamilienhaus mit großem Garten in Potsdam', 32, 2)).toEqual(['Einfamilienhaus mit großem', 'Garten in Potsdam'])
    expect(wrapWords('a '.repeat(60).trim(), 10, 2)[1].endsWith('…')).toBe(true)
  })

  it('renders a 1080×1080 image without a photo', async () => {
    const jpg = await renderSocialImage(l, 'sold', 'de', 'Muster Immobilien', null)
    const meta = await sharp(jpg).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1080, 1080])
  })
})
