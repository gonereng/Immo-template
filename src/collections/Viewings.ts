import type { CollectionConfig } from 'payload'
import { assignedOrUnassigned, deleteAdminOnly, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { relId } from '../lib/http'
import { logActivity } from '../services/activity'
import { sendViewingEmail } from '../services/notifications'
import { viewingIcsEndpoint } from '../endpoints/staff'

const EARLY_LEAD_STATUSES = ['new', 'contacted', 'qualified']

export const Viewings: CollectionConfig = {
  slug: 'viewings',
  labels: { singular: L('Besichtigung', 'Viewing'), plural: L('Besichtigungen', 'Viewings') },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['start', 'listing', 'contact', 'agent', 'status'],
    group: L('CRM', 'CRM'),
  },
  defaultSort: 'start',
  endpoints: [viewingIcsEndpoint],
  access: {
    read: assignedOrUnassigned('agent'),
    create: staff,
    update: assignedOrUnassigned('agent'),
    delete: deleteAdminOnly,
  },
  hooks: {
    beforeChange: [
      async ({ data, req }) => {
        if (data.start && !data.end) data.end = new Date(new Date(data.start).getTime() + 45 * 60_000).toISOString()
        const [listing, contact] = await Promise.all([
          data.listing ? req.payload.findByID({ collection: 'listings', id: relId(data.listing)!, depth: 0, overrideAccess: true, req }) : null,
          data.contact ? req.payload.findByID({ collection: 'contacts', id: relId(data.contact)!, depth: 0, overrideAccess: true, req }) : null,
        ])
        data.title = [contact?.displayName, listing?.referenceNumber].filter(Boolean).join(' @ ') || 'Besichtigung'
        if (!data.agent && listing?.agent) data.agent = relId(listing.agent)
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req, context }) => {
        const listingId = relId(doc.listing)
        const contactId = relId(doc.contact)
        if (operation === 'create') {
          await logActivity(req, {
            type: 'viewing',
            summary: `Besichtigung geplant / Viewing scheduled: ${new Date(doc.start).toISOString()}`,
            lead: relId(doc.lead),
            contact: contactId,
            listing: listingId,
          })
          // Move the lead forward in the pipeline.
          if (doc.lead) {
            const lead = await req.payload.findByID({ collection: 'leads', id: relId(doc.lead)!, depth: 0, overrideAccess: true, req })
            if (lead && EARLY_LEAD_STATUSES.includes(lead.status)) {
              await req.payload.update({ collection: 'leads', id: lead.id, data: { status: 'viewing' }, overrideAccess: true, req })
            }
          }
          if (doc.sendConfirmation && !context.skipNotifications) await sendViewingEmail(req, doc, 'confirmed')
        } else if (previousDoc?.status !== doc.status && doc.status === 'cancelled') {
          if (doc.sendConfirmation && !context.skipNotifications) await sendViewingEmail(req, doc, 'cancelled')
          await logActivity(req, { type: 'viewing', summary: 'Besichtigung abgesagt / Viewing cancelled', contact: contactId, listing: listingId, lead: relId(doc.lead) })
        }
        return doc
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'listing', type: 'relationship', relationTo: 'listings', required: true, label: L('Objekt', 'Listing') },
        { name: 'contact', type: 'relationship', relationTo: 'contacts', required: true, label: L('Interessent', 'Prospect') },
        { name: 'lead', type: 'relationship', relationTo: 'leads', label: L('Lead', 'Lead') },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'start', type: 'date', required: true, label: L('Beginn', 'Start'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'end', type: 'date', label: L('Ende', 'End'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
      ],
    },
    {
      name: 'type',
      type: 'select',
      defaultValue: 'single',
      label: L('Art', 'Type'),
      options: opts([
        ['single', 'Einzelbesichtigung', 'Private viewing'],
        ['group', 'Sammelbesichtigung', 'Group viewing'],
        ['openHouse', 'Open House', 'Open house'],
        ['virtual', 'Virtuell / Video', 'Virtual / video'],
      ]),
    },
    { name: 'meetingPoint', type: 'text', label: L('Treffpunkt', 'Meeting point') },
    { name: 'notes', type: 'textarea', label: L('Notizen', 'Notes') },
    {
      name: 'feedback',
      type: 'group',
      label: L('Feedback nach Besichtigung', 'Feedback after viewing'),
      admin: { condition: (data) => data?.status === 'done' },
      fields: [
        {
          name: 'interest',
          type: 'select',
          label: L('Interesse', 'Interest'),
          options: opts([
            ['high', 'Hoch', 'High'],
            ['medium', 'Mittel', 'Medium'],
            ['low', 'Gering', 'Low'],
            ['none', 'Kein Interesse', 'None'],
          ]),
        },
        { name: 'comment', type: 'textarea', label: L('Kommentar', 'Comment') },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'scheduled',
      label: L('Status', 'Status'),
      options: opts([
        ['scheduled', 'Geplant', 'Scheduled'],
        ['confirmed', 'Bestätigt', 'Confirmed'],
        ['done', 'Durchgeführt', 'Done'],
        ['cancelled', 'Abgesagt', 'Cancelled'],
        ['noShow', 'Nicht erschienen', 'No-show'],
      ]),
      admin: { position: 'sidebar' },
    },
    { name: 'agent', type: 'relationship', relationTo: 'users', label: L('Makler', 'Agent'), admin: { position: 'sidebar' } },
    {
      name: 'sendConfirmation',
      type: 'checkbox',
      defaultValue: true,
      label: L('Bestätigung per E-Mail senden (inkl. Kalender)', 'Send e-mail confirmation (with calendar file)'),
      admin: { position: 'sidebar' },
    },
  ],
}
