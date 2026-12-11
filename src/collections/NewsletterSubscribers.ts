import type { CollectionConfig } from 'payload'
import { admins, staff } from '../access/roles'
import { L, opts } from '../i18n/config'

export const NEWSLETTER_INTERESTS = opts([
  ['buy', 'Kaufangebote', 'Properties for sale'],
  ['rent', 'Mietangebote', 'Properties for rent'],
  ['sell', 'Tipps für Eigentümer', 'Tips for owners'],
  ['news', 'Marktberichte & News', 'Market reports & news'],
])

/**
 * Newsletter recipients. Only `confirmed` addresses get newsletters (double opt-in, § 7 UWG):
 * the consent text, time and IP of sign-up and confirmation are stored as proof.
 */
export const NewsletterSubscribers: CollectionConfig = {
  slug: 'newsletter-subscribers',
  labels: { singular: L('Newsletter-Abonnent', 'Newsletter subscriber'), plural: L('Newsletter-Abonnenten', 'Newsletter subscribers') },
  admin: { useAsTitle: 'email', defaultColumns: ['email', 'status', 'locale', 'interests', 'confirmedAt'], group: L('Marketing', 'Marketing') },
  defaultSort: '-createdAt',
  access: { read: staff, create: admins, update: staff, delete: admins },
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (data.email) data.email = String(data.email).trim().toLowerCase()
        return data
      },
    ],
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'email', type: 'email', required: true, unique: true, index: true, label: L('E-Mail', 'E-mail') },
        { name: 'firstName', type: 'text', label: L('Vorname', 'First name') },
        {
          name: 'locale',
          type: 'select',
          defaultValue: 'de',
          label: L('Sprache', 'Language'),
          options: [
            { value: 'de', label: 'Deutsch' },
            { value: 'en', label: 'English' },
          ],
        },
      ],
    },
    { name: 'interests', type: 'select', hasMany: true, options: NEWSLETTER_INTERESTS, label: L('Interessen', 'Interests') },
    { name: 'contact', type: 'relationship', relationTo: 'contacts', label: L('Kontakt', 'Contact') },
    {
      type: 'collapsible',
      label: L('Nachweis Einwilligung', 'Proof of consent'),
      admin: { initCollapsed: true },
      fields: [
        { name: 'source', type: 'text', label: L('Quelle', 'Source'), admin: { readOnly: true } },
        { name: 'consentText', type: 'textarea', label: L('Einwilligungstext', 'Consent text'), admin: { readOnly: true } },
        {
          type: 'row',
          fields: [
            { name: 'subscribedAt', type: 'date', label: L('Angemeldet', 'Signed up'), admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
            { name: 'subscribeIp', type: 'text', label: L('IP Anmeldung', 'IP sign-up'), admin: { readOnly: true } },
            { name: 'confirmedAt', type: 'date', label: L('Bestätigt', 'Confirmed'), admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
            { name: 'confirmIp', type: 'text', label: L('IP Bestätigung', 'IP confirmation'), admin: { readOnly: true } },
          ],
        },
        { name: 'unsubscribedAt', type: 'date', label: L('Abgemeldet', 'Unsubscribed'), admin: { readOnly: true } },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      label: L('Status', 'Status'),
      options: opts([
        ['pending', 'Unbestätigt', 'Pending'],
        ['confirmed', 'Bestätigt', 'Confirmed'],
        ['unsubscribed', 'Abgemeldet', 'Unsubscribed'],
        ['bounced', 'Unzustellbar', 'Bounced'],
      ]),
      admin: { position: 'sidebar' },
    },
    { name: 'confirmToken', type: 'text', index: true, admin: { hidden: true } },
    { name: 'unsubscribeToken', type: 'text', index: true, admin: { hidden: true } },
    { name: 'lastSentAt', type: 'date', admin: { position: 'sidebar', readOnly: true }, label: L('Zuletzt gesendet', 'Last sent') },
  ],
}
