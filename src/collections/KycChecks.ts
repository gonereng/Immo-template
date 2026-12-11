import type { CollectionConfig } from 'payload'
import { admins, staff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { kycMissing, retainUntil } from '../services/kyc'

/**
 * GwG identification of a party (buyer, seller, tenant, landlord). Kept for 5 years after the
 * end of the year of the check, also when the contact asks to be erased (§ 8 (4) GwG).
 */
export const KycChecks: CollectionConfig = {
  slug: 'kyc-checks',
  labels: { singular: L('GwG-Identifizierung', 'AML check'), plural: L('GwG-Identifizierungen', 'AML checks (GwG)') },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'role', 'riskLevel', 'status', 'identifiedAt'],
    group: L('Vertrieb', 'Sales'),
    description: L(
      'Identifizierung nach Geldwäschegesetz: beide Kaufvertragsparteien (Miete ab 10.000 € monatlich), spätestens vor dem Notartermin.',
      'Identification under the German Money Laundering Act: both parties of a purchase (lettings from €10,000/month), before the notary appointment.',
    ),
  },
  access: {
    read: staff,
    create: staff,
    update: staff,
    // only admins, and only after the retention period
    delete: ({ req }) => admins({ req } as never),
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc, req }) => {
        const m = { ...originalDoc, ...data }
        const missing = kycMissing(m)
        data.missing = missing.join(', ') || null
        const wasComplete = originalDoc?.status === 'complete'
        data.status = m.status === 'rejected' ? 'rejected' : missing.length ? 'open' : 'complete'
        if (data.status === 'complete' && !wasComplete) {
          data.completedAt = new Date().toISOString()
          data.retainUntil = retainUntil(data.completedAt)
          if (!m.identifiedBy && req.user?.collection === 'users') data.identifiedBy = req.user.id
        }
        data.title = [m.personType === 'legal' ? m.companyName : null, [m.firstName, m.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' / ') || 'GwG'
        return data
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        const doc = await req.payload.findByID({ collection: 'kyc-checks', id, depth: 0, overrideAccess: true, req })
        if (doc.retainUntil && new Date(doc.retainUntil) > new Date() && !req.context?.retentionPurge) {
          throw new Error(`Aufbewahrungspflicht bis ${doc.retainUntil.slice(0, 10)} (§ 8 GwG) / must be kept until ${doc.retainUntil.slice(0, 10)}`)
        }
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'contact', type: 'relationship', relationTo: 'contacts', required: true, label: L('Kontakt', 'Contact') },
        { name: 'deal', type: 'relationship', relationTo: 'deals', label: L('Vorgang', 'Deal') },
        {
          name: 'role',
          type: 'select',
          label: L('Rolle', 'Role'),
          options: opts([
            ['buyer', 'Käufer', 'Buyer'],
            ['seller', 'Verkäufer', 'Seller'],
            ['tenant', 'Mieter', 'Tenant'],
            ['landlord', 'Vermieter', 'Landlord'],
          ]),
        },
      ],
    },
    {
      name: 'personType',
      type: 'radio',
      defaultValue: 'natural',
      label: L('Art', 'Type'),
      options: opts([
        ['natural', 'Natürliche Person', 'Natural person'],
        ['legal', 'Unternehmen / juristische Person', 'Company / legal entity'],
      ]),
      admin: { layout: 'horizontal' },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: L('Person & Ausweis', 'Person & ID'),
          description: L('Bei Unternehmen: die für das Unternehmen handelnde Person.', 'For companies: the person acting for the company.'),
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'firstName', type: 'text', label: L('Vorname(n)', 'First name(s)') },
                { name: 'lastName', type: 'text', label: L('Nachname', 'Last name') },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'birthDate', type: 'date', label: L('Geburtsdatum', 'Date of birth'), admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' } } },
                { name: 'birthPlace', type: 'text', label: L('Geburtsort', 'Place of birth') },
                { name: 'nationality', type: 'text', label: L('Staatsangehörigkeit', 'Nationality') },
              ],
            },
            {
              name: 'address',
              type: 'group',
              label: L('Wohnanschrift / Sitz', 'Address / registered office'),
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'street', type: 'text', label: L('Straße & Nr.', 'Street & no.') },
                    { name: 'postalCode', type: 'text', label: L('PLZ', 'Postal code') },
                    { name: 'city', type: 'text', label: L('Ort', 'City') },
                    { name: 'country', type: 'text', defaultValue: 'DE', label: L('Land', 'Country') },
                  ],
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'idType',
                  type: 'select',
                  label: L('Ausweisdokument', 'ID document'),
                  options: opts([
                    ['idCard', 'Personalausweis', 'ID card'],
                    ['passport', 'Reisepass', 'Passport'],
                    ['residencePermit', 'Aufenthaltstitel', 'Residence permit'],
                    ['other', 'Sonstiges amtliches Dokument', 'Other official document'],
                  ]),
                },
                { name: 'idNumber', type: 'text', label: L('Ausweisnummer', 'Document number') },
                { name: 'idAuthority', type: 'text', label: L('Ausstellende Behörde', 'Issuing authority') },
                { name: 'idValidUntil', type: 'date', label: L('Gültig bis', 'Valid until'), admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' } } },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'method',
                  type: 'select',
                  label: L('Identifizierung durch', 'Identified by'),
                  options: opts([
                    ['inPerson', 'Vorlage des Ausweises (persönlich)', 'ID shown in person'],
                    ['videoIdent', 'Video-Ident', 'Video identification'],
                    ['eId', 'Online-Ausweis (eID)', 'Online ID (eID)'],
                    ['notary', 'Notar / Dritter (§ 17 GwG)', 'Notary / third party (§ 17 GwG)'],
                  ]),
                },
                { name: 'identifiedAt', type: 'date', label: L('Identifiziert am', 'Identified on'), admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' } } },
                { name: 'identifiedBy', type: 'relationship', relationTo: 'users', label: L('Identifiziert von', 'Identified by (staff)') },
              ],
            },
            {
              name: 'idCopy',
              type: 'relationship',
              relationTo: 'documents',
              hasMany: true,
              label: L('Ausweiskopie', 'Copy of the ID'),
              admin: { description: L('Kopie ist zulässig und empfohlen (§ 8 Abs. 2 GwG).', 'A copy is allowed and recommended (§ 8 (2) GwG).') },
            },
          ],
        },
        {
          label: L('Unternehmen', 'Company'),
          admin: { condition: (d) => d?.personType === 'legal' },
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'companyName', type: 'text', label: L('Firma', 'Company name') },
                { name: 'legalForm', type: 'text', label: L('Rechtsform', 'Legal form') },
                { name: 'registerNumber', type: 'text', label: L('Register & Nummer', 'Register & number'), admin: { placeholder: 'HRB 12345, AG Berlin' } },
              ],
            },
            {
              name: 'beneficialOwners',
              type: 'array',
              label: L('Wirtschaftlich Berechtigte (> 25 %)', 'Beneficial owners (> 25 %)'),
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'name', type: 'text', label: L('Name', 'Name') },
                    { name: 'birthDate', type: 'date', label: L('Geburtsdatum', 'Date of birth'), admin: { date: { pickerAppearance: 'dayOnly' } } },
                    { name: 'share', type: 'text', label: L('Anteil / Art der Kontrolle', 'Share / type of control') },
                  ],
                },
              ],
            },
            {
              name: 'transparencyRegisterChecked',
              type: 'checkbox',
              label: L('Transparenzregister eingesehen (Auszug unter Dokumente)', 'Transparency register checked (extract under documents)'),
            },
          ],
        },
        {
          label: L('Risiko', 'Risk'),
          fields: [
            { name: 'sanctionsChecked', type: 'checkbox', label: L('Sanktionslisten geprüft (EU/UN)', 'Sanctions lists checked (EU/UN)') },
            { name: 'pep', type: 'checkbox', label: L('Politisch exponierte Person (PEP) oder Angehöriger', 'Politically exposed person (PEP) or relative') },
            { name: 'pepDetails', type: 'text', label: L('PEP: Funktion', 'PEP: position'), admin: { condition: (d) => Boolean(d?.pep) } },
            {
              name: 'riskLevel',
              type: 'select',
              label: L('Risikoeinstufung', 'Risk level'),
              options: opts([
                ['low', 'Gering', 'Low'],
                ['normal', 'Normal', 'Normal'],
                ['high', 'Hoch (verstärkte Sorgfaltspflichten)', 'High (enhanced due diligence)'],
              ]),
            },
            {
              name: 'sourceOfFunds',
              type: 'textarea',
              label: L('Herkunft der Mittel', 'Source of funds'),
              admin: { description: L('Pflicht bei PEP oder hohem Risiko.', 'Required for PEPs and high risk.') },
            },
            { name: 'notes', type: 'textarea', label: L('Notizen', 'Notes') },
            {
              name: 'suspicious',
              type: 'checkbox',
              label: L('Verdachtsfall', 'Suspicious transaction'),
              admin: {
                description: L(
                  'Verdachtsmeldung unverzüglich an die FIU (goAML) – Kunden nicht informieren (§ 47 GwG).',
                  'Report to the FIU (goAML) without delay – do not tell the customer (§ 47 GwG).',
                ),
              },
            },
            { name: 'reportedToFiuAt', type: 'date', label: L('An FIU gemeldet am', 'Reported to the FIU on'), admin: { condition: (d) => Boolean(d?.suspicious) } },
          ],
        },
      ],
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'open',
      label: L('Status', 'Status'),
      options: opts([
        ['open', 'Unvollständig', 'Incomplete'],
        ['complete', 'Vollständig', 'Complete'],
        ['rejected', 'Abgelehnt (Geschäft nicht durchgeführt)', 'Rejected (no business)'],
      ]),
      admin: { position: 'sidebar', description: L('Wird automatisch gesetzt; „Abgelehnt“ manuell.', 'Set automatically; "rejected" by hand.') },
    },
    { name: 'missing', type: 'text', label: L('Fehlt noch', 'Still missing'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'completedAt', type: 'date', label: L('Vollständig seit', 'Complete since'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'retainUntil', type: 'date', label: L('Aufbewahren bis', 'Keep until'), admin: { position: 'sidebar', readOnly: true } },
  ],
}
