/**
 * Automated property valuation (indicative, for lead generation – not an appraisal).
 *
 * Base price per m² from
 *  1. comparables: your own sold/rented (or currently listed) properties of the same type in
 *     the same postal code (fallback: same city) within the last 24 months
 *  2. market prices you maintain per postal code / city (Market prices collection, e.g. from
 *     the Gutachterausschuss, IVD price tables or your own experience)
 * then adjusted for condition, age, size and features. The range is ±10 % (±15 % with
 * little data).
 */
import type { PayloadRequest, Where } from 'payload'
import type { Listing, MarketPrice } from '../payload-types'

export type ValuationInput = {
  marketingType: 'sale' | 'rent'
  propertyType: 'apartment' | 'house'
  postalCode: string
  city?: string | null
  livingArea: number
  plotArea?: number | null
  rooms?: number | null
  yearBuilt?: number | null
  condition?: string | null
  features?: string[] | null
}

export type ValuationResult = {
  low: number
  value: number
  high: number
  pricePerSqm: number
  basis: 'comparables' | 'market' | 'mixed' | 'none'
  comparables: number
  adjustments: { reason: string; percent: number }[]
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const CONDITION_ADJ: Record<string, number> = { firstOccupancy: 10, new: 7, renovated: 3, modernised: 3, wellKept: 0, needsRenovation: -15 }
const FEATURE_ADJ: Record<string, number> = { balcony: 2, terrace: 3, garden: 3, elevator: 2, garage: 2, undergroundParking: 2, parkingSpace: 1, builtInKitchen: 1, floorHeating: 1, heatPump: 2, solar: 2 }

export function adjustments(input: ValuationInput, now = new Date()): { reason: string; percent: number }[] {
  const out: { reason: string; percent: number }[] = []
  const c = input.condition ? CONDITION_ADJ[input.condition] : undefined
  if (c) out.push({ reason: `condition:${input.condition}`, percent: c })
  const age = input.yearBuilt ? now.getFullYear() - input.yearBuilt : null
  if (age !== null) {
    if (age <= 5) out.push({ reason: 'age:new', percent: 8 })
    else if (age <= 15) out.push({ reason: 'age:recent', percent: 4 })
    else if (age >= 50 && input.condition !== 'renovated' && input.condition !== 'modernised' && input.condition !== 'firstOccupancy') out.push({ reason: 'age:old', percent: -5 })
  }
  if (input.propertyType === 'apartment') {
    if (input.livingArea < 40) out.push({ reason: 'size:small', percent: 8 })
    else if (input.livingArea > 130) out.push({ reason: 'size:large', percent: -5 })
  } else if (input.plotArea && input.livingArea) {
    const ratio = input.plotArea / input.livingArea
    if (ratio > 5) out.push({ reason: 'plot:large', percent: 6 })
    else if (ratio < 1.5) out.push({ reason: 'plot:small', percent: -4 })
  }
  // features: at most +8 %
  const featurePct = Math.min(8, (input.features ?? []).reduce((sum, f) => sum + (FEATURE_ADJ[f] ?? 0), 0))
  if (featurePct) out.push({ reason: 'features', percent: featurePct })
  return out
}

/** Price per m² of a comparable listing (purchase price or cold rent). */
const ppsqm = (l: Listing, marketingType: 'sale' | 'rent') => {
  const area = l.areas?.livingArea
  const price = marketingType === 'rent' ? l.prices?.coldRent : l.prices?.purchasePrice
  return area && price && area > 10 ? price / area : null
}

export async function findComparables(req: PayloadRequest, input: ValuationInput): Promise<number[]> {
  const since = new Date(Date.now() - 730 * 86_400_000).toISOString()
  const base: Where[] = [
    { marketingType: { equals: input.marketingType } },
    { propertyType: { equals: input.propertyType } },
    { status: { in: ['sold', 'rented', 'active', 'reserved'] } },
    { updatedAt: { greater_than: since } },
    { 'areas.livingArea': { greater_than: input.livingArea * 0.5, less_than: input.livingArea * 1.8 } },
  ]
  const run = async (where: Where) =>
    (await req.payload.find({ collection: 'listings', where: { and: [...base, where] }, limit: 100, depth: 0, overrideAccess: true, req })).docs as Listing[]
  let docs = await run({ 'address.postalCode': { equals: input.postalCode } })
  if (docs.length < 3 && input.city) docs = await run({ 'address.city': { equals: input.city } })
  return docs.map((l) => ppsqm(l, input.marketingType)).filter((x): x is number => x !== null)
}

/** Market price per m² from the table: exact postal code, then 3-digit / 2-digit prefix, then city. */
export async function findMarketPrice(req: PayloadRequest, input: ValuationInput): Promise<number | null> {
  const rows = (
    await req.payload.find({
      collection: 'market-prices',
      where: {
        and: [
          { marketingType: { equals: input.marketingType } },
          { propertyType: { in: [input.propertyType, 'all'] } },
          {
            or: [
              { postalCode: { in: [input.postalCode, input.postalCode.slice(0, 3), input.postalCode.slice(0, 2)] } },
              ...(input.city ? [{ city: { equals: input.city } }] : []),
            ],
          },
        ],
      },
      sort: '-validFrom',
      limit: 50,
      depth: 0,
      overrideAccess: true,
      req,
    })
  ).docs as MarketPrice[]
  const score = (r: MarketPrice) =>
    (r.postalCode === input.postalCode ? 40 : r.postalCode === input.postalCode.slice(0, 3) ? 30 : r.postalCode === input.postalCode.slice(0, 2) ? 20 : 10) +
    (r.propertyType === input.propertyType ? 5 : 0)
  const best = rows.sort((a, b) => score(b) - score(a))[0]
  return best?.pricePerSqm ?? null
}

export function computeValuation(input: ValuationInput, comps: number[], market: number | null, now = new Date()): ValuationResult {
  const adj = adjustments(input, now)
  let base: number | null = null
  let basis: ValuationResult['basis'] = 'none'
  if (comps.length >= 3 && market) {
    base = median(comps) * 0.6 + market * 0.4
    basis = 'mixed'
  } else if (comps.length >= 3) {
    base = median(comps)
    basis = 'comparables'
  } else if (market) {
    // a few comparables still count a little
    base = comps.length ? median(comps) * 0.25 + market * 0.75 : market
    basis = 'market'
  } else if (comps.length) {
    base = median(comps)
    basis = 'comparables'
  }
  if (base === null) return { low: 0, value: 0, high: 0, pricePerSqm: 0, basis: 'none', comparables: comps.length, adjustments: adj }
  const factor = 1 + adj.reduce((s, a) => s + a.percent, 0) / 100
  const pricePerSqm = base * factor
  const rawValue = pricePerSqm * input.livingArea
  const spread = basis === 'mixed' || (basis === 'comparables' && comps.length >= 5) ? 0.1 : 0.15
  // round: sale to 1,000 €, rent to 10 €
  const round = (v: number) => (input.marketingType === 'sale' ? Math.round(v / 1000) * 1000 : Math.round(v / 10) * 10)
  return {
    low: round(rawValue * (1 - spread)),
    value: round(rawValue),
    high: round(rawValue * (1 + spread)),
    pricePerSqm: Math.round(pricePerSqm * 100) / 100,
    basis,
    comparables: comps.length,
    adjustments: adj,
  }
}

export async function estimate(req: PayloadRequest, input: ValuationInput): Promise<ValuationResult> {
  const [comps, market] = await Promise.all([findComparables(req, input), findMarketPrice(req, input)])
  return computeValuation(input, comps, market)
}
