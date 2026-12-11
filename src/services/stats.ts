import type { PayloadRequest } from 'payload'
import type { ListingStat } from '../payload-types'

export type StatField = 'views' | 'enquiries' | 'favourites'

export const dayKey = (d: Date = new Date()) => d.toISOString().slice(0, 10)

/**
 * Add to a listing's daily figure for a channel (creates the row if needed).
 * `mode: 'set'` replaces the value (used by imports, so re-importing doesn't double count).
 */
export async function addStat(
  req: PayloadRequest,
  input: { listing: number; channel: string; day?: string; field: StatField; value?: number; mode?: 'add' | 'set' },
): Promise<void> {
  const day = input.day ?? dayKey()
  const value = input.value ?? 1
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await req.payload.find({
      collection: 'listing-stats',
      where: { listing: { equals: input.listing }, day: { equals: day }, channel: { equals: input.channel } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const row = existing.docs[0] as ListingStat | undefined
    try {
      if (row) {
        const next = input.mode === 'set' ? value : (row[input.field] ?? 0) + value
        await req.payload.update({ collection: 'listing-stats', id: row.id, data: { [input.field]: next }, overrideAccess: true, req })
      } else {
        await req.payload.create({
          collection: 'listing-stats',
          data: { listing: input.listing, day, channel: input.channel, [input.field]: value },
          overrideAccess: true,
          req,
        })
      }
      return
    } catch (err) {
      // two requests created the same row at once: retry as an update
      if (attempt === 2) throw err
    }
  }
}

export type StatTotals = { views: number; enquiries: number; favourites: number; byChannel: Record<string, { views: number; enquiries: number; favourites: number }> }

/** Sum a listing's figures between two days (inclusive, YYYY-MM-DD). */
export async function sumStats(req: PayloadRequest, listing: number, fromDay?: string, toDay?: string): Promise<StatTotals> {
  const and: any[] = [{ listing: { equals: listing } }]
  if (fromDay) and.push({ day: { greater_than_equal: fromDay } })
  if (toDay) and.push({ day: { less_than_equal: toDay } })
  const rows = await req.payload.find({ collection: 'listing-stats', where: { and }, limit: 0, pagination: false, depth: 0, overrideAccess: true, req })
  const out: StatTotals = { views: 0, enquiries: 0, favourites: 0, byChannel: {} }
  for (const r of rows.docs as ListingStat[]) {
    const c = (out.byChannel[r.channel] ??= { views: 0, enquiries: 0, favourites: 0 })
    for (const f of ['views', 'enquiries', 'favourites'] as const) {
      c[f] += r[f] ?? 0
      out[f] += r[f] ?? 0
    }
  }
  return out
}
