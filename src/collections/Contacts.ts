import type { CollectionConfig } from 'payload'
import { assignedOrUnassigned, deleteAdminOnly, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { gdprEraseEndpoint, gdprExportEndpoint } from '../endpoints/staff'

export const Contacts: CollectionConfig = {
  slug: 'contacts',
  labels: { singular: L('Kontakt', 'Contact'), plural: L('Kontakte', 'Contacts') },
  admin: {
    useAsTitle: 'displayName',
    defaultColumns: ['displayName', 'email', 'phone', 'types', 'assignedTo', 'createdAt'],
    listSearchableFields: ['displayName', 'email', 'phone', 'mobile', 'company'],
    group: L('CRM', 'CRM'),
  },
  endpoints: [gdprExportEndpoint, gdprEraseEndpoint],
  access: {
    read: assignedOrUnassigned(),
    create: staff,
    update: assignedOrUnassigned(),
    delete: deleteAdminOnly,
  },
  hooks: {
    beforeChange: [
      ({ data }) => {
        const name = [data.firstName, data.lastName].filter(Boolean).join(' ').trim()
        data.displayName = name || data.company || data.email || data.phone || '—'
        if (data.email) data.email = String(data.email).trim().toLowerCase()
        if (data.gdpr?.consentGiven && !data.gdpr.consentDate) data.gdpr.consentDate = new Date().toISOString()
        return data
      },
    ],
  },
  fields: [
    { name: 'displayName', type: 'text', admin: { hidden: true }, index: true },
    {
      type: 'row',
      fields: [
        {
          name: 'salutation',
          type: 'select',
          label: L('Anrede', 'Salutation'),
          options: opts([
            ['mr', 'Herr', 'Mr'],
            ['ms', 'Frau', 'Ms'],
            ['diverse', 'Divers', 'Other'],
            ['company', 'Firma', 'Company'],
          ]),
          admin: { width: '20%' },
        },
        { name: 'title', type: 'text', label: L('Titel', 'Title'), admin: { width: '15%' } },
        { name: 'firstName', type: 'text', label: L('Vorname', 'First name') },
        { name: 'lastName', type: 'text', label: L('Nachname', 'Last name') },
      ],
    },
    { name: 'company', type: 'text', label: L('Firma', 'Company') },
    {
      type: 'row',
      fields: [
        { name: 'email', type: 'email', index: true, label: L('E-Mail', 'E-mail') },
        { name: 'phone', type: 'text', label: L('Telefon', 'Phone') },
        { name: 'mobile', type: 'text', label: L('Mobil', 'Mobile') },
      ],
    },
    {
      name: 'types',
      type: 'select',
      hasMany: true,
      label: L('Kontaktart', 'Contact type'),
      options: opts([
        ['buyer', 'Kaufinteressent', 'Buyer'],
        ['tenant', 'Mietinteressent', 'Tenant'],
        ['owner', 'Eigentümer', 'Owner'],
        ['seller', 'Verkäufer', 'Seller'],
        ['landlord', 'Vermieter', 'Landlord'],
        ['investor', 'Investor', 'Investor'],
        ['partner', 'Partner / Dienstleister', 'Partner / service provider'],
        ['other', 'Sonstige', 'Other'],
      ]),
    },
    {
      name: 'preferredLanguage',
      type: 'select',
      defaultValue: 'de',
      label: L('Korrespondenzsprache', 'Preferred language'),
      options: opts([
        ['de', 'Deutsch', 'German'],
        ['en', 'Englisch', 'English'],
      ]),
    },
    {
      name: 'address',
      type: 'group',
      label: L('Adresse', 'Address'),
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'street', type: 'text', label: L('Straße & Nr.', 'Street & no.') },
            { name: 'postalCode', type: 'text', label: L('PLZ', 'Postal code'), admin: { width: '20%' } },
            { name: 'city', type: 'text', label: L('Ort', 'City') },
            { name: 'country', type: 'text', defaultValue: 'DE', label: L('Land', 'Country'), admin: { width: '15%' } },
          ],
        },
      ],
    },
    { name: 'notes', type: 'textarea', label: L('Notizen', 'Notes') },
    {
      name: 'gdpr',
      type: 'group',
      label: L('Datenschutz (DSGVO)', 'Data protection (GDPR)'),
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'consentGiven', type: 'checkbox', label: L('Einwilligung Datenverarbeitung', 'Consent to data processing') },
            { name: 'marketingOptIn', type: 'checkbox', label: L('Einwilligung Werbung / Newsletter', 'Marketing opt-in') },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'consentDate', type: 'date', label: L('Datum', 'Date'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
            { name: 'consentSource', type: 'text', label: L('Quelle', 'Source'), admin: { placeholder: 'website-form / phone / portal' } },
          ],
        },
        { name: 'consentText', type: 'textarea', label: L('Einwilligungstext (Wortlaut)', 'Consent wording') },
        { name: 'erasedAt', type: 'date', label: L('Anonymisiert am', 'Anonymised at'), admin: { readOnly: true } },
      ],
    },
    {
      name: 'assignedTo',
      type: 'relationship',
      relationTo: 'users',
      label: L('Betreuer', 'Account owner'),
      admin: { position: 'sidebar' },
    },
    { name: 'tags', type: 'text', hasMany: true, label: L('Schlagwörter', 'Tags'), admin: { position: 'sidebar' } },
    {
      name: 'composeEmail',
      type: 'ui',
      admin: { components: { Field: '@/components/ComposeEmail' } },
    },
    {
      name: 'messages',
      type: 'join',
      collection: 'messages',
      on: 'contact',
      label: L('E-Mails', 'E-mails'),
      defaultSort: '-createdAt',
      admin: { defaultColumns: ['direction', 'subject', 'status', 'sentAt'] },
    },
    {
      name: 'leads',
      type: 'join',
      collection: 'leads',
      on: 'contact',
      label: L('Anfragen', 'Leads'),
    },
    {
      name: 'ownedListings',
      type: 'join',
      collection: 'listings',
      on: 'owner',
      label: L('Objekte (Eigentümer)', 'Owned listings'),
    },
    {
      name: 'searchProfiles',
      type: 'join',
      collection: 'search-profiles',
      on: 'contact',
      label: L('Suchaufträge', 'Search profiles'),
    },
  ],
}
