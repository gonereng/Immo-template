import type { Listing, Media, User } from '../payload-types'
import type { Locale } from '../i18n/config'
import { FEATURES, PROPERTY_TYPES, SUBTYPES } from '../collections/listingOptions'
import { isMedia } from '../lib/media'

const abs = (url?: string | null) =>
  !url ? null : url.startsWith('http') ? url : `${process.env.PAYLOAD_PUBLIC_SERVER_URL || ''}${url}`

export const label = (options: { value: string; label: Record<string, string> }[], v: string | null | undefined, locale: Locale) =>
  v ? (options.find((o) => o.value === v)?.label[locale] ?? v) : null

export function publicImage(m: Media) {
  return {
    id: m.id,
    alt: m.alt ?? null,
    caption: m.caption ?? null,
    width: m.width ?? null,
    height: m.height ?? null,
    url: abs(m.url),
    thumbnail: abs(m.sizes?.thumbnail?.url),
    card: abs(m.sizes?.card?.url),
    large: abs(m.sizes?.large?.url) ?? abs(m.url),
    focalX: m.focalX ?? null,
    focalY: m.focalY ?? null,
  }
}

/** Compact, frontend-friendly listing (no internal fields). */
export function publicListingCard(l: Listing, locale: Locale) {
  const images = (l.images ?? []).filter(isMedia) as Media[]
  return {
    id: l.id,
    slug: l.slug,
    referenceNumber: l.referenceNumber,
    title: l.title,
    shortDescription: l.shortDescription ?? null,
    status: l.status,
    marketingType: l.marketingType,
    propertyType: l.propertyType,
    propertyTypeLabel: label(PROPERTY_TYPES, l.propertyType, locale),
    subtypeLabel: label(SUBTYPES, l.subtype, locale),
    city: l.address?.city,
    district: l.address?.district ?? null,
    postalCode: l.address?.postalCode,
    price: l.prices?.priceOnRequest
      ? null
      : l.marketingType === 'rent'
        ? (l.prices?.coldRent ?? null)
        : (l.prices?.purchasePrice ?? null),
    totalRent: l.marketingType === 'rent' ? (l.prices?.totalRent ?? null) : null,
    priceOnRequest: Boolean(l.prices?.priceOnRequest),
    currency: l.prices?.currency || 'EUR',
    livingArea: l.areas?.livingArea ?? null,
    plotArea: l.areas?.plotArea ?? null,
    rooms: l.areas?.rooms ?? null,
    featured: Boolean(l.featured),
    coverImage: images[0] ? publicImage(images[0]) : null,
    publishedAt: l.publishedAt ?? null,
  }
}

export function publicListingDetail(l: Listing, locale: Locale, agent?: User | null) {
  return {
    ...publicListingCard(l, locale),
    description: l.description ?? null,
    featuresDescription: l.featuresDescription ?? null,
    locationDescription: l.locationDescription ?? null,
    otherInformation: l.otherInformation ?? null,
    machineTranslated: l.translationStatus === 'machine',
    onlineBooking: Boolean(l.onlineBooking),
    acceptApplications: Boolean(l.acceptApplications),
    address: {
      street: l.address?.street ?? null,
      houseNumber: l.address?.houseNumber ?? null,
      postalCode: l.address?.postalCode,
      city: l.address?.city,
      district: l.address?.district ?? null,
      country: l.address?.country ?? 'DE',
      latitude: l.address?.latitude ?? null,
      longitude: l.address?.longitude ?? null,
      exact: Boolean(l.address?.showFullAddress),
    },
    prices: {
      purchasePrice: l.prices?.priceOnRequest ? null : (l.prices?.purchasePrice ?? null),
      coldRent: l.prices?.coldRent ?? null,
      additionalCosts: l.prices?.additionalCosts ?? null,
      heatingCosts: l.prices?.heatingCosts ?? null,
      totalRent: l.prices?.totalRent ?? null,
      deposit: l.prices?.deposit ?? null,
      housingAllowance: l.prices?.housingAllowance ?? null,
      parkingPrice: l.prices?.parkingPrice ?? null,
      buyerCommission: l.prices?.buyerCommission ?? null,
      commissionNote: l.prices?.commissionNote ?? null,
      priceOnRequest: Boolean(l.prices?.priceOnRequest),
      currency: l.prices?.currency || 'EUR',
    },
    areas: l.areas ?? {},
    details: l.details ?? {},
    features: (l.features ?? []).map((f) => ({ key: f, label: label(FEATURES, f, locale) })),
    energy: l.energy ?? null,
    images: ((l.images ?? []).filter(isMedia) as Media[]).map(publicImage),
    floorPlans: ((l.floorPlans ?? []).filter(isMedia) as Media[]).map(publicImage),
    virtualTourUrl: l.virtualTourUrl ?? null,
    videoUrl: l.videoUrl ?? null,
    seo: { title: l.metaTitle || l.title, description: l.metaDescription || l.shortDescription || null },
    agent: agent ? publicAgent(agent) : null,
  }
}

export function publicAgent(u: User) {
  return {
    id: u.id,
    name: [u.firstName, u.lastName].filter(Boolean).join(' '),
    position: u.position ?? null,
    email: u.email,
    phone: u.phone ?? null,
    mobile: u.mobile ?? null,
    photo: isMedia(u.photo) ? publicImage(u.photo as Media) : null,
  }
}

/** Sold / let listing shown as a reference: no address, no slug, price only if released. */
export function publicReference(l: Listing, locale: Locale) {
  const images = (l.images ?? []).filter(isMedia) as Media[]
  const days = l.publishedAt && l.closedAt ? Math.max(0, Math.round((new Date(l.closedAt).getTime() - new Date(l.publishedAt).getTime()) / 86_400_000)) : null
  return {
    id: l.id,
    title: l.title,
    shortDescription: l.shortDescription ?? null,
    status: l.status,
    marketingType: l.marketingType,
    propertyType: l.propertyType,
    propertyTypeLabel: label(PROPERTY_TYPES, l.propertyType, locale),
    city: l.address?.city ?? null,
    district: l.address?.district ?? null,
    livingArea: l.areas?.livingArea ?? null,
    plotArea: l.areas?.plotArea ?? null,
    rooms: l.areas?.rooms ?? null,
    price: l.referenceShowPrice && !l.prices?.priceOnRequest ? ((l.marketingType === 'rent' ? l.prices?.coldRent : l.prices?.purchasePrice) ?? null) : null,
    currency: l.prices?.currency || 'EUR',
    closedAt: l.closedAt ? l.closedAt.slice(0, 7) : null, // month only
    daysOnMarket: days,
    coverImage: images[0] ? publicImage(images[0]) : null,
    images: images.slice(0, 6).map(publicImage),
  }
}
