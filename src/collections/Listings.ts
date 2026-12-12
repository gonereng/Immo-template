import { listingQrEndpoint, listingSignEndpoint } from '../endpoints/signs'
import { listingSignatureEndpoint } from '../endpoints/signatures'
import { listingChecklistEndpoint } from '../endpoints/checklist'
import { DOCUMENT_TYPES } from './Documents'
import type { CollectionConfig, Field, Where } from 'payload'
import { admins, isStaff, staff, staffField } from '../access/roles'
import { L, opts } from '../i18n/config'
import { slugify } from '../lib/slug'
import { CONDITIONS, ENERGY_SOURCES, FEATURES, PROPERTY_TYPES, PUBLIC_STATUSES, RESIDENTIAL_TYPES, SUBTYPES } from './listingOptions'
import { generateSlotsEndpoint } from '../endpoints/booking'
import { applicantsEndpoint, decideApplicantsEndpoint } from '../endpoints/applications'
import { createSocialPostEndpoint } from '../endpoints/social'
import { listingAiApplyEndpoint, listingAiTextEndpoint } from '../endpoints/aiAssist'
import { exposeEndpoint, ownerReportEndpoint, sendOwnerReportEndpoint, syncNowEndpoint, translateListingEndpoint } from '../endpoints/staff'

export { FEATURES, PROPERTY_TYPES, PUBLIC_STATUSES, RESIDENTIAL_TYPES, SUBTYPES }
import { listingAfterChange, listingBeforeDelete } from '../hooks/listingSync'

const num = (name: string, de: string, en: string, extra: Partial<Field> = {}): Field =>
  ({ name, type: 'number', min: 0, label: L(de, en), ...extra }) as Field

const isPublicDoc = (status?: string | null) => (PUBLIC_STATUSES as readonly string[]).includes(status ?? '')

export const Listings: CollectionConfig = {
  slug: 'listings',
  labels: { singular: L('Objekt', 'Listing'), plural: L('Objekte', 'Listings') },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['referenceNumber', 'title', 'status', 'marketingType', 'propertyType', 'agent', 'updatedAt'],
    listSearchableFields: ['title', 'referenceNumber', 'address.city', 'address.postalCode', 'address.street'],
    group: L('Immobilien', 'Real estate'),
  },
  versions: { maxPerDoc: 30 },
  endpoints: [generateSlotsEndpoint, exposeEndpoint, syncNowEndpoint, translateListingEndpoint, ownerReportEndpoint, sendOwnerReportEndpoint, applicantsEndpoint, decideApplicantsEndpoint, createSocialPostEndpoint, listingQrEndpoint, listingSignEndpoint, listingSignatureEndpoint, listingChecklistEndpoint, listingAiTextEndpoint, listingAiApplyEndpoint],
  access: {
    // Public (Astro site / anyone): only active & reserved listings. Staff: everything.
    read: ({ req }) => {
      if (isStaff(req.user)) return true
      const where: Where = { status: { in: [...PUBLIC_STATUSES] } }
      return where
    },
    create: staff,
    update: staff,
    delete: admins,
  },
  hooks: {
    beforeValidate: [
      async ({ data, req, operation }) => {
        if (!data) return data
        if (operation === 'create' && !data.referenceNumber) {
          const year = new Date().getFullYear()
          const { totalDocs } = await req.payload.count({ collection: 'listings', overrideAccess: true, req })
          data.referenceNumber = `${process.env.LISTING_REF_PREFIX || 'IM'}-${year}-${String(totalDocs + 1).padStart(4, '0')}`
          // guarantee uniqueness under concurrency
          const dup = await req.payload.count({
            collection: 'listings',
            where: { referenceNumber: { equals: data.referenceNumber } },
            overrideAccess: true,
            req,
          })
          if (dup.totalDocs) data.referenceNumber += `-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
        }
        if (data.title && !data.slug) {
          data.slug = `${slugify(String(data.title))}-${slugify(String(data.referenceNumber ?? Date.now()))}`
        }
        const p = data.prices
        if (p && data.marketingType === 'rent' && !p.totalRent && p.coldRent) {
          p.totalRent = (p.coldRent || 0) + (p.additionalCosts || 0) + (p.heatingCosts || 0)
        }
        return data
      },
    ],
    beforeChange: [
      ({ data, originalDoc }) => {
        if (isPublicDoc(data.status) && !originalDoc?.publishedAt && !data.publishedAt) {
          data.publishedAt = new Date().toISOString()
        }
        // price history (for price-reduction statistics and the price-drop social post)
        const priceOf = (d: typeof data | undefined) => (d?.marketingType === 'rent' ? d?.prices?.coldRent : d?.prices?.purchasePrice) ?? null
        const newPrice = priceOf({ ...originalDoc, ...data, prices: { ...originalDoc?.prices, ...data.prices } })
        const oldPrice = priceOf(originalDoc)
        const history = (data.prices?.priceHistory ?? originalDoc?.prices?.priceHistory ?? []) as { date: string; price: number }[]
        if (newPrice && newPrice !== oldPrice && history.at(-1)?.price !== newPrice) {
          data.prices = { ...originalDoc?.prices, ...data.prices, priceHistory: [...history, { date: new Date().toISOString(), price: newPrice }] }
        }
        // closing date for references and time-to-sale statistics
        if ((data.status === 'sold' || data.status === 'rented') && originalDoc?.status !== data.status && !data.closedAt) {
          data.closedAt = new Date().toISOString()
        }
        return data
      },
    ],
    afterChange: [listingAfterChange],
    beforeDelete: [listingBeforeDelete],
    afterRead: [
      // Hide the exact address from the public unless the owner released it.
      ({ doc, req, context }) => {
        // internal consumers (portal sync, Exposé) pass context.fullAddress
        if (context?.fullAddress || isStaff(req.user) || !doc?.address || doc.address.showFullAddress) return doc
        doc.address = {
          ...doc.address,
          street: null,
          houseNumber: null,
          // round coordinates to ~1 km so map pins don't reveal the house
          latitude: doc.address.latitude ? Math.round(doc.address.latitude * 100) / 100 : null,
          longitude: doc.address.longitude ? Math.round(doc.address.longitude * 100) / 100 : null,
        }
        return doc
      },
    ],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: L('Allgemein', 'General'),
          fields: [
            { name: 'aiText', type: 'ui', admin: { components: { Field: '@/components/ListingAiText' } } },
            { name: 'title', type: 'text', required: true, localized: true, label: L('Titel', 'Title'), maxLength: 120 },
            {
              type: 'row',
              fields: [
                {
                  name: 'marketingType',
                  type: 'select',
                  required: true,
                  defaultValue: 'sale',
                  label: L('Vermarktungsart', 'Marketing type'),
                  options: opts([
                    ['sale', 'Kauf', 'Sale'],
                    ['rent', 'Miete', 'Rent'],
                  ]),
                },
                {
                  name: 'propertyType',
                  type: 'select',
                  required: true,
                  defaultValue: 'apartment',
                  label: L('Objektart', 'Property type'),
                  options: PROPERTY_TYPES,
                },
                { name: 'subtype', type: 'select', label: L('Objekttyp', 'Subtype'), options: SUBTYPES },
              ],
            },
            {
              name: 'shortDescription',
              type: 'textarea',
              localized: true,
              maxLength: 300,
              label: L('Kurzbeschreibung (Teaser)', 'Short description (teaser)'),
            },
            { name: 'description', type: 'textarea', localized: true, label: L('Objektbeschreibung', 'Description') },
            { name: 'featuresDescription', type: 'textarea', localized: true, label: L('Ausstattungsbeschreibung', 'Features description') },
            { name: 'locationDescription', type: 'textarea', localized: true, label: L('Lagebeschreibung', 'Location description') },
            { name: 'otherInformation', type: 'textarea', localized: true, label: L('Sonstige Angaben', 'Other information') },
          ],
        },
        {
          label: L('Adresse', 'Address'),
          fields: [
            {
              name: 'address',
              type: 'group',
              label: false,
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'street', type: 'text', label: L('Straße', 'Street') },
                    { name: 'houseNumber', type: 'text', label: L('Hausnr.', 'No.'), admin: { width: '20%' } },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'postalCode', type: 'text', required: true, label: L('PLZ', 'Postal code'), admin: { width: '25%' } },
                    { name: 'city', type: 'text', required: true, label: L('Ort', 'City'), index: true },
                    { name: 'district', type: 'text', label: L('Stadtteil', 'District') },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'state', type: 'text', label: L('Bundesland', 'State') },
                    { name: 'country', type: 'text', defaultValue: 'DE', label: L('Land (ISO)', 'Country (ISO)'), maxLength: 2 },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'latitude', type: 'number', label: L('Breitengrad', 'Latitude') },
                    { name: 'longitude', type: 'number', label: L('Längengrad', 'Longitude') },
                  ],
                },
                {
                  name: 'showFullAddress',
                  type: 'checkbox',
                  defaultValue: false,
                  label: L('Vollständige Adresse veröffentlichen', 'Publish full address'),
                  admin: {
                    description: L(
                      'Ohne Freigabe werden Straße/Hausnummer auf Website und Portalen ausgeblendet.',
                      'If unchecked, street and number are hidden on the website and portals.',
                    ),
                  },
                },
              ],
            },
          ],
        },
        {
          label: L('Preise', 'Prices'),
          fields: [
            {
              name: 'prices',
              type: 'group',
              label: false,
              fields: [
                {
                  type: 'row',
                  fields: [
                    num('purchasePrice', 'Kaufpreis (€)', 'Purchase price (€)', {
                      admin: { condition: (data: any) => data?.marketingType === 'sale' },
                    }),
                    num('coldRent', 'Kaltmiete (€)', 'Base rent (€)', {
                      admin: { condition: (data: any) => data?.marketingType === 'rent' },
                    }),
                    num('additionalCosts', 'Nebenkosten (€)', 'Service charges (€)', {
                      admin: { condition: (data: any) => data?.marketingType === 'rent' },
                    }),
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    num('heatingCosts', 'Heizkosten (€)', 'Heating costs (€)', {
                      admin: { condition: (data: any) => data?.marketingType === 'rent' },
                    }),
                    num('totalRent', 'Warmmiete (€)', 'Total rent (€)', {
                      admin: {
                        condition: (data: any) => data?.marketingType === 'rent',
                        description: L('Leer lassen = automatisch berechnet', 'Leave empty to calculate automatically'),
                      },
                    }),
                    num('deposit', 'Kaution (€)', 'Deposit (€)', {
                      admin: { condition: (data: any) => data?.marketingType === 'rent' },
                    }),
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    num('housingAllowance', 'Hausgeld (€/Monat)', 'Owner association fee (€/month)', {
                      admin: { condition: (data: any) => data?.marketingType === 'sale' },
                    }),
                    num('parkingPrice', 'Stellplatzpreis (€)', 'Parking price (€)'),
                    { name: 'currency', type: 'text', defaultValue: 'EUR', label: L('Währung', 'Currency'), maxLength: 3 },
                  ],
                },
                { name: 'priceOnRequest', type: 'checkbox', defaultValue: false, label: L('Preis auf Anfrage', 'Price on request') },
                {
                  name: 'priceHistory',
                  type: 'array',
                  label: L('Preisverlauf', 'Price history'),
                  access: { read: staffField },
                  admin: { readOnly: true, initCollapsed: true, description: L('Wird bei jeder Preisänderung ergänzt.', 'Added on every price change.') },
                  fields: [
                    {
                      type: 'row',
                      fields: [
                        { name: 'date', type: 'date', required: true, label: L('Datum', 'Date') },
                        { name: 'price', type: 'number', required: true, label: L('Preis', 'Price') },
                      ],
                    },
                  ],
                },
                {
                  name: 'buyerCommission',
                  type: 'text',
                  localized: true,
                  label: L('Käuferprovision / Courtage', "Buyer's commission"),
                  admin: { placeholder: '3,57 % inkl. MwSt.' },
                },
                { name: 'commissionNote', type: 'textarea', localized: true, label: L('Provisionshinweis', 'Commission note') },
              ],
            },
          ],
        },
        {
          label: L('Flächen & Details', 'Areas & details'),
          fields: [
            {
              name: 'areas',
              type: 'group',
              label: false,
              fields: [
                {
                  type: 'row',
                  fields: [
                    num('livingArea', 'Wohnfläche (m²)', 'Living area (m²)'),
                    num('usableArea', 'Nutzfläche (m²)', 'Usable area (m²)'),
                    num('plotArea', 'Grundstück (m²)', 'Plot area (m²)'),
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    num('rooms', 'Zimmer', 'Rooms'),
                    num('bedrooms', 'Schlafzimmer', 'Bedrooms'),
                    num('bathrooms', 'Badezimmer', 'Bathrooms'),
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'floor', type: 'number', label: L('Etage', 'Floor') },
                    num('numberOfFloors', 'Etagen gesamt', 'Total floors'),
                    num('parkingSpaces', 'Stellplätze', 'Parking spaces'),
                  ],
                },
              ],
            },
            {
              name: 'details',
              type: 'group',
              label: false,
              fields: [
                {
                  type: 'row',
                  fields: [
                    num('yearBuilt', 'Baujahr', 'Year built'),
                    num('lastModernized', 'Letzte Modernisierung', 'Last modernised'),
                    {
                      name: 'condition',
                      type: 'select',
                      label: L('Zustand', 'Condition'),
                      options: CONDITIONS,
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'availableFrom',
                      type: 'text',
                      localized: true,
                      label: L('Verfügbar ab', 'Available from'),
                      admin: { placeholder: 'sofort / 01.03.2027' },
                    },
                    {
                      name: 'heatingType',
                      type: 'select',
                      label: L('Heizungsart', 'Heating type'),
                      options: opts([
                        ['central', 'Zentralheizung', 'Central heating'],
                        ['floor', 'Etagenheizung', 'Floor heating unit'],
                        ['district', 'Fernwärme', 'District heating'],
                        ['underfloor', 'Fußbodenheizung', 'Underfloor heating'],
                        ['stove', 'Ofenheizung', 'Stove'],
                        ['heatPump', 'Wärmepumpe', 'Heat pump'],
                        ['other', 'Sonstige', 'Other'],
                      ]),
                    },
                    {
                      name: 'listedBuilding',
                      type: 'checkbox',
                      label: L('Denkmalschutz', 'Listed building'),
                    },
                  ],
                },
              ],
            },
            {
              name: 'features',
              type: 'select',
              hasMany: true,
              label: L('Ausstattungsmerkmale', 'Features'),
              options: FEATURES,
            },
          ],
        },
        {
          label: L('Energieausweis', 'Energy certificate'),
          description: L(
            'Pflichtangaben nach § 87 GEG für Immobilienanzeigen.',
            'Mandatory information for property ads under the German Building Energy Act (GEG § 87).',
          ),
          fields: [
            {
              name: 'energy',
              type: 'group',
              label: false,
              fields: [
                {
                  name: 'certificateType',
                  type: 'select',
                  label: L('Ausweisart', 'Certificate type'),
                  options: opts([
                    ['demand', 'Bedarfsausweis', 'Energy demand certificate'],
                    ['consumption', 'Verbrauchsausweis', 'Energy consumption certificate'],
                    ['notRequired', 'Nicht erforderlich (z. B. Denkmal)', 'Not required (e.g. listed building)'],
                    ['pending', 'Liegt zur Besichtigung vor', 'Available at viewing'],
                  ]),
                  validate: (value: unknown, { data }: { data: any }) => {
                    if (
                      isPublicDoc(data?.status) &&
                      RESIDENTIAL_TYPES.includes(data?.propertyType) &&
                      !value
                    ) {
                      return 'GEG: Energieausweis-Angaben sind für aktive Wohnimmobilien Pflicht / Energy certificate details are required for active residential listings.'
                    }
                    return true
                  },
                },
                {
                  type: 'row',
                  fields: [
                    num('energyValue', 'Endenergie (kWh/(m²·a))', 'Final energy (kWh/(m²·a))'),
                    {
                      name: 'energyClass',
                      type: 'select',
                      label: L('Effizienzklasse', 'Efficiency class'),
                      options: ['A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((v) => ({ value: v.replace('+', 'plus'), label: v })),
                    },
                    {
                      name: 'primaryEnergySource',
                      type: 'select',
                      label: L('Wesentlicher Energieträger', 'Main energy source'),
                      options: ENERGY_SOURCES,
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    num('buildingYear', 'Baujahr lt. Ausweis', 'Construction year (certificate)'),
                    { name: 'issueDate', type: 'date', label: L('Ausstellungsdatum', 'Issue date') },
                    { name: 'validUntil', type: 'date', label: L('Gültig bis', 'Valid until') },
                  ],
                },
                { name: 'includesHotWater', type: 'checkbox', label: L('Inkl. Warmwasser', 'Incl. hot water') },
              ],
            },
          ],
        },
        {
          label: L('Bilder & Dateien', 'Images & files'),
          fields: [
            {
              name: 'images',
              type: 'upload',
              relationTo: 'media',
              hasMany: true,
              label: L('Bilder (erstes = Titelbild)', 'Images (first = cover)'),
            },
            { name: 'floorPlans', type: 'upload', relationTo: 'media', hasMany: true, label: L('Grundrisse', 'Floor plans') },
            {
              type: 'row',
              fields: [
                { name: 'virtualTourUrl', type: 'text', label: L('360°-Rundgang (URL)', 'Virtual tour (URL)') },
                { name: 'videoUrl', type: 'text', label: L('Video (URL)', 'Video (URL)') },
              ],
            },
            {
              name: 'documents',
              type: 'join',
              collection: 'documents',
              on: 'listing',
              label: L('Interne Dokumente', 'Internal documents'),
              access: { read: staffField },
            } as Field,
            { name: 'documentChecklist', type: 'ui', admin: { components: { Field: '@/components/DocumentChecklist' } } },
            {
              name: 'checklistSkip',
              type: 'select',
              hasMany: true,
              options: DOCUMENT_TYPES,
              label: L('Nicht benötigte Unterlagen', 'Documents not needed'),
              access: { read: staffField },
              admin: { description: L('Diese Punkte der Checkliste entfallen für dieses Objekt.', 'These checklist items do not apply to this listing.') },
            },
          ],
        },
        {
          label: L('SEO', 'SEO'),
          fields: [
            {
              name: 'slug',
              type: 'text',
              localized: true,
              index: true,
              label: L('URL-Slug', 'URL slug'),
              admin: { description: L('Wird automatisch aus dem Titel erzeugt.', 'Generated from the title automatically.') },
            },
            { name: 'metaTitle', type: 'text', localized: true, label: L('Meta-Titel', 'Meta title') },
            { name: 'metaDescription', type: 'textarea', localized: true, label: L('Meta-Beschreibung', 'Meta description') },
          ],
        },
        {
          label: L('Bewerber', 'Applicants'),
          fields: [{ name: 'applicantRanking', type: 'ui', admin: { components: { Field: '@/components/ApplicantRanking' } } }],
        },
        {
          label: L('Intern', 'Internal'),
          fields: [
            {
              name: 'owner',
              type: 'relationship',
              relationTo: 'contacts',
              label: L('Eigentümer / Auftraggeber', 'Owner / client'),
              access: { read: staffField },
            },
            {
              name: 'mandate',
              type: 'group',
              label: L('Maklerauftrag', 'Agency agreement'),
              access: { read: staffField },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'type',
                      type: 'select',
                      label: L('Art', 'Type'),
                      options: opts([
                        ['simple', 'Einfacher Auftrag', 'Simple mandate'],
                        ['exclusive', 'Alleinauftrag', 'Exclusive mandate'],
                        ['qualifiedExclusive', 'Qualifizierter Alleinauftrag', 'Qualified exclusive mandate'],
                      ]),
                    },
                    { name: 'start', type: 'date', label: L('Beginn', 'Start') },
                    { name: 'end', type: 'date', label: L('Ende', 'End') },
                  ],
                },
                { name: 'sellerCommission', type: 'text', label: L('Innenprovision', 'Seller commission') },
                { name: 'valuation', type: 'number', label: L('Bewertung / Marktwert (€)', 'Valuation / market value (€)') },
              ],
            },
            { name: 'internalNotes', type: 'textarea', label: L('Interne Notizen', 'Internal notes'), access: { read: staffField } },
            {
              name: 'ownerReport',
              type: 'group',
              label: L('Eigentümerbericht', 'Owner report'),
              access: { read: staffField },
              admin: {
                description: L(
                  'Regelmäßiger Vermarktungsbericht per E-Mail an den Eigentümer (Aufrufe, Anfragen, Besichtigungen, Feedback).',
                  'Regular marketing report e-mailed to the owner (views, enquiries, viewings, feedback).',
                ),
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'enabled', type: 'checkbox', defaultValue: false, label: L('Automatisch senden', 'Send automatically') },
                    {
                      name: 'frequency',
                      type: 'select',
                      defaultValue: 'weekly',
                      label: L('Häufigkeit', 'Frequency'),
                      options: opts([
                        ['weekly', 'Wöchentlich', 'Weekly'],
                        ['biweekly', 'Alle 2 Wochen', 'Every 2 weeks'],
                        ['monthly', 'Monatlich', 'Monthly'],
                      ]),
                    },
                    { name: 'lastSentAt', type: 'date', label: L('Zuletzt gesendet', 'Last sent'), admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
                  ],
                },
                {
                  name: 'includeComments',
                  type: 'checkbox',
                  defaultValue: true,
                  label: L('Kommentare aus dem Besichtigungs-Feedback zeigen', 'Include comments from viewing feedback'),
                },
              ],
            },
          ],
        },
      ],
    },
    // ---- sidebar ----
    {
      name: 'actions',
      type: 'ui',
      admin: { position: 'sidebar', components: { Field: '@/components/ListingActions' } },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      index: true,
      label: L('Status', 'Status'),
      options: opts([
        ['draft', 'Entwurf', 'Draft'],
        ['active', 'Aktiv', 'Active'],
        ['reserved', 'Reserviert', 'Reserved'],
        ['sold', 'Verkauft', 'Sold'],
        ['rented', 'Vermietet', 'Rented'],
        ['archived', 'Archiviert', 'Archived'],
      ]),
      admin: { position: 'sidebar' },
    },
    {
      name: 'translationStatus',
      type: 'select',
      localized: true,
      defaultValue: 'original',
      label: L('Übersetzung (diese Sprache)', 'Translation (this language)'),
      options: opts([
        ['original', 'Original / manuell', 'Original / manual'],
        ['machine', 'Maschinell – bitte prüfen', 'Machine – needs review'],
        ['reviewed', 'Maschinell, geprüft', 'Machine, reviewed'],
      ]),
      admin: {
        position: 'sidebar',
        description: L(
          'Nach dem Prüfen einer automatischen Übersetzung auf „geprüft“ setzen.',
          'Set to "reviewed" after checking an automatic translation.',
        ),
      },
    },
    {
      name: 'referenceNumber',
      type: 'text',
      unique: true,
      index: true,
      label: L('Objektnummer', 'Reference no.'),
      admin: { position: 'sidebar', description: L('Leer = automatisch', 'Empty = automatic') },
    },
    {
      name: 'agent',
      type: 'relationship',
      relationTo: 'users',
      label: L('Zuständiger Makler', 'Responsible agent'),
      defaultValue: ({ user }: { user?: { id: number | string } | null }) => user?.id,
      admin: { position: 'sidebar' },
    },
    {
      name: 'publishTo',
      type: 'relationship',
      relationTo: 'portals',
      hasMany: true,
      label: L('Auf Portalen veröffentlichen', 'Publish to portals'),
      access: { read: staffField },
      admin: {
        position: 'sidebar',
        description: L(
          'Bei aktivem/reserviertem Status wird automatisch synchronisiert.',
          'Synced automatically while status is active/reserved.',
        ),
      },
    },
    {
      name: 'onlineBooking',
      type: 'checkbox',
      defaultValue: false,
      label: L('Online-Terminbuchung', 'Online viewing booking'),
      admin: {
        position: 'sidebar',
        description: L('Interessenten buchen freie Termine selbst auf der Website.', 'Prospects book free slots themselves on the website.'),
      },
    },
    {
      name: 'acceptApplications',
      type: 'checkbox',
      defaultValue: false,
      label: L('Online-Bewerbung (Selbstauskunft)', 'Online applications (self-disclosure)'),
      admin: {
        position: 'sidebar',
        description: L(
          'Interessenten können sich auf der Website selbst bewerben. Sonst nur per Einladung aus der Anfrage.',
          'Prospects can apply on the website. Otherwise by invitation from the lead only.',
        ),
      },
    },
    { name: 'featured', type: 'checkbox', defaultValue: false, label: L('Hervorheben (Startseite)', 'Featured (home page)'), admin: { position: 'sidebar' } },
    { name: 'publishedAt', type: 'date', label: L('Veröffentlicht am', 'Published at'), admin: { position: 'sidebar', readOnly: true } },
    {
      name: 'closedAt',
      type: 'date',
      label: L('Verkauft / vermietet am', 'Sold / let on'),
      admin: { position: 'sidebar', description: L('Wird beim Statuswechsel gesetzt', 'Set when the status changes') },
    },
    {
      name: 'showAsReference',
      type: 'checkbox',
      defaultValue: false,
      label: L('Als Referenz auf der Website zeigen', 'Show as reference on the website'),
      admin: {
        position: 'sidebar',
        description: L('Nur bei verkauft/vermietet. Gezeigt werden Fotos, Ort, Eckdaten – keine Adresse.', 'Only when sold/let. Shows photos, town and key facts – no address.'),
      },
    },
    {
      name: 'referenceShowPrice',
      type: 'checkbox',
      defaultValue: false,
      label: L('Preis in der Referenz zeigen', 'Show price in the reference'),
      admin: { position: 'sidebar', condition: (data) => Boolean(data?.showAsReference) },
    },
    {
      name: 'portalStatus',
      type: 'join',
      collection: 'portal-publications',
      on: 'listing',
      label: L('Portal-Status', 'Portal status'),
      access: { read: staffField },
      admin: { position: 'sidebar' },
    } as Field,
  ],
}
