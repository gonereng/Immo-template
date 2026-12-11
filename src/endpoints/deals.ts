import type { Endpoint, PayloadRequest } from 'payload'
import { z } from 'zod'
import { isStaff } from '../access/roles'
import { binary, errorResponse, json, relId } from '../lib/http'
import type { Application, Deal, Invoice, Lead } from '../payload-types'
import { InvoiceError, cancelInvoice, createDealInvoices, generateInvoicePdf, sendInvoice } from '../services/invoices'

const idOf = (req: PayloadRequest) => String(req.routeParams?.id ?? '')
const body = async (req: PayloadRequest) => ((await req.json?.().catch(() => ({}))) ?? {}) as Record<string, unknown>
const fail = (req: PayloadRequest, err: unknown) => {
  if (err instanceof InvoiceError) return errorResponse(req, err.status, err.message)
  throw err
}
/** Load with the user's access rights (agents only see their own) */
const readable = <T>(req: PayloadRequest, collection: 'deals' | 'invoices' | 'leads', id: string) =>
  req.payload.findByID({ collection, id, depth: 0, overrideAccess: false, req }).catch(() => null) as Promise<T | null>

/** POST /api/leads/:id/deal — start a deal from a lead (buyer = lead contact) */
export const createDealFromLeadEndpoint: Endpoint = {
  path: '/:id/deal',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const lead = await readable<Lead>(req, 'leads', idOf(req))
    if (!lead) return errorResponse(req, 404, 'Not found')
    if (!lead.listing) return errorResponse(req, 400, 'The lead has no listing')
    const open = await req.payload.find({
      collection: 'deals',
      where: { and: [{ lead: { equals: lead.id } }, { status: { not_equals: 'cancelled' } }] },
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
    })
    if (open.docs[0]) return json(req, { ok: true, id: open.docs[0].id, existing: true })
    const app = await req.payload.find({
      collection: 'applications',
      where: { and: [{ listing: { equals: relId(lead.listing) } }, { contact: { equals: relId(lead.contact) } }] },
      sort: '-createdAt',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
    })
    const deal = (await req.payload.create({
      collection: 'deals',
      data: {
        listing: relId(lead.listing) as number,
        buyer: relId(lead.contact) as number,
        lead: lead.id,
        application: (app.docs[0] as Application | undefined)?.id,
        agent: (relId(lead.assignedTo) as number) ?? undefined,
        status: 'negotiation',
      },
      req,
    })) as Deal
    return json(req, { ok: true, id: deal.id, existing: false }, 201)
  },
}

/** POST /api/deals/:id/invoices  { parties?: ['buyer','seller'] } — draft commission invoices */
export const dealInvoicesEndpoint: Endpoint = {
  path: '/:id/invoices',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const deal = await readable<Deal>(req, 'deals', idOf(req))
    if (!deal) return errorResponse(req, 404, 'Not found')
    const parsed = z.object({ parties: z.array(z.enum(['buyer', 'seller'])).optional() }).safeParse(await body(req))
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten())
    const created = await createDealInvoices(req, deal.id, parsed.data.parties)
    return json(req, { created: created.map((i) => ({ id: i.id, recipient: relId(i.recipient), gross: i.totals?.gross })) }, 201)
  },
}

/** GET /api/invoices/:id/pdf — invoice PDF */
export const invoicePdfEndpoint: Endpoint = {
  path: '/:id/pdf',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const inv = await readable<Invoice>(req, 'invoices', idOf(req))
    if (!inv) return errorResponse(req, 404, 'Not found')
    return binary(req, await generateInvoicePdf(req, inv.id), 'application/pdf', `${inv.number ?? `entwurf-${inv.id}`}.pdf`)
  },
}

/** POST /api/invoices/:id/send  { to? } — issue (assign number) and e-mail with PDF */
export const sendInvoiceEndpoint: Endpoint = {
  path: '/:id/send',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const inv = await readable<Invoice>(req, 'invoices', idOf(req))
    if (!inv) return errorResponse(req, 404, 'Not found')
    const b = await body(req)
    try {
      const sent = await sendInvoice(req, inv.id, { to: typeof b.to === 'string' && b.to.includes('@') ? b.to : undefined })
      return json(req, { ok: true, number: sent.number, status: sent.status })
    } catch (err) {
      return fail(req, err)
    }
  },
}

/** POST /api/invoices/:id/cancel — cancellation invoice (Storno) */
export const cancelInvoiceEndpoint: Endpoint = {
  path: '/:id/cancel',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const inv = await readable<Invoice>(req, 'invoices', idOf(req))
    if (!inv) return errorResponse(req, 404, 'Not found')
    try {
      const r = await cancelInvoice(req, inv.id)
      return json(req, { ok: true, cancellation: r.cancellation ? { id: r.cancellation.id, number: r.cancellation.number } : null })
    } catch (err) {
      return fail(req, err)
    }
  },
}
