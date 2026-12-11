import type { Access, CollectionConfig, Where } from 'payload'
import { admins, isAdminUser, isStaff, hasRole } from '../access/roles'

/** Agents see messages they sent and those of their own or unassigned conversations; back office sees all. */
const ownOrUnassigned: Access = ({ req }) => {
  if (!isStaff(req.user)) return false
  if (isAdminUser(req.user) || hasRole(req.user, 'assistant')) return true
  const where: Where = { or: [{ user: { equals: req.user!.id } }, { assignedTo: { equals: req.user!.id } }, { assignedTo: { exists: false } }] }
  return where
}
import { L, opts } from '../i18n/config'
import { messageEndpoints } from '../endpoints/messages'

/** E-mails sent from and received into the CRM. Replies are matched to the conversation automatically. */
export const Messages: CollectionConfig = {
  slug: 'messages',
  labels: { singular: L('Nachricht', 'Message'), plural: L('Nachrichten', 'Messages') },
  admin: {
    useAsTitle: 'subject',
    defaultColumns: ['direction', 'subject', 'contact', 'status', 'createdAt'],
    group: L('Kommunikation', 'Communication'),
  },
  defaultSort: '-createdAt',
  endpoints: messageEndpoints,
  access: { read: ownOrUnassigned, update: ownOrUnassigned, create: admins, delete: admins },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'direction',
          type: 'select',
          required: true,
          label: L('Richtung', 'Direction'),
          options: opts([
            ['out', 'Gesendet', 'Sent'],
            ['in', 'Empfangen', 'Received'],
          ]),
        },
        {
          name: 'status',
          type: 'select',
          defaultValue: 'queued',
          label: L('Status', 'Status'),
          options: opts([
            ['queued', 'In Warteschlange', 'Queued'],
            ['sent', 'Gesendet', 'Sent'],
            ['failed', 'Fehlgeschlagen', 'Failed'],
            ['received', 'Empfangen', 'Received'],
          ]),
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'from', type: 'text', label: L('Von', 'From') },
        { name: 'to', type: 'text', label: L('An', 'To') },
      ],
    },
    { name: 'subject', type: 'text', label: L('Betreff', 'Subject') },
    { name: 'text', type: 'textarea', label: L('Text', 'Text'), admin: { rows: 14 } },
    { name: 'error', type: 'text', label: L('Fehler', 'Error'), admin: { condition: (d) => d?.status === 'failed' } },
    { name: 'attachmentNames', type: 'text', label: L('Anhänge', 'Attachments') },
    { name: 'contact', type: 'relationship', relationTo: 'contacts', index: true, label: L('Kontakt', 'Contact'), admin: { position: 'sidebar' } },
    { name: 'lead', type: 'relationship', relationTo: 'leads', index: true, label: L('Lead', 'Lead'), admin: { position: 'sidebar' } },
    { name: 'listing', type: 'relationship', relationTo: 'listings', index: true, label: L('Objekt', 'Listing'), admin: { position: 'sidebar' } },
    { name: 'user', type: 'relationship', relationTo: 'users', label: L('Gesendet von', 'Sent by'), admin: { position: 'sidebar' } },
    { name: 'assignedTo', type: 'relationship', relationTo: 'users', label: L('Zuständig', 'Assigned to'), admin: { position: 'sidebar' } },
    { name: 'replyTo', type: 'relationship', relationTo: 'messages', label: L('Antwort auf', 'Reply to'), admin: { position: 'sidebar' } },
    { name: 'messageId', type: 'text', index: true, label: 'Message-ID', admin: { position: 'sidebar', readOnly: true } },
    { name: 'sentAt', type: 'date', label: L('Zeitpunkt', 'Date'), admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'read', type: 'checkbox', defaultValue: false, label: L('Gelesen', 'Read'), admin: { position: 'sidebar' } },
  ],
}
