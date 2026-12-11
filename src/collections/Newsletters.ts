import type { CollectionConfig } from 'payload'
import { admins, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { sendNewsletterEndpoint, testNewsletterEndpoint } from '../endpoints/newsletter'
import { NEWSLETTER_INTERESTS } from './NewsletterSubscribers'

/** Newsletter campaigns: text per language plus listing cards, sent in batches to confirmed subscribers. */
export const Newsletters: CollectionConfig = {
  slug: 'newsletters',
  labels: { singular: L('Newsletter', 'Newsletter'), plural: L('Newsletter', 'Newsletters') },
  admin: { useAsTitle: 'subject', defaultColumns: ['subject', 'status', 'stats.recipients', 'sentAt'], group: L('Marketing', 'Marketing') },
  defaultSort: '-createdAt',
  access: { read: staff, create: staff, update: staff, delete: admins },
  endpoints: [sendNewsletterEndpoint, testNewsletterEndpoint],
  fields: [
    { name: 'subject', type: 'text', required: true, localized: true, label: L('Betreff', 'Subject') },
    {
      name: 'body',
      type: 'textarea',
      localized: true,
      label: L('Text', 'Text'),
      admin: { rows: 10, description: L('Leerzeile = neuer Absatz. Die Anrede wird automatisch ergänzt.', 'Blank line = new paragraph. The greeting is added automatically.') },
    },
    {
      name: 'listings',
      type: 'relationship',
      relationTo: 'listings',
      hasMany: true,
      label: L('Objekte (als Karten)', 'Listings (as cards)'),
      filterOptions: { status: { in: ['active', 'reserved', 'sold', 'rented'] } },
    },
    { name: 'closing', type: 'textarea', localized: true, label: L('Schlusstext', 'Closing text') },
    {
      type: 'row',
      fields: [
        {
          name: 'interests',
          type: 'select',
          hasMany: true,
          options: NEWSLETTER_INTERESTS,
          label: L('Nur an Interessen', 'Only for interests'),
          admin: { description: L('Leer = alle', 'Empty = everyone') },
        },
        {
          name: 'languages',
          type: 'select',
          hasMany: true,
          label: L('Nur Sprachen', 'Only languages'),
          options: [
            { value: 'de', label: 'Deutsch' },
            { value: 'en', label: 'English' },
          ],
          admin: { description: L('Leer = alle (Text fällt auf Deutsch zurück)', 'Empty = all (text falls back to German)') },
        },
      ],
    },
    { name: 'newsletterActions', type: 'ui', admin: { components: { Field: '@/components/NewsletterActions' } } },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      label: L('Status', 'Status'),
      options: opts([
        ['draft', 'Entwurf', 'Draft'],
        ['sending', 'Wird gesendet', 'Sending'],
        ['sent', 'Gesendet', 'Sent'],
      ]),
      admin: { position: 'sidebar', readOnly: true },
    },
    { name: 'sentAt', type: 'date', label: L('Gesendet am', 'Sent'), admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    {
      name: 'stats',
      type: 'group',
      label: L('Versand', 'Delivery'),
      admin: { position: 'sidebar' },
      fields: [
        { name: 'recipients', type: 'number', defaultValue: 0, label: L('Empfänger', 'Recipients'), admin: { readOnly: true } },
        { name: 'queued', type: 'number', defaultValue: 0, label: L('In Warteschlange', 'Queued'), admin: { readOnly: true } },
        { name: 'lastSubscriberId', type: 'number', admin: { hidden: true } },
      ],
    },
  ],
}
