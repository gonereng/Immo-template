import type { CollectionConfig } from 'payload'
import { admins, isStaff } from '../access/roles'
import { L } from '../i18n/config'
import { importStatsEndpoint } from '../endpoints/analytics'

/**
 * Daily figures per listing and channel ("website", or a portal name such as "ImmoScout24").
 * Website views are counted by POST /api/public/track; portal figures are imported
 * (see the portal statistics feature). One row per listing × day × channel.
 */
export const ListingStats: CollectionConfig = {
  slug: 'listing-stats',
  labels: { singular: L('Objekt-Statistik', 'Listing statistic'), plural: L('Objekt-Statistiken', 'Listing statistics') },
  admin: {
    useAsTitle: 'day',
    defaultColumns: ['listing', 'day', 'channel', 'views', 'enquiries', 'favourites'],
    group: L('Immobilien', 'Real estate'),
    components: { beforeListTable: ['@/components/StatsImport'] },
  },
  defaultSort: '-day',
  endpoints: [importStatsEndpoint],
  access: { read: ({ req }) => isStaff(req.user), create: admins, update: admins, delete: admins },
  indexes: [{ fields: ['listing', 'day', 'channel'], unique: true }],
  fields: [
    { name: 'listing', type: 'relationship', relationTo: 'listings', required: true, index: true, label: L('Objekt', 'Listing') },
    { name: 'day', type: 'text', required: true, index: true, label: L('Tag (JJJJ-MM-TT)', 'Day (YYYY-MM-DD)') },
    { name: 'channel', type: 'text', required: true, defaultValue: 'website', label: L('Kanal', 'Channel') },
    { name: 'views', type: 'number', defaultValue: 0, label: L('Aufrufe', 'Views') },
    { name: 'enquiries', type: 'number', defaultValue: 0, label: L('Anfragen (laut Portal)', 'Enquiries (as reported)') },
    { name: 'favourites', type: 'number', defaultValue: 0, label: L('Merkzettel', 'Saved / favourites') },
  ],
}
