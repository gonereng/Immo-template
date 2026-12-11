import type { CollectionConfig } from 'payload'
import { backOffice, staff } from '../access/roles'
import { L, opts } from '../i18n/config'

export const PLACEHOLDER_HELP =
  '{{greeting}}, {{contact.firstName}}, {{contact.lastName}}, {{contact.name}}, {{contact.email}}, ' +
  '{{listing.title}}, {{listing.referenceNumber}}, {{listing.url}}, {{listing.price}}, {{listing.city}}, ' +
  '{{agent.name}}, {{agent.phone}}, {{agent.mobile}}, {{agent.email}}, {{agency.name}}, {{agency.phone}}, {{viewing.date}}'

/** Reusable e-mail texts with placeholders, per language. */
export const EmailTemplates: CollectionConfig = {
  slug: 'email-templates',
  labels: { singular: L('E-Mail-Vorlage', 'E-mail template'), plural: L('E-Mail-Vorlagen', 'E-mail templates') },
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'category', 'updatedAt'], group: L('Kommunikation', 'Communication') },
  access: { read: staff, create: backOffice, update: backOffice, delete: backOffice },
  fields: [
    { name: 'name', type: 'text', required: true, label: L('Name', 'Name') },
    {
      name: 'category',
      type: 'select',
      label: L('Kategorie', 'Category'),
      options: opts([
        ['enquiry', 'Anfrage beantworten', 'Answer enquiry'],
        ['viewing', 'Besichtigung', 'Viewing'],
        ['followUp', 'Nachfassen', 'Follow-up'],
        ['rejection', 'Absage', 'Rejection'],
        ['owner', 'Eigentümer', 'Owner'],
        ['other', 'Sonstige', 'Other'],
      ]),
    },
    { name: 'subject', type: 'text', required: true, localized: true, label: L('Betreff', 'Subject') },
    {
      name: 'body',
      type: 'textarea',
      required: true,
      localized: true,
      label: L('Text', 'Text'),
      admin: { rows: 12, description: `Platzhalter / placeholders: ${PLACEHOLDER_HELP}` },
    },
    { name: 'attachExpose', type: 'checkbox', defaultValue: false, label: L('Exposé anhängen (wenn Objekt verknüpft)', 'Attach Exposé (if a listing is linked)') },
  ],
}
