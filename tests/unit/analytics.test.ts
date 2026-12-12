import { describe, expect, it } from 'vitest'
import { daysOnMarket, funnel, lastMonths, priceChangePct } from '../../src/services/analytics'
import { parseDay, parseStatsCsv, parseStatsJson } from '../../src/services/portalStats'

describe('analytics helpers', () => {
  it('computes the price change from the first to the last entry', () => {
    expect(priceChangePct([{ price: 500000 }, { price: 475000 }, { price: 450000 }])).toBe(-10)
    expect(priceChangePct([{ price: 500000 }])).toBeNull()
    expect(priceChangePct(null)).toBeNull()
  })

  it('counts days on market up to closing', () => {
    expect(daysOnMarket({ publishedAt: '2026-01-01T00:00:00Z', closedAt: '2026-01-31T00:00:00Z' })).toBe(30)
    expect(daysOnMarket({ publishedAt: null, closedAt: null })).toBeNull()
  })

  it('builds a funnel by the furthest stage reached', () => {
    const leads = [
      { id: 1, status: 'new' },
      { id: 2, status: 'contacted' },
      { id: 3, status: 'viewing' },
      { id: 4, status: 'offer' },
      { id: 5, status: 'won' },
      { id: 6, status: 'lost' },
    ] as never[]
    const f = funnel(leads, new Set([2, 6]))
    expect(f.map((s) => s.count)).toEqual([6, 5, 2, 1])
  })

  it('lists the last 12 months oldest first', () => {
    const m = lastMonths(new Date('2026-03-15T00:00:00Z'))
    expect(m).toHaveLength(12)
    expect(m[0]).toBe('2025-04')
    expect(m[11]).toBe('2026-03')
  })
})

describe('portal statistics import', () => {
  it('parses the usual date formats', () => {
    expect(parseDay('31.12.2026')).toBe('2026-12-31')
    expect(parseDay('1.2.26')).toBe('2026-02-01')
    expect(parseDay('2026-12-31T10:00:00Z')).toBe('2026-12-31')
    expect(parseDay('12/31/2026')).toBe('2026-12-31')
    expect(parseDay('gestern')).toBeNull()
  })

  it('reads a German CSV export with ";" and thousands separators', () => {
    const csv = '﻿Datum;Objektnummer;Aufrufe;Kontaktanfragen;Merkzettel\n01.12.2026;IM-2026-001;1.234;5;7\n02.12.2026;"IM-2026-001";80;;2\n;IM-2026-002;1;1;1'
    const { rows, errors } = parseStatsCsv(csv)
    expect(rows).toEqual([
      { day: '2026-12-01', ref: 'IM-2026-001', views: 1234, enquiries: 5, favourites: 7 },
      { day: '2026-12-02', ref: 'IM-2026-001', views: 80, enquiries: undefined, favourites: 2 },
    ])
    expect(errors).toEqual(['line 4: date or reference missing'])
  })

  it('reads an English comma-separated export', () => {
    const { rows } = parseStatsCsv('date,reference,views,enquiries\n2026-12-01,ABC,10,1')
    expect(rows).toEqual([{ day: '2026-12-01', ref: 'ABC', views: 10, enquiries: 1, favourites: undefined }])
  })

  it('reports missing columns', () => {
    expect(parseStatsCsv('foo;bar\n1;2').errors.length).toBeGreaterThan(0)
  })

  it('finds the statistics array in a nested JSON response', () => {
    const rows = parseStatsJson({ statistics: { daily: [{ date: '2026-12-01', visits: 12, contactRequests: 2 }] } }, '123456')
    expect(rows).toEqual([{ day: '2026-12-01', ref: '123456', views: 12, enquiries: 2, favourites: undefined }])
    expect(parseStatsJson({ nothing: true })).toEqual([])
  })
})

describe('agent app day boundary', async () => {
  const { startOfLocalDay } = await import('../../src/services/agentApp')
  it('starts the day at local midnight in the agency time zone', () => {
    // 00:30 in Berlin (winter, UTC+1) is 23:30 UTC the day before
    expect(startOfLocalDay(new Date('2026-12-11T23:30:00Z'), 'Europe/Berlin').toISOString()).toBe('2026-12-11T23:00:00.000Z')
    // summer time (UTC+2)
    expect(startOfLocalDay(new Date('2026-07-01T10:15:30Z'), 'Europe/Berlin').toISOString()).toBe('2026-06-30T22:00:00.000Z')
  })
})
