import type { PayloadRequest, Where } from 'payload'
import { LEAD_SOURCES } from '../collections/Leads'
import type { Locale } from '../i18n/config'
import { relId } from '../lib/http'
import type { Invoice, Lead, Listing, ListingStat, User, Viewing } from '../payload-types'

export type AnalyticsInput = { from: Date; to: Date; agent?: number | null; locale: Locale }

const DAY = 86_400_000
const round1 = (n: number) => Math.round(n * 10) / 10
const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
const pct = (a: number, b: number) => (b ? round1((a / b) * 100) : null)
const monthKey = (d: string | Date) => new Date(d).toISOString().slice(0, 7)
const inRange = (d: string | null | undefined, from: Date, to: Date) => Boolean(d) && new Date(d!) >= from && new Date(d!) <= to

/** Days between going live and the closing date. */
export const daysOnMarket = (l: Pick<Listing, 'publishedAt' | 'closedAt'>) =>
  l.publishedAt && l.closedAt ? Math.max(0, Math.round((new Date(l.closedAt).getTime() - new Date(l.publishedAt).getTime()) / DAY)) : null

/** Change from the first to the latest price in percent (negative = reduced). */
export function priceChangePct(history: { price: number }[] | null | undefined): number | null {
  if (!history || history.length < 2) return null
  const first = history[0].price
  const last = history[history.length - 1].price
  return first ? round1(((last - first) / first) * 100) : null
}

/** Lead funnel by the furthest stage reached (viewing also counts when a viewing took place). */
export function funnel(leads: Pick<Lead, 'id' | 'status'>[], viewedLeadIds: Set<number | string>) {
  const reached = (l: Pick<Lead, 'id' | 'status'>, stage: 'viewing' | 'offer' | 'won') => {
    if (stage === 'won') return l.status === 'won'
    if (stage === 'offer') return l.status === 'offer' || l.status === 'won'
    return ['viewing', 'offer', 'won'].includes(l.status ?? '') || viewedLeadIds.has(l.id)
  }
  return [
    { stage: 'lead', count: leads.length },
    { stage: 'viewing', count: leads.filter((l) => reached(l, 'viewing')).length },
    { stage: 'offer', count: leads.filter((l) => reached(l, 'offer')).length },
    { stage: 'won', count: leads.filter((l) => reached(l, 'won')).length },
  ]
}

/** The last 12 months up to `to`, oldest first. */
export function lastMonths(to: Date, n = 12): string[] {
  const out: string[] = []
  const d = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1))
  for (let i = n - 1; i >= 0; i--) out.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7))
  return out
}

/** Key figures for the analytics view. Agents only ever see their own numbers. */
export async function computeAnalytics(req: PayloadRequest, input: AnalyticsInput) {
  const { payload } = req
  const { from, to, agent, locale } = input
  const all = { depth: 0, limit: 0, pagination: false, overrideAccess: true, req } as const
  const byAgent = (field: string): Where[] => (agent ? [{ [field]: { equals: agent } }] : [])
  const yearStart = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 11, 1))
  const seriesFrom = yearStart < from ? yearStart : from

  const [listings, leads, viewings, invoices, stats, deals] = await Promise.all([
    payload.find({ collection: 'listings', where: { and: [...byAgent('agent')] }, ...all }),
    payload.find({ collection: 'leads', where: { and: [{ createdAt: { greater_than_equal: seriesFrom.toISOString() } }, { createdAt: { less_than_equal: to.toISOString() } }, ...byAgent('assignedTo')] }, ...all }),
    payload.find({ collection: 'viewings', where: { and: [{ start: { greater_than_equal: from.toISOString() } }, { start: { less_than_equal: to.toISOString() } }, ...byAgent('agent')] }, ...all }),
    payload.find({
      collection: 'invoices',
      where: { and: [{ status: { not_in: ['draft'] } }, { issueDate: { greater_than_equal: seriesFrom.toISOString() } }, { issueDate: { less_than_equal: to.toISOString() } }, ...byAgent('agent')] },
      ...all,
    }),
    payload.find({ collection: 'listing-stats', where: { and: [{ day: { greater_than_equal: from.toISOString().slice(0, 10) } }, { day: { less_than_equal: to.toISOString().slice(0, 10) } }] }, ...all }),
    payload.find({ collection: 'deals', where: { and: [{ status: { not_in: ['completed', 'cancelled'] } }, ...byAgent('agent')] }, ...all }),
  ])
  const L = listings.docs as Listing[]
  const ownListingIds = new Set(L.map((l) => l.id))
  const allLeads = leads.docs as Lead[]
  const periodLeads = allLeads.filter((l) => inRange(l.createdAt, from, to))
  const V = viewings.docs as Viewing[]
  const I = invoices.docs as Invoice[]
  const S = (stats.docs as ListingStat[]).filter((s) => !agent || ownListingIds.has(relId(s.listing) as number))

  // listings
  const closed = L.filter((l) => (l.status === 'sold' || l.status === 'rented') && inRange(l.closedAt, from, to))
  const dom = (type: 'sale' | 'rent') => avg(closed.filter((l) => (l.marketingType === 'rent' ? 'rent' : 'sale') === type).map(daysOnMarket).filter((d): d is number => d !== null))
  const reductions = L.filter((l) => ['active', 'reserved', 'sold', 'rented'].includes(l.status ?? ''))
    .map((l) => ({ l, change: priceChangePct(l.prices?.priceHistory) }))
    .filter((x): x is { l: Listing; change: number } => x.change !== null && x.change < 0)

  // leads & funnel
  const viewedLeadIds = new Set(V.map((v) => relId(v.lead)).filter(Boolean) as (number | string)[])
  const sourceLabel = (s: string) => LEAD_SOURCES.find((o) => o.value === s)?.label[locale] ?? s
  const bySource = new Map<string, Lead[]>()
  for (const l of periodLeads) bySource.set(l.source ?? 'other', [...(bySource.get(l.source ?? 'other') ?? []), l])
  const sources = [...bySource.entries()]
    .map(([source, ls]) => {
      const won = ls.filter((l) => l.status === 'won').length
      return { source, label: sourceLabel(source), leads: ls.length, viewings: ls.filter((l) => viewedLeadIds.has(l.id) || ['viewing', 'offer', 'won'].includes(l.status ?? '')).length, won, conversion: pct(won, ls.length) }
    })
    .sort((a, b) => b.leads - a.leads)

  // revenue (net, cancellations are negative invoices)
  const net = (inv: Invoice) => inv.totals?.net ?? 0
  const periodInvoices = I.filter((i) => inRange(i.issueDate, from, to))
  const revenueNet = round1(periodInvoices.reduce((a, i) => a + net(i), 0))
  const paidNet = round1(
    periodInvoices.filter((i) => i.kind !== 'cancellation').reduce((a, i) => a + (i.totals?.gross ? (net(i) * Math.min(i.paid ?? 0, i.totals.gross)) / i.totals.gross : 0), 0),
  )
  const pipelineNet = round1(deals.docs.reduce((a, d) => a + ((d as { commission?: { totalNet?: number | null } }).commission?.totalNet ?? 0), 0))

  // per agent (admins / back office only)
  let agents: { id: number; name: string; leads: number; won: number; closed: number; revenueNet: number }[] = []
  if (!agent) {
    const users = (await payload.find({ collection: 'users', ...all })).docs as User[]
    agents = users
      .map((u) => ({
        id: u.id,
        name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email,
        leads: periodLeads.filter((l) => relId(l.assignedTo) === u.id).length,
        won: periodLeads.filter((l) => relId(l.assignedTo) === u.id && l.status === 'won').length,
        closed: closed.filter((l) => relId(l.agent) === u.id).length,
        revenueNet: round1(periodInvoices.filter((i) => relId(i.agent) === u.id).reduce((a, i) => a + net(i), 0)),
      }))
      .filter((a) => a.leads || a.closed || a.revenueNet)
      .sort((a, b) => b.revenueNet - a.revenueNet || b.won - a.won)
  }

  // monthly series (last 12 months up to `to`)
  const months = lastMonths(to)
  const monthly = months.map((m) => ({
    month: m,
    leads: allLeads.filter((l) => monthKey(l.createdAt) === m).length,
    closings: L.filter((l) => l.closedAt && (l.status === 'sold' || l.status === 'rented') && monthKey(l.closedAt) === m).length,
    revenueNet: round1(I.filter((i) => i.issueDate && monthKey(i.issueDate) === m).reduce((a, i) => a + net(i), 0)),
  }))

  // views & enquiries by channel (website, sign, portals)
  const ch = new Map<string, { views: number; enquiries: number; favourites: number }>()
  for (const s of S) {
    const c = ch.get(s.channel) ?? { views: 0, enquiries: 0, favourites: 0 }
    c.views += s.views ?? 0
    c.enquiries += s.enquiries ?? 0
    c.favourites += s.favourites ?? 0
    ch.set(s.channel, c)
  }
  const channels = [...ch.entries()].map(([channel, v]) => ({ channel, ...v })).sort((a, b) => b.views - a.views)

  const fun = funnel(periodLeads, viewedLeadIds)
  return {
    period: { from: from.toISOString(), to: to.toISOString() },
    agent: agent ?? null,
    kpis: {
      activeListings: L.filter((l) => l.status === 'active').length,
      newListings: L.filter((l) => inRange(l.publishedAt, from, to)).length,
      closed: closed.length,
      avgDaysOnMarketSale: dom('sale'),
      avgDaysOnMarketRent: dom('rent'),
      avgPriceReductionPct: avg(reductions.map((r) => r.change)),
      newLeads: periodLeads.length,
      wonLeads: fun[3].count,
      conversionPct: pct(fun[3].count, fun[0].count),
      viewings: V.filter((v) => v.status !== 'cancelled').length,
      revenueNet,
      paidNet,
      pipelineNet,
    },
    funnel: fun,
    sources,
    agents,
    monthly,
    channels,
    priceReductions: reductions
      .sort((a, b) => a.change - b.change)
      .slice(0, 10)
      .map(({ l, change }) => ({
        id: l.id,
        reference: l.referenceNumber,
        title: l.title,
        status: l.status,
        first: l.prices!.priceHistory![0].price,
        current: l.prices!.priceHistory!.at(-1)!.price,
        changePct: change,
        daysOnMarket: l.publishedAt ? Math.round(((l.closedAt ? new Date(l.closedAt) : new Date()).getTime() - new Date(l.publishedAt).getTime()) / DAY) : null,
      })),
  }
}
