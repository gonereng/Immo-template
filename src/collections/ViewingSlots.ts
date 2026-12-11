import type { CollectionConfig } from 'payload'
import { staff } from '../access/roles'
import { L } from '../i18n/config'
import { relId } from '../lib/http'

/**
 * Bookable viewing times for a listing. Capacity 1 = private viewing, more = open house.
 * Prospects book them on the website (POST /api/public/bookings); each booking is a viewing.
 */
export const ViewingSlots: CollectionConfig = {
  slug: 'viewing-slots',
  labels: { singular: L('Buchbarer Termin', 'Bookable slot'), plural: L('Buchbare Termine', 'Bookable slots') },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['start', 'listing', 'agent', 'capacity', 'bookedCount'],
    group: L('CRM', 'CRM'),
  },
  defaultSort: 'start',
  access: { read: staff, create: staff, update: staff, delete: staff },
  hooks: {
    beforeChange: [
      async ({ data, req, originalDoc }) => {
        const merged = { ...originalDoc, ...data }
        if (merged.start && !merged.end) data.end = new Date(new Date(merged.start).getTime() + 30 * 60_000).toISOString()
        if (!merged.agent && merged.listing) {
          const listing = await req.payload.findByID({ collection: 'listings', id: relId(merged.listing)!, depth: 0, overrideAccess: true, req })
          data.agent = relId(listing.agent)
        }
        data.label = merged.start ? new Date(merged.start).toISOString().slice(0, 16).replace('T', ' ') : ''
        return data
      },
    ],
  },
  fields: [
    { name: 'label', type: 'text', admin: { hidden: true } },
    { name: 'listing', type: 'relationship', relationTo: 'listings', required: true, index: true, label: L('Objekt', 'Listing') },
    {
      type: 'row',
      fields: [
        { name: 'start', type: 'date', required: true, index: true, label: L('Beginn', 'Start'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'end', type: 'date', label: L('Ende', 'End'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'capacity', type: 'number', defaultValue: 1, min: 1, label: L('Plätze', 'Places') },
      ],
    },
    { name: 'agent', type: 'relationship', relationTo: 'users', label: L('Makler', 'Agent') },
    { name: 'meetingPoint', type: 'text', label: L('Treffpunkt', 'Meeting point') },
    {
      name: 'bookings',
      type: 'join',
      collection: 'viewings',
      on: 'slot',
      label: L('Buchungen', 'Bookings'),
    },
  ],
}
