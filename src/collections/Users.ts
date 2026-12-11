import type { CollectionConfig } from 'payload'
import { admins, adminField, isAdminUser, isStaff } from '../access/roles'
import type { FieldAccess } from 'payload'
import { L, opts } from '../i18n/config'
import { newCalendarToken } from '../services/calendar'

/** Field readable/editable only by the user themself or an admin. */
const selfOrAdmin: FieldAccess = ({ req, doc, id }) => isAdminUser(req.user) || (req.user != null && String(req.user.id) === String(doc?.id ?? id))

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: L('Benutzer', 'User'), plural: L('Benutzer', 'Users') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'email', 'role', 'active'],
    group: L('Einstellungen', 'Settings'),
  },
  auth: {
    // API keys let the Astro site (or n8n, Zapier, …) call the API as a technical user.
    useAPIKey: true,
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000,
    tokenExpiration: 60 * 60 * 8,
    cookies: {
      sameSite: 'Lax',
      secure: process.env.NODE_ENV === 'production',
    },
  },
  access: {
    // Everyone on staff can see colleagues (needed for assigning leads); only admins manage users.
    read: ({ req }) => isStaff(req.user),
    create: async ({ req }) => {
      if (isAdminUser(req.user)) return true
      // Allow creating the very first user (bootstrap via /admin/create-first-user).
      const { totalDocs } = await req.payload.count({ collection: 'users', overrideAccess: true })
      return totalDocs === 0
    },
    update: ({ req }) => (isAdminUser(req.user) ? true : req.user ? { id: { equals: req.user.id } } : false),
    delete: admins,
    admin: ({ req }) => isStaff(req.user),
  },
  hooks: {
    beforeChange: [
      async ({ req, operation, data, originalDoc }) => {
        const merged = { ...originalDoc, ...data }
        data.name = [merged.firstName, merged.lastName].filter(Boolean).join(' ').trim() || merged.email
        if (!merged.calendarToken) data.calendarToken = newCalendarToken()
        if (operation === 'create') {
          const { totalDocs } = await req.payload.count({ collection: 'users', overrideAccess: true })
          if (totalDocs === 0) data.role = 'admin'
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'firstName', type: 'text', label: L('Vorname', 'First name') },
        { name: 'lastName', type: 'text', label: L('Nachname', 'Last name') },
      ],
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'agent',
      saveToJWT: true,
      label: L('Rolle', 'Role'),
      options: opts([
        ['admin', 'Administrator', 'Administrator'],
        ['agent', 'Makler', 'Agent'],
        ['assistant', 'Assistenz / Backoffice', 'Assistant / back office'],
      ]),
      access: { update: adminField, create: adminField },
      admin: {
        description: L(
          'Admin: alles. Makler: eigene/unzugewiesene Leads & Kontakte. Assistenz: alles sehen und bearbeiten, keine Einstellungen.',
          'Admin: everything. Agent: own/unassigned leads & contacts. Assistant: see and edit everything, no settings.',
        ),
      },
    },
    {
      type: 'row',
      fields: [
        { name: 'phone', type: 'text', label: L('Telefon', 'Phone') },
        { name: 'mobile', type: 'text', label: L('Mobil', 'Mobile') },
      ],
    },
    { name: 'position', type: 'text', localized: true, label: L('Position', 'Job title') },
    { name: 'photo', type: 'upload', relationTo: 'media', label: L('Foto', 'Photo') },
    {
      name: 'language',
      type: 'select',
      defaultValue: 'de',
      label: L('Bevorzugte Sprache (E-Mails)', 'Preferred language (e-mails)'),
      options: opts([
        ['de', 'Deutsch', 'German'],
        ['en', 'Englisch', 'English'],
      ]),
    },
    {
      name: 'notifyOnNewLead',
      type: 'checkbox',
      defaultValue: true,
      label: L('E-Mail bei neuen Leads', 'E-mail me about new leads'),
    },
    { name: 'signature', type: 'textarea', localized: true, label: L('E-Mail-Signatur', 'E-mail signature') },
    {
      type: 'collapsible',
      label: L('Kalender-Synchronisation', 'Calendar sync'),
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'calendarToken',
          type: 'text',
          label: L('Kalender-Abo (privater Link)', 'Calendar subscription (private link)'),
          access: { read: selfOrAdmin, update: selfOrAdmin },
          admin: {
            components: { Field: '@/components/CalendarFeedField' },
          },
        },
        {
          name: 'externalCalendars',
          type: 'array',
          label: L('Externe Kalender (als belegt importieren)', 'External calendars (imported as busy)'),
          labels: { singular: L('Kalender', 'Calendar'), plural: L('Kalender', 'Calendars') },
          access: { read: selfOrAdmin, update: selfOrAdmin },
          admin: {
            description: L(
              'Geheime iCal-Adresse Ihres Google-, Outlook- oder iCloud-Kalenders. Termine daraus blockieren Besichtigungen und Buchungszeiten. Abgleich alle 15 Minuten.',
              'Secret iCal address of your Google, Outlook or iCloud calendar. Its events block viewings and booking slots. Synced every 15 minutes.',
            ),
          },
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'label', type: 'text', required: true, label: L('Name', 'Name'), admin: { width: '30%' } },
                { name: 'url', type: 'text', required: true, label: L('iCal-URL', 'iCal URL') },
              ],
            },
            { name: 'showTitles', type: 'checkbox', defaultValue: false, label: L('Termintitel übernehmen (sonst nur „belegt“)', 'Copy event titles (otherwise just "busy")') },
          ],
        },
      ],
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      label: L('Aktiv', 'Active'),
      access: { update: adminField },
      admin: { position: 'sidebar' },
    },
  ],
}
