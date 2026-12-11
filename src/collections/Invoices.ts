import { ValidationError, type Access, type CollectionConfig, type FieldAccess } from 'payload'
import { assignedOrUnassigned, isAdminUser, staff } from '../access/roles'
import { DEFAULT_LOCALE, L, opts } from '../i18n/config'
import { relId } from '../lib/http'
import { invoiceTotals, nextInvoiceNumber, paymentStatus, round2 } from '../services/commission'
import type { Contact, Invoice } from '../payload-types'
import { cancelInvoiceEndpoint, invoicePdfEndpoint, sendInvoiceEndpoint } from '../endpoints/deals'

export const INVOICE_STATUSES = opts([
  ['draft', 'Entwurf', 'Draft'],
  ['issued', 'Gestellt (offen)', 'Issued (open)'],
  ['partiallyPaid', 'Teilweise bezahlt', 'Partially paid'],
  ['paid', 'Bezahlt', 'Paid'],
  ['overdue', 'Überfällig', 'Overdue'],
  ['cancelled', 'Storniert', 'Cancelled'],
])

/** Fields that are frozen once the invoice is issued (GoBD: issued invoices are not changed, they are cancelled). */
const FROZEN = ['recipient', 'recipientAddress', 'items', 'issueDate', 'serviceDate', 'language', 'kind', 'cancels'] as const

/** Field access: frozen fields are read-only once issued (the hook enforces it for the API too) */
const draftOnly: FieldAccess = ({ doc }) => !doc || doc.status === 'draft'

const deleteDrafts: Access = ({ req }) => (isAdminUser(req.user) ? { status: { equals: 'draft' } } : false)

export function addressBlock(c: Partial<Contact> | null | undefined) {
  if (!c) return ''
  const name = [c.company, [c.title, c.firstName, c.lastName].filter(Boolean).join(' ')].filter((x) => x && String(x).trim()).join('\n')
  return [name, c.address?.street, [c.address?.postalCode, c.address?.city].filter(Boolean).join(' '), c.address?.country && c.address.country !== 'DE' ? c.address.country : null]
    .filter((x) => x && String(x).trim())
    .join('\n')
}

/**
 * Commission invoices with automatic numbering (PREFIX-YEAR-0001, assigned when the invoice is
 * issued, so drafts don't leave gaps), VAT, PDF and payment tracking. Issued invoices can't be
 * edited — cancel them (creates a cancellation invoice) and issue a new one.
 */
export const Invoices: CollectionConfig = {
  slug: 'invoices',
  labels: { singular: L('Rechnung', 'Invoice'), plural: L('Rechnungen', 'Invoices') },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['label', 'recipient', 'totals.gross', 'status', 'dueDate'],
    group: L('CRM', 'CRM'),
  },
  defaultSort: '-createdAt',
  endpoints: [invoicePdfEndpoint, sendInvoiceEndpoint, cancelInvoiceEndpoint],
  access: { read: assignedOrUnassigned('agent'), create: staff, update: assignedOrUnassigned('agent'), delete: deleteDrafts },
  hooks: {
    beforeChange: [
      async ({ data, originalDoc, req, operation }) => {
        const orig = operation === 'update' ? (originalDoc as Invoice | undefined) : undefined
        if (orig && orig.status !== 'draft') {
          for (const f of FROZEN) {
            if (f in data && JSON.stringify(normalize(f, data[f])) !== JSON.stringify(normalize(f, orig[f as keyof Invoice]))) {
              throw new ValidationError({
                collection: 'invoices',
                errors: [{ path: f, message: 'Gestellte Rechnungen können nicht geändert werden – bitte stornieren. / Issued invoices cannot be changed – cancel instead.' }],
              })
            }
          }
          if (orig.status === 'cancelled' && data.status && data.status !== 'cancelled') {
            throw new ValidationError({ collection: 'invoices', errors: [{ path: 'status', message: 'Storniert / cancelled' }] })
          }
        }
        const m = { ...orig, ...data } as Invoice
        if (operation === 'create' && m.deal && !m.agent) {
          const deal = await req.payload.findByID({ collection: 'deals', id: relId(m.deal)!, depth: 0, overrideAccess: true, req }).catch(() => null)
          if (deal?.agent) data.agent = relId(deal.agent)
        }
        if (!m.recipientAddress && m.recipient) {
          const c = (await req.payload.findByID({ collection: 'contacts', id: relId(m.recipient)!, depth: 0, overrideAccess: true, req }).catch(() => null)) as Contact | null
          data.recipientAddress = addressBlock(c)
          if (!m.language && c?.preferredLanguage) data.language = c.preferredLanguage
        }
        const totals = invoiceTotals(m.items ?? [])
        data.totals = { net: totals.net, vat: totals.vat, gross: totals.gross }

        // issue: number, dates
        if (m.status !== 'draft' && !m.number) {
          const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })
          const issueDate = m.issueDate ?? new Date().toISOString()
          const year = new Date(issueDate).getFullYear()
          const prefix = settings?.invoicePrefix || 'RE'
          const last = await req.payload.find({
            collection: 'invoices',
            where: { number: { like: `${prefix}-${year}-` } },
            sort: '-number',
            limit: 1,
            depth: 0,
            overrideAccess: true,
            req,
          })
          data.number = nextInvoiceNumber(prefix, year, (last.docs[0] as Invoice | undefined)?.number)
          data.issueDate = issueDate
          if (!m.serviceDate) data.serviceDate = issueDate
          if (!m.dueDate) {
            const due = new Date(issueDate)
            due.setDate(due.getDate() + (settings?.paymentTermDays ?? 14))
            data.dueDate = due.toISOString()
          }
        }
        const paid = round2((m.payments ?? []).reduce((s, p) => s + (p.amount ?? 0), 0))
        data.paid = paid
        const status = data.status ?? orig?.status
        if (status && !['draft', 'cancelled'].includes(status) && m.kind !== 'cancellation') {
          data.status = paymentStatus(totals.gross, paid, data.dueDate ?? m.dueDate)
        }
        data.label = [data.number ?? m.number ?? 'Entwurf / draft', m.kind === 'cancellation' ? 'Storno' : null].filter(Boolean).join(' · ')
        return data
      },
    ],
  },
  fields: [
    { name: 'label', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'number', type: 'text', unique: true, index: true, label: L('Rechnungsnummer', 'Invoice number'), admin: { readOnly: true, description: L('Wird beim Stellen vergeben', 'Assigned when issued') } },
        {
          name: 'kind',
          type: 'select',
          defaultValue: 'invoice',
          label: L('Art', 'Kind'),
          options: opts([
            ['invoice', 'Rechnung', 'Invoice'],
            ['cancellation', 'Stornorechnung', 'Cancellation invoice'],
          ]),
          admin: { readOnly: true },
        },
        {
          name: 'language',
          type: 'select',
          defaultValue: DEFAULT_LOCALE,
          label: L('Sprache', 'Language'),
          options: [
            { value: 'de', label: 'Deutsch' },
            { value: 'en', label: 'English' },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'deal', type: 'relationship', relationTo: 'deals', index: true, label: L('Vorgang', 'Deal') },
        { name: 'recipient', type: 'relationship', relationTo: 'contacts', required: true, access: { update: draftOnly }, label: L('Empfänger', 'Recipient') },
        { name: 'cancels', type: 'relationship', relationTo: 'invoices', label: L('Storniert Rechnung', 'Cancels invoice'), admin: { readOnly: true, condition: (d) => d?.kind === 'cancellation' } },
      ],
    },
    { name: 'recipientAddress', type: 'textarea', access: { update: draftOnly }, label: L('Rechnungsanschrift', 'Billing address'), admin: { description: L('Leer = aus dem Kontakt', 'Empty = from the contact') } },
    {
      type: 'row',
      fields: [
        { name: 'issueDate', type: 'date', access: { update: draftOnly }, label: L('Rechnungsdatum', 'Invoice date') },
        { name: 'serviceDate', type: 'date', access: { update: draftOnly }, label: L('Leistungsdatum', 'Date of service') },
        { name: 'dueDate', type: 'date', label: L('Fällig am', 'Due date') },
      ],
    },
    { name: 'intro', type: 'textarea', label: L('Einleitungstext', 'Intro text') },
    {
      name: 'items',
      type: 'array',
      access: { update: draftOnly },
      minRows: 1,
      label: L('Positionen', 'Items'),
      labels: { singular: L('Position', 'Item'), plural: L('Positionen', 'Items') },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'description', type: 'text', required: true, label: L('Beschreibung', 'Description'), admin: { width: '50%' } },
            { name: 'quantity', type: 'number', defaultValue: 1, label: L('Menge', 'Qty') },
            { name: 'unitPrice', type: 'number', required: true, label: L('Einzelpreis netto (€)', 'Unit price net (€)') },
            { name: 'vatRate', type: 'number', defaultValue: 19, label: L('MwSt. %', 'VAT %') },
          ],
        },
      ],
    },
    {
      name: 'totals',
      type: 'group',
      label: L('Summen', 'Totals'),
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'net', type: 'number', label: L('Netto', 'Net'), admin: { readOnly: true } },
            { name: 'vat', type: 'number', label: L('MwSt.', 'VAT'), admin: { readOnly: true } },
            { name: 'gross', type: 'number', label: L('Brutto', 'Gross'), admin: { readOnly: true } },
          ],
        },
      ],
    },
    {
      name: 'payments',
      type: 'array',
      label: L('Zahlungseingänge', 'Payments received'),
      labels: { singular: L('Zahlung', 'Payment'), plural: L('Zahlungen', 'Payments') },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'date', type: 'date', required: true, label: L('Datum', 'Date'), defaultValue: () => new Date().toISOString() },
            { name: 'amount', type: 'number', required: true, label: L('Betrag (€)', 'Amount (€)') },
            { name: 'note', type: 'text', label: L('Notiz', 'Note') },
          ],
        },
      ],
    },
    { name: 'notes', type: 'textarea', label: L('Interne Notizen', 'Internal notes') },
    // sidebar
    { name: 'status', type: 'select', required: true, defaultValue: 'draft', index: true, options: INVOICE_STATUSES, label: L('Status', 'Status'), admin: { position: 'sidebar' } },
    { name: 'invoiceActions', type: 'ui', admin: { position: 'sidebar', components: { Field: '@/components/InvoiceActions' } } },
    { name: 'paid', type: 'number', label: L('Bezahlt (€)', 'Paid (€)'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'agent', type: 'relationship', relationTo: 'users', label: L('Makler*in', 'Agent'), admin: { position: 'sidebar' } },
    { name: 'sentAt', type: 'date', label: L('Versendet am', 'Sent'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'cancelledBy', type: 'relationship', relationTo: 'invoices', label: L('Storniert durch', 'Cancelled by'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'reminderTaskAt', type: 'date', admin: { hidden: true } },
  ],
}

/** Canonical value of a frozen field (ignores ids, number/string and empty/null differences from the admin form). */
function normalize(field: string, v: unknown): unknown {
  if (field === 'items') {
    return ((v as InvoiceItemLike[] | null) ?? []).map((i) => [String(i.description ?? '').trim(), Number(i.quantity ?? 1), Number(i.unitPrice ?? 0), Number(i.vatRate ?? 19)])
  }
  if (field === 'recipient' || field === 'cancels') return v === null || v === undefined || v === '' ? null : String(relId(v))
  if (field === 'issueDate' || field === 'serviceDate') return v ? new Date(v as string).toISOString().slice(0, 10) : null
  return v === undefined || v === '' ? null : typeof v === 'string' ? v.trim() : v
}
type InvoiceItemLike = { description?: string | null; quantity?: number | string | null; unitPrice?: number | string | null; vatRate?: number | string | null }
