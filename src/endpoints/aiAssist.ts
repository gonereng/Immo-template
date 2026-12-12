import type { Endpoint, PayloadRequest } from 'payload'
import { z } from 'zod'
import { isStaff } from '../access/roles'
import { localeCodes, type Locale } from '../i18n/config'
import { errorResponse, json, rateLimit } from '../lib/http'
import { AiError } from '../services/ai'
import { applyListingTexts, LISTING_AI_FIELDS, suggestListingTexts, suggestLeadReply, summarizeLead } from '../services/aiAssist'

const idOf = (req: PayloadRequest) => Number(req.routeParams?.id)
const body = async (req: PayloadRequest) => (await req.json?.().catch(() => ({}))) ?? {}

/** Staff only, a valid id, and at most 30 AI requests per user and 10 minutes. */
function guard(req: PayloadRequest): Response | null {
  if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
  if (!Number.isInteger(idOf(req))) return errorResponse(req, 400, 'Invalid id')
  if (!rateLimit(`ai:${req.user!.id}`, 30, 10 * 60_000)) return errorResponse(req, 429, 'Too many AI requests, please wait a few minutes')
  return null
}

function fail(req: PayloadRequest, err: unknown) {
  if (err instanceof AiError) return errorResponse(req, err.status, err.message)
  const status = (err as { status?: number })?.status
  // Payload's Forbidden / NotFound (e.g. an agent opening someone else's lead)
  if (status === 403 || status === 404) return errorResponse(req, status, status === 403 ? 'Forbidden' : 'Not found')
  req.payload.logger.error({ err, msg: 'AI help failed' })
  return errorResponse(req, 502, 'The AI request failed, please try again')
}

const localeSchema = z.enum(localeCodes as [Locale, ...Locale[]])

const textSchema = z.object({
  locale: localeSchema.optional(),
  tone: z.enum(['factual', 'warm', 'premium']).optional(),
  notes: z.string().max(4000).optional(),
  usePhotos: z.boolean().optional(),
})

/** POST /api/listings/:id/ai-text  { locale?, tone?, notes?, usePhotos? } → suggested texts (nothing is saved) */
export const listingAiTextEndpoint: Endpoint = {
  path: '/:id/ai-text',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const b = textSchema.safeParse(await body(req))
    if (!b.success) return errorResponse(req, 400, 'Invalid input', b.error.flatten().fieldErrors)
    try {
      return json(req, await suggestListingTexts(req, idOf(req), b.data))
    } catch (err) {
      return fail(req, err)
    }
  },
}

const applySchema = z.object({
  locale: localeSchema,
  texts: z.object(Object.fromEntries(LISTING_AI_FIELDS.map((f) => [f, z.string().max(20_000).optional()]))),
})

/** POST /api/listings/:id/ai-text/apply  { locale, texts: { title?, description?, … } } → saves the chosen texts */
export const listingAiApplyEndpoint: Endpoint = {
  path: '/:id/ai-text/apply',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = applySchema.safeParse(await body(req))
    if (!b.success) return errorResponse(req, 400, 'Invalid input', b.error.flatten().fieldErrors)
    try {
      const fields = await applyListingTexts(req, idOf(req), b.data.locale, b.data.texts)
      return json(req, { ok: true, fields })
    } catch (err) {
      return fail(req, err)
    }
  },
}

/** POST /api/leads/:id/ai-reply  { instructions? } → { subject, body, locale } for the e-mail composer */
export const leadAiReplyEndpoint: Endpoint = {
  path: '/:id/ai-reply',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const b = z.object({ instructions: z.string().max(2000).optional() }).safeParse(await body(req))
    if (!b.success) return errorResponse(req, 400, 'Invalid input')
    try {
      return json(req, await suggestLeadReply(req, idOf(req), b.data))
    } catch (err) {
      return fail(req, err)
    }
  },
}

/** POST /api/leads/:id/ai-summary → summary, next steps and temperature (also stored on the lead) */
export const leadAiSummaryEndpoint: Endpoint = {
  path: '/:id/ai-summary',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    try {
      return json(req, await summarizeLead(req, idOf(req)))
    } catch (err) {
      return fail(req, err)
    }
  },
}
