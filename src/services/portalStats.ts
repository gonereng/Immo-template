import type { PayloadRequest } from 'payload'
import { adapters } from '../portals'
import type { PortalStatRow } from '../portals/types'
import type { AgencySetting, Listing, Portal, PortalPublication } from '../payload-types'
import { relId } from '../lib/http'
import { addStat } from './stats'

/**
 * Portal statistics: imported from the portals' CSV/JSON exports (works for every portal), or
 * fetched daily by adapters that implement `fetchStats`. Stored in `listing-stats` with the
 * portal name as channel, so they show up in owner reports and analytics.
 */

const HEADERS: Record<'day' | 'ref' | 'views' | 'enquiries' | 'favourites', RegExp> = {
  day: /^(datum|date|tag|day)$/i,
  ref: /^(objekt-?nr\.?|objektnummer|reference|ref|referenz|scout-?id|objekt-?id|external-?id|anbieter-?objekt-?id|id)$/i,
  views: /^(aufrufe|views|exposé-?aufrufe|expose-?aufrufe|exposeaufrufe|besuche|visits|page-?views|klicks|clicks)$/i,
  enquiries: /^(anfragen|kontaktanfragen|kontakte|enquiries|inquiries|contacts|contactrequests|leads)$/i,
  favourites: /^(merkzettel|gemerkt|favoriten|favourites|favorites|watchlist|saves)$/i,
}

export type ParsedStat = PortalStatRow & { ref: string }

/** "31.12.2026", "2026-12-31", "12/31/2026" → "2026-12-31" */
export function parseDay(s: string): string | null {
  const t = s.trim()
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(t)
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
  return null
}

const num = (s: string | undefined) => {
  if (s === undefined || s.trim() === '') return undefined
  const n = Number(s.trim().replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n) : undefined
}

function splitLine(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"'
        i++
      } else q = !q
    } else if (c === sep && !q) {
      out.push(cur)
      cur = ''
    } else cur += c
  }
  out.push(cur)
  return out.map((x) => x.trim())
}

/** CSV export of a portal (German or English headers, ";" or "," or tab separated). */
export function parseStatsCsv(text: string): { rows: ParsedStat[]; errors: string[] } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return { rows: [], errors: ['empty file'] }
  const sep = [';', '\t', ','].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0]
  const head = splitLine(lines[0], sep)
  const col = Object.fromEntries(Object.entries(HEADERS).map(([k, re]) => [k, head.findIndex((h) => re.test(h.replace(/\s+/g, '')) || re.test(h))])) as Record<keyof typeof HEADERS, number>
  const errors: string[] = []
  if (col.day < 0) errors.push('column "Datum/date" not found')
  if (col.ref < 0) errors.push('column "Objektnummer/reference" not found')
  if (col.views < 0 && col.enquiries < 0 && col.favourites < 0) errors.push('no figures column (Aufrufe/views, Anfragen/enquiries, Merkzettel/favourites)')
  if (errors.length) return { rows: [], errors }
  const rows: ParsedStat[] = []
  lines.slice(1).forEach((line, i) => {
    const c = splitLine(line, sep)
    const day = parseDay(c[col.day] ?? '')
    const ref = c[col.ref]?.trim()
    if (!day || !ref) {
      errors.push(`line ${i + 2}: date or reference missing`)
      return
    }
    rows.push({ day, ref, views: num(c[col.views]), enquiries: num(c[col.enquiries]), favourites: num(c[col.favourites]) })
  })
  return { rows, errors }
}

/** Find the listing by reference number, id or the portal's own id (publication externalId). */
async function resolveListing(req: PayloadRequest, ref: string, portalId?: number | null): Promise<number | null> {
  const byRef = await req.payload.find({ collection: 'listings', where: { referenceNumber: { equals: ref } }, limit: 1, depth: 0, overrideAccess: true, req })
  if (byRef.docs[0]) return byRef.docs[0].id
  const pub = await req.payload.find({
    collection: 'portal-publications',
    where: { and: [{ externalId: { equals: ref } }, ...(portalId ? [{ portal: { equals: portalId } }] : [])] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (pub.docs[0]) return relId(pub.docs[0].listing) as number
  if (/^\d+$/.test(ref)) {
    const byId = await req.payload.find({ collection: 'listings', where: { id: { equals: Number(ref) } }, limit: 1, depth: 0, overrideAccess: true, req })
    if (byId.docs[0]) return byId.docs[0].id
  }
  return null
}

/** Store rows for one channel. Imports replace the day's values (re-importing is safe). */
export async function importStats(req: PayloadRequest, channel: string, rows: ParsedStat[], portalId?: number | null) {
  let imported = 0
  const unknown = new Set<string>()
  const cache = new Map<string, number | null>()
  for (const r of rows) {
    if (!cache.has(r.ref)) cache.set(r.ref, await resolveListing(req, r.ref, portalId))
    const listing = cache.get(r.ref)
    if (!listing) {
      unknown.add(r.ref)
      continue
    }
    for (const field of ['views', 'enquiries', 'favourites'] as const) {
      if (r[field] !== undefined) await addStat(req, { listing, channel, day: r.day, field, value: r[field]!, mode: 'set' })
    }
    imported++
  }
  return { imported, skipped: rows.length - imported, unknownReferences: [...unknown] }
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10)

/** Daily job: ask every adapter that can for the last `days` days of figures. */
export async function runPortalStats(req: PayloadRequest, days = 7) {
  const portals = (await req.payload.find({ collection: 'portals', where: { enabled: { equals: true } }, depth: 0, limit: 100, overrideAccess: true, req })).docs as Portal[]
  const agency = (await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })) as AgencySetting
  const range = { from: isoDay(new Date(Date.now() - days * 86_400_000)), to: isoDay(new Date()) }
  let rowsStored = 0
  let failed = 0
  for (const portal of portals) {
    const adapter = adapters[portal.type]
    const testMode = portal.testMode !== false || process.env.PORTAL_SYNC_FORCE_TEST_MODE === 'true'
    if (!adapter?.fetchStats || testMode) continue
    const pubs = (
      await req.payload.find({ collection: 'portal-publications', where: { and: [{ portal: { equals: portal.id } }, { status: { equals: 'published' } }] }, depth: 0, limit: 1000, overrideAccess: true, req })
    ).docs as PortalPublication[]
    for (const pub of pubs) {
      try {
        const listing = (await req.payload.findByID({ collection: 'listings', id: relId(pub.listing)!, depth: 0, overrideAccess: true, req })) as Listing
        const rows = await adapter.fetchStats({ req, portal, listing, publication: pub, agency, agent: null, testMode }, range)
        for (const r of rows) {
          for (const field of ['views', 'enquiries', 'favourites'] as const) {
            if (r[field] !== undefined) await addStat(req, { listing: listing.id, channel: portal.name, day: r.day, field, value: r[field]!, mode: 'set' })
          }
          rowsStored++
        }
      } catch (err) {
        failed++
        req.payload.logger.warn({ err, msg: `portal stats ${portal.name} / publication ${pub.id} failed` })
      }
    }
  }
  return { rows: rowsStored, failed }
}

/**
 * Tolerant JSON parsing for statistics responses and JSON exports: finds the first array of
 * objects that have a date field and maps the usual key names (views/visits/aufrufe, …).
 */
export function parseStatsJson(json: unknown, fallbackRef?: string): ParsedStat[] {
  const keyOf = (o: Record<string, unknown>, k: keyof typeof HEADERS) => Object.keys(o).find((key) => HEADERS[k].test(key.replace(/[\s_]+/g, '')))
  const visit = (v: unknown): ParsedStat[] | null => {
    if (Array.isArray(v) && v.length && typeof v[0] === 'object' && v[0] && keyOf(v[0] as Record<string, unknown>, 'day')) {
      return (v as Record<string, unknown>[])
        .map((o): ParsedStat | null => {
          const get = (k: keyof typeof HEADERS) => {
            const key = keyOf(o, k)
            return key ? o[key] : undefined
          }
          const day = parseDay(String(get('day') ?? ''))
          const ref = String(get('ref') ?? fallbackRef ?? '')
          const n = (x: unknown) => (x === undefined || x === null || x === '' ? undefined : Math.round(Number(x)))
          return day && ref ? { day, ref, views: n(get('views')), enquiries: n(get('enquiries')), favourites: n(get('favourites')) } : null
        })
        .filter((x): x is ParsedStat => x !== null)
    }
    if (v && typeof v === 'object') {
      for (const child of Object.values(v as Record<string, unknown>)) {
        const r = visit(child)
        if (r) return r
      }
    }
    return null
  }
  return visit(json) ?? []
}
