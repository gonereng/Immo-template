import type { CollectionConfig } from 'payload'
import { admins, isAdminUser, isStaff } from '../access/roles'
import { L } from '../i18n/config'

/** Busy times imported from agents' external calendars (Google, Outlook, iCloud …). Replaced on every import. */
export const CalendarBusy: CollectionConfig = {
  slug: 'calendar-busy',
  labels: { singular: L('Belegte Zeit', 'Busy time'), plural: L('Kalender (extern)', 'External calendar') },
  admin: {
    useAsTitle: 'summary',
    defaultColumns: ['user', 'start', 'end', 'summary', 'source'],
    group: L('CRM', 'CRM'),
  },
  defaultSort: 'start',
  access: {
    read: ({ req }) => (isAdminUser(req.user) ? true : isStaff(req.user) ? { user: { equals: req.user!.id } } : false),
    create: admins,
    update: admins,
    delete: admins,
  },
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true, label: L('Benutzer', 'User') },
    { name: 'start', type: 'date', required: true, index: true, label: L('Beginn', 'Start'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'end', type: 'date', required: true, index: true, label: L('Ende', 'End'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'summary', type: 'text', label: L('Titel', 'Title') },
    { name: 'source', type: 'text', label: L('Kalender', 'Calendar') },
  ],
}
