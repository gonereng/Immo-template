import type { Endpoint, Where } from 'payload'
import { isStaff } from '../access/roles'
import { localeCodes, resolveLocale } from '../i18n/config'
import { binary, clientIp, errorResponse, json, rateLimit } from '../lib/http'
import type { Listing } from '../payload-types'
import { findListingForQr, generateSignPdf, qrPng, qrSvg, qrTargetUrl, signLandingUrl, type SignSize } from '../services/signs'
import { addStat } from '../services/stats'
import { publicReference } from './serializers'

const BOT_UA = /bot|crawler|spider|preview|facebookexternalhit|slurp/i

/** GET /api/listings/:id/qr?format=png|svg&locale=de — QR code for flyers, ads, the shop window */
export const listingQrEndpoint: Endpoint = {
  path: '/:id/qr',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const locale = resolveLocale(String(req.searchParams?.get('locale') ?? ''))
    const l = (await req.payload.findByID({ collection: 'listings', id: String(req.routeParams?.id), depth: 0, req })) as Listing
    const url = qrTargetUrl(l, locale)
    const name = `qr-${l.referenceNumber ?? l.id}-${locale}`
    if (req.searchParams?.get('format') === 'svg') return binary(req, await qrSvg(url), 'image/svg+xml', `${name}.svg`)
    return binary(req, new Uint8Array(await qrPng(url, 1200)), 'image/png', `${name}.png`)
  },
}

/** GET /api/listings/:id/sign?size=a4|a3&locale=de — window poster / sign as PDF */
export const listingSignEndpoint: Endpoint = {
  path: '/:id/sign',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const locale = resolveLocale(String(req.searchParams?.get('locale') ?? ''))
    const size: SignSize = req.searchParams?.get('size') === 'a3' ? 'a3' : 'a4'
    const id = String(req.routeParams?.id)
    await req.payload.findByID({ collection: 'listings', id, depth: 0, req }) // access check
    const pdf = await generateSignPdf(req, id, locale, size)
    return binary(req, pdf, 'application/pdf', `aushang-${id}-${size}-${locale}.pdf`)
  },
}

/**
 * GET /api/public/qr/:ref?l=de — target of the QR code. Counts the scan (statistics channel
 * "sign") and redirects to the listing page with utm_source=sign. Listings that are no longer
 * public redirect to the website's listing overview.
 */
const qrRedirect: Endpoint = {
  path: '/public/qr/:ref',
  method: 'get',
  handler: async (req) => {
    const locale = resolveLocale(String(req.searchParams?.get('l') ?? ''))
    const l = await findListingForQr(req, decodeURIComponent(String(req.routeParams?.ref ?? '')))
    let target: string
    if (l && (l.status === 'active' || l.status === 'reserved')) {
      const localized = (await req.payload.findByID({ collection: 'listings', id: l.id, depth: 0, locale, overrideAccess: true, req })) as Listing
      target = await signLandingUrl(req, localized, locale)
      if (!BOT_UA.test(req.headers.get('user-agent') ?? '') && rateLimit(`qr:${clientIp(req)}:${l.id}`, 1, 30 * 60_000)) {
        await addStat(req, { listing: l.id, channel: 'sign', field: 'views' }).catch((err) => req.payload.logger.warn({ err, msg: 'qr scan tracking failed' }))
      }
    } else {
      target = `${process.env.FRONTEND_URL || ''}/${locale}/immobilien?utm_source=sign&utm_medium=qr`
    }
    return new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store' } })
  },
}

/**
 * GET /api/public/references?locale=&marketingType=sale|rent&city=&page=&limit= — sold and let
 * listings released as references (newest first). No address, no slug; price only if released.
 */
const references: Endpoint = {
  path: '/public/references',
  method: 'get',
  handler: async (req) => {
    const q = req.searchParams
    const locale = resolveLocale(String(q?.get('locale') ?? ''))
    const and: Where[] = [{ showAsReference: { equals: true } }, { status: { in: ['sold', 'rented'] } }]
    const mt = q?.get('marketingType')
    if (mt === 'sale' || mt === 'rent') and.push({ marketingType: { equals: mt } })
    if (q?.get('city')) and.push({ 'address.city': { like: String(q.get('city')) } })
    const limit = Math.min(Math.max(Number(q?.get('limit')) || 12, 1), 100)
    const page = Math.max(Number(q?.get('page')) || 1, 1)
    const r = await req.payload.find({ collection: 'listings', where: { and }, sort: '-closedAt', limit, page, depth: 1, locale, overrideAccess: true, req })
    return json(
      req,
      { docs: (r.docs as Listing[]).map((l) => publicReference(l, locale)), totalDocs: r.totalDocs, page: r.page, totalPages: r.totalPages, locales: localeCodes },
      200,
      { 'Cache-Control': 'public, max-age=300' },
    )
  },
}

export const signPublicEndpoints: Endpoint[] = [qrRedirect, references]
