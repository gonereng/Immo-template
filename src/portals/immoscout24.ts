import type { Listing, Media } from '../payload-types'
import { isMedia, readMediaFile } from '../lib/media'
import { writeTestExport } from './exportDir'
import { parseStatsJson } from '../services/portalStats'
import { oauth1Header } from './oauth1'
import type { PortalAdapter, SyncContext, SyncResult } from './types'

/**
 * ImmoScout24 Import/Export REST API (offer/v1.0).
 * Docs: https://api.immobilienscout24.de/api-docs/import-export/introduction/
 * The mapping covers the residential types; commercial objects should go through OpenImmo
 * (IS24 also accepts OpenImmo via its "Schnittstellen-Import").
 */

const BASE = {
  production: 'https://rest.immobilienscout24.de/restapi/api',
  sandbox: 'https://rest.sandbox-immobilienscout24.de/restapi/api',
}

const yesNo = (v: boolean | undefined | null) => (v ? 'YES' : 'NOT_APPLICABLE')
const clip = (s: string | null | undefined, max = 3999) => (s ? s.slice(0, max) : undefined)

const APARTMENT: Record<string, string> = {
  apartment_floor: 'APARTMENT',
  apartment_ground: 'GROUND_FLOOR',
  apartment_penthouse: 'PENTHOUSE',
  apartment_maisonette: 'MAISONETTE',
  apartment_loft: 'LOFT',
  apartment_attic: 'ROOF_STOREY',
  apartment_souterrain: 'HALF_BASEMENT',
}
const BUILDING: Record<string, string> = {
  house_detached: 'SINGLE_FAMILY_HOUSE',
  house_semi: 'SEMIDETACHED_HOUSE',
  house_terraced: 'MID_TERRACE_HOUSE',
  house_multi: 'MULTI_FAMILY_HOUSE',
  house_villa: 'VILLA',
  house_bungalow: 'BUNGALOW',
  house_farm: 'FARMHOUSE',
}
const CONDITION: Record<string, string> = {
  firstOccupancy: 'FIRST_TIME_USE',
  new: 'MINT_CONDITION',
  renovated: 'REFURBISHED',
  modernised: 'MODERNIZED',
  wellKept: 'WELL_KEPT',
  needsRenovation: 'NEED_OF_RENOVATION',
  byArrangement: 'NEGOTIABLE',
}
const HEATING: Record<string, string> = {
  central: 'CENTRAL_HEATING',
  floor: 'SELF_CONTAINED_CENTRAL_HEATING',
  stove: 'STOVE_HEATING',
}
const FIRING: Record<string, string> = {
  gas: 'GAS',
  oil: 'OIL',
  district: 'DISTRICT_HEATING',
  electricity: 'ELECTRICITY',
  heatPump: 'HEAT_PUMP',
  pellets: 'PELLET_HEATING',
  wood: 'WOOD',
  solar: 'SOLAR_HEATING',
  geothermal: 'GEOTHERMAL',
  coal: 'COAL',
  liquidGas: 'LIQUID_GAS',
}

export function is24Type(l: Pick<Listing, 'propertyType' | 'marketingType'>): string {
  const rent = l.marketingType === 'rent'
  switch (l.propertyType) {
    case 'apartment':
      return rent ? 'realestates.apartmentRent' : 'realestates.apartmentBuy'
    case 'house':
      return rent ? 'realestates.houseRent' : 'realestates.houseBuy'
    case 'land':
      return rent ? 'realestates.livingRentSite' : 'realestates.livingBuySite'
    default:
      throw new Error(
        `ImmoScout24: property type "${l.propertyType}" is not mapped for the REST API yet – publish it via an OpenImmo portal connection instead.`,
      )
  }
}

/** Map a listing to the IS24 JSON body: { "realestates.apartmentBuy": {...} } */
export function toIs24RealEstate(l: Listing): Record<string, Record<string, unknown>> {
  const type = is24Type(l)
  const f = new Set(l.features ?? [])
  const rent = l.marketingType === 'rent'
  const e = l.energy ?? {}

  const body: Record<string, unknown> = {
    externalId: l.referenceNumber,
    title: (l.title ?? '').slice(0, 100),
    address: {
      street: l.address?.street ?? undefined,
      houseNumber: l.address?.houseNumber ?? undefined,
      postcode: l.address?.postalCode,
      city: l.address?.city,
      wgs84Coordinate:
        l.address?.latitude != null && l.address?.longitude != null
          ? { latitude: l.address.latitude, longitude: l.address.longitude }
          : undefined,
    },
    showAddress: Boolean(l.address?.showFullAddress),
    descriptionNote: clip(l.description),
    furnishingNote: clip(l.featuresDescription),
    locationNote: clip(l.locationDescription),
    otherNote: clip(l.otherInformation),
    constructionYear: l.details?.yearBuilt ?? undefined,
    lastRefurbishment: l.details?.lastModernized ?? undefined,
    condition: l.details?.condition ? CONDITION[l.details.condition] : undefined,
    heatingType: l.details?.heatingType ? HEATING[l.details.heatingType] : undefined,
    firingTypes: e.primaryEnergySource && FIRING[e.primaryEnergySource] ? [{ firingType: [FIRING[e.primaryEnergySource]] }] : undefined,
    energyCertificate: e.certificateType
      ? {
          energyCertificateAvailability:
            e.certificateType === 'notRequired' ? 'NOT_REQUIRED' : e.certificateType === 'pending' ? 'AVAILABLE_UPON_VISIT' : 'AVAILABLE',
          energyCertificateCreationDate:
            e.issueDate && new Date(e.issueDate) < new Date('2014-05-01') ? 'BEFORE_01_MAY_2014' : 'FROM_01_MAY_2014',
          energyEfficiencyClass: e.energyClass ? e.energyClass.toUpperCase().replace('PLUS', '_PLUS') : undefined,
        }
      : undefined,
    buildingEnergyRatingType:
      e.certificateType === 'demand' ? 'ENERGY_REQUIRED' : e.certificateType === 'consumption' ? 'ENERGY_CONSUMPTION' : undefined,
    thermalCharacteristic: e.energyValue ?? undefined,
    energyConsumptionContainsWarmWater: e.certificateType === 'consumption' ? (e.includesHotWater ? 'YES' : 'NO') : undefined,
    courtage: rent
      ? undefined
      : { hasCourtage: l.prices?.buyerCommission ? 'YES' : 'NO', courtage: l.prices?.buyerCommission ?? undefined, courtageNote: clip(l.prices?.commissionNote, 1800) },
  }

  if (type.includes('apartment') || type.includes('house')) {
    Object.assign(body, {
      livingSpace: l.areas?.livingArea ?? undefined,
      numberOfRooms: l.areas?.rooms ?? undefined,
      numberOfBedRooms: l.areas?.bedrooms ?? undefined,
      numberOfBathRooms: l.areas?.bathrooms ?? undefined,
      guestToilet: yesNo(f.has('guestToilet')),
      cellar: yesNo(f.has('cellar')),
      handicappedAccessible: yesNo(f.has('barrierFree')),
      builtInKitchen: f.has('builtInKitchen'),
      freeFrom: l.details?.availableFrom ?? undefined,
      numberOfParkingSpaces: l.areas?.parkingSpaces ?? undefined,
    })
  }
  if (type.includes('apartment')) {
    Object.assign(body, {
      apartmentType: APARTMENT[l.subtype ?? ''] ?? 'APARTMENT',
      floor: l.areas?.floor ?? undefined,
      numberOfFloors: l.areas?.numberOfFloors ?? undefined,
      lift: f.has('elevator'),
      balcony: f.has('balcony') || f.has('terrace'),
      garden: f.has('garden'),
    })
  }
  if (type.includes('house')) {
    Object.assign(body, {
      buildingType: BUILDING[l.subtype ?? ''] ?? 'SINGLE_FAMILY_HOUSE',
      plotArea: l.areas?.plotArea ?? undefined,
      numberOfFloors: l.areas?.numberOfFloors ?? undefined,
    })
  }
  if (type.includes('Site')) {
    Object.assign(body, { plotArea: l.areas?.plotArea ?? undefined })
  }

  if (rent) {
    Object.assign(body, {
      baseRent: l.prices?.coldRent ?? undefined,
      totalRent: l.prices?.totalRent ?? undefined,
      serviceCharge: l.prices?.additionalCosts ?? undefined,
      heatingCosts: l.prices?.heatingCosts ?? undefined,
      heatingCostsInServiceCharge: l.prices?.heatingCosts ? 'NO' : 'YES',
      deposit: l.prices?.deposit != null ? String(l.prices.deposit) : undefined,
      petsAllowed: f.has('petsAllowed') ? 'YES' : 'NEGOTIABLE',
    })
    if (type.includes('Site')) body.price = { value: l.prices?.coldRent ?? 0, currency: 'EUR', marketingType: 'RENT', priceIntervalType: 'MONTH' }
  } else {
    body.price = {
      value: l.prices?.purchasePrice ?? 0,
      currency: l.prices?.currency || 'EUR',
      marketingType: 'PURCHASE',
      priceIntervalType: 'ONE_TIME',
    }
  }

  return { [type]: prune(body) as Record<string, unknown> }
}

function prune(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(prune)
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v)) {
      const p = prune(val)
      if (p !== undefined && p !== null && !(typeof p === 'object' && !Array.isArray(p) && Object.keys(p as object).length === 0)) o[k] = p
    }
    return o
  }
  return v
}

class Is24Client {
  constructor(private ctx: SyncContext) {}

  private get base() {
    return this.ctx.portal.is24Sandbox === false ? BASE.production : BASE.sandbox
  }

  async request(method: string, path: string, body?: unknown | FormData): Promise<any> {
    const p = this.ctx.portal
    if (!p.is24ConsumerKey || !p.is24ConsumerSecret || !p.is24AccessToken || !p.is24AccessTokenSecret) {
      throw new Error('ImmoScout24: OAuth credentials missing on portal configuration')
    }
    const url = `${this.base}${path}`
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: oauth1Header(method, url, {
        consumerKey: p.is24ConsumerKey,
        consumerSecret: p.is24ConsumerSecret,
        token: p.is24AccessToken,
        tokenSecret: p.is24AccessTokenSecret,
      }),
    }
    let payload: BodyInit | undefined
    if (body instanceof FormData) payload = body
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }
    const res = await fetch(url, { method, headers, body: payload })
    const text = await res.text()
    let json: any = undefined
    try {
      json = text ? JSON.parse(text) : undefined
    } catch {
      json = { raw: text }
    }
    if (!res.ok) {
      const msg = json?.['common.messages']?.map((m: any) => m?.message?.message).filter(Boolean).join('; ')
      throw new Error(`ImmoScout24 ${method} ${path} → ${res.status}: ${msg || text.slice(0, 500)}`)
    }
    return json
  }
}

function createdId(json: any): string | undefined {
  const msgs = json?.['common.messages'] ?? []
  for (const m of msgs) {
    const id = m?.message?.id ?? m?.message?.message?.match(/\[(\d+)\]/)?.[1]
    if (id) return String(id)
  }
  return undefined
}

async function uploadPictures(client: Is24Client, ctx: SyncContext, realEstateId: string) {
  const images = (ctx.listing.images ?? []).filter(isMedia).slice(0, 50) as Media[]
  let uploaded = 0
  for (const [i, media] of images.entries()) {
    const data = await readMediaFile(media, 'large')
    if (!data) continue
    const form = new FormData()
    form.append(
      'metadata',
      new Blob(
        [
          JSON.stringify({
            'common.attachment': {
              '@xsi.type': 'common:Picture',
              title: (media.caption || media.alt || ctx.listing.title || '').slice(0, 30),
              titlePicture: i === 0,
              floorplan: media.category === 'floorplan',
            },
          }),
        ],
        { type: 'application/json' },
      ),
      'metadata.json',
    )
    form.append('attachment', new Blob([new Uint8Array(data)], { type: media.mimeType || 'image/jpeg' }), media.filename || `image-${i}.jpg`)
    await client.request('POST', `/offer/v1.0/user/me/realestate/${realEstateId}/attachment`, form)
    uploaded++
  }
  return uploaded
}

export const immoScout24Adapter: PortalAdapter = {
  /**
   * Daily figures for one listing. The statistics API is a separate IS24 product and its path
   * depends on the contract, so it is configured on the portal (`is24StatsPath`).
   */
  async fetchStats(ctx, range) {
    const path = ctx.portal.is24StatsPath?.trim()
    const id = ctx.publication?.externalId
    if (!path || !id || ctx.testMode) return []
    const url = path.replace('{id}', encodeURIComponent(id)).replace('{from}', range.from).replace('{to}', range.to)
    const json = await new Is24Client(ctx).request('GET', url.startsWith('/') ? url : `/${url}`)
    return parseStatsJson(json, id)
  },
  async publish(ctx): Promise<SyncResult> {
    const body = toIs24RealEstate(ctx.listing)
    const channel = ctx.portal.is24PublishChannel ?? 10000
    if (ctx.testMode) {
      const file = await writeTestExport(ctx.portal.name, `${ctx.listing.referenceNumber}.json`, JSON.stringify(body, null, 2))
      return { externalId: ctx.publication?.externalId || `TEST-${ctx.listing.referenceNumber}`, details: { testMode: true, file } }
    }
    const client = new Is24Client(ctx)
    let id = ctx.publication?.externalId && !ctx.publication.externalId.startsWith('TEST-') ? ctx.publication.externalId : undefined
    let pictures = 0
    if (id) {
      await client.request('PUT', `/offer/v1.0/user/me/realestate/${id}`, body)
    } else {
      const created = await client.request('POST', '/offer/v1.0/user/me/realestate', body)
      id = createdId(created)
      if (!id) throw new Error(`ImmoScout24: could not read new real estate id from response ${JSON.stringify(created).slice(0, 300)}`)
      pictures = await uploadPictures(client, ctx, id)
    }
    try {
      await client.request('POST', '/offer/v1.0/publish', {
        'common.publishObject': { realEstate: { '@id': id }, publishChannel: { '@id': channel } },
      })
    } catch (err) {
      // already published → IS24 answers with an error we can ignore
      if (!String(err).includes('ALREADY')) throw err
    }
    return {
      externalId: id,
      externalUrl: `https://www.immobilienscout24.de/expose/${id}`,
      details: { pictures },
    }
  },

  async unpublish(ctx): Promise<SyncResult> {
    const id = ctx.publication?.externalId
    if (!id) return { details: { skipped: 'not published' } }
    if (ctx.testMode || id.startsWith('TEST-')) {
      await writeTestExport(ctx.portal.name, `${ctx.listing.referenceNumber}.delete.json`, JSON.stringify({ delete: id }))
      return { externalId: null, details: { testMode: true } }
    }
    const client = new Is24Client(ctx)
    const channel = ctx.portal.is24PublishChannel ?? 10000
    try {
      await client.request('DELETE', `/offer/v1.0/publish/${id}_${channel}`)
    } catch (err) {
      ctx.req.payload.logger.warn({ err, msg: 'IS24 depublish failed, deleting object anyway' })
    }
    await client.request('DELETE', `/offer/v1.0/user/me/realestate/${id}`)
    return { externalId: null }
  },
}
