import type { CollectionConfig } from 'payload'
import { assignedOrUnassigned, staff } from '../access/roles'
import { L, opts } from '../i18n/config'

export const Tasks: CollectionConfig = {
  slug: 'tasks',
  labels: { singular: L('Aufgabe', 'Task'), plural: L('Aufgaben', 'Tasks') },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'dueDate', 'priority', 'status', 'assignedTo'],
    group: L('CRM', 'CRM'),
  },
  defaultSort: 'dueDate',
  access: {
    read: assignedOrUnassigned(),
    create: staff,
    update: assignedOrUnassigned(),
    delete: assignedOrUnassigned(),
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc, req, operation }) => {
        if (operation === 'create' && !data.assignedTo && req.user) data.assignedTo = req.user.id
        if (data.status === 'done' && originalDoc?.status !== 'done') data.completedAt = new Date().toISOString()
        return data
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', required: true, label: L('Aufgabe', 'Task') },
    { name: 'description', type: 'textarea', label: L('Beschreibung', 'Description') },
    {
      type: 'row',
      fields: [
        { name: 'dueDate', type: 'date', label: L('Fällig am', 'Due'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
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
    {
      type: 'row',
      fields: [
        { name: 'lead', type: 'relationship', relationTo: 'leads', label: L('Lead', 'Lead') },
        { name: 'contact', type: 'relationship', relationTo: 'contacts', label: L('Kontakt', 'Contact') },
        { name: 'listing', type: 'relationship', relationTo: 'listings', label: L('Objekt', 'Listing') },
      ],
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'open',
      label: L('Status', 'Status'),
      options: opts([
        ['open', 'Offen', 'Open'],
        ['inProgress', 'In Arbeit', 'In progress'],
        ['done', 'Erledigt', 'Done'],
      ]),
      admin: { position: 'sidebar' },
    },
    { name: 'assignedTo', type: 'relationship', relationTo: 'users', label: L('Zuständig', 'Assigned to'), admin: { position: 'sidebar' } },
    { name: 'completedAt', type: 'date', admin: { position: 'sidebar', readOnly: true }, label: L('Erledigt am', 'Completed at') },
  ],
}
