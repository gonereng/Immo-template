import type { CollectionConfig } from 'payload'
import { assignedOrUnassigned, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { FEATURES, PROPERTY_TYPES } from './listingOptions'

/** "Suchauftrag": saved buyer/tenant criteria. New listings are matched automatically. */
export const SearchProfiles: CollectionConfig = {
  slug: 'search-profiles',
  labels: { singular: L('Suchauftrag', 'Search profile'), plural: L('Suchaufträge', 'Search profiles') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'contact', 'marketingType', 'priceMax', 'active'],
    group: L('CRM', 'CRM'),
  },
  access: {
    read: assignedOrUnassigned(),
    create: staff,
    update: assignedOrUnassigned(),
    delete: assignedOrUnassigned(),
  },
  hooks: {
    afterChange: [
      async ({ doc, previousDoc, operation, req, context }) => {
        if (context.skipMatching || !doc.active) return doc
        const criteriaChanged =
          operation === 'create' ||
          !previousDoc?.active ||
          ['marketingType', 'propertyTypes', 'cities', 'postalCodes', 'priceMin', 'priceMax', 'roomsMin', 'livingAreaMin', 'plotAreaMin', 'requiredFeatures'].some(
            (k) => JSON.stringify((doc as any)[k]) !== JSON.stringify((previousDoc as any)?.[k]),
          )
        if (criteriaChanged) await req.payload.jobs.queue({ task: 'matchProfile', input: { profileId: doc.id }, req })
        return doc
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', label: L('Bezeichnung', 'Name'), admin: { placeholder: '3-Zi.-Whg. Berlin bis 500 T€' } },
    { name: 'contact', type: 'relationship', relationTo: 'contacts', required: true, label: L('Kontakt', 'Contact') },
    {
      type: 'row',
      fields: [
        {
          name: 'marketingType',
          type: 'select',
          defaultValue: 'sale',
          label: L('Vermarktungsart', 'Marketing type'),
          options: opts([
            ['sale', 'Kauf', 'Buy'],
            ['rent', 'Miete', 'Rent'],
          ]),
        },
        { name: 'propertyTypes', type: 'select', hasMany: true, label: L('Objektarten', 'Property types'), options: PROPERTY_TYPES },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'cities', type: 'text', hasMany: true, label: L('Orte', 'Cities') },
        { name: 'postalCodes', type: 'text', hasMany: true, label: L('PLZ (Präfix möglich, z. B. 101)', 'Postal codes (prefix ok, e.g. 101)') },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'priceMin', type: 'number', min: 0, label: L('Preis ab (€)', 'Price from (€)') },
        { name: 'priceMax', type: 'number', min: 0, label: L('Preis bis (€)', 'Price to (€)') },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'roomsMin', type: 'number', min: 0, label: L('Zimmer ab', 'Rooms from') },
        { name: 'livingAreaMin', type: 'number', min: 0, label: L('Wohnfläche ab (m²)', 'Living area from (m²)') },
        { name: 'plotAreaMin', type: 'number', min: 0, label: L('Grundstück ab (m²)', 'Plot from (m²)') },
      ],
    },
    { name: 'requiredFeatures', type: 'select', hasMany: true, label: L('Pflicht-Merkmale', 'Required features'), options: FEATURES },
    {
      name: 'matchedListings',
      type: 'relationship',
      relationTo: 'listings',
      hasMany: true,
      label: L('Bereits zugeordnete Objekte', 'Already matched listings'),
      admin: { readOnly: true },
    },
    { name: 'active', type: 'checkbox', defaultValue: true, label: L('Aktiv', 'Active'), admin: { position: 'sidebar' } },
    {
      name: 'notifyContact',
      type: 'checkbox',
      defaultValue: true,
      label: L('Kontakt automatisch per E-Mail informieren', 'E-mail the contact automatically'),
      admin: { position: 'sidebar', description: L('Nur mit Werbeeinwilligung.', 'Only with marketing opt-in.') },
    },
    { name: 'assignedTo', type: 'relationship', relationTo: 'users', label: L('Zuständig', 'Assigned to'), admin: { position: 'sidebar' } },
    { name: 'lastMatchedAt', type: 'date', admin: { position: 'sidebar', readOnly: true }, label: L('Letzter Treffer', 'Last match') },
  ],
}
