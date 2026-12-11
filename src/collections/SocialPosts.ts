import type { CollectionConfig } from 'payload'
import { admins, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { publishSocialPostEndpoint, regenerateSocialImageEndpoint } from '../endpoints/social'

export const SOCIAL_CHANNELS = opts([
  ['facebook', 'Facebook-Seite', 'Facebook page'],
  ['instagram', 'Instagram (Business)', 'Instagram (business)'],
])

/**
 * Social media posts for listings. Drafts are created automatically (new listing, price drop,
 * reserved, sold/rented) and only go out after someone publishes or schedules them.
 */
export const SocialPosts: CollectionConfig = {
  slug: 'social-posts',
  labels: { singular: L('Social-Media-Post', 'Social media post'), plural: L('Social Media', 'Social media') },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['label', 'listing', 'status', 'scheduledAt', 'publishedAt'],
    group: L('Marketing', 'Marketing'),
  },
  defaultSort: '-createdAt',
  access: { read: staff, create: staff, update: staff, delete: admins },
  endpoints: [publishSocialPostEndpoint, regenerateSocialImageEndpoint],
  hooks: {
    beforeChange: [
      ({ data, originalDoc }) => {
        const m = { ...originalDoc, ...data }
        data.label = `${(m.text ?? '').split('\n')[0].slice(0, 60)}`
        // scheduling = approval
        if (m.scheduledAt && m.status === 'draft' && data.scheduledAt && data.scheduledAt !== originalDoc?.scheduledAt) data.status = 'scheduled'
        return data
      },
    ],
  },
  fields: [
    { name: 'label', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'listing', type: 'relationship', relationTo: 'listings', index: true, label: L('Objekt', 'Listing') },
        {
          name: 'kind',
          type: 'select',
          defaultValue: 'new',
          label: L('Anlass', 'Occasion'),
          options: opts([
            ['new', 'Neu im Angebot', 'New listing'],
            ['priceDrop', 'Preis gesenkt', 'Price reduced'],
            ['reserved', 'Reserviert', 'Reserved'],
            ['sold', 'Verkauft / vermietet', 'Sold / let'],
            ['openHouse', 'Besichtigungstermin', 'Open house'],
          ]),
        },
        {
          name: 'language',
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
    { name: 'text', type: 'textarea', required: true, maxLength: 2200, label: L('Text', 'Text'), admin: { rows: 12 } },
    { name: 'image', type: 'upload', relationTo: 'media', label: L('Bild (1080×1080)', 'Image (1080×1080)') },
    { name: 'channels', type: 'select', hasMany: true, options: SOCIAL_CHANNELS, defaultValue: ['facebook', 'instagram'], label: L('Kanäle', 'Channels') },
    {
      name: 'results',
      type: 'array',
      label: L('Ergebnis', 'Result'),
      admin: { readOnly: true, condition: (d) => Boolean(d?.results?.length) },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'channel', type: 'text' },
            { name: 'ok', type: 'checkbox' },
            { name: 'externalId', type: 'text' },
            { name: 'url', type: 'text' },
            { name: 'error', type: 'text' },
            { name: 'at', type: 'date' },
          ],
        },
      ],
    },
    // sidebar
    {
      name: 'status',
      type: 'select',
      defaultValue: 'draft',
      required: true,
      index: true,
      label: L('Status', 'Status'),
      options: opts([
        ['draft', 'Entwurf', 'Draft'],
        ['scheduled', 'Geplant', 'Scheduled'],
        ['published', 'Veröffentlicht', 'Published'],
        ['failed', 'Fehler', 'Failed'],
      ]),
      admin: { position: 'sidebar' },
    },
    { name: 'socialActions', type: 'ui', admin: { position: 'sidebar', components: { Field: '@/components/SocialPostActions' } } },
    {
      name: 'scheduledAt',
      type: 'date',
      label: L('Geplant für', 'Scheduled for'),
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime' }, description: L('Setzen = freigeben und zu diesem Zeitpunkt posten', 'Set = approve and post at this time') },
    },
    { name: 'publishedAt', type: 'date', label: L('Veröffentlicht am', 'Published'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'provider', type: 'text', label: L('Anbieter', 'Provider'), admin: { position: 'sidebar', readOnly: true } },
  ],
}
