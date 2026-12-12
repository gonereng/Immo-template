import { timingSafeEqual } from 'crypto'
import type { Endpoint } from 'payload'
import { binary, clientIp, errorResponse, rateLimit } from '../lib/http'
import type { AgencySetting, Portal } from '../payload-types'
import { buildFeed, FEED_FILES } from '../portals/feeds'

const sameToken = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/**
 * GET /api/public/feeds/:portalId/:token/:file — the feed a pull portal downloads
 * (openimmo.xml for OpenImmo feeds, kyero.xml for Kyero). The token is the secret.
 */
export const feedEndpoint: Endpoint = {
  path: '/public/feeds/:portalId/:token/:file',
  method: 'get',
  handler: async (req) => {
    const { portalId, token, file } = (req.routeParams ?? {}) as Record<string, string>
    if (!rateLimit(`feed:${clientIp(req)}`, 30, 60_000)) return errorResponse(req, 429, 'Too many requests')
    const id = Number(portalId)
    const portal = Number.isInteger(id)
      ? ((await req.payload.findByID({ collection: 'portals', id, depth: 0, overrideAccess: true, req }).catch(() => null)) as Portal | null)
      : null
    // the same answer for unknown portals and wrong tokens
    if (!portal || !portal.enabled || !portal.feedToken || !token || !sameToken(token, portal.feedToken) || FEED_FILES[portal.type] !== file) {
      return errorResponse(req, 404, 'Not found')
    }
    const agency = (await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, locale: 'de', req })) as AgencySetting
    const xml = await buildFeed(req, portal, agency)
    const res = binary(req, xml, 'application/xml; charset=utf-8')
    res.headers.set('Cache-Control', 'private, max-age=300')
    res.headers.set('X-Robots-Tag', 'noindex')
    return res
  },
}
