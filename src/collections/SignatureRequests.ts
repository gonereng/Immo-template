import crypto from 'crypto'
import { ValidationError, type CollectionConfig } from 'payload'
import { admins, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { signatureDownloadEndpoint, sendSignatureEndpoint, cancelSignatureEndpoint } from '../endpoints/signatures'

export const SIGNATURE_KINDS = opts([
  ['buyerAgreement', 'Maklervertrag Kaufinteressent', 'Brokerage agreement (buyer)'],
  ['sellerMandate', 'Maklerauftrag Verkäufer', 'Brokerage mandate (seller)'],
  ['viewingConfirmation', 'Nachweis-/Provisionsbestätigung', 'Introduction & commission confirmation'],
  ['reservation', 'Reservierungsvereinbarung', 'Reservation agreement'],
  ['custom', 'Eigener Text', 'Custom text'],
])

export const newSignatureToken = () => crypto.randomBytes(24).toString('base64url')

/** Text that is signed: frozen once the request has been sent. */
const FROZEN = ['title', 'body', 'withdrawalNotice', 'signerName', 'signerEmail', 'language', 'consumer'] as const

/**
 * Built-in e-signature: the signer gets a link, reads the document (with withdrawal notice for
 * consumers), types their name and signs on screen. The signed PDF with audit trail is stored
 * as a document. This is a simple electronic signature: enough for text form (§ 126b BGB,
 * e.g. the brokerage agreement under § 656a BGB), not for written form or notarial deeds.
 */
export const SignatureRequests: CollectionConfig = {
  slug: 'signature-requests',
  labels: { singular: L('Signaturanfrage', 'Signature request'), plural: L('E-Signaturen', 'E-signatures') },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'signerName', 'status', 'sentAt', 'signedAt'],
    group: L('Vertrieb', 'Sales'),
  },
  defaultSort: '-createdAt',
  access: { read: staff, create: staff, update: staff, delete: admins },
  endpoints: [sendSignatureEndpoint, cancelSignatureEndpoint, signatureDownloadEndpoint],
  hooks: {
    beforeChange: [
      ({ data, originalDoc, operation }) => {
        if (operation === 'update' && originalDoc && originalDoc.status !== 'draft') {
          for (const f of FROZEN) {
            if (f in data && JSON.stringify(data[f] ?? null) !== JSON.stringify(originalDoc[f] ?? null)) {
              throw new ValidationError({
                collection: 'signature-requests',
                errors: [{ path: f, message: 'Nach dem Versand nicht mehr änderbar / cannot be changed after sending' }],
              })
            }
          }
        }
        if (!data.token && !originalDoc?.token) data.token = newSignatureToken()
        return data
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', required: true, label: L('Titel', 'Title') },
    {
      type: 'row',
      fields: [
        { name: 'kind', type: 'select', required: true, defaultValue: 'buyerAgreement', options: SIGNATURE_KINDS, label: L('Art', 'Kind') },
        {
          name: 'language',
          type: 'select',
          required: true,
          defaultValue: 'de',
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
        { name: 'contact', type: 'relationship', relationTo: 'contacts', required: true, label: L('Unterzeichner (Kontakt)', 'Signer (contact)') },
        { name: 'listing', type: 'relationship', relationTo: 'listings', label: L('Objekt', 'Listing') },
        { name: 'lead', type: 'relationship', relationTo: 'leads', label: L('Anfrage', 'Lead') },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'signerName', type: 'text', required: true, label: L('Name des Unterzeichners', 'Signer name') },
        { name: 'signerEmail', type: 'email', required: true, label: L('E-Mail des Unterzeichners', 'Signer e-mail') },
      ],
    },
    {
      name: 'body',
      type: 'textarea',
      required: true,
      label: L('Vertragstext', 'Contract text'),
      admin: { rows: 22, description: L('Aus der Vorlage erzeugt; vor dem Versand frei änderbar.', 'Created from the template; edit freely before sending.') },
    },
    {
      name: 'consumer',
      type: 'checkbox',
      defaultValue: true,
      label: L('Unterzeichner ist Verbraucher (Widerrufsbelehrung beifügen)', 'Signer is a consumer (attach withdrawal notice)'),
    },
    {
      name: 'withdrawalNotice',
      type: 'textarea',
      label: L('Widerrufsbelehrung', 'Withdrawal notice'),
      admin: { rows: 10, condition: (d) => Boolean(d?.consumer) },
    },
    { name: 'signatureActions', type: 'ui', admin: { components: { Field: '@/components/SignatureActions' } } },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      label: L('Status', 'Status'),
      options: opts([
        ['draft', 'Entwurf', 'Draft'],
        ['sent', 'Versendet', 'Sent'],
        ['viewed', 'Geöffnet', 'Viewed'],
        ['signed', 'Unterschrieben', 'Signed'],
        ['declined', 'Abgelehnt', 'Declined'],
        ['expired', 'Abgelaufen', 'Expired'],
        ['cancelled', 'Zurückgezogen', 'Cancelled'],
      ]),
      admin: { position: 'sidebar', readOnly: true },
    },
    { name: 'expiresAt', type: 'date', label: L('Gültig bis', 'Expires'), admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'sentAt', type: 'date', label: L('Versendet', 'Sent'), admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'signedAt', type: 'date', label: L('Unterschrieben', 'Signed'), admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'signedDocument', type: 'relationship', relationTo: 'documents', label: L('Unterschriebenes PDF', 'Signed PDF'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'agent', type: 'relationship', relationTo: 'users', label: L('Betreuer', 'Agent'), admin: { position: 'sidebar' } },
    {
      name: 'signature',
      type: 'group',
      label: L('Unterschrift', 'Signature'),
      admin: { condition: (d) => d?.status === 'signed' || d?.status === 'declined' },
      fields: [
        { name: 'typedName', type: 'text', label: L('Eingegebener Name', 'Typed name'), admin: { readOnly: true } },
        { name: 'earlyStart', type: 'checkbox', label: L('Vorzeitiger Beginn verlangt (§ 356 Abs. 4 BGB)', 'Early start requested'), admin: { readOnly: true } },
        { name: 'ip', type: 'text', label: 'IP', admin: { readOnly: true } },
        { name: 'userAgent', type: 'text', label: 'User agent', admin: { readOnly: true } },
        { name: 'documentHash', type: 'text', label: L('SHA-256 des Textes', 'SHA-256 of the text'), admin: { readOnly: true } },
        { name: 'declineReason', type: 'textarea', label: L('Ablehnungsgrund', 'Reason for declining'), admin: { readOnly: true } },
      ],
    },
    {
      name: 'audit',
      type: 'array',
      label: L('Protokoll', 'Audit trail'),
      admin: { readOnly: true, initCollapsed: true },
      fields: [
        { name: 'event', type: 'text', required: true },
        { name: 'at', type: 'date', required: true, admin: { date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'ip', type: 'text' },
        { name: 'userAgent', type: 'text' },
        { name: 'note', type: 'text' },
      ],
    },
    { name: 'token', type: 'text', unique: true, index: true, admin: { hidden: true } },
  ],
}
