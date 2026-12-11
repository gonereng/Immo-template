import type { Endpoint } from 'payload'
import { isStaff } from '../access/roles'
import { DOCUMENT_TYPES } from '../collections/Documents'
import { resolveLocale } from '../i18n/config'
import { errorResponse, json } from '../lib/http'
import type { Listing } from '../payload-types'
import { listingChecklist } from '../services/documentChecklist'

/** GET /api/listings/:id/checklist?locale=de — required / recommended documents and what is there */
export const listingChecklistEndpoint: Endpoint = {
  path: '/:id/checklist',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const locale = resolveLocale(String(req.searchParams?.get('locale') ?? req.locale ?? ''))
    const listing = (await req.payload.findByID({ collection: 'listings', id: String(req.routeParams?.id), depth: 0, req })) as Listing
    const c = await listingChecklist(req, listing)
    return json(req, {
      ...c,
      items: c.items.map((i) => ({ ...i, label: DOCUMENT_TYPES.find((o) => o.value === i.type)?.label[locale] ?? i.type })),
    })
  },
}
