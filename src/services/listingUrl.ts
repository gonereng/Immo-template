import type { Payload } from 'payload'
import type { Locale } from '../i18n/config'

type ListingLike = { id: number | string; slug?: string | null; referenceNumber?: string | null }

export async function listingUrl(payload: Payload, listing: ListingLike, locale: Locale): Promise<string> {
  const settings = await payload.findGlobal({ slug: 'agency-settings', depth: 0 })
  const pattern = settings?.listingUrlPattern || `${process.env.FRONTEND_URL || ''}/{locale}/immobilien/{slug}`
  return pattern
    .replace('{locale}', locale)
    .replace('{slug}', listing.slug ?? String(listing.id))
    .replace('{id}', String(listing.id))
    .replace('{ref}', listing.referenceNumber ?? '')
}
