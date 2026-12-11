/**
 * Owner reports ("Vermarktungsbericht"): views, enquiries, viewings and feedback
 * for one listing over a period, e-mailed to the owner in their language.
 */
import type { PayloadRequest } from 'payload'
import { LEAD_SOURCES } from '../collections/Leads'
import { DEFAULT_LOCALE, resolveLocale, type Locale } from '../i18n/config'
import { formatDate, formatNumber, t, type MessageKey } from '../i18n/messages'
import { relId } from '../lib/http'
import type { Contact, Lead, Listing, User, Viewing } from '../payload-types'
import { logActivity } from './activity'
import { queueEmail, renderEmail } from './email'
import { dayKey, sumStats, type StatTotals } from './stats'

export type OwnerReportData = {
  listing: { id: number; title: string; referenceNumber: string; status: string }
  period: { from: string; to: string }
  daysOnMarket: number | null
  views: { period: StatTotals; total: StatTotals }
  enquiries: { period: number; total: number; bySource: Record<string, number> }
  viewings: { done: number; doneTotal: number; upcoming: number; feedback: { date: string; interest: string | null; comment: string | null }[] }
}

const DAY = 86_400_000
export const REPORT_INTERVAL_DAYS = { weekly: 7, biweekly: 14, monthly: 30 } as const

export async function buildOwnerReport(
  req: PayloadRequest,
  listingId: number | string,
  opts: { from?: Date; to?: Date; locale?: Locale; includeComments?: boolean } = {},
): Promise<OwnerReportData> {
  const listing = (await req.payload.findByID({ collection: 'listings', id: listingId, depth: 0, locale: opts.locale, overrideAccess: true, req })) as Listing
  const to = opts.to ?? new Date()
  const from = opts.from ?? new Date(to.getTime() - 7 * DAY)
  const range = { greater_than_equal: from.toISOString(), less_than_equal: to.toISOString() }

  const [periodStats, totalStats, leadsPeriod, leadsTotal, viewingsPeriod, doneTotal, upcoming] = await Promise.all([
    sumStats(req, listing.id, dayKey(from), dayKey(to)),
    sumStats(req, listing.id),
    req.payload.find({ collection: 'leads', where: { listing: { equals: listing.id }, createdAt: range }, limit: 0, pagination: false, depth: 0, overrideAccess: true, req }),
    req.payload.count({ collection: 'leads', where: { listing: { equals: listing.id } }, overrideAccess: true, req }),
    req.payload.find({
      collection: 'viewings',
      where: { listing: { equals: listing.id }, status: { equals: 'done' }, start: range },
      sort: 'start',
      limit: 0,
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
    }),
    req.payload.count({ collection: 'viewings', where: { listing: { equals: listing.id }, status: { equals: 'done' } }, overrideAccess: true, req }),
    req.payload.count({
      collection: 'viewings',
      where: { listing: { equals: listing.id }, status: { in: ['scheduled', 'confirmed'] }, start: { greater_than: to.toISOString() } },
      overrideAccess: true,
      req,
    }),
  ])

  const bySource: Record<string, number> = {}
  for (const l of leadsPeriod.docs as Lead[]) bySource[l.source ?? 'other'] = (bySource[l.source ?? 'other'] ?? 0) + 1

  return {
    listing: { id: listing.id, title: listing.title, referenceNumber: listing.referenceNumber ?? '', status: listing.status },
    period: { from: from.toISOString(), to: to.toISOString() },
    daysOnMarket: listing.publishedAt ? Math.max(0, Math.floor((to.getTime() - new Date(listing.publishedAt).getTime()) / DAY)) : null,
    views: { period: periodStats, total: totalStats },
    enquiries: { period: leadsPeriod.docs.length, total: leadsTotal.totalDocs, bySource },
    viewings: {
      done: viewingsPeriod.docs.length,
      doneTotal: doneTotal.totalDocs,
      upcoming: upcoming.totalDocs,
      feedback: (viewingsPeriod.docs as Viewing[])
        .filter((v) => v.feedback?.interest || v.feedback?.comment)
        .map((v) => ({
          date: v.start,
          interest: v.feedback?.interest ?? null,
          comment: opts.includeComments === false ? null : (v.feedback?.comment ?? null),
        })),
    },
  }
}

const sourceLabel = (value: string, locale: Locale) => {
  const opt = LEAD_SOURCES.find((o) => o.value === value)
  return opt ? (opt.label as Record<string, string>)[locale] : value
}

/** Turn report data into an e-mail (subject, HTML, text) in the given language. */
export async function renderOwnerReport(req: PayloadRequest, data: OwnerReportData, locale: Locale, name?: string | null) {
  const n = (v: number) => formatNumber(v, locale)
  const overview: string[][] = [
    [t(locale, 'report.views'), n(data.views.period.views), n(data.views.total.views)],
    [t(locale, 'report.enquiries'), n(data.enquiries.period), n(data.enquiries.total)],
    [t(locale, 'report.viewingsDone'), n(data.viewings.done), n(data.viewings.doneTotal)],
    [t(locale, 'report.viewingsUpcoming'), '', n(data.viewings.upcoming)],
  ]
  if (data.daysOnMarket !== null) overview.push([t(locale, 'report.daysOnMarket'), '', n(data.daysOnMarket)])

  const tables: { title?: string; header?: string[]; rows: string[][] }[] = [
    { title: t(locale, 'report.overview'), header: ['', t(locale, 'report.col.period'), t(locale, 'report.col.total')], rows: overview },
  ]
  const channels = Object.entries(data.views.period.byChannel).filter(([, v]) => v.views > 0)
  if (channels.length) {
    tables.push({
      title: t(locale, 'report.byChannel'),
      rows: channels
        .sort((a, b) => b[1].views - a[1].views)
        .map(([c, v]) => [c === 'website' ? t(locale, 'report.channel.website') : c, n(v.views)]),
    })
  }
  const sources = Object.entries(data.enquiries.bySource)
  if (sources.length) {
    tables.push({ title: t(locale, 'report.bySource'), rows: sources.sort((a, b) => b[1] - a[1]).map(([s, c]) => [sourceLabel(s, locale), n(c)]) })
  }
  tables.push({
    title: t(locale, 'report.feedback'),
    rows: data.viewings.feedback.length
      ? data.viewings.feedback.map((f) => [
          [f.interest ? t(locale, `report.interest.${f.interest}` as MessageKey) : '', f.comment ? `„${f.comment}“` : ''].filter(Boolean).join(': '),
          formatDate(f.date, locale),
        ])
      : [[t(locale, 'report.noFeedback')]],
  })

  const { html, text } = await renderEmail(req.payload, locale, {
    name,
    paragraphs: [
      t(locale, 'report.intro', {
        listing: data.listing.title,
        ref: data.listing.referenceNumber,
        from: formatDate(data.period.from, locale),
        to: formatDate(data.period.to, locale),
      }),
    ],
    tables,
    closing: [t(locale, 'report.outro')],
  })
  return { subject: t(locale, 'report.subject', { listing: data.listing.title }), html, text }
}

/**
 * E-mail the report to the listing owner. Returns false if the owner has no e-mail address.
 * Updates `ownerReport.lastSentAt`.
 */
export async function sendOwnerReport(req: PayloadRequest, listingId: number | string, opts: { from?: Date; to?: Date } = {}) {
  const base = (await req.payload.findByID({ collection: 'listings', id: listingId, depth: 0, locale: DEFAULT_LOCALE, overrideAccess: true, req })) as Listing
  const ownerId = relId(base.owner)
  const owner = ownerId ? ((await req.payload.findByID({ collection: 'contacts', id: ownerId, depth: 0, overrideAccess: true, req })) as Contact) : null
  if (!owner?.email) return { sent: false as const, reason: 'Owner has no e-mail address' }
  const locale = resolveLocale(owner.preferredLanguage)
  const to = opts.to ?? new Date()
  const from = opts.from ?? (base.ownerReport?.lastSentAt ? new Date(base.ownerReport.lastSentAt) : new Date(to.getTime() - 7 * DAY))
  const data = await buildOwnerReport(req, base.id, { from, to, locale, includeComments: base.ownerReport?.includeComments !== false })
  const mail = await renderOwnerReport(req, data, locale, owner.displayName)

  const agentId = relId(base.agent)
  const agent = agentId ? ((await req.payload.findByID({ collection: 'users', id: agentId, depth: 0, overrideAccess: true, req })) as User) : null
  await queueEmail(req, { to: owner.email, ...mail, replyTo: agent?.email })
  await req.payload.update({
    collection: 'listings',
    id: base.id,
    data: { ownerReport: { ...base.ownerReport, lastSentAt: to.toISOString() } },
    // explicit: earlier local API calls with another locale change req.locale
    locale: DEFAULT_LOCALE,
    overrideAccess: true,
    req,
    context: { skipSync: true, skipMatching: true },
  })
  await logActivity(req, { type: 'email', summary: `${mail.subject} → ${owner.email}`, listing: base.id, contact: owner.id })
  return { sent: true as const, to: owner.email, data }
}

/** Scheduled job: send every report that is due. */
export async function runOwnerReports(req: PayloadRequest) {
  const listings = await req.payload.find({
    collection: 'listings',
    where: { 'ownerReport.enabled': { equals: true }, status: { in: ['active', 'reserved'] } },
    limit: 0,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  let sent = 0
  const now = Date.now()
  for (const l of listings.docs as Listing[]) {
    const interval = REPORT_INTERVAL_DAYS[(l.ownerReport?.frequency ?? 'weekly') as keyof typeof REPORT_INTERVAL_DAYS] ?? 7
    const last = l.ownerReport?.lastSentAt ? new Date(l.ownerReport.lastSentAt).getTime() : 0
    // 12 h tolerance so a weekly run at the same time each week always counts as due
    if (now - last < interval * DAY - 12 * 3_600_000) continue
    try {
      const res = await sendOwnerReport(req, l.id)
      if (res.sent) sent++
    } catch (err) {
      req.payload.logger.error({ err, msg: `Owner report for listing ${l.id} failed` })
    }
  }
  return { sent }
}
