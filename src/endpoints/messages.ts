import type { Endpoint, PayloadRequest } from 'payload'
import { isStaff } from '../access/roles'
import { errorResponse, json } from '../lib/http'
import { loadMailContext, renderTemplate, sendCrmEmail } from '../services/crmMail'

type Body = {
  contact?: number
  lead?: number
  listing?: number
  template?: number
  to?: string
  subject?: string
  body?: string
  locale?: string
  attachExpose?: boolean
  replyToMessage?: number
}

const readJson = async (req: PayloadRequest): Promise<Body> => {
  try {
    return ((await req.json?.()) ?? {}) as Body
  } catch {
    return {}
  }
}

/** The caller must be allowed to read the lead / contact the e-mail is about. */
async function checkAccess(req: PayloadRequest, b: Body) {
  if (b.lead) await req.payload.findByID({ collection: 'leads', id: b.lead, depth: 0, overrideAccess: false, user: req.user, req })
  if (b.contact) await req.payload.findByID({ collection: 'contacts', id: b.contact, depth: 0, overrideAccess: false, user: req.user, req })
}

/** POST /api/messages/preview  { template, lead?, contact?, listing?, locale? } → { subject, body, attachExpose } */
const preview: Endpoint = {
  path: '/preview',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = await readJson(req)
    if (!b.template) return errorResponse(req, 400, 'template required')
    try {
      await checkAccess(req, b)
    } catch {
      return errorResponse(req, 403, 'Forbidden')
    }
    const ctx = await loadMailContext(req, b)
    return json(req, { ...(await renderTemplate(req, b.template, ctx)), locale: ctx.locale, to: ctx.contact?.email ?? null })
  },
}

/** POST /api/messages/send  { lead? | contact?, listing?, to?, subject, body, locale?, attachExpose? } */
const send: Endpoint = {
  path: '/send',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = await readJson(req)
    if (!b.subject?.trim() || !b.body?.trim()) return errorResponse(req, 400, 'subject and body required')
    if (!b.lead && !b.contact && !b.to) return errorResponse(req, 400, 'lead, contact or to required')
    try {
      await checkAccess(req, b)
    } catch {
      return errorResponse(req, 403, 'Forbidden')
    }
    try {
      const msg = await sendCrmEmail(req, { ...b, subject: b.subject, body: b.body })
      return json(req, { ok: true, id: msg.id, to: msg.to }, 201)
    } catch (err) {
      return errorResponse(req, 400, (err as Error).message)
    }
  },
}

export const messageEndpoints: Endpoint[] = [preview, send]
