import type { CollectionConfig } from 'payload'
import { admins, isStaff } from '../access/roles'
import { L, opts } from '../i18n/config'

/** Sync state of one listing on one portal (1 row per listing × portal). Written by the sync job. */
export const PortalPublications: CollectionConfig = {
  slug: 'portal-publications',
  labels: { singular: L('Portal-Veröffentlichung', 'Portal publication'), plural: L('Sync-Status', 'Sync status') },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['listing', 'portal', 'status', 'lastAction', 'lastSyncedAt', 'lastError'],
    group: L('Portal-Sync', 'Portal sync'),
  },
  defaultSort: '-updatedAt',
  access: {
    read: ({ req }) => isStaff(req.user),
    create: admins,
    update: admins,
    delete: admins,
  },
  indexes: [{ fields: ['listing', 'portal'], unique: true }],
  fields: [
    { name: 'label', type: 'text', admin: { hidden: true } },
    { name: 'listing', type: 'relationship', relationTo: 'listings', required: true, index: true, label: L('Objekt', 'Listing') },
    { name: 'portal', type: 'relationship', relationTo: 'portals', required: true, index: true, label: L('Portal', 'Portal') },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'pending',
      label: L('Status', 'Status'),
      options: opts([
        ['pending', 'Ausstehend', 'Pending'],
        ['published', 'Veröffentlicht', 'Published'],
        ['unpublished', 'Entfernt', 'Removed'],
        ['error', 'Fehler', 'Error'],
      ]),
    },
    {
      name: 'lastAction',
      type: 'select',
      label: L('Letzte Aktion', 'Last action'),
      options: opts([
        ['publish', 'Veröffentlichen/Aktualisieren', 'Publish/update'],
        ['unpublish', 'Entfernen', 'Remove'],
      ]),
    },
    { name: 'externalId', type: 'text', label: L('Portal-ID', 'Portal ID') },
    { name: 'externalUrl', type: 'text', label: L('Link zum Inserat', 'Link to ad') },
    { name: 'lastSyncedAt', type: 'date', label: L('Zuletzt synchronisiert', 'Last synced'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'lastError', type: 'textarea', label: L('Letzter Fehler', 'Last error') },
    { name: 'testMode', type: 'checkbox', label: L('Testmodus', 'Test mode') },
    { name: 'log', type: 'json', label: L('Letzte Antwort / Details', 'Last response / details') },
  ],
}
