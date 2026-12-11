import { addDataAndFileToRequest, headersWithCors, type Endpoint, type PayloadRequest, type Where } from 'payload'
import { z } from 'zod'
import { CONTENT_LOCALES, localeCodes, resolveLocale } from '../i18n/config'
import { clientIp, errorResponse, json, rateLimit, relId } from '../lib/http'
import type { Contact, Lead, Listing, User } from '../payload-types'
import { FEATURES, PROPERTY_TYPES, PUBLIC_STATUSES } from '../collections/listingOptions'
import { LEAD_SOURCES } from '../collections/Leads'
import { addStat } from '../services/stats'
import { queueEmail, renderEmail } from '../services/email'
import { formatMoney, t } from '../i18n/messages'
import { publicAgent, publicListingCard, publicListingDetail } from './serializers'

const localeOf = (req: PayloadRequest) =>
  resolveLocale(req.searchParams.get('locale') || req.headers.get('accept-language') || undefined)

const num = (v: string | null) => (v !== null && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : undefined)

/** GET /api/public/listings — search & filter for the website */
const listListings: Endpoint = {
  path: '/public/listings',
  method: 'get',
  handler: async (req) => {
    const q = req.searchParams
    const locale = localeOf(req)
    const and: Where[] = [{ status: { in: q.get('includeReserved') === 'false' ? ['active'] : [...PUBLIC_STATUSES] } }]
    const marketing = q.get('marketingType')
    if (marketing) and.push({ marketingType: { equals: marketing } })
    const types = q.get('propertyType')?.split(',').filter(Boolean)
    if (types?.length) and.push({ propertyType: { in: types } })
    const city = q.get('city')
    if (city) and.push({ 'address.city': { like: city } })
    const plz = q.get('postalCode')
    if (plz) and.push({ 'address.postalCode': { like: `${plz}%` } })
    const priceField = marketing === 'rent' ? 'prices.coldRent' : 'prices.purchasePrice'
    const priceMin = num(q.get('priceMin'))
    const priceMax = num(q.get('priceMax'))
    if (priceMin !== undefined) and.push({ [priceField]: { greater_than_equal: priceMin } })
    if (priceMax !== undefined) and.push({ [priceField]: { less_than_equal: priceMax } })
    const roomsMin = num(q.get('roomsMin'))
    if (roomsMin !== undefined) and.push({ 'areas.rooms': { greater_than_equal: roomsMin } })
    const areaMin = num(q.get('livingAreaMin'))
    if (areaMin !== undefined) and.push({ 'areas.livingArea': { greater_than_equal: areaMin } })
    const features = q.get('features')?.split(',').filter(Boolean)
    if (features?.length) for (const f of features) and.push({ features: { contains: f } })
    if (q.get('featured') === 'true') and.push({ featured: { equals: true } })
    const search = q.get('q')
    if (search) and.push({ or: [{ title: { like: search } }, { 'address.city': { like: search } }, { referenceNumber: { equals: search } }] })

    const sortMap: Record<string, string> = {
      newest: '-publishedAt',
      price: priceField,
      '-price': `-${priceField}`,
      area: 'areas.livingArea',
      '-area': '-areas.livingArea',
    }
    const res = await req.payload.find({
      collection: 'listings',
      where: { and },
      locale,
      fallbackLocale: 'de',
      depth: 1,
      limit: Math.min(num(q.get('limit')) ?? 12, 100),
      page: num(q.get('page')) ?? 1,
      sort: sortMap[q.get('sort') ?? 'newest'] ?? '-publishedAt',
      overrideAccess: false,
      req,
    })
    return json(req, {
      locale,
      docs: (res.docs as Listing[]).map((l) => publicListingCard(l, locale)),
      page: res.page,
      totalPages: res.totalPages,
      totalDocs: res.totalDocs,
      limit: res.limit,
    })
  },
}

/** GET /api/public/listings/:slug — detail by slug (any locale) or reference number */
const getListing: Endpoint = {
  path: '/public/listings/:slug',
  method: 'get',
  handler: async (req) => {
    const locale = localeOf(req)
    const slug = String(req.routeParams?.slug ?? '')
    // the slug may belong to another language (language switcher) — try every locale
    let hitId: number | undefined
    for (const code of [locale, ...localeCodes.filter((c) => c !== locale)]) {
      const res = await req.payload.find({
        collection: 'listings',
        where: { or: [{ slug: { equals: slug } }, { referenceNumber: { equals: slug } }] },
        locale: code,
        depth: 0,
        limit: 1,
        select: { slug: true },
        overrideAccess: false,
        req,
      })
      if (res.docs[0]) {
        hitId = res.docs[0].id as number
        break
      }
    }
    if (!hitId) return errorResponse(req, 404, 'Not found')
    const all = (await req.payload.findByID({
      collection: 'listings',
      id: hitId,
      locale: 'all',
      depth: 0,
      select: { slug: true },
      overrideAccess: false,
      req,
    })) as unknown as { slug?: Record<string, string> | string }
    const hit = { id: hitId, slug: all.slug }
    const listing = (await req.payload.findByID({
      collection: 'listings',
      id: hit.id,
      locale,
      fallbackLocale: 'de',
      depth: 1,
      overrideAccess: false,
      req,
    })) as Listing
    const agentId = relId(listing.agent)
    const agent = agentId
      ? ((await req.payload.findByID({ collection: 'users', id: agentId, depth: 1, locale, overrideAccess: true, req }).catch(() => null)) as User | null)
      : null
    return json(req, {
      locale,
      // slugs in every language → for hreflang tags and the language switcher
      alternates: typeof hit.slug === 'object' ? hit.slug : {},
      listing: publicListingDetail(listing, locale, agent),
    })
  },
}

/** GET /api/public/meta — locales, filter options with translated labels, cities with active listings */
const meta: Endpoint = {
  path: '/public/meta',
  method: 'get',
  handler: async (req) => {
    const locale = localeOf(req)
    const res = await req.payload.find({
      collection: 'listings',
      where: { status: { in: [...PUBLIC_STATUSES] } },
      depth: 0,
      limit: 1000,
      pagination: false,
      select: { address: { city: true } },
      overrideAccess: false,
      req,
    })
    const cities = new Map<string, number>()
    for (const l of res.docs as Listing[]) if (l.address?.city) cities.set(l.address.city, (cities.get(l.address.city) ?? 0) + 1)
    return json(req, {
      locales: CONTENT_LOCALES,
      propertyTypes: PROPERTY_TYPES.map((o) => ({ value: o.value, label: o.label[locale] })),
      features: FEATURES.map((o) => ({ value: o.value, label: o.label[locale] })),
      cities: [...cities.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)),
    })
  },
}

/** GET /api/public/agency — company info & team for the website */
const agency: Endpoint = {
  path: '/public/agency',
  method: 'get',
  handler: async (req) => {
    const locale = localeOf(req)
    const settings = await req.payload.findGlobal({ slug: 'agency-settings', locale, depth: 1, req })
    const team = await req.payload.find({
      collection: 'users',
      where: { and: [{ active: { not_equals: false } }, { role: { in: ['admin', 'agent'] } }] },
      locale,
      depth: 1,
      limit: 100,
      overrideAccess: true,
      req,
    })
    const { openimmoAnid: _a, openimmoProviderId: _b, technicalEmail: _c, dataRetentionMonths: _d, ...publicSettings } = settings as any
    return json(req, { locale, agency: publicSettings, team: (team.docs as User[]).map(publicAgent) })
  },
}

const contactSchema = z.object({
  salutation: z.enum(['mr', 'ms', 'diverse', 'company']).optional(),
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  name: z.string().max(200).optional(),
  email: z.string().email().max(200),
  phone: z.string().max(50).optional(),
  locale: z.string().optional(),
  consent: z.literal(true, { message: 'Consent is required' }),
  marketingOptIn: z.boolean().optional(),
  /** honeypot — must stay empty */
  website: z.string().max(0).optional(),
})

const enquirySchema = contactSchema.extend({
  type: z.enum(['buy', 'rent', 'sell', 'letOut', 'valuation', 'other']).optional(),
  listing: z.union([z.string(), z.number()]).optional(),
  message: z.string().max(5000).optional(),
  /** seller / valuation leads: free-form property details */
  property: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  source: z.string().max(50).optional(),
  /** utm_source of the landing page (the QR code on a sign adds utm_source=sign) */
  utmSource: z.string().max(50).optional(),
})

/** Lead source from the form: an explicit known source, else the UTM source, else website. */
export function leadSourceOf(input: { source?: string; utmSource?: string }): Lead['source'] {
  const known = LEAD_SOURCES.map((o) => o.value) as string[]
  if (input.source && known.includes(input.source)) return input.source as Lead['source']
  const utm = input.utmSource?.toLowerCase()
  if (utm && known.includes(utm)) return utm as Lead['source']
  if (utm === 'qr') return 'sign'
  return 'website'
}

/** Online viewing booking (see endpoints/booking.ts) */
export const bookingSchema = contactSchema.extend({
  slot: z.number().int().positive(),
  message: z.string().max(2000).optional(),
})

async function readBody(req: PayloadRequest): Promise<unknown> {
  await addDataAndFileToRequest(req)
  return req.data ?? {}
}

/** Find a contact by e-mail or create it; update consent. */
export async function upsertContact(req: PayloadRequest, input: Omit<z.infer<typeof contactSchema>, 'marketingOptIn'> & { marketingOptIn?: boolean }, types: string[]) {
  const { payload } = req
  const locale = resolveLocale(input.locale)
  let firstName = input.firstName
  let lastName = input.lastName
  if (!firstName && !lastName && input.name) {
    const parts = input.name.trim().split(/\s+/)
    lastName = parts.pop()
    firstName = parts.join(' ') || undefined
  }
  const settings = await payload.findGlobal({ slug: 'agency-settings', locale, depth: 0, req })
  const gdpr = {
    consentGiven: true,
    consentDate: new Date().toISOString(),
    consentSource: 'website-form',
    consentText: settings?.consentText ?? null,
    ...(input.marketingOptIn ? { marketingOptIn: true } : {}),
  }
  const existing = await payload.find({
    collection: 'contacts',
    where: { email: { equals: input.email.toLowerCase() } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (existing.docs[0]) {
    const c = existing.docs[0] as Contact
    return (await payload.update({
      collection: 'contacts',
      id: c.id,
      data: {
        firstName: c.firstName || firstName,
        lastName: c.lastName || lastName,
        phone: c.phone || input.phone,
        types: [...new Set([...(c.types ?? []), ...types])] as Contact['types'],
        gdpr: { ...c.gdpr, ...gdpr, erasedAt: null },
      },
      overrideAccess: true,
      req,
    })) as Contact
  }
  return (await payload.create({
    collection: 'contacts',
    data: {
      salutation: input.salutation,
      firstName,
      lastName,
      email: input.email,
      phone: input.phone,
      preferredLanguage: locale,
      types: types as Contact['types'],
      gdpr,
    },
    overrideAccess: true,
    req,
  })) as Contact
}

const INTENT_TO_TYPE: Record<string, string> = { buy: 'buyer', rent: 'tenant', sell: 'seller', letOut: 'landlord', valuation: 'owner', other: 'other' }

/** POST /api/public/enquiries — contact form / listing enquiry / valuation request → contact + lead */
const createEnquiry: Endpoint = {
  path: '/public/enquiries',
  method: 'post',
  handler: async (req) => {
    if (!rateLimit(`enq:${clientIp(req)}`, 5, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    const parsed = enquirySchema.safeParse(await readBody(req))
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten())
    const input = parsed.data
    if (input.website) return json(req, { ok: true }, 202) // bot — pretend success

    let listing: Listing | null = null
    if (input.listing !== undefined) {
      const res = await req.payload.find({
        collection: 'listings',
        where: {
          and: [
            { status: { in: [...PUBLIC_STATUSES] } },
            {
              or: [
                ...(Number.isFinite(Number(input.listing)) ? [{ id: { equals: Number(input.listing) } }] : []),
                { referenceNumber: { equals: String(input.listing) } },
                { slug: { equals: String(input.listing) } },
              ],
            },
          ],
        },
        limit: 1,
        depth: 0,
        overrideAccess: true,
        req,
      })
      listing = (res.docs[0] as Listing) ?? null
    }
    const intent = input.type ?? (listing ? (listing.marketingType === 'rent' ? 'rent' : 'buy') : 'other')
    const contact = await upsertContact(req, input, [INTENT_TO_TYPE[intent]])
    const details = input.property
      ? '\n\n' + Object.entries(input.property).map(([k, v]) => `${k}: ${v}`).join('\n')
      : ''
    const lead = await req.payload.create({
      collection: 'leads',
      data: {
        contact: contact.id,
        listing: listing?.id,
        type: intent,
        source: leadSourceOf(input),
        status: 'new',
        message: `${input.message ?? ''}${details}`.trim() || undefined,
        priority: ['sell', 'valuation', 'letOut'].includes(intent) ? 'high' : 'normal',
      },
      overrideAccess: true,
      context: { sendAcknowledgement: true },
      req,
    })
    return json(req, { ok: true, id: lead.id }, 201)
  },
}

const searchProfileSchema = contactSchema.extend({
  marketingType: z.enum(['sale', 'rent']),
  propertyTypes: z.array(z.string()).optional(),
  cities: z.array(z.string().max(100)).max(20).optional(),
  postalCodes: z.array(z.string().max(10)).max(50).optional(),
  priceMin: z.number().nonnegative().optional(),
  priceMax: z.number().nonnegative().optional(),
  roomsMin: z.number().nonnegative().optional(),
  livingAreaMin: z.number().nonnegative().optional(),
  plotAreaMin: z.number().nonnegative().optional(),
  requiredFeatures: z.array(z.string()).optional(),
  marketingOptIn: z.literal(true, { message: 'Opt-in required to receive offers' }),
})

/** POST /api/public/search-profiles — visitor saves a search ("Suchauftrag") and gets matching offers by e-mail */
const createSearchProfile: Endpoint = {
  path: '/public/search-profiles',
  method: 'post',
  handler: async (req) => {
    if (!rateLimit(`sp:${clientIp(req)}`, 5, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    const parsed = searchProfileSchema.safeParse(await readBody(req))
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten())
    const input = parsed.data
    if (input.website) return json(req, { ok: true }, 202)
    const contact = await upsertContact(req, input, [input.marketingType === 'rent' ? 'tenant' : 'buyer'])
    const profile = await req.payload.create({
      collection: 'search-profiles',
      data: {
        name: `${input.marketingType === 'rent' ? 'Miete' : 'Kauf'} ${input.cities?.join(', ') ?? ''} ${input.priceMax ? `≤ ${input.priceMax}` : ''}`.trim(),
        contact: contact.id,
        marketingType: input.marketingType,
        propertyTypes: input.propertyTypes as any,
        cities: input.cities,
        postalCodes: input.postalCodes,
        priceMin: input.priceMin,
        priceMax: input.priceMax,
        roomsMin: input.roomsMin,
        livingAreaMin: input.livingAreaMin,
        plotAreaMin: input.plotAreaMin,
        requiredFeatures: input.requiredFeatures as any,
        notifyContact: true,
        assignedTo: relId(contact.assignedTo) as number,
      },
      overrideAccess: true,
      req,
    })
    return json(req, { ok: true, id: profile.id }, 201)
  },
}


const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor/i

/**
 * POST /api/public/track  { listing: <id or slug>, event?: 'view' }
 * Counts a listing page view for statistics and owner reports. Call it from the listing
 * page (e.g. `navigator.sendBeacon`). Repeat views from the same visitor within 30 minutes
 * and known bots are ignored. Always answers 204.
 */
const track: Endpoint = {
  path: '/public/track',
  method: 'post',
  handler: async (req) => {
    const done = () => new Response(null, { status: 204, headers: headersWithCors({ headers: new Headers(), req }) })
    if (BOT_UA.test(req.headers.get('user-agent') ?? '')) return done()
    // read the raw body: navigator.sendBeacon sends JSON as text/plain
    let body: { listing?: string | number; event?: string } = {}
    try {
      body = JSON.parse((await req.text?.()) || '{}')
    } catch {
      return done()
    }
    const ref = body.listing
    if (ref === undefined || ref === null || ref === '') return done()
    const statusOk: Where = { status: { in: [...PUBLIC_STATUSES] } }
    let id: number | undefined
    if (/^\d+$/.test(String(ref))) {
      const r = await req.payload.find({ collection: 'listings', where: { and: [{ id: { equals: Number(ref) } }, statusOk] }, limit: 1, depth: 0, overrideAccess: true, req })
      id = r.docs[0]?.id
    } else {
      // the slug may be from any language
      for (const locale of localeCodes) {
        const r = await req.payload.find({ collection: 'listings', where: { and: [{ slug: { equals: String(ref) } }, statusOk] }, locale, limit: 1, depth: 0, overrideAccess: true, req })
        if ((id = r.docs[0]?.id)) break
      }
    }
    if (id && rateLimit(`view:${clientIp(req)}:${id}`, 1, 30 * 60_000)) {
      await addStat(req, { listing: id, channel: 'website', field: 'views' }).catch((err) => req.payload.logger.warn({ err, msg: 'view tracking failed' }))
    }
    return done()
  },
}

export const publicEndpoints: Endpoint[] = [listListings, getListing, meta, agency, createEnquiry, createSearchProfile, track]

const valuationSchema = contactSchema.extend({
  marketingType: z.enum(['sale', 'rent']).default('sale'),
  propertyType: z.enum(['apartment', 'house']),
  street: z.string().max(200).optional(),
  postalCode: z.string().regex(/^\d{4,5}$/),
  city: z.string().max(100).optional(),
  livingArea: z.number().min(10).max(5000),
  plotArea: z.number().min(0).max(1_000_000).optional(),
  rooms: z.number().min(0).max(100).optional(),
  yearBuilt: z.number().int().min(1500).max(2100).optional(),
  condition: z.enum(['firstOccupancy', 'new', 'renovated', 'modernised', 'wellKept', 'needsRenovation']).optional(),
  features: z.array(z.string().max(40)).max(30).optional(),
  reason: z.enum(['sell', 'letOut', 'inheritance', 'separation', 'financing', 'curiosity']).optional(),
  timeframe: z.enum(['asap', '3m', '6m', '12m', 'none']).optional(),
  message: z.string().max(3000).optional(),
})

/**
 * POST /api/public/valuations — online valuation ("Was ist meine Immobilie wert?").
 * Creates contact, valuation and a high-priority seller lead; returns the price range
 * (unless the agency chose "call back only" in the settings) and e-mails it.
 */
const createValuation: Endpoint = {
  path: '/public/valuations',
  method: 'post',
  handler: async (req) => {
    if (!rateLimit(`val:${clientIp(req)}`, 5, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    const parsed = valuationSchema.safeParse(await readBody(req))
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten())
    const input = parsed.data
    if (input.website) return json(req, { ok: true }, 202)
    const locale = resolveLocale(input.locale)
    const contact = await upsertContact(req, input, [input.marketingType === 'rent' ? 'landlord' : 'seller', 'owner'])
    const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, locale, req })
    const intent = input.marketingType === 'rent' ? 'letOut' : 'sell'
    const summary = [
      `${input.propertyType === 'house' ? 'Haus' : 'Wohnung'}, ${input.livingArea} m²${input.rooms ? `, ${input.rooms} Zi.` : ''}${input.yearBuilt ? `, Bj. ${input.yearBuilt}` : ''}`,
      [input.street, input.postalCode, input.city].filter(Boolean).join(' '),
      input.reason ? `Anlass: ${input.reason}` : '',
      input.timeframe ? `Zeitrahmen: ${input.timeframe}` : '',
      input.message ?? '',
    ]
      .filter(Boolean)
      .join('\n')
    const lead = await req.payload.create({
      collection: 'leads',
      data: { contact: contact.id, type: 'valuation', source: 'website', status: 'new', priority: 'high', message: summary } as any,
      overrideAccess: true,
      context: { skipNotifications: false },
      req,
    })
    const valuation = await req.payload.create({
      collection: 'valuations',
      data: {
        marketingType: input.marketingType,
        propertyType: input.propertyType,
        address: { street: input.street, postalCode: input.postalCode, city: input.city },
        livingArea: input.livingArea,
        plotArea: input.plotArea,
        rooms: input.rooms,
        yearBuilt: input.yearBuilt,
        condition: input.condition,
        features: input.features?.filter((f) => FEATURES.some((o) => o.value === f)) as any,
        reason: input.reason,
        timeframe: input.timeframe,
        contact: contact.id,
        lead: lead.id,
        assignedTo: relId((lead as Lead).assignedTo) as number | undefined,
        source: 'website',
      },
      overrideAccess: true,
      req,
    })
    const est = valuation.estimate
    const show = settings?.valuationResult !== 'none' && est?.basis !== 'none' && (est?.value ?? 0) > 0
    await sendValuationEmail(req, { contact, locale, show, low: est?.low ?? 0, high: est?.high ?? 0, rent: input.marketingType === 'rent', location: input.city || input.postalCode })
    return json(
      req,
      {
        ok: true,
        id: valuation.id,
        intent,
        result: show ? { low: est!.low, value: est!.value, high: est!.high, currency: 'EUR', perMonth: input.marketingType === 'rent' } : null,
      },
      201,
    )
  },
}

async function sendValuationEmail(
  req: PayloadRequest,
  o: { contact: Contact; locale: ReturnType<typeof resolveLocale>; show: boolean; low: number; high: number; rent: boolean; location: string },
) {
  if (!o.contact.email) return
  const money = (v: number) => formatMoney(v, o.locale)
  const { html, text } = await renderEmail(req.payload, o.locale, {
    name: [o.contact.firstName, o.contact.lastName].filter(Boolean).join(' ') || null,
    paragraphs: o.show
      ? [t(o.locale, o.rent ? 'valuation.bodyRent' : 'valuation.body', { location: o.location, low: money(o.low), high: money(o.high) }), t(o.locale, 'valuation.personal')]
      : [t(o.locale, 'valuation.noResult')],
    footerNote: o.show ? t(o.locale, 'valuation.disclaimer') : undefined,
  })
  await queueEmail(req, { to: o.contact.email, subject: t(o.locale, 'valuation.subject'), html, text })
}

publicEndpoints.push(createValuation)
