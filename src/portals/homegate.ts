import type { AgencySetting, Listing, Media, Portal } from '../payload-types'
import { isMedia, readMediaFile } from '../lib/media'
import { listingUrl } from '../services/listingUrl'
import { writeTestExport } from './exportDir'
import { portalListings } from './feeds'
import { ftpUpload } from './ftp'
import type { PortalAdapter, SyncContext } from './types'

/**
 * Homegate (CH) and other portals of the Swiss IDX 3.01 standard: one text file `unload.txt`
 * with ALL listings (a full export every time: missing listings are removed by the portal),
 * fields separated by "#", one record per line, plus the pictures, uploaded by FTP.
 *
 * ⚠️ The field order below follows the public IDX 3.01 description as far as it is known here.
 * Check it against the IDX 3.01 specification you get from Homegate before switching test mode
 * off; the test export in var/portal-exports/<portal>/ shows each record field by field.
 */

export const IDX_FIELDS = [
  'VERSION',
  'SENDER_ID',
  'OBJECT_CATEGORY',
  'OBJECT_TYPE',
  'OFFER_TYPE',
  'REF_PROPERTY',
  'REF_HOUSE',
  'REF_OBJECT',
  'OBJECT_STREET',
  'OBJECT_ZIP',
  'OBJECT_CITY',
  'OBJECT_STATE',
  'OBJECT_COUNTRY',
  'REGION',
  'OBJECT_SITUATION',
  'AVAILABLE_FROM',
  'OBJECT_TITLE',
  'OBJECT_DESCRIPTION',
  'SELLING_PRICE',
  'RENT_NET',
  'RENT_EXTRA',
  'PRICE_UNIT',
  'CURRENCY',
  'GROSS_PREMIUM',
  'FLOOR',
  'NUMBER_OF_ROOMS',
  'NUMBER_OF_APARTMENTS',
  'SURFACE_LIVING',
  'SURFACE_PROPERTY',
  'SURFACE_USABLE',
  'VOLUME',
  'YEAR_BUILT',
  'PROP_VIEW',
  'PROP_FIREPLACE',
  'PROP_CABLETV',
  'PROP_ELEVATOR',
  'PROP_CHILD_FRIENDLY',
  'PROP_PARKING',
  'PROP_GARAGE',
  'PROP_BALCONY',
  'PROP_ROOF_FLOOR',
  'DISTANCE_PUBLIC_TRANSPORT',
  'DISTANCE_SHOP',
  'DISTANCE_KINDERGARTEN',
  'DISTANCE_SCHOOL1',
  'DISTANCE_SCHOOL2',
  ...[1, 2, 3, 4, 5].map((i) => `PICTURE_${i}_FILENAME`),
  ...[1, 2, 3, 4, 5].map((i) => `PICTURE_${i}_TITLE`),
  ...[1, 2, 3, 4, 5].map((i) => `PICTURE_${i}_DESCRIPTION`),
  'MOVIE_FILENAME',
  'MOVIE_TITLE',
  'MOVIE_DESCRIPTION',
  'DOC_FILENAME',
  'DOC_TITLE',
  'DOC_DESCRIPTION',
  'URL',
  'AGENCY_ID',
  'AGENCY_NAME',
  'AGENCY_NAME_2',
  'AGENCY_REFERENCE',
  'AGENCY_STREET',
  'AGENCY_ZIP',
  'AGENCY_CITY',
  'AGENCY_COUNTRY',
  'AGENCY_PHONE',
  'AGENCY_MOBILE',
  'AGENCY_FAX',
  'AGENCY_EMAIL',
  'AGENCY_LOGO',
  'VISIT_NAME',
  'VISIT_PHONE',
  'VISIT_EMAIL',
  'VISIT_REMARK',
  'PUBLISH_UNTIL',
  'DESTINATION',
  ...[6, 7, 8, 9, 10, 11, 12, 13].map((i) => `PICTURE_${i}_FILENAME`),
  ...[6, 7, 8, 9, 10, 11, 12, 13].map((i) => `PICTURE_${i}_TITLE`),
  ...[6, 7, 8, 9, 10, 11, 12, 13].map((i) => `PICTURE_${i}_DESCRIPTION`),
  'PICTURE_1_URL',
  'PICTURE_2_URL',
  'PICTURE_3_URL',
  'PICTURE_4_URL',
  'PICTURE_5_URL',
  'DISTANCE_MOTORWAY',
  'CEILING_HEIGHT',
  'HALL_HEIGHT',
  'MAXIMAL_FLOOR_LOADING',
  'CARRYING_CAPACITY_CRANE',
  'CARRYING_CAPACITY_ELEVATOR',
  'ISDN',
  'WHEELCHAIR_ACCESSIBLE',
  'ANIMAL_ALLOWED',
  'RAMP',
  'LIFTING_PLATFORM',
  'RAILWAY_TERMINAL',
  'RESTROOMS',
  'WATER_SUPPLY',
  'SEWAGE_SUPPLY',
  'POWER_SUPPLY',
  'GAS_SUPPLY',
  'MUNICIPAL_INFO',
  'OWN_OBJECT_URL',
  'BILLING_ANREDE',
  'BILLING_FIRST_NAME',
  'BILLING_NAME',
  'BILLING_COMPANY',
  'BILLING_STREET',
  'BILLING_POST_BOX',
  'BILLING_POSTAL_CODE',
  'BILLING_CITY',
  'BILLING_COUNTRY',
  'BILLING_PHONE_1',
  'BILLING_PHONE_2',
  'BILLING_MOBILE',
  'BILLING_LANGUAGE',
  'PUBLISHING_ID',
  'DELIVERY_ID',
  'AGENCY_ID_2',
  'OBJECT_TYPE_2',
  'PROP_CORNER_HOUSE',
  'PROP_MIDDLE_HOUSE',
  'PROP_BUILDING_LAND_CONNECTED',
  'PROP_GARDENHOUSE',
  'PROP_RAISED_GROUND_FLOOR',
  'PROP_NEW_BUILDING',
  'PROP_OLD_BUILDING',
  'PROP_DOUBLE_GARAGE',
  'PROP_UNDERGROUND_SLOTS',
  'PROP_ATTICA',
  'PROP_RESTRICTED_CONSTRUCTION',
  'PROP_SWIMMINGPOOL',
  'PROP_MINERGIE_GENERAL',
  'PROP_MINERGIE_CERTIFIED',
  'PROP_LAST_RENOVATION',
  'LANGUAGE',
] as const

export type IdxField = (typeof IDX_FIELDS)[number]

const CATEGORY: Record<string, string> = {
  apartment: 'APPT',
  house: 'HOUSE',
  land: 'PROP',
  office: 'INDUS',
  retail: 'INDUS',
  industrial: 'INDUS',
  hospitality: 'GASTRO',
  parking: 'PARK',
  investment: 'HOUSE',
  other: 'INDUS',
}

/** IDX OBJECT_TYPE codes (per category). Verify against the spec's code list. */
const TYPE: Record<string, string> = {
  apartment: '1',
  apartment_attic: '2',
  apartment_maisonette: '3',
  apartment_loft: '4',
  apartment_penthouse: '6',
  apartment_ground: '1',
  apartment_floor: '1',
  house: '1',
  house_detached: '1',
  house_semi: '3',
  house_terraced: '5',
  house_villa: '7',
  house_bungalow: '2',
  house_farm: '8',
  house_multi: '9',
  land: '1',
  parking: '1',
}

/** Text for one IDX field: no "#", no line breaks (HTML <br> allowed in descriptions). */
export function idxText(v: unknown, html = false): string {
  if (v === null || v === undefined) return ''
  let s = String(v)
  s = html ? s.replace(/\r?\n/g, '<br>') : s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\s*\r?\n\s*/g, ' ')
  return s.replace(/#/g, ' ').trim()
}

const flag = (b: boolean) => (b ? 'Y' : '')
const dateCh = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '')

export type IdxRecordInput = {
  listing: Listing
  agency: Pick<AgencySetting, 'name' | 'email' | 'phone'> & { street?: string | null; postalCode?: string | null; city?: string | null }
  senderId: string
  agencyId: string
  pictures: { filename: string; title?: string | null }[]
  url?: string
}

export function idxRecord(input: IdxRecordInput): Record<IdxField, string> {
  const { listing: l, agency } = input
  const f = new Set(l.features ?? [])
  const isRent = l.marketingType === 'rent'
  const a = l.address ?? {}
  const agent = l.agent && typeof l.agent === 'object' ? l.agent : null
  const r = Object.fromEntries(IDX_FIELDS.map((k) => [k, ''])) as Record<IdxField, string>
  const set = (k: IdxField, v: unknown, html = false) => (r[k] = idxText(v, html))
  set('VERSION', 'IDX3.01')
  set('SENDER_ID', input.senderId)
  set('OBJECT_CATEGORY', CATEGORY[l.propertyType] ?? 'HOUSE')
  set('OBJECT_TYPE', (l.subtype && TYPE[l.subtype]) || TYPE[l.propertyType] || '1')
  set('OFFER_TYPE', isRent ? 'RENT' : 'SALE')
  set('REF_PROPERTY', l.referenceNumber)
  set('REF_HOUSE', '1')
  set('REF_OBJECT', l.id)
  if (a.showFullAddress) set('OBJECT_STREET', [a.street, a.houseNumber].filter(Boolean).join(' '))
  set('OBJECT_ZIP', a.postalCode)
  set('OBJECT_CITY', a.city)
  set('OBJECT_STATE', a.state)
  set('OBJECT_COUNTRY', (a.country || 'CH').length === 2 ? a.country || 'CH' : 'CH')
  set('REGION', a.district)
  set('OBJECT_SITUATION', l.locationDescription)
  set('AVAILABLE_FROM', dateCh(l.details?.availableFrom))
  set('OBJECT_TITLE', l.title)
  set('OBJECT_DESCRIPTION', [l.description, l.featuresDescription, l.otherInformation].filter(Boolean).join('\n\n'), true)
  if (!l.prices?.priceOnRequest) {
    if (isRent) {
      set('RENT_NET', l.prices?.coldRent)
      set('RENT_EXTRA', l.prices?.additionalCosts)
    } else set('SELLING_PRICE', l.prices?.purchasePrice)
  }
  set('PRICE_UNIT', isRent ? 'MONTHLY' : 'SELL')
  set('CURRENCY', l.prices?.currency || 'CHF')
  set('FLOOR', l.areas?.floor)
  set('NUMBER_OF_ROOMS', l.areas?.rooms)
  set('SURFACE_LIVING', l.areas?.livingArea)
  set('SURFACE_PROPERTY', l.areas?.plotArea)
  set('SURFACE_USABLE', l.areas?.usableArea)
  set('YEAR_BUILT', l.details?.yearBuilt)
  set('PROP_FIREPLACE', flag(f.has('fireplace')))
  set('PROP_ELEVATOR', flag(f.has('elevator')))
  set('PROP_PARKING', flag(f.has('parkingSpace')))
  set('PROP_GARAGE', flag(f.has('garage')))
  set('PROP_BALCONY', flag(f.has('balcony') || f.has('terrace')))
  set('PROP_UNDERGROUND_SLOTS', flag(f.has('undergroundParking')))
  set('WHEELCHAIR_ACCESSIBLE', flag(f.has('barrierFree')))
  set('ANIMAL_ALLOWED', flag(f.has('petsAllowed')))
  set('PROP_NEW_BUILDING', flag(l.details?.condition === 'new' || l.details?.condition === 'firstOccupancy'))
  set('PROP_LAST_RENOVATION', l.details?.lastModernized)
  input.pictures.slice(0, 13).forEach((p, i) => {
    set(`PICTURE_${i + 1}_FILENAME` as IdxField, p.filename)
    set(`PICTURE_${i + 1}_TITLE` as IdxField, p.title)
  })
  set('URL', input.url)
  set('AGENCY_ID', input.agencyId)
  set('AGENCY_NAME', agency.name)
  set('AGENCY_STREET', agency.street)
  set('AGENCY_ZIP', agency.postalCode)
  set('AGENCY_CITY', agency.city)
  set('AGENCY_PHONE', agency.phone)
  set('AGENCY_EMAIL', agency.email)
  if (agent) {
    set('VISIT_NAME', [agent.firstName, agent.lastName].filter(Boolean).join(' '))
    set('VISIT_PHONE', agent.phone || agent.mobile)
    set('VISIT_EMAIL', agent.email)
  }
  set('LANGUAGE', 'de')
  return r
}

/** One line per record; the record also ends with "#". */
export const idxLine = (r: Record<IdxField, string>) => `${IDX_FIELDS.map((k) => r[k]).join('#')}#`

/** IDX files are ISO-8859-1; characters outside it become "?". */
export function latin1(s: string): Buffer {
  return Buffer.from(
    s.normalize('NFC').replace(/[^\u0000-ÿ]/g, (c) => ({ '€': 'EUR', '–': '-', '—': '-', '„': '"', '“': '"', '”': '"', '‚': "'", '‘': "'", '’': "'", '…': '...' })[c] ?? '?'),
    'latin1',
  )
}

async function buildExport(ctx: SyncContext, change: { include?: number; exclude?: number }) {
  const { req, portal, agency } = ctx
  const listings = await portalListings(req, portal, change)
  const files: { path: string; data: Buffer }[] = []
  const lines: string[] = []
  for (const l of listings) {
    const pics: { filename: string; title?: string | null }[] = []
    for (const [i, m] of ((l.images ?? []).filter(isMedia).slice(0, 13) as Media[]).entries()) {
      const data = await readMediaFile(m, 'large')
      if (!data) continue
      const ext = (m.filename?.split('.').pop() || 'jpg').toLowerCase()
      const filename = `${l.referenceNumber}_${String(i + 1).padStart(2, '0')}.${ext}`.replace(/[^A-Za-z0-9._-]/g, '_')
      files.push({ path: `images/${filename}`, data })
      pics.push({ filename, title: m.caption || m.alt })
    }
    lines.push(
      idxLine(
        idxRecord({
          listing: l,
          agency: { name: agency.name, email: agency.email, phone: agency.phone, street: agency.street, postalCode: agency.postalCode, city: agency.city },
          senderId: portal.idxSenderId || agency.name?.slice(0, 20) || 'immo-backend',
          agencyId: portal.providerId || agency.openimmoProviderId || '',
          pictures: pics,
          url: await listingUrl(req.payload, l, 'de'),
        }),
      ),
    )
  }
  const unload = latin1(lines.join('\r\n') + (lines.length ? '\r\n' : ''))
  // data file last, so the portal never reads it before the pictures are there
  files.push({ path: 'data/unload.txt', data: unload })
  return { files, count: listings.length, unload }
}

async function run(ctx: SyncContext, change: { include?: number; exclude?: number }) {
  const exp = await buildExport(ctx, change)
  if (ctx.testMode) {
    const file = await writeTestExport(ctx.portal.name, 'unload.txt', exp.unload)
    return { externalId: ctx.listing.referenceNumber, details: { testMode: true, file, listings: exp.count } }
  }
  await ftpUpload(ctx.portal as Portal, exp.files, 'IDX')
  return { externalId: ctx.listing.referenceNumber, details: { uploaded: exp.files.length, listings: exp.count } }
}

export const homegateIdxAdapter: PortalAdapter = {
  publish: (ctx) => run(ctx, { include: ctx.listing.id }),
  unpublish: (ctx) => run(ctx, { exclude: ctx.listing.id }),
}
