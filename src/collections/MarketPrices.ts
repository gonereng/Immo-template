import type { CollectionConfig } from 'payload'
import { backOffice, staff } from '../access/roles'
import { L, opts } from '../i18n/config'

/** Average prices per m² by area, used by the online valuation. */
export const MarketPrices: CollectionConfig = {
  slug: 'market-prices',
  labels: { singular: L('Marktpreis', 'Market price'), plural: L('Marktpreise', 'Market prices') },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['postalCode', 'city', 'marketingType', 'propertyType', 'pricePerSqm', 'validFrom'],
    group: L('Bewertung', 'Valuation'),
    description: L(
      'Durchschnittspreise je m² (Kauf: €/m², Miete: €/m² kalt pro Monat). PLZ kann vollständig (10115) oder als Präfix (101, 10) angegeben werden.',
      'Average prices per m² (sale: €/m², rent: €/m² net cold per month). The postal code may be complete (10115) or a prefix (101, 10).',
    ),
  },
  access: { read: staff, create: backOffice, update: backOffice, delete: backOffice },
  hooks: {
    beforeChange: [
      ({ data }) => {
        data.label = [data.postalCode, data.city, data.marketingType, data.propertyType].filter(Boolean).join(' · ')
        return data
      },
    ],
  },
  fields: [
    { name: 'label', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'postalCode', type: 'text', index: true, label: L('PLZ / Präfix', 'Postal code / prefix') },
        { name: 'city', type: 'text', index: true, label: L('Ort', 'City') },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'marketingType',
          type: 'select',
          required: true,
          defaultValue: 'sale',
          label: L('Art', 'Type'),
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
          options: opts([
            ['apartment', 'Wohnung', 'Apartment'],
            ['house', 'Haus', 'House'],
            ['all', 'Alle', 'All'],
          ]),
        },
        { name: 'pricePerSqm', type: 'number', required: true, min: 0, label: L('Preis je m² (€)', 'Price per m² (€)') },
      ],
    },
    { name: 'validFrom', type: 'date', label: L('Stand', 'As of') },
    { name: 'source', type: 'text', label: L('Quelle', 'Source') },
  ],
}
