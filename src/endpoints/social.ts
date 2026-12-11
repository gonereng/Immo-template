import type { Endpoint } from 'payload'
import { isStaff } from '../access/roles'
import { resolveLocale } from '../i18n/config'
import { errorResponse, json, relId } from '../lib/http'
import type { Listing, SocialPost } from '../payload-types'
import { createSocialDraft, createSocialImage, publishSocialPost, type SocialKind } from '../services/social'

const KINDS: SocialKind[] = ['new', 'priceDrop', 'reserved', 'sold', 'openHouse']

/** POST /api/social-posts/:id/publish — post now */
export const publishSocialPostEndpoint: Endpoint = {
  path: '/:id/publish',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const post = await publishSocialPost(req, String(req.routeParams?.id))
    return json(req, { status: post.status, results: post.results }, post.status === 'published' ? 200 : 502)
  },
}

/** POST /api/social-posts/:id/image — render the image again (e.g. after changing the cover photo) */
export const regenerateSocialImageEndpoint: Endpoint = {
  path: '/:id/image',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const post = (await req.payload.findByID({ collection: 'social-posts', id: String(req.routeParams?.id), depth: 0, req })) as SocialPost
    if (!post.listing) return errorResponse(req, 400, 'Post has no listing')
    const locale = resolveLocale(post.language)
    const listing = (await req.payload.findByID({ collection: 'listings', id: relId(post.listing)!, depth: 1, locale, overrideAccess: true, req })) as Listing
    const image = await createSocialImage(req, listing, (post.kind ?? 'new') as SocialKind, locale)
    await req.payload.update({ collection: 'social-posts', id: post.id, data: { image }, req })
    return json(req, { ok: true, image })
  },
}

/** POST /api/listings/:id/social-post  { kind?: 'new', locale?: 'de' } — create a draft now */
export const createSocialPostEndpoint: Endpoint = {
  path: '/:id/social-post',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = ((await req.json?.().catch(() => ({}))) ?? {}) as { kind?: string; locale?: string }
    const kind = (KINDS.includes(b.kind as SocialKind) ? b.kind : 'new') as SocialKind
    const post = await createSocialDraft(req, String(req.routeParams?.id), kind, { locale: b.locale ? resolveLocale(b.locale) : undefined })
    if (!post) return errorResponse(req, 409, 'There is already an open draft for this occasion')
    return json(req, { ok: true, id: post.id }, 201)
  },
}
