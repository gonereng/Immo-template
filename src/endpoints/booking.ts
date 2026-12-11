import type { Endpoint, PayloadRequest } from 'payload'
import { isStaff } from '../access/roles'
import { DEFAULT_LOCALE, localeCodes, resolveLocale, type Locale } from '../i18n/config'
import { formatDateTime, t, type MessageKey } from '../i18n/messages'
import { binary, clientIp, errorResponse, json, rateLimit, relId } from '../lib/http'
import type { Listing } from '../payload-types'
import { PUBLIC_STATUSES } from '../collections/listingOptions'
import { BookingError, bookSlot, cancelByToken, generateSlots, publicSlots } from '../services/booking'
import { bookingSchema, upsertContact } from './public'

/** Find a public listing by id, reference number or slug (in any language). */
async function findPublicListing(req: PayloadRequest, ref: string): Promise<Listing | null> {
  const status = { status: { in: [...PUBLIC_STATUSES] } }
  for (const locale of localeCodes) {
    const r = await req.payload.find({
      collection: 'listings',
      where: {
        and: [status, { or: [...(/^\d+$/.test(ref) ? [{ id: { equals: Number(ref) } }] : []), { slug: { equals: ref } }, { referenceNumber: { equals: ref } }] }],
      },
      locale,
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
    })
    if (r.docs[0]) return r.docs[0] as Listing
  }
  return null
}

/** GET /api/public/listings/:slug/slots — bookable viewing times */
const slots: Endpoint = {
  path: '/public/listings/:slug/slots',
  method: 'get',
  handler: async (req) => {
    const listing = await findPublicListing(req, String(req.routeParams?.slug ?? ''))
    if (!listing) return errorResponse(req, 404, 'Not found')
    return json(req, { onlineBooking: Boolean(listing.onlineBooking), slots: await publicSlots(req, listing) })
  },
}

/** POST /api/public/bookings — book a slot: { slot, firstName, lastName, email, phone, consent: true, message?, locale? } */
const book: Endpoint = {
  path: '/public/bookings',
  method: 'post',
  handler: async (req) => {
    if (!rateLimit(`book:${clientIp(req)}`, 5, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    let raw: unknown = {}
    try {
      raw = await req.json?.()
    } catch {
      /* empty body */
    }
    const parsed = bookingSchema.safeParse(raw)
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten())
    const input = parsed.data
    if (input.website) return json(req, { ok: true }, 202)
    if (!input.phone) return errorResponse(req, 400, 'Phone number is required for viewings')
    try {
      const slotDoc = await req.payload.findByID({ collection: 'viewing-slots', id: input.slot, depth: 0, overrideAccess: true, req }).catch(() => null)
      if (!slotDoc) throw new BookingError('Slot not found', 404)
      const listing = await req.payload.findByID({ collection: 'listings', id: relId(slotDoc.listing)!, depth: 0, overrideAccess: true, req })
      const contact = await upsertContact(req, input, [listing.marketingType === 'rent' ? 'tenant' : 'buyer'])
      const viewing = await bookSlot(req, input.slot, contact, { message: input.message })
      return json(req, { ok: true, id: viewing.id, start: viewing.start, end: viewing.end }, 201)
    } catch (err) {
      if (err instanceof BookingError) return errorResponse(req, err.status, err.message)
      throw err
    }
  },
}

const page = async (req: PayloadRequest, locale: Locale, body: string) => {
  const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, locale, req })
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${t(locale, 'booking.cancel.title')}</title>
<style>body{font-family:system-ui,Arial,sans-serif;background:#f4f4f5;color:#18181b;margin:0;padding:24px}main{max-width:480px;margin:10vh auto;background:#fff;border-radius:8px;padding:32px}h1{font-size:20px}button{background:#b91c1c;color:#fff;border:0;border-radius:6px;padding:12px 20px;font-size:15px;cursor:pointer}small{color:#71717a}</style></head>
<body><main><small>${escape(settings?.name ?? '')}</small><h1>${t(locale, 'booking.cancel.title')}</h1>${body}</main></body></html>`
  return binary(req, html, 'text/html; charset=utf-8')
}
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** GET /api/public/bookings/cancel?token=…&locale=de — confirmation page (link from the e-mail) */
const cancelPage: Endpoint = {
  path: '/public/bookings/cancel',
  method: 'get',
  handler: async (req) => {
    const locale = resolveLocale(req.searchParams.get('locale'))
    const token = req.searchParams.get('token') ?? ''
    const found = token.length >= 16 ? await req.payload.find({ collection: 'viewings', where: { cancelToken: { equals: token }, status: { in: ['scheduled', 'confirmed'] } }, depth: 1, limit: 1, locale, overrideAccess: true, req }) : null
    const v = found?.docs[0]
    if (!v) return page(req, locale, `<p>${t(locale, 'booking.cancel.invalid')}</p>`)
    if (new Date(v.start) < new Date()) return page(req, locale, `<p>${t(locale, 'booking.cancel.past')}</p>`)
    const listing = v.listing as Listing
    return page(
      req,
      locale,
      `<p>${escape(t(locale, 'booking.cancel.question', { listing: listing?.title ?? '', date: formatDateTime(v.start, locale) }))}</p>
<form method="post"><input type="hidden" name="token" value="${escape(token)}"><input type="hidden" name="locale" value="${locale}"><button type="submit">${t(locale, 'booking.cancel.button')}</button></form>`,
    )
  },
}

/** POST /api/public/bookings/cancel (form or JSON { token }) — cancels the viewing */
const cancel: Endpoint = {
  path: '/public/bookings/cancel',
  method: 'post',
  handler: async (req) => {
    if (!rateLimit(`cancel:${clientIp(req)}`, 20, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    const raw = (await req.text?.()) ?? ''
    let token = ''
    let locale: Locale = DEFAULT_LOCALE
    const isJson = (req.headers.get('content-type') ?? '').includes('json')
    if (isJson) {
      try {
        const b = JSON.parse(raw)
        token = String(b.token ?? '')
        locale = resolveLocale(b.locale)
      } catch {
        /* invalid */
      }
    } else {
      const form = new URLSearchParams(raw)
      token = form.get('token') ?? ''
      locale = resolveLocale(form.get('locale'))
    }
    const res = await cancelByToken(req, token)
    if (isJson) return res.ok ? json(req, { ok: true }) : errorResponse(req, res.reason === 'past' ? 410 : 404, res.reason ?? 'invalid')
    const key: MessageKey = res.ok ? 'booking.cancel.done' : res.reason === 'past' ? 'booking.cancel.past' : 'booking.cancel.invalid'
    return page(req, locale, `<p>${t(locale, key)}</p>`)
  },
}

export const bookingPublicEndpoints: Endpoint[] = [slots, book, cancelPage, cancel]

/** POST /api/listings/:id/booking-slots  { days: ['2027-01-05'], from: '10:00', to: '16:00', duration: 30, gap: 0, capacity: 1 } */
export const generateSlotsEndpoint: Endpoint = {
  path: '/:id/booking-slots',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = ((await req.json?.().catch(() => ({}))) ?? {}) as Record<string, unknown>
    const days = (Array.isArray(b.days) ? b.days : [b.days]).map(String).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    const time = (v: unknown, d: string) => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v : d)
    if (!days.length) return errorResponse(req, 400, 'days (YYYY-MM-DD) required')
    const res = await generateSlots(req, Number(req.routeParams?.id), {
      days,
      from: time(b.from, '10:00'),
      to: time(b.to, '16:00'),
      duration: Number(b.duration) || 30,
      gap: Number(b.gap) || 0,
      capacity: Number(b.capacity) || 1,
      meetingPoint: typeof b.meetingPoint === 'string' ? b.meetingPoint : undefined,
    })
    return json(req, res, 201)
  },
}
