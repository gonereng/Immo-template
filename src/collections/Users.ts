import type { CollectionConfig } from 'payload'
import { admins, adminField, isAdminUser, isStaff } from '../access/roles'
import { L, opts } from '../i18n/config'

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
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      label: L('Aktiv', 'Active'),
      access: { update: adminField },
      admin: { position: 'sidebar' },
    },
  ],
}
