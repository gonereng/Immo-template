import type { CollectionConfig } from 'payload'
import { assignedOrUnassigned, deleteAdminOnly, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { relId } from '../lib/http'
import { inviteApplicationEndpoint } from '../endpoints/applications'
import { createDealFromLeadEndpoint } from '../endpoints/deals'
import { leadSignatureEndpoint } from '../endpoints/signatures'
import { leadAiReplyEndpoint, leadAiSummaryEndpoint } from '../endpoints/aiAssist'
import { logActivity } from '../services/activity'
import { notifyNewLead, sendLeadAcknowledgement } from '../services/notifications'

export const LEAD_STATUSES = opts([
  ['new', 'Neu', 'New'],
  ['contacted', 'Kontaktiert', 'Contacted'],
  ['qualified', 'Qualifiziert', 'Qualified'],
  ['viewing', 'Besichtigung', 'Viewing'],
  ['offer', 'Angebot / Verhandlung', 'Offer / negotiation'],
  ['won', 'Abschluss', 'Won'],
  ['lost', 'Verloren', 'Lost'],
])

export const LEAD_SOURCES = opts([
  ['website', 'Website', 'Website'],
  ['immoscout24', 'ImmoScout24', 'ImmoScout24'],
  ['immowelt', 'Immowelt', 'Immowelt'],
  ['kleinanzeigen', 'Kleinanzeigen', 'Kleinanzeigen'],
  ['willhaben', 'willhaben', 'willhaben'],
  ['homegate', 'Homegate', 'Homegate'],
  ['kyero', 'Kyero', 'Kyero'],
  ['idealista', 'idealista', 'idealista'],
  ['otherPortal', 'Anderes Portal', 'Other portal'],
  ['phone', 'Telefon', 'Phone'],
  ['email', 'E-Mail', 'E-mail'],
  ['walkIn', 'Laufkundschaft', 'Walk-in'],
  ['referral', 'Empfehlung', 'Referral'],
  ['sign', 'Bauschild / Aushang', 'Sign / poster'],
  ['other', 'Sonstige', 'Other'],
])

export const Leads: CollectionConfig = {
  slug: 'leads',
  labels: { singular: L('Lead / Anfrage', 'Lead'), plural: L('Leads / Anfragen', 'Leads') },
  admin: {
    useAsTitle: 'subject',
    defaultColumns: ['subject', 'contact', 'listing', 'status', 'source', 'assignedTo', 'createdAt'],
    group: L('CRM', 'CRM'),
  },
  endpoints: [inviteApplicationEndpoint, createDealFromLeadEndpoint, leadSignatureEndpoint, leadAiReplyEndpoint, leadAiSummaryEndpoint],
  access: {
    read: assignedOrUnassigned(),
    create: staff,
    update: assignedOrUnassigned(),
    delete: deleteAdminOnly,
  },
  hooks: {
    beforeChange: [
      async ({ data, req, operation, originalDoc }) => {
        if (operation === 'create' && !data.assignedTo && data.listing) {
          const listing = await req.payload.findByID({
            collection: 'listings',
            id: relId(data.listing)!,
            depth: 0,
            overrideAccess: true,
            req,
          })
          if (listing?.agent) data.assignedTo = relId(listing.agent)
        }
        if (!data.subject) {
          const contact = data.contact
            ? await req.payload.findByID({ collection: 'contacts', id: relId(data.contact)!, depth: 0, overrideAccess: true, req })
            : null
          data.subject = `${contact?.displayName ?? 'Lead'}${data.type ? ` – ${data.type}` : ''}`
        }
        if (data.status && data.status !== originalDoc?.status) data.statusChangedAt = new Date().toISOString()
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req, context }) => {
        if (operation === 'create') {
          await logActivity(req, {
            type: 'system',
            summary: `Lead erstellt (${doc.source ?? 'unbekannt'}) / Lead created`,
            lead: doc.id,
            contact: relId(doc.contact),
            listing: relId(doc.listing),
          })
          if (!context.skipNotifications) {
            await notifyNewLead(req, doc)
            if (context.sendAcknowledgement) await sendLeadAcknowledgement(req, doc)
          }
        } else if (previousDoc && doc.status !== previousDoc.status) {
          await logActivity(req, {
            type: 'statusChange',
            summary: `Status: ${previousDoc.status} → ${doc.status}`,
            lead: doc.id,
            contact: relId(doc.contact),
            listing: relId(doc.listing),
          })
        }
        return doc
      },
    ],
  },
  fields: [
    { name: 'subject', type: 'text', label: L('Betreff', 'Subject') },
    {
      type: 'row',
      fields: [
        { name: 'contact', type: 'relationship', relationTo: 'contacts', required: true, label: L('Kontakt', 'Contact') },
        { name: 'listing', type: 'relationship', relationTo: 'listings', label: L('Objekt', 'Listing') },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'type',
          type: 'select',
          defaultValue: 'buy',
          label: L('Anliegen', 'Intent'),
          options: opts([
            ['buy', 'Kaufen', 'Buy'],
            ['rent', 'Mieten', 'Rent'],
            ['sell', 'Verkaufen (Akquise)', 'Sell (acquisition)'],
            ['letOut', 'Vermieten (Akquise)', 'Let out (acquisition)'],
            ['valuation', 'Bewertung', 'Valuation'],
            ['other', 'Sonstiges', 'Other'],
          ]),
        },
        { name: 'source', type: 'select', defaultValue: 'website', label: L('Quelle', 'Source'), options: LEAD_SOURCES },
        {
          name: 'priority',
          type: 'select',
          defaultValue: 'normal',
          label: L('Priorität', 'Priority'),
          options: opts([
            ['low', 'Niedrig', 'Low'],
            ['normal', 'Normal', 'Normal'],
            ['high', 'Hoch', 'High'],
          ]),
        },
      ],
    },
    { name: 'message', type: 'textarea', label: L('Nachricht', 'Message') },
    {
      type: 'row',
      fields: [
        { name: 'budget', type: 'number', min: 0, label: L('Budget (€)', 'Budget (€)') },
        {
          name: 'financing',
          type: 'select',
          label: L('Finanzierung', 'Financing'),
          options: opts([
            ['cash', 'Eigenkapital', 'Cash'],
            ['approved', 'Finanzierung bestätigt', 'Financing approved'],
            ['inProgress', 'In Klärung', 'In progress'],
            ['unknown', 'Unbekannt', 'Unknown'],
          ]),
        },
      ],
    },
    {
      name: 'lostReason',
      type: 'text',
      label: L('Grund (verloren)', 'Reason lost'),
      admin: { condition: (data) => data?.status === 'lost' },
    },
    { name: 'externalId', type: 'text', index: true, label: L('Externe ID (Portal)', 'External ID (portal)'), admin: { readOnly: true } },
    {
      name: 'composeEmail',
      type: 'ui',
      admin: { components: { Field: '@/components/ComposeEmail' } },
    },
    {
      name: 'inviteApplication',
      type: 'ui',
      admin: { position: 'sidebar', components: { Field: '@/components/LeadActions' } },
    },
    {
      name: 'aiSummaryView',
      type: 'ui',
      admin: { position: 'sidebar', components: { Field: '@/components/LeadAiSummary' } },
    },
    {
      name: 'messages',
      type: 'join',
      collection: 'messages',
      on: 'lead',
      label: L('E-Mails', 'E-mails'),
      defaultSort: '-createdAt',
      admin: { defaultColumns: ['direction', 'subject', 'status', 'sentAt'] },
    },
    {
      name: 'activities',
      type: 'join',
      collection: 'activities',
      on: 'lead',
      label: L('Verlauf', 'History'),
      defaultSort: '-createdAt',
    },
    // sidebar
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'new',
      index: true,
      label: L('Status', 'Status'),
      options: LEAD_STATUSES,
      admin: { position: 'sidebar' },
    },
    { name: 'assignedTo', type: 'relationship', relationTo: 'users', label: L('Zuständig', 'Assigned to'), admin: { position: 'sidebar' } },
    {
      name: 'nextFollowUp',
      type: 'date',
      label: L('Nächste Wiedervorlage', 'Next follow-up'),
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    { name: 'statusChangedAt', type: 'date', admin: { position: 'sidebar', readOnly: true }, label: L('Status geändert', 'Status changed') },
    {
      // written by "AI summary" (services/aiAssist.ts), shown in LeadActions
      name: 'aiSummary',
      type: 'group',
      label: L('KI-Zusammenfassung', 'AI summary'),
      admin: { hidden: true },
      access: { create: () => false, update: () => false },
      fields: [
        { name: 'text', type: 'textarea' },
        { name: 'nextSteps', type: 'textarea' },
        { name: 'temperature', type: 'select', options: ['hot', 'warm', 'cold'] },
        { name: 'generatedAt', type: 'date' },
        { name: 'provider', type: 'text' },
      ],
    },
  ],
}
