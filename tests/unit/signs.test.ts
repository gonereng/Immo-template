import { describe, expect, it } from 'vitest'
import { leadSourceOf } from '../../src/endpoints/public'
import { qrPng, qrSvg, qrTargetUrl } from '../../src/services/signs'

describe('lead source from the enquiry form', () => {
  it('prefers a known explicit source, then the UTM source, else website', () => {
    expect(leadSourceOf({})).toBe('website')
    expect(leadSourceOf({ utmSource: 'sign' })).toBe('sign')
    expect(leadSourceOf({ utmSource: 'QR' })).toBe('sign')
    expect(leadSourceOf({ utmSource: 'newsletter' })).toBe('website')
    expect(leadSourceOf({ source: 'referral', utmSource: 'sign' })).toBe('referral')
    expect(leadSourceOf({ source: 'nonsense' })).toBe('website')
  })
})

describe('QR codes', () => {
  it('points to the counting redirect, optionally on a short domain', async () => {
    process.env.PAYLOAD_PUBLIC_SERVER_URL = 'https://cms.example.com'
    expect(qrTargetUrl({ id: 5, referenceNumber: 'IM-2026-0005' }, 'en')).toBe('https://cms.example.com/api/public/qr/IM-2026-0005?l=en')
    process.env.QR_BASE_URL = 'https://q.example.com/'
    expect(qrTargetUrl({ id: 5, referenceNumber: null }, 'de')).toBe('https://q.example.com/5?l=de')
    delete process.env.QR_BASE_URL
    const png = await qrPng('https://example.com', 300)
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect(await qrSvg('https://example.com')).toContain('<svg')
  })
})
