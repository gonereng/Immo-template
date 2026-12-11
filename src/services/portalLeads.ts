/** Create a lead from a portal enquiry (webhook or parsed e-mail). Shared by both paths. */
import type { PayloadRequest } from 'payload'
import { resolveLocale } from '../i18n/config'
import { relId } from '../lib/http'
import type { Contact, Lead, Listing, PortalPublication } from '../payload-types'

export type PortalEnquiry = {
  source: Lead['source']
  portalName: string
  email?: string | null
  phone?: string | null
  salutation?: 'mr' | 'ms' | null
  firstName?: string | null
  lastName?: string | null
  street?: string | null
  postalCode?: string | null
  city?: string | null
  message?: string | null
  locale?: string | null
  /** our reference number(s) found in the enquiry */
  listingRefs?: string[]
  /** the portal's own listing id(s) (Scout-ID, Online-ID …) */
  portalListingIds?: string[]
  /** listing title as shown on the portal (last resort for matching) */
  listingTitle?: string | null
  /** id of the enquiry at the portal / e-mail Message-ID, for de-duplication */
  externalId?: string | null
}

/** Find the listing an enquiry is about: our reference number, the portal's listing id, then the title. */
export async function resolveEnquiryListing(req: PayloadRequest, e: Pick<PortalEnquiry, 'listingRefs' | 'portalListingIds' | 'listingTitle'>): Promise<Listing | null> {
  const find = async (where: any) =>
    ((await req.payload.find({ collection: 'listings', where, limit: 1, depth: 0, overrideAccess: true, req })).docs[0] as Listing | undefined) ?? null
  for (const ref of e.listingRefs ?? []) {
    const l = await find({ referenceNumber: { equals: ref.trim() } })
    if (l) return l
  }
  for (const id of e.portalListingIds ?? []) {
    const pub = (await req.payload.find({ collection: 'portal-publications', where: { externalId: { equals: id.trim() } }, limit: 1, depth: 0, overrideAccess: true, req })).docs[0] as
      | PortalPublication
      | undefined
    if (pub) return (await req.payload.findByID({ collection: 'listings', id: relId(pub.listing)!, depth: 0, overrideAccess: true, req })) as Listing
  }
  if (e.listingTitle && e.listingTitle.length > 10) {
    for (const locale of ['de', 'en'] as const) {
      const l = await req.payload.find({ collection: 'listings', where: { title: { equals: e.listingTitle.trim() } }, locale, limit: 1, depth: 0, overrideAccess: true, req })
      if (l.docs[0]) return l.docs[0] as Listing
    }
  }
  return null
}

export async function createPortalLead(req: PayloadRequest, e: PortalEnquiry): Promise<{ lead: Lead | null; duplicate: boolean; listing: Listing | null }> {
  if (e.externalId) {
    const dup = await req.payload.find({ collection: 'leads', where: { externalId: { equals: e.externalId } }, limit: 1, depth: 0, overrideAccess: true, req })
    if (dup.docs[0]) return { lead: dup.docs[0] as Lead, duplicate: true, listing: null }
  }
  const listing = await resolveEnquiryListing(req, e)
  const email = e.email?.trim().toLowerCase() || undefined
  let contact = email
    ? ((await req.payload.find({ collection: 'contacts', where: { email: { equals: email } }, limit: 1, depth: 0, overrideAccess: true, req })).docs[0] as Contact | undefined)
    : undefined
  if (!contact && e.phone) {
    contact = (await req.payload.find({ collection: 'contacts', where: { or: [{ phone: { equals: e.phone } }, { mobile: { equals: e.phone } }] }, limit: 1, depth: 0, overrideAccess: true, req }))
      .docs[0] as Contact | undefined
  }
  const type = listing?.marketingType === 'rent' ? 'tenant' : 'buyer'
  if (!contact) {
    contact = (await req.payload.create({
      collection: 'contacts',
      data: {
        salutation: e.salutation ?? undefined,
        firstName: e.firstName ?? undefined,
        lastName: e.lastName ?? (email ? undefined : 'Portal-Anfrage'),
        email,
        phone: e.phone ?? undefined,
        address: e.street || e.city ? { street: e.street ?? undefined, postalCode: e.postalCode ?? undefined, city: e.city ?? undefined } : undefined,
        preferredLanguage: resolveLocale(e.locale),
        types: [type],
        gdpr: { consentGiven: true, consentSource: `portal:${e.portalName}`, consentDate: new Date().toISOString() },
      } as any,
      overrideAccess: true,
      req,
    })) as Contact
  } else if (!(contact.types ?? []).includes(type)) {
    await req.payload.update({ collection: 'contacts', id: contact.id, data: { types: [...(contact.types ?? []), type] }, overrideAccess: true, req })
  }
  const lead = (await req.payload.create({
    collection: 'leads',
    data: {
      contact: contact.id,
      listing: listing?.id,
      source: e.source || 'otherPortal',
      status: 'new',
      type: listing?.marketingType === 'rent' ? 'rent' : 'buy',
      message: e.message ?? undefined,
      externalId: e.externalId ?? undefined,
    },
    overrideAccess: true,
    // portals confirm the enquiry themselves; the agent is notified as usual
    context: { sendAcknowledgement: false },
    req,
  })) as Lead
  return { lead, duplicate: false, listing }
}
