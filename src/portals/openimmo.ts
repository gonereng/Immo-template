import { create } from 'xmlbuilder2'
import type { AgencySetting, Listing, User } from '../payload-types'

/**
 * OpenImmo 1.2.7 XML builder (the German-speaking real estate data exchange standard).
 * Pure function — no I/O — so it is easy to unit-test and validate against the official XSD.
 * Element order follows the XSD sequence.
 */

export type OpenImmoAttachment = {
  path: string
  mime: string
  title?: string
  group: 'TITELBILD' | 'BILD' | 'GRUNDRISS' | 'DOKUMENTE'
  /** true: `path` is an absolute URL the portal downloads (pull feeds), false: file inside the ZIP */
  remote?: boolean
}

export type OpenImmoInput = {
  listing: Listing
  agency: Pick<AgencySetting, 'name' | 'openimmoAnid' | 'openimmoProviderId' | 'technicalEmail' | 'email' | 'phone'>
  agent?: Pick<User, 'firstName' | 'lastName' | 'email' | 'phone' | 'mobile'> | null
  action: 'CHANGE' | 'DELETE'
  providerId: string
  attachments?: OpenImmoAttachment[]
  listingUrl?: string
  timestamp?: Date
}

const APARTMENT_TYPES: Record<string, string> = {
  apartment_floor: 'ETAGE',
  apartment_ground: 'ERDGESCHOSS',
  apartment_penthouse: 'PENTHOUSE',
  apartment_maisonette: 'MAISONETTE',
  apartment_loft: 'LOFT-STUDIO-ATELIER',
  apartment_attic: 'DACHGESCHOSS',
  apartment_souterrain: 'SOUTERRAIN',
}
const HOUSE_TYPES: Record<string, string> = {
  house_detached: 'EINFAMILIENHAUS',
  house_semi: 'DOPPELHAUSHAELFTE',
  house_terraced: 'REIHENHAUS',
  house_multi: 'MEHRFAMILIENHAUS',
  house_villa: 'VILLA',
  house_bungalow: 'BUNGALOW',
  house_farm: 'BAUERNHAUS',
}
const ENERGY_SOURCE: Record<string, string> = {
  gas: 'GAS',
  oil: 'OEL',
  district: 'FERN',
  electricity: 'STROM',
  heatPump: 'LUFTWP',
  pellets: 'PELLET',
  wood: 'HOLZ',
  solar: 'SOLAR',
  geothermal: 'ERDWAERME',
  coal: 'KOHLE',
  liquidGas: 'FLUESSIGGAS',
}
const HEATING: Record<string, string> = {
  central: 'ZENTRAL',
  floor: 'ETAGE',
  district: 'FERN',
  underfloor: 'FUSSBODEN',
  stove: 'OFEN',
}
const CONDITION: Record<string, string> = {
  firstOccupancy: 'ERSTBEZUG',
  new: 'NEUWERTIG',
  renovated: 'TEIL_VOLLRENOVIERT',
  modernised: 'MODERNISIERT',
  wellKept: 'GEPFLEGT',
  needsRenovation: 'RENOVIERUNGSBEDUERFTIG',
  byArrangement: 'NACH_VEREINBARUNG',
}

function objektart(l: Listing): Record<string, unknown> {
  switch (l.propertyType) {
    case 'apartment':
      return { wohnung: { '@wohnungtyp': APARTMENT_TYPES[l.subtype ?? ''] ?? 'ETAGE' } }
    case 'house':
      return { haus: { '@haustyp': HOUSE_TYPES[l.subtype ?? ''] ?? 'EINFAMILIENHAUS' } }
    case 'land':
      return { grundstueck: { '@grundst_typ': 'WOHNEN' } }
    case 'office':
      return { buero_praxen: { '@buero_typ': 'BUEROFLAECHE' } }
    case 'retail':
      return { einzelhandel: { '@handel_typ': 'LADENLOKAL' } }
    case 'hospitality':
      return { gastgewerbe: { '@gastgew_typ': 'GASTRONOMIE' } }
    case 'industrial':
      return { hallen_lager_prod: { '@hallen_typ': 'HALLE' } }
    case 'investment':
      return { zinshaus_renditeobjekt: { '@zins_typ': 'MEHRFAMILIENHAUS' } }
    case 'parking':
      return { parken: { '@parken_typ': 'STELLPLATZ' } }
    default:
      return { sonstige: { '@sonstige_typ': 'SONSTIGE' } }
  }
}

const isCommercial = (t: string) => ['office', 'retail', 'hospitality', 'industrial'].includes(t)

/** Remove null/undefined/'' recursively so optional elements are omitted. */
function clean(value: unknown): unknown {
  if (Array.isArray(value)) {
    const arr = value.map(clean).filter((v) => v !== undefined)
    return arr.length ? arr : undefined
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      const c = clean(v)
      if (c !== undefined) out[k] = c
    }
    return Object.keys(out).length ? out : undefined
  }
  if (value === null || value === undefined || value === '') return undefined
  return value
}

const n = (v: number | null | undefined) => (v === null || v === undefined ? undefined : String(v))
const bool = (v: boolean | null | undefined) => (v ? 'true' : undefined)
const date = (v: string | null | undefined) => (v ? v.slice(0, 10) : undefined)

/** The <immobilie> element for one listing. */
function immobilieNode(input: OpenImmoInput, ts: string): Record<string, unknown> {
  const { listing: l, agency, agent, action } = input
  const features = new Set(l.features ?? [])
  const isRent = l.marketingType === 'rent'
  const energy = l.energy ?? {}

  const immobilie =
    action === 'DELETE'
      ? {
          // a DELETE only needs the technical identifiers, but most portals require objektkategorie/geo to be present
          objektkategorie: {
            nutzungsart: { '@WOHNEN': String(!isCommercial(l.propertyType)), '@GEWERBE': String(isCommercial(l.propertyType)) },
            vermarktungsart: { '@KAUF': String(!isRent), '@MIETE_PACHT': String(isRent) },
            objektart: objektart(l),
          },
          geo: { plz: l.address?.postalCode, ort: l.address?.city, land: { '@iso_land': 'DEU' } },
          kontaktperson: { email_zentrale: agency.email, name: agency.name },
          verwaltung_techn: {
            objektnr_intern: String(l.id),
            objektnr_extern: l.referenceNumber,
            aktion: { '@aktionart': 'DELETE' },
            openimmo_obid: obid(l),
            stand_vom: ts.slice(0, 10),
          },
        }
      : {
          objektkategorie: {
            nutzungsart: {
              '@WOHNEN': String(!isCommercial(l.propertyType) && l.propertyType !== 'investment'),
              '@GEWERBE': String(isCommercial(l.propertyType)),
              '@ANLAGE': String(l.propertyType === 'investment'),
            },
            vermarktungsart: { '@KAUF': String(!isRent), '@MIETE_PACHT': String(isRent) },
            objektart: objektart(l),
          },
          geo: {
            plz: l.address?.postalCode,
            ort: l.address?.city,
            geokoordinaten:
              l.address?.latitude != null && l.address?.longitude != null
                ? { '@breitengrad': String(l.address.latitude), '@laengengrad': String(l.address.longitude) }
                : undefined,
            strasse: l.address?.street,
            hausnummer: l.address?.houseNumber,
            bundesland: l.address?.state,
            land: { '@iso_land': iso3(l.address?.country) },
            etage: n(l.areas?.floor),
            anzahl_etagen: n(l.areas?.numberOfFloors),
            regionaler_zusatz: l.address?.district,
          },
          kontaktperson: {
            email_zentrale: agency.email,
            email_direkt: agent?.email,
            tel_zentrale: agency.phone,
            tel_durchw: agent?.phone,
            tel_handy: agent?.mobile,
            name: agent?.lastName ?? agency.name,
            vorname: agent?.firstName,
            firma: agency.name,
            url: input.listingUrl,
          },
          preise: {
            kaufpreis: isRent ? undefined : l.prices?.priceOnRequest ? { '@auf_anfrage': 'true', '#': '0' } : n(l.prices?.purchasePrice),
            kaltmiete: isRent ? n(l.prices?.coldRent) : undefined,
            warmmiete: isRent ? n(l.prices?.totalRent) : undefined,
            nebenkosten: isRent ? n(l.prices?.additionalCosts) : undefined,
            heizkosten: isRent ? n(l.prices?.heatingCosts) : undefined,
            hausgeld: !isRent ? n(l.prices?.housingAllowance) : undefined,
            aussen_courtage: l.prices?.buyerCommission
              ? { '@mit_mwst': String(/mwst|ust|vat/i.test(l.prices.buyerCommission)), '#': l.prices.buyerCommission }
              : undefined,
            courtage_hinweis: l.prices?.commissionNote,
            waehrung: { '@iso_waehrung': l.prices?.currency || 'EUR' },
            stp_garage: features.has('garage') && l.prices?.parkingPrice ? { '@stellplatzmiete': isRent ? n(l.prices.parkingPrice) : undefined, '@stellplatzkaufpreis': !isRent ? n(l.prices.parkingPrice) : undefined } : undefined,
            kaution: isRent ? n(l.prices?.deposit) : undefined,
          },
          flaechen: {
            wohnflaeche: n(l.areas?.livingArea),
            nutzflaeche: n(l.areas?.usableArea),
            grundstuecksflaeche: n(l.areas?.plotArea),
            anzahl_zimmer: n(l.areas?.rooms),
            anzahl_schlafzimmer: n(l.areas?.bedrooms),
            anzahl_badezimmer: n(l.areas?.bathrooms),
            anzahl_balkone: features.has('balcony') ? '1' : undefined,
            anzahl_terrassen: features.has('terrace') ? '1' : undefined,
            anzahl_stellplaetze: n(l.areas?.parkingSpaces),
          },
          ausstattung: {
            heizungsart: l.details?.heatingType && HEATING[l.details.heatingType] ? { [`@${HEATING[l.details.heatingType]}`]: 'true' } : undefined,
            befeuerung: energy.primaryEnergySource && ENERGY_SOURCE[energy.primaryEnergySource] ? { [`@${ENERGY_SOURCE[energy.primaryEnergySource]}`]: 'true' } : undefined,
            fahrstuhl: features.has('elevator') ? { '@PERSONEN': 'true' } : undefined,
            stellplatzart:
              features.has('garage') || features.has('undergroundParking') || features.has('parkingSpace')
                ? {
                    '@GARAGE': bool(features.has('garage')),
                    '@TIEFGARAGE': bool(features.has('undergroundParking')),
                    '@FREIPLATZ': bool(features.has('parkingSpace')),
                  }
                : undefined,
            kueche: features.has('builtInKitchen') ? { '@EBK': 'true' } : undefined,
            moebliert: features.has('furnished') ? { '@moeb': 'VOLL' } : undefined,
            kamin: bool(features.has('fireplace')),
            klimatisiert: bool(features.has('airConditioning')),
            gartennutzung: bool(features.has('garden')),
            unterkellert: features.has('cellar') ? { '@keller': 'JA' } : undefined,
            barrierefrei: bool(features.has('barrierFree')),
            gaeste_wc: bool(features.has('guestToilet')),
            wg_geeignet: bool(features.has('sharedFlatSuitable')),
            breitband_zugang: features.has('fibre') ? { '@art': 'GLASFASER' } : undefined,
          },
          zustand_angaben: {
            baujahr: n(l.details?.yearBuilt),
            letztemodernisierung: n(l.details?.lastModernized),
            zustand: l.details?.condition && CONDITION[l.details.condition] ? { '@zustand_art': CONDITION[l.details.condition] } : undefined,
            energiepass: energyPass(l),
          },
          freitexte: {
            objekttitel: l.title,
            dreizeiler: l.shortDescription,
            lage: l.locationDescription,
            ausstatt_beschr: l.featuresDescription,
            objektbeschreibung: l.description,
            sonstige_angaben: l.otherInformation,
          },
          anhaenge: input.attachments?.length
            ? {
                anhang: input.attachments.map((a) => ({
                  '@location': a.remote ? 'REMOTE' : 'EXTERN',
                  '@gruppe': a.group,
                  anhangtitel: a.title,
                  format: a.mime,
                  daten: { pfad: a.path },
                })),
              }
            : undefined,
          verwaltung_objekt: {
            objektadresse_freigeben: String(Boolean(l.address?.showFullAddress)),
            verfuegbar_ab: l.details?.availableFrom,
            haustiere: features.has('petsAllowed') ? 'true' : undefined,
            denkmalgeschuetzt: bool(l.details?.listedBuilding || features.has('monumentProtected')),
          },
          verwaltung_techn: {
            objektnr_intern: String(l.id),
            objektnr_extern: l.referenceNumber,
            aktion: { '@aktionart': 'CHANGE' },
            openimmo_obid: obid(l),
            kennung_ursprung: agency.name,
            stand_vom: ts.slice(0, 10),
          },
        }

  return immobilie
}

export function buildOpenImmoXml(input: OpenImmoInput): string {
  const ts = (input.timestamp ?? new Date()).toISOString().slice(0, 19)
  return document(input.agency, input.providerId, 'TEIL', ts, immobilieNode(input, ts))
}

export type OpenImmoFeedItem = Pick<OpenImmoInput, 'listing' | 'agent' | 'attachments' | 'listingUrl'>

/**
 * Full feed (umfang VOLL) with every listing currently published on the portal, for portals that
 * fetch a URL instead of receiving uploads. Listings missing from the feed are taken offline by
 * the portal, so no DELETE entries are needed. Pictures are REMOTE (absolute URLs).
 */
export function buildOpenImmoFeed(input: { agency: OpenImmoInput['agency']; providerId: string; items: OpenImmoFeedItem[]; timestamp?: Date }): string {
  const ts = (input.timestamp ?? new Date()).toISOString().slice(0, 19)
  const nodes = input.items.map((item) => immobilieNode({ ...item, agency: input.agency, providerId: input.providerId, action: 'CHANGE' }, ts))
  return document(input.agency, input.providerId, 'VOLL', ts, nodes)
}

function document(agency: OpenImmoInput['agency'], providerId: string, umfang: 'TEIL' | 'VOLL', ts: string, immobilie: unknown): string {
  const doc = clean({
    openimmo: {
      uebertragung: {
        '@art': 'OFFLINE',
        '@umfang': umfang,
        '@modus': 'CHANGE',
        '@version': '1.2.7',
        '@sendersoftware': 'immo-backend',
        '@senderversion': '1.0',
        '@techn_email': agency.technicalEmail ?? agency.email ?? undefined,
        '@timestamp': ts,
      },
      anbieter: {
        anbieternr: providerId,
        firma: agency.name,
        openimmo_anid: agency.openimmoAnid || providerId,
        immobilie,
      },
    },
  }) as Record<string, unknown>

  return create({ version: '1.0', encoding: 'UTF-8' }, doc as any).end({ prettyPrint: true })
}

function energyPass(l: Listing) {
  const e = l.energy
  if (!e?.certificateType) return undefined
  const isResidential = !isCommercial(l.propertyType)
  if (e.certificateType === 'notRequired' || e.certificateType === 'pending') {
    return {
      jahrgang: e.certificateType === 'notRequired' ? 'NICHT_NOETIG' : 'BEI_BESICHTIGUNG',
      gebaeudeart: isResidential ? 'WOHN' : 'NICHTWOHN',
    }
  }
  const demand = e.certificateType === 'demand'
  const issued = e.issueDate ? new Date(e.issueDate) : null
  return {
    epart: demand ? 'BEDARF' : 'VERBRAUCH',
    gueltig_bis: date(e.validUntil),
    energieverbrauchkennwert: !demand ? n(e.energyValue) : undefined,
    mitwarmwasser: !demand && e.includesHotWater ? 'true' : undefined,
    endenergiebedarf: demand ? n(e.energyValue) : undefined,
    primaerenergietraeger: e.primaryEnergySource ? ENERGY_SOURCE[e.primaryEnergySource] : undefined,
    wertklasse: e.energyClass ? e.energyClass.replace('plus', '+') : undefined,
    baujahr: n(e.buildingYear ?? l.details?.yearBuilt),
    ausstelldatum: date(e.issueDate),
    jahrgang: issued && issued < new Date('2014-05-01') ? '2008' : '2014',
    gebaeudeart: isResidential ? 'WOHN' : 'NICHTWOHN',
  }
}

function obid(l: Listing): string {
  // OpenImmo OBID: stable, unique id per object (max 32 chars)
  return `IMMO${String(l.id).padStart(10, '0')}`.slice(0, 32)
}

function iso3(country?: string | null): string {
  const map: Record<string, string> = { DE: 'DEU', AT: 'AUT', CH: 'CHE', ES: 'ESP', IT: 'ITA', FR: 'FRA', NL: 'NLD', PL: 'POL' }
  const c = (country || 'DE').toUpperCase()
  return c.length === 3 ? c : map[c] ?? 'DEU'
}
