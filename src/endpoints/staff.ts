import { addDataAndFileToRequest, type Endpoint, type PayloadRequest } from 'payload'
import { hasRole, isAdminUser, isStaff } from '../access/roles'
import { resolveLocale } from '../i18n/config'
import { binary, errorResponse, json, relId } from '../lib/http'
import type { Contact, Lead, Listing, Portal, Viewing } from '../payload-types'
import { logActivity } from '../services/activity'
import { generateExpose } from '../services/expose'
import { eraseContact, exportContactData } from '../services/gdpr'
import { buildIcs } from '../services/ics'
import { AiError } from '../services/ai'
import { translateListing } from '../services/translate'
import { buildOwnerReport, renderOwnerReport, sendOwnerReport } from '../services/ownerReport'

const requireStaff = (req: PayloadRequest) => (isStaff(req.user) ? null : errorResponse(req, 401, 'Unauthorized'))
const idParam = (req: PayloadRequest) => String(req.routeParams?.id ?? '')

/** GET /api/listings/:id/expose?locale=en — Exposé PDF */
export const exposeEndpoint: Endpoint = {
  path: '/:id/expose',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user) && process.env.PUBLIC_EXPOSE !== 'true') return errorResponse(req, 401, 'Unauthorized')
    const locale = resolveLocale(req.searchParams.get('locale'))
    try {
      const pdf = await generateExpose(req, idParam(req), locale)
      return binary(req, pdf, 'application/pdf', `expose-${idParam(req)}-${locale}.pdf`)
    } catch (err) {
      req.payload.logger.error({ err, msg: 'Exposé generation failed' })
      return errorResponse(req, 404, 'Listing not found or not accessible')
    }
  },
}

/** POST /api/listings/:id/sync — re-queue sync to all selected portals now */
export const syncNowEndpoint: Endpoint = {
  path: '/:id/sync',
  method: 'post',
  handler: async (req) => {
    const denied = requireStaff(req)
    if (denied) return denied
    const listing = (await req.payload.findByID({ collection: 'listings', id: idParam(req), depth: 0, req })) as Listing
    const live = ['active', 'reserved'].includes(listing.status)
    const portals = (listing.publishTo ?? []).map(relId).filter(Boolean) as number[]
    for (const portalId of portals) {
      await req.payload.jobs.queue({
        task: 'portalSync',
        input: { listingId: listing.id, portalId, action: live ? 'publish' : 'unpublish' },
        req,
      })
    }
    return json(req, { queued: portals.length, action: live ? 'publish' : 'unpublish' })
  },
}

/** GET /api/viewings/:id/ics — calendar file for agents */
export const viewingIcsEndpoint: Endpoint = {
  path: '/:id/ics',
  method: 'get',
  handler: async (req) => {
    const denied = requireStaff(req)
    if (denied) return denied
    const v = (await req.payload.findByID({ collection: 'viewings', id: idParam(req), depth: 1, req })) as Viewing
    const listing = v.listing as Listing
    const contact = v.contact as Contact
    const ics = buildIcs({
      uid: `viewing-${v.id}@immo-backend`,
      start: new Date(v.start),
      end: new Date(v.end ?? v.start),
      summary: `Besichtigung ${listing?.referenceNumber ?? ''}: ${contact?.displayName ?? ''}`,
      description: [contact?.phone, contact?.email, v.notes].filter(Boolean).join('\n'),
      location: v.meetingPoint || [listing?.address?.street, listing?.address?.houseNumber, listing?.address?.postalCode, listing?.address?.city].filter(Boolean).join(' '),
      status: v.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED',
    })
    return binary(req, ics, 'text/calendar; charset=utf-8', `viewing-${v.id}.ics`)
  },
}

/** GET /api/contacts/:id/gdpr-export — GDPR data export (admin) */
export const gdprExportEndpoint: Endpoint = {
  path: '/:id/gdpr-export',
  method: 'get',
  handler: async (req) => {
    if (!isAdminUser(req.user)) return errorResponse(req, 403, 'Admins only')
    const data = await exportContactData(req, idParam(req))
    await logActivity(req, { type: 'system', summary: 'DSGVO-Auskunft exportiert / GDPR export', contact: idParam(req) })
    return json(req, data, 200, { 'Content-Disposition': `attachment; filename="gdpr-contact-${idParam(req)}.json"` })
  },
}

/** POST /api/contacts/:id/gdpr-erase {force?: boolean} — anonymise (admin) */
export const gdprEraseEndpoint: Endpoint = {
  path: '/:id/gdpr-erase',
  method: 'post',
  handler: async (req) => {
    if (!isAdminUser(req.user)) return errorResponse(req, 403, 'Admins only')
    await addDataAndFileToRequest(req)
    const result = await eraseContact(req, idParam(req), { force: Boolean((req.data as any)?.force) })
    if (!result.ok) return errorResponse(req, 409, result.reason)
    await logActivity(req, { type: 'system', summary: 'Kontakt anonymisiert / Contact anonymised (GDPR)', contact: idParam(req) })
    return json(req, { ok: true })
  },
}

/** GET /api/dashboard/stats — KPIs for the admin dashboard (scoped to the agent for role=agent) */
export const dashboardEndpoint: Endpoint = {
  path: '/dashboard/stats',
  method: 'get',
  handler: async (req) => {
    const denied = requireStaff(req)
    if (denied) return denied
    return json(req, await dashboardStats(req))
  },
}

export async function dashboardStats(req: PayloadRequest) {
  const { payload } = req
  const now = new Date()
  const days30 = new Date(now.getTime() - 30 * 86400_000).toISOString()
  const mine = hasRole(req.user, 'agent') && req.user ? req.user.id : null
  const scope = (field: string) => (mine ? [{ [field]: { equals: mine } }] : [])
  const count = async (collection: any, and: any[]) =>
    (await payload.count({ collection, where: { and }, req, overrideAccess: false })).totalDocs

  const [activeListings, reserved, soldOrRented30, newLeads, openLeads, won30, lost30, upcomingViewings, openTasks, overdueTasks, syncErrors] =
    await Promise.all([
      count('listings', [{ status: { equals: 'active' } }, ...scope('agent')]),
      count('listings', [{ status: { equals: 'reserved' } }, ...scope('agent')]),
      count('listings', [{ status: { in: ['sold', 'rented'] } }, { updatedAt: { greater_than: days30 } }, ...scope('agent')]),
      count('leads', [{ status: { equals: 'new' } }, ...scope('assignedTo')]),
      count('leads', [{ status: { not_in: ['won', 'lost'] } }, ...scope('assignedTo')]),
      count('leads', [{ status: { equals: 'won' } }, { statusChangedAt: { greater_than: days30 } }, ...scope('assignedTo')]),
      count('leads', [{ status: { equals: 'lost' } }, { statusChangedAt: { greater_than: days30 } }, ...scope('assignedTo')]),
      count('viewings', [{ start: { greater_than: now.toISOString() } }, { status: { in: ['scheduled', 'confirmed'] } }, ...scope('agent')]),
      count('tasks', [{ status: { not_equals: 'done' } }, ...scope('assignedTo')]),
      count('tasks', [{ status: { not_equals: 'done' } }, { dueDate: { less_than: now.toISOString() } }, ...scope('assignedTo')]),
      count('portal-publications', [{ status: { equals: 'error' } }]),
    ])

  const leads30 = await payload.find({
    collection: 'leads',
    where: { and: [{ createdAt: { greater_than: days30 } }, ...scope('assignedTo')] },
    select: { source: true },
    pagination: false,
    depth: 0,
    req,
    overrideAccess: false,
  })
  const bySource: Record<string, number> = {}
  for (const l of leads30.docs) bySource[(l as any).source ?? 'other'] = (bySource[(l as any).source ?? 'other'] ?? 0) + 1

  return {
    scope: mine ? 'mine' : 'agency',
    listings: { active: activeListings, reserved, closedLast30Days: soldOrRented30 },
    leads: {
      new: newLeads,
      open: openLeads,
      last30Days: leads30.docs.length,
      bySourceLast30Days: bySource,
      wonLast30Days: won30,
      lostLast30Days: lost30,
      conversionRateLast30Days: won30 + lost30 ? Math.round((won30 / (won30 + lost30)) * 100) : null,
    },
    viewings: { upcoming: upcomingViewings },
    tasks: { open: openTasks, overdue: overdueTasks },
    portals: { syncErrors },
  }
}

/**
 * POST /api/webhooks/portal-leads/:id?token=…
 * Inbound enquiries from portals (e.g. parsed from ImmoScout24/Immowelt notification e-mails by n8n/Zapier,
 * or a portal lead API). Body: { firstName, lastName, email, phone, message, listingRef, externalId }
 */
export const portalLeadWebhook: Endpoint = {
  path: '/webhooks/portal-leads/:id',
  method: 'post',
  handler: async (req) => {
    const portal = (await req.payload
      .findByID({ collection: 'portals', id: idParam(req), depth: 0, overrideAccess: true, req })
      .catch(() => null)) as Portal | null
    const token = req.searchParams.get('token') || req.headers.get('x-webhook-token')
    if (!portal || !portal.inboundToken || token !== portal.inboundToken) return errorResponse(req, 401, 'Invalid token')
    await addDataAndFileToRequest(req)
    const b = (req.data ?? {}) as Record<string, string | undefined>
    if (!b.email && !b.phone) return errorResponse(req, 400, 'email or phone required')

    if (b.externalId) {
      const dup = await req.payload.count({ collection: 'leads', where: { externalId: { equals: b.externalId } }, overrideAccess: true, req })
      if (dup.totalDocs) return json(req, { ok: true, duplicate: true })
    }
    const listing = b.listingRef
      ? ((await req.payload.find({ collection: 'listings', where: { referenceNumber: { equals: b.listingRef } }, limit: 1, depth: 0, overrideAccess: true, req })).docs[0] as Listing | undefined)
      : undefined
    const email = b.email?.toLowerCase()
    let contact = email
      ? ((await req.payload.find({ collection: 'contacts', where: { email: { equals: email } }, limit: 1, depth: 0, overrideAccess: true, req })).docs[0] as Contact | undefined)
      : undefined
    if (!contact) {
      contact = (await req.payload.create({
        collection: 'contacts',
        data: {
          firstName: b.firstName,
          lastName: b.lastName,
          email,
          phone: b.phone,
          preferredLanguage: resolveLocale(b.locale),
          types: [listing?.marketingType === 'rent' ? 'tenant' : 'buyer'],
          gdpr: { consentGiven: true, consentSource: `portal:${portal.name}`, consentDate: new Date().toISOString() },
        },
        overrideAccess: true,
        req,
      })) as Contact
    }
    const lead = await req.payload.create({
      collection: 'leads',
      data: {
        contact: contact.id,
        listing: listing?.id,
        source: (portal.leadSource as Lead['source']) || 'otherPortal',
        status: 'new',
        type: listing?.marketingType === 'rent' ? 'rent' : 'buy',
        message: b.message,
        externalId: b.externalId,
      },
      overrideAccess: true,
      context: { sendAcknowledgement: false },
      req,
    })
    return json(req, { ok: true, id: lead.id }, 201)
  },
}

export const rootStaffEndpoints: Endpoint[] = [dashboardEndpoint, portalLeadWebhook]

/** POST /api/listings/:id/translate  { from?: 'de', to?: ['en'], overwrite?: false } — machine translation */
export const translateListingEndpoint: Endpoint = {
  path: '/:id/translate',
  method: 'post',
  handler: async (req) => {
    const denied = requireStaff(req)
    if (denied) return denied
    await addDataAndFileToRequest(req)
    const body = (req.data ?? {}) as { from?: string; to?: string[] | string; overwrite?: boolean }
    const from = resolveLocale(body.from)
    const to = (Array.isArray(body.to) ? body.to : body.to ? [body.to] : []).map((l) => resolveLocale(l))
    try {
      const result = await translateListing(req, idParam(req), { from, to, overwrite: Boolean(body.overwrite) })
      await logActivity(req, {
        type: 'system',
        summary: `Übersetzung ${from.toUpperCase()} → ${result.map((r) => r.locale.toUpperCase()).join(', ')} (${result[0]?.provider ?? '-'})`,
        listing: idParam(req),
      })
      return json(req, { from, result })
    } catch (err) {
      if (err instanceof AiError) return errorResponse(req, err.status, err.message)
      req.payload.logger.error({ err, msg: 'Translation failed' })
      return errorResponse(req, 500, 'Translation failed')
    }
  },
}

const dateParam = (v: unknown) => {
  if (!v) return undefined
  const d = new Date(String(v))
  return Number.isNaN(d.getTime()) ? undefined : d
}

/** GET /api/listings/:id/owner-report?from=2026-12-01&to=2026-12-08&locale=de&format=html|json — preview */
export const ownerReportEndpoint: Endpoint = {
  path: '/:id/owner-report',
  method: 'get',
  handler: async (req) => {
    const denied = requireStaff(req)
    if (denied) return denied
    const q = req.searchParams
    const locale = resolveLocale(q.get('locale'))
    const data = await buildOwnerReport(req, idParam(req), { from: dateParam(q.get('from')), to: dateParam(q.get('to')), locale })
    if (q.get('format') === 'json') return json(req, data)
    const mail = await renderOwnerReport(req, data, locale)
    return binary(req, mail.html, 'text/html; charset=utf-8')
  },
}

/** POST /api/listings/:id/owner-report/send  { from?, to? } — e-mail the report to the owner now */
export const sendOwnerReportEndpoint: Endpoint = {
  path: '/:id/owner-report/send',
  method: 'post',
  handler: async (req) => {
    const denied = requireStaff(req)
    if (denied) return denied
    await addDataAndFileToRequest(req)
    const body = (req.data ?? {}) as { from?: string; to?: string }
    const res = await sendOwnerReport(req, idParam(req), { from: dateParam(body.from), to: dateParam(body.to) })
    if (!res.sent) return errorResponse(req, 400, res.reason)
    return json(req, { sent: true, to: res.to })
  },
}
