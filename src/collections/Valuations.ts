import type { CollectionConfig } from 'payload'
import { admins, assignedOrUnassigned, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { estimate, type ValuationInput } from '../services/valuation'
import { CONDITIONS, FEATURES } from './listingOptions'

export const VALUATION_REASONS = opts([
  ['sell', 'Verkauf geplant', 'Planning to sell'],
  ['letOut', 'Vermietung geplant', 'Planning to let'],
  ['inheritance', 'Erbschaft', 'Inheritance'],
  ['separation', 'Trennung / Scheidung', 'Separation / divorce'],
  ['financing', 'Finanzierung', 'Financing'],
  ['curiosity', 'Nur Interesse am Wert', 'Just curious'],
])
export const TIMEFRAMES = opts([
  ['asap', 'So schnell wie möglich', 'As soon as possible'],
  ['3m', 'In 3 Monaten', 'Within 3 months'],
  ['6m', 'In 6 Monaten', 'Within 6 months'],
  ['12m', 'In 12 Monaten', 'Within 12 months'],
  ['none', 'Noch offen', 'Not decided'],
])

/** Online and manual valuations. The estimate is (re)calculated on save from the property data. */
export const Valuations: CollectionConfig = {
  slug: 'valuations',
  labels: { singular: L('Bewertung', 'Valuation'), plural: L('Bewertungen', 'Valuations') },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['label', 'contact', 'estimate.value', 'reason', 'timeframe', 'createdAt'],
    group: L('Bewertung', 'Valuation'),
  },
  defaultSort: '-createdAt',
  access: { read: assignedOrUnassigned('assignedTo'), create: staff, update: assignedOrUnassigned('assignedTo'), delete: admins },
  hooks: {
    beforeChange: [
      async ({ data, originalDoc, req, context }) => {
        const m = { ...originalDoc, ...data, address: { ...originalDoc?.address, ...data.address } }
        data.label = [m.address?.postalCode, m.address?.city, m.propertyType === 'house' ? 'Haus' : 'Wohnung', m.livingArea ? `${m.livingArea} m²` : ''].filter(Boolean).join(' · ')
        if (context.skipEstimate || !m.livingArea || !m.address?.postalCode) return data
        const input: ValuationInput = {
          marketingType: m.marketingType ?? 'sale',
          propertyType: m.propertyType ?? 'apartment',
          postalCode: String(m.address.postalCode),
          city: m.address.city,
          livingArea: Number(m.livingArea),
          plotArea: m.plotArea,
          rooms: m.rooms,
          yearBuilt: m.yearBuilt,
          condition: m.condition,
          features: m.features,
        }
        const r = await estimate(req, input)
        data.estimate = { low: r.low, value: r.value, high: r.high, pricePerSqm: r.pricePerSqm, basis: r.basis, comparables: r.comparables, adjustments: r.adjustments }
        return data
      },
    ],
  },
  fields: [
    { name: 'label', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        {
          name: 'marketingType',
          type: 'select',
          defaultValue: 'sale',
          label: L('Wert für', 'Value for'),
          options: opts([
            ['sale', 'Verkauf', 'Sale'],
            ['rent', 'Vermietung (Monatsmiete)', 'Letting (monthly rent)'],
          ]),
        },
        {
          name: 'propertyType',
          type: 'select',
          defaultValue: 'apartment',
          label: L('Objektart', 'Property type'),
          options: opts([
            ['apartment', 'Wohnung', 'Apartment'],
            ['house', 'Haus', 'House'],
          ]),
        },
      ],
    },
    {
      name: 'address',
      type: 'group',
      label: L('Adresse', 'Address'),
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'street', type: 'text', label: L('Straße, Nr.', 'Street, no.') },
            { name: 'postalCode', type: 'text', required: true, label: L('PLZ', 'Postal code'), admin: { width: '20%' } },
            { name: 'city', type: 'text', label: L('Ort', 'City') },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'livingArea', type: 'number', required: true, min: 10, label: L('Wohnfläche (m²)', 'Living area (m²)') },
        { name: 'plotArea', type: 'number', min: 0, label: L('Grundstück (m²)', 'Plot (m²)') },
        { name: 'rooms', type: 'number', min: 0, label: L('Zimmer', 'Rooms') },
        { name: 'yearBuilt', type: 'number', min: 1500, max: 2100, label: L('Baujahr', 'Year built') },
      ],
    },
    { name: 'condition', type: 'select', label: L('Zustand', 'Condition'), options: CONDITIONS },
    { name: 'features', type: 'select', hasMany: true, label: L('Ausstattung', 'Features'), options: FEATURES },
    {
      type: 'row',
      fields: [
        { name: 'reason', type: 'select', label: L('Anlass', 'Reason'), options: VALUATION_REASONS },
        { name: 'timeframe', type: 'select', label: L('Zeitrahmen', 'Timeframe'), options: TIMEFRAMES },
      ],
    },
    {
      name: 'estimate',
      type: 'group',
      label: L('Automatische Schätzung', 'Automatic estimate'),
      admin: {
        description: L(
          'Wird beim Speichern berechnet (Vergleichsobjekte + Marktpreise). Nur ein Richtwert, kein Gutachten.',
          'Calculated on save (comparables + market prices). An indication only, not an appraisal.',
        ),
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'low', type: 'number', label: L('Von (€)', 'From (€)'), admin: { readOnly: true } },
            { name: 'value', type: 'number', label: L('Wert (€)', 'Value (€)'), admin: { readOnly: true } },
            { name: 'high', type: 'number', label: L('Bis (€)', 'To (€)'), admin: { readOnly: true } },
            { name: 'pricePerSqm', type: 'number', label: L('€/m²', '€/m²'), admin: { readOnly: true } },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'basis',
              type: 'select',
              label: L('Grundlage', 'Basis'),
              admin: { readOnly: true },
              options: opts([
                ['comparables', 'Vergleichsobjekte', 'Comparables'],
                ['market', 'Marktpreise', 'Market prices'],
                ['mixed', 'Beides', 'Both'],
                ['none', 'Keine Daten', 'No data'],
              ]),
            },
            { name: 'comparables', type: 'number', label: L('Anzahl Vergleichsobjekte', 'Comparables'), admin: { readOnly: true } },
          ],
        },
        { name: 'adjustments', type: 'json', label: L('Zu-/Abschläge (%)', 'Adjustments (%)'), admin: { readOnly: true } },
      ],
    },
    { name: 'agentValue', type: 'number', label: L('Einschätzung Makler (€)', 'Agent valuation (€)') },
    { name: 'notes', type: 'textarea', label: L('Notizen', 'Notes') },
    { name: 'contact', type: 'relationship', relationTo: 'contacts', label: L('Eigentümer', 'Owner'), admin: { position: 'sidebar' } },
    { name: 'lead', type: 'relationship', relationTo: 'leads', label: L('Lead', 'Lead'), admin: { position: 'sidebar' } },
    { name: 'assignedTo', type: 'relationship', relationTo: 'users', label: L('Zuständig', 'Assigned to'), admin: { position: 'sidebar' } },
    {
      name: 'source',
      type: 'select',
      defaultValue: 'manual',
      label: L('Herkunft', 'Source'),
      options: opts([
        ['website', 'Website', 'Website'],
        ['manual', 'Manuell', 'Manual'],
      ]),
      admin: { position: 'sidebar' },
    },
  ],
}
