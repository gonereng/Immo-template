import type { CollectionConfig } from 'payload'
import { admins, isStaff, staff } from '../access/roles'
import { L, opts } from '../i18n/config'

/** Timeline of everything that happened: calls, e-mails, status changes, portal syncs, … */
export const Activities: CollectionConfig = {
  slug: 'activities',
  labels: { singular: L('Aktivität', 'Activity'), plural: L('Aktivitäten', 'Activities') },
  admin: {
    useAsTitle: 'summary',
    defaultColumns: ['createdAt', 'type', 'summary', 'contact', 'listing', 'user'],
    group: L('CRM', 'CRM'),
  },
  defaultSort: '-createdAt',
  access: {
    read: ({ req }) => isStaff(req.user),
    create: staff,
    update: ({ req }) => (req.user ? { user: { equals: req.user.id } } : false),
    delete: admins,
  },
  hooks: {
    beforeChange: [
      ({ data, req, operation }) => {
        if (operation === 'create' && !data.user && req.user) data.user = req.user.id
        return data
      },
    ],
  },
  fields: [
    {
      name: 'type',
      type: 'select',
      required: true,
      defaultValue: 'note',
      label: L('Art', 'Type'),
      options: opts([
        ['note', 'Notiz', 'Note'],
        ['call', 'Anruf', 'Call'],
        ['email', 'E-Mail', 'E-mail'],
        ['meeting', 'Termin', 'Meeting'],
        ['viewing', 'Besichtigung', 'Viewing'],
        ['statusChange', 'Statusänderung', 'Status change'],
        ['portalSync', 'Portal-Sync', 'Portal sync'],
        ['match', 'Suchauftrag-Treffer', 'Search match'],
        ['system', 'System', 'System'],
      ]),
    },
    { name: 'summary', type: 'text', required: true, label: L('Zusammenfassung', 'Summary') },
    { name: 'body', type: 'textarea', label: L('Details', 'Details') },
    {
      type: 'row',
      fields: [
        { name: 'lead', type: 'relationship', relationTo: 'leads', label: L('Lead', 'Lead') },
        { name: 'contact', type: 'relationship', relationTo: 'contacts', label: L('Kontakt', 'Contact') },
        { name: 'listing', type: 'relationship', relationTo: 'listings', label: L('Objekt', 'Listing') },
      ],
    },
    { name: 'user', type: 'relationship', relationTo: 'users', label: L('Benutzer', 'User'), admin: { position: 'sidebar' } },
    { name: 'attachment', type: 'relationship', relationTo: 'documents', label: L('Anhang (z. B. Sprachnotiz)', 'Attachment (e.g. voice note)'), admin: { position: 'sidebar' } },
  ],
}
