import type { Endpoint } from 'payload'
import { isStaff } from '../access/roles'
import { errorResponse, json, relId } from '../lib/http'
import type { Contact, Deal, Listing } from '../payload-types'
import { amlRequired, dealKycStatus, kycFromContact, listingMonthlyRent } from '../services/kyc'

/** GET /api/deals/:id/kyc — identification status of buyer and seller */
export const dealKycEndpoint: Endpoint = {
  path: '/:id/kyc',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const deal = (await req.payload.findByID({ collection: 'deals', id: String(req.routeParams?.id), depth: 0, req })) as Deal
    const listing = deal.listing ? ((await req.payload.findByID({ collection: 'listings', id: relId(deal.listing)!, depth: 0, overrideAccess: true, req })) as Listing) : null
    return json(req, {
      required: amlRequired(deal.marketingType === 'rent' ? 'rent' : 'sale', listingMonthlyRent(listing)),
      parties: await dealKycStatus(req, deal),
    })
  },
}

/** POST /api/deals/:id/kyc  { role: 'buyer'|'seller' } — new check prefilled from the contact */
export const createDealKycEndpoint: Endpoint = {
  path: '/:id/kyc',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = ((await req.json?.().catch(() => ({}))) ?? {}) as { role?: string }
    const role = b.role === 'seller' ? 'seller' : 'buyer'
    const deal = (await req.payload.findByID({ collection: 'deals', id: String(req.routeParams?.id), depth: 0, req })) as Deal
    const contactId = relId(deal[role])
    if (!contactId) return errorResponse(req, 400, `Deal has no ${role}`)
    const contact = (await req.payload.findByID({ collection: 'contacts', id: contactId, depth: 0, req })) as Contact
    const check = await req.payload.create({
      collection: 'kyc-checks',
      data: { ...kycFromContact(contact), deal: deal.id, role } as never,
      req,
    })
    return json(req, { ok: true, id: check.id }, 201)
  },
}
