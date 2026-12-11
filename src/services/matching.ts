import type { PayloadRequest } from 'payload'
import type { Contact, Listing, SearchProfile } from '../payload-types'
import { resolveLocale } from '../i18n/config'
import { formatMoney, t } from '../i18n/messages'
import { relId } from '../lib/http'
import { logActivity } from './activity'
import { queueEmail, renderEmail } from './email'
import { listingUrl } from './listingUrl'

type MatchListing = Pick<Listing, 'marketingType' | 'propertyType' | 'address' | 'prices' | 'areas' | 'features'>
type MatchProfile = Pick<
  SearchProfile,
  | 'marketingType'
  | 'propertyTypes'
  | 'cities'
  | 'postalCodes'
  | 'priceMin'
  | 'priceMax'
  | 'roomsMin'
  | 'livingAreaMin'
  | 'plotAreaMin'
  | 'requiredFeatures'
>

export function listingPrice(l: Pick<Listing, 'marketingType' | 'prices'>): number | null {
  if (l.marketingType === 'rent') return l.prices?.totalRent ?? l.prices?.coldRent ?? null
  return l.prices?.purchasePrice ?? null
}

const norm = (s: string) => s.trim().toLowerCase()

/** Pure matching logic — returns true if the listing satisfies every criterion that is set on the profile. */
export function matchesProfile(listing: MatchListing, profile: MatchProfile): boolean {
  if (profile.marketingType && profile.marketingType !== listing.marketingType) return false
  if (profile.propertyTypes?.length && !profile.propertyTypes.includes(listing.propertyType as any)) return false

  const city = listing.address?.city ? norm(listing.address.city) : ''
  const plz = listing.address?.postalCode?.trim() ?? ''
  const cities = (profile.cities ?? []).map(norm).filter(Boolean)
  const plzs = (profile.postalCodes ?? []).map((p) => p.trim()).filter(Boolean)
  if (cities.length || plzs.length) {
    const cityOk = cities.some((c) => city === c || city.startsWith(c))
    const plzOk = plzs.some((p) => plz.startsWith(p))
    if (!cityOk && !plzOk) return false
  }

  const price = listingPrice(listing)
  if (profile.priceMax != null && (price == null || price > profile.priceMax)) return false
  if (profile.priceMin != null && price != null && price < profile.priceMin) return false
  if (profile.roomsMin != null && (listing.areas?.rooms ?? 0) < profile.roomsMin) return false
  if (profile.livingAreaMin != null && (listing.areas?.livingArea ?? 0) < profile.livingAreaMin) return false
  if (profile.plotAreaMin != null && (listing.areas?.plotArea ?? 0) < profile.plotAreaMin) return false
  if (profile.requiredFeatures?.length) {
    const have = new Set(listing.features ?? [])
    if (!profile.requiredFeatures.every((f) => have.has(f))) return false
  }
  return true
}

/**
 * Match one listing against all active search profiles.
 * For each new match: remember it, create a task for the agent, log activity and
 * (with marketing opt-in) e-mail the prospect in their language.
 */
export async function runMatchingForListing(req: PayloadRequest, listingId: number | string) {
  const { payload } = req
  const listing = (await payload.findByID({ collection: 'listings', id: listingId, depth: 0, overrideAccess: true, req })) as Listing
  if (!listing || !['active'].includes(listing.status)) return { matched: 0 }

  let matched = 0
  let page = 1
  for (;;) {
    const res = await payload.find({
      collection: 'search-profiles',
      where: { and: [{ active: { equals: true } }, { marketingType: { equals: listing.marketingType } }] },
      limit: 200,
      page,
      depth: 0,
      overrideAccess: true,
      req,
    })
    for (const profile of res.docs as SearchProfile[]) {
      const already = (profile.matchedListings ?? []).map(relId)
      if (already.includes(listing.id)) continue
      if (!matchesProfile(listing, profile)) continue
      matched++
      await payload.update({
        collection: 'search-profiles',
        id: profile.id,
        data: { matchedListings: [...already, listing.id] as number[], lastMatchedAt: new Date().toISOString() },
        overrideAccess: true,
        req,
      })
      const contactId = relId(profile.contact)!
      const contact = (await payload.findByID({ collection: 'contacts', id: contactId, depth: 0, overrideAccess: true, req })) as Contact
      await logActivity(req, {
        type: 'match',
        summary: `Suchauftrag-Treffer / Search match: ${listing.referenceNumber} ↔ ${profile.name ?? contact?.displayName}`,
        contact: contactId,
        listing: listing.id,
      })
      await payload.create({
        collection: 'tasks',
        data: {
          title: `Treffer anbieten / Offer match: ${listing.referenceNumber} → ${contact?.displayName ?? ''}`,
          priority: 'normal',
          contact: contactId as number,
          listing: listing.id,
          assignedTo: (relId(profile.assignedTo) ?? relId(contact?.assignedTo) ?? relId(listing.agent)) as number,
          dueDate: new Date(Date.now() + 24 * 3600_000).toISOString(),
        },
        overrideAccess: true,
        req,
      })
      if (profile.notifyContact) await sendMatchEmail(req, contact, [listing.id])
    }
    if (!res.hasNextPage) break
    page++
  }
  return { matched }
}

/** E-mail a prospect one or more matching listings (only with marketing opt-in). */
async function sendMatchEmail(req: PayloadRequest, contact: Contact | null, listingIds: (number | string)[]) {
  if (!contact?.email || !contact.gdpr?.marketingOptIn || contact.gdpr?.erasedAt || !listingIds.length) return
  const { payload } = req
  const locale = resolveLocale(contact.preferredLanguage)
  const paragraphs = [t(locale, 'mail.match.body')]
  let firstUrl = ''
  for (const id of listingIds.slice(0, 5)) {
    const l = (await payload.findByID({ collection: 'listings', id, depth: 0, locale, overrideAccess: true, req })) as Listing
    const price = listingPrice(l)
    const url = await listingUrl(payload, l, locale)
    firstUrl ||= url
    paragraphs.push(
      `${l.title}\n${l.address?.postalCode ?? ''} ${l.address?.city ?? ''}${price ? ` · ${formatMoney(price, locale)}` : ''}${l.areas?.rooms ? ` · ${l.areas.rooms} ${t(locale, 'common.rooms')}` : ''}\n${url}`,
    )
  }
  const { html, text } = await renderEmail(payload, locale, {
    name: [contact.firstName, contact.lastName].filter(Boolean).join(' ') || null,
    paragraphs,
    button: listingIds.length === 1 ? { label: t(locale, 'mail.details'), url: firstUrl } : undefined,
    footerNote: t(locale, 'mail.match.unsubscribe'),
  })
  await queueEmail(req, { to: contact.email, subject: t(locale, 'mail.match.subject'), html, text })
}

/** A new/changed search profile: match it against all currently active listings. */
export async function runMatchingForProfile(req: PayloadRequest, profileId: number | string) {
  const { payload } = req
  const profile = (await payload.findByID({ collection: 'search-profiles', id: profileId, depth: 0, overrideAccess: true, req })) as SearchProfile
  if (!profile?.active) return { matched: 0 }
  const listings = await payload.find({
    collection: 'listings',
    where: { and: [{ status: { equals: 'active' } }, { marketingType: { equals: profile.marketingType } }] },
    depth: 0,
    limit: 500,
    overrideAccess: true,
    req,
  })
  const already = (profile.matchedListings ?? []).map(relId)
  const hits = (listings.docs as Listing[]).filter((l) => !already.includes(l.id) && matchesProfile(l, profile))
  if (!hits.length) return { matched: 0 }
  await payload.update({
    collection: 'search-profiles',
    id: profile.id,
    data: { matchedListings: [...already, ...hits.map((h) => h.id)] as number[], lastMatchedAt: new Date().toISOString() },
    overrideAccess: true,
    req,
  })
  const contactId = relId(profile.contact)!
  const contact = (await payload.findByID({ collection: 'contacts', id: contactId, depth: 0, overrideAccess: true, req })) as Contact
  await logActivity(req, {
    type: 'match',
    summary: `${hits.length} passende Objekte / matching listings: ${hits.map((h) => h.referenceNumber).join(', ')}`,
    contact: contactId,
  })
  await payload.create({
    collection: 'tasks',
    data: {
      title: `Suchauftrag: ${hits.length} Treffer für ${contact?.displayName ?? ''} prüfen / review matches`,
      description: hits.map((h) => `${h.referenceNumber} – ${h.title}`).join('\n'),
      contact: contactId as number,
      assignedTo: (relId(profile.assignedTo) ?? relId(contact?.assignedTo) ?? relId(hits[0].agent)) as number,
      dueDate: new Date(Date.now() + 24 * 3600_000).toISOString(),
    },
    overrideAccess: true,
    req,
  })
  if (profile.notifyContact) await sendMatchEmail(req, contact, hits.map((h) => h.id))
  return { matched: hits.length }
}
