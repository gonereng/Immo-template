import crypto from 'crypto'
import type { CollectionConfig } from 'payload'
import { assignedOrUnassigned, deleteAdminOnly, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { relId } from '../lib/http'
import { logActivity } from '../services/activity'
import { sendViewingEmail } from '../services/notifications'
import { findConflicts } from '../services/calendar'
import { ValidationError } from 'payload'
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
      async ({ data, req, originalDoc, context }) => {
        if (!originalDoc?.cancelToken && !data.cancelToken) data.cancelToken = crypto.randomBytes(18).toString('base64url')
        if (data.start && !data.end) data.end = new Date(new Date(data.start).getTime() + 45 * 60_000).toISOString()
        const [listing, contact] = await Promise.all([
          data.listing ? req.payload.findByID({ collection: 'listings', id: relId(data.listing)!, depth: 0, overrideAccess: true, req }) : null,
          data.contact ? req.payload.findByID({ collection: 'contacts', id: relId(data.contact)!, depth: 0, overrideAccess: true, req }) : null,
        ])
        data.title = [contact?.displayName, listing?.referenceNumber].filter(Boolean).join(' @ ') || 'Besichtigung'
        if (!data.agent && listing?.agent) data.agent = relId(listing.agent)

        // double-booking check (other viewings + the agent's external calendars)
        const merged = { ...originalDoc, ...data }
        const timeChanged = !originalDoc || data.start !== originalDoc.start || data.end !== originalDoc.end || relId(data.agent) !== relId(originalDoc.agent)
        const active = ['scheduled', 'confirmed'].includes(merged.status ?? 'scheduled')
        if (timeChanged && active && merged.agent && !merged.ignoreConflicts && !context.skipConflictCheck) {
          const conflicts = await findConflicts(req, relId(merged.agent) as number, new Date(merged.start), new Date(merged.end), originalDoc?.id)
          if (conflicts.length) {
            const list = conflicts
              .slice(0, 3)
              .map((c) => `${new Date(c.start).toLocaleString('de-DE', { timeZone: process.env.TZ_DISPLAY || 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' })} ${c.summary}`)
              .join('; ')
            throw new ValidationError({
              collection: 'viewings',
              errors: [
                {
                  path: 'start',
                  message: `Terminkonflikt / time conflict: ${list}. „Konflikt ignorieren“ aktivieren, um trotzdem zu speichern. / Tick "ignore conflict" to save anyway.`,
                },
              ],
            })
          }
        }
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
      name: 'slot',
      type: 'relationship',
      relationTo: 'viewing-slots',
      index: true,
      label: L('Gebuchter Termin', 'Booked slot'),
      admin: { position: 'sidebar', readOnly: true, condition: (data) => Boolean(data?.slot) },
    },
    {
      name: 'bookedOnline',
      type: 'checkbox',
      defaultValue: false,
      label: L('Online gebucht', 'Booked online'),
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'reminderSentAt',
      type: 'date',
      label: L('Erinnerung gesendet', 'Reminder sent'),
      admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
    { name: 'cancelToken', type: 'text', index: true, admin: { hidden: true } },
    {
      name: 'ignoreConflicts',
      type: 'checkbox',
      defaultValue: false,
      label: L('Terminkonflikt ignorieren', 'Ignore time conflict'),
      admin: { position: 'sidebar' },
    },
    {
      name: 'sendConfirmation',
      type: 'checkbox',
      defaultValue: true,
      label: L('Bestätigung per E-Mail senden (inkl. Kalender)', 'Send e-mail confirmation (with calendar file)'),
      admin: { position: 'sidebar' },
    },
  ],
}
