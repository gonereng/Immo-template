import type { PayloadRequest } from 'payload'
import { create } from 'xmlbuilder2'
import type { AgencySetting, Listing, Media, Portal, PortalPublication, User } from '../payload-types'
import { relId } from '../lib/http'
import { isMedia, mediaUrl } from '../lib/media'
import { listingUrl } from '../services/listingUrl'
import { writeTestExport } from './exportDir'
import { buildOpenImmoFeed, type OpenImmoAttachment } from './openimmo'
import type { PortalAdapter, SyncContext } from './types'

/**
 * Pull feeds: the portal downloads one file with all listings from a secret URL
 * (`/api/public/feeds/<portal-id>/<token>/<file>`). Publishing only marks the listing as part
 * of the feed; the next download picks it up, and removed listings drop out of it.
 */

export const FEED_FILES: Partial<Record<Portal['type'], string>> = { openimmoFeed: 'openimmo.xml', kyero: 'kyero.xml' }

export function feedUrl(portal: Pick<Portal, 'id' | 'type' | 'feedToken'>): string | null {
  const file = FEED_FILES[portal.type]
  if (!file || !portal.feedToken) return null
  const base = (process.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '')
  return `${base}/api/public/feeds/${portal.id}/${portal.feedToken}/${file}`
}

const LIVE = ['active', 'reserved']

/**
 * The listings currently on this portal: publications with status "published", listing still
 * live and still selected. `include` / `exclude` let a push adapter compute the state *after*
 * the change it is processing (the publication row is updated once the adapter returns).
 */
export async function portalListings(req: PayloadRequest, portal: Portal, opts: { locale?: 'de' | 'en'; include?: number; exclude?: number } = {}): Promise<Listing[]> {
  const pubs = await req.payload.find({
    collection: 'portal-publications',
    where: { and: [{ portal: { equals: portal.id } }, { status: { equals: 'published' } }] },
    limit: 0,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const ids = new Set((pubs.docs as PortalPublication[]).map((p) => relId(p.listing) as number))
  if (opts.include) ids.add(opts.include)
  if (opts.exclude) ids.delete(opts.exclude)
  if (!ids.size) return []
  const res = await req.payload.find({
    collection: 'listings',
    where: { and: [{ id: { in: [...ids] } }, { status: { in: LIVE } }] },
    limit: 0,
    pagination: false,
    depth: 1,
    locale: opts.locale ?? 'de',
    sort: 'referenceNumber',
    overrideAccess: true,
    req,
    context: { fullAddress: true },
  })
  return (res.docs as Listing[]).filter((l) => l.id === opts.include || (l.publishTo ?? []).map(relId).includes(portal.id))
}

const images = (l: Listing, max = 30) => (l.images ?? []).filter(isMedia).slice(0, max) as Media[]
const agentOf = (l: Listing) => (l.agent && typeof l.agent === 'object' ? (l.agent as User) : null)

export async function openImmoFeedXml(req: PayloadRequest, portal: Portal, agency: AgencySetting, listings?: Listing[]): Promise<string> {
  const items = await Promise.all(
    (listings ?? (await portalListings(req, portal))).map(async (l) => {
      const attachments: OpenImmoAttachment[] = []
      images(l).forEach((m, i) => {
        const url = mediaUrl(m, 'large')
        if (url) attachments.push({ path: url, mime: m.mimeType || 'image/jpeg', title: m.caption || m.alt || undefined, group: i === 0 ? 'TITELBILD' : 'BILD', remote: true })
      })
      for (const m of (l.floorPlans ?? []).filter(isMedia) as Media[]) {
        const url = mediaUrl(m)
        if (url) attachments.push({ path: url, mime: m.mimeType || 'image/jpeg', group: 'GRUNDRISS', remote: true })
      }
      return { listing: l, agent: agentOf(l), attachments, listingUrl: await listingUrl(req.payload, l, 'de') }
    }),
  )
  return buildOpenImmoFeed({ agency, providerId: portal.providerId || agency.openimmoProviderId || 'UNKNOWN', items })
}

// ---------------------------------------------------------------- Kyero (XML feed v3)

const KYERO_TYPE: Record<string, string> = {
  apartment: 'Apartment',
  house: 'Villa',
  land: 'Land',
  office: 'Commercial',
  retail: 'Commercial',
  hospitality: 'Commercial',
  industrial: 'Commercial',
  investment: 'Commercial',
  parking: 'Garage',
}
const SUBTYPE: Record<string, string> = {
  house_detached: 'Detached Villa',
  house_semi: 'Semi-Detached House',
  house_terraced: 'Town House',
  house_villa: 'Villa',
  house_bungalow: 'Bungalow',
  house_farm: 'Country House',
  house_multi: 'Apartment Block',
  apartment_penthouse: 'Penthouse',
  apartment_ground: 'Ground Floor Apartment',
  apartment_maisonette: 'Duplex',
  apartment_loft: 'Loft',
}

export function kyeroType(l: Pick<Listing, 'propertyType' | 'subtype'>): string {
  if (l.subtype && SUBTYPE[l.subtype]) return SUBTYPE[l.subtype]
  return KYERO_TYPE[l.propertyType] ?? 'Other'
}

const strip = (html?: string | null) => (html ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim()
const n = (v?: number | null) => (v === null || v === undefined ? undefined : String(v))

const KYERO_FEATURES: Record<string, string> = {
  balcony: 'Balcony',
  terrace: 'Terrace',
  garden: 'Garden',
  elevator: 'Lift',
  garage: 'Garage',
  undergroundParking: 'Underground parking',
  airConditioning: 'Air conditioning',
  fireplace: 'Fireplace',
  builtInKitchen: 'Fitted kitchen',
  furnished: 'Furnished',
  cellar: 'Storage room',
  barrierFree: 'Wheelchair access',
  petsAllowed: 'Pets allowed',
}

export type KyeroItem = {
  /** listing in each feed language (same record, different locale) */
  byLocale: Partial<Record<'de' | 'en', Listing>>
  urls: Partial<Record<'de' | 'en', string>>
}

/** Kyero XML feed version 3. Check the current field list in Kyero's import documentation. */
export function buildKyeroFeed(items: KyeroItem[], opts: { agency: Pick<AgencySetting, 'name'>; timestamp?: Date }): string {
  const props = items.map(({ byLocale, urls }) => {
    const l = (byLocale.de ?? byLocale.en)!
    const isRent = l.marketingType === 'rent'
    const f = new Set(l.features ?? [])
    const a = l.address ?? {}
    const showLocation = Boolean(a.showFullAddress) && a.latitude != null && a.longitude != null
    const langs = (['en', 'de'] as const).filter((k) => byLocale[k])
    const price = isRent ? l.prices?.coldRent : l.prices?.purchasePrice
    return {
      id: String(l.id),
      date: (l.updatedAt ?? new Date().toISOString()).slice(0, 19).replace('T', ' '),
      ref: l.referenceNumber,
      price: l.prices?.priceOnRequest ? '0' : n(price),
      currency: l.prices?.currency || 'EUR',
      price_freq: isRent ? 'month' : 'sale',
      new_build: l.details?.condition === 'new' || l.details?.condition === 'firstOccupancy' ? '1' : '0',
      type: kyeroType(l),
      town: a.city,
      province: a.state || a.city,
      country: a.country || 'Germany',
      location: showLocation ? { latitude: String(a.latitude), longitude: String(a.longitude) } : undefined,
      location_detail: a.district,
      beds: n(l.areas?.bedrooms ?? (l.areas?.rooms ? Math.max(1, Math.round(l.areas.rooms) - 1) : undefined)),
      baths: n(l.areas?.bathrooms),
      pool: '0',
      surface_area: { built: n(l.areas?.livingArea), plot: n(l.areas?.plotArea) },
      energy_rating: l.energy?.energyClass ? { consumption: l.energy.energyClass } : undefined,
      url: Object.fromEntries(langs.filter((k) => urls[k]).map((k) => [k, urls[k]])),
      desc: Object.fromEntries(
        langs.map((k) => {
          const x = byLocale[k]!
          return [k, [x.title, x.description, x.locationDescription, x.featuresDescription].map(strip).filter(Boolean).join('\n\n')]
        }),
      ),
      features: { feature: [...f].map((k) => KYERO_FEATURES[k]).filter(Boolean) },
      images: { image: images(l, 50).map((m, i) => ({ '@id': String(i + 1), url: mediaUrl(m, 'large') })).filter((x) => x.url) },
    }
  })
  const doc = clean({ root: { kyero: { feed_version: '3', feed_generated: (opts.timestamp ?? new Date()).toISOString().slice(0, 19).replace('T', ' ') }, property: props } })
  return create({ version: '1.0', encoding: 'UTF-8' }, (doc ?? { root: {} }) as any).end({ prettyPrint: true })
}

function clean(v: unknown): unknown {
  if (Array.isArray(v)) {
    const a = v.map(clean).filter((x) => x !== undefined)
    return a.length ? a : undefined
  }
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) {
      const c = clean(x)
      if (c !== undefined) o[k] = c
    }
    return Object.keys(o).length ? o : undefined
  }
  return v === null || v === undefined || v === '' ? undefined : v
}

export async function kyeroFeedXml(req: PayloadRequest, portal: Portal, agency: AgencySetting, include?: { include?: number; exclude?: number }): Promise<string> {
  const de = await portalListings(req, portal, { locale: 'de', ...include })
  const en = new Map((await portalListings(req, portal, { locale: 'en', ...include })).map((l) => [l.id, l]))
  const items: KyeroItem[] = []
  for (const l of de) {
    const e = en.get(l.id)
    items.push({
      byLocale: { de: l, ...(e ? { en: e } : {}) },
      urls: { de: await listingUrl(req.payload, l, 'de'), ...(e ? { en: await listingUrl(req.payload, e, 'en') } : {}) },
    })
  }
  return buildKyeroFeed(items, { agency })
}

/** Build the feed file for a pull-feed portal. */
export async function buildFeed(req: PayloadRequest, portal: Portal, agency: AgencySetting, change?: { include?: number; exclude?: number }): Promise<string> {
  if (portal.type === 'kyero') return kyeroFeedXml(req, portal, agency, change)
  return openImmoFeedXml(req, portal, agency, await portalListings(req, portal, change))
}

/** Adapter for pull feeds: nothing is sent; in test mode the resulting feed is written to disk. */
export const pullFeedAdapter: PortalAdapter = {
  async publish(ctx: SyncContext) {
    return feedResult(ctx, { include: ctx.listing.id })
  },
  async unpublish(ctx: SyncContext) {
    return feedResult(ctx, { exclude: ctx.listing.id })
  },
}

async function feedResult(ctx: SyncContext, change: { include?: number; exclude?: number }) {
  const url = feedUrl(ctx.portal)
  const details: Record<string, unknown> = { feed: url }
  if (ctx.testMode) {
    const xml = await buildFeed(ctx.req, ctx.portal, ctx.agency, change)
    details.testMode = true
    details.file = await writeTestExport(ctx.portal.name, FEED_FILES[ctx.portal.type] ?? 'feed.xml', xml)
  }
  return { externalId: ctx.listing.referenceNumber, details }
}
