import crypto from 'crypto'
import type { CollectionConfig } from 'payload'
import { admins, assignedOrUnassigned, staff } from '../access/roles'
import { DEFAULT_LOCALE, L, opts } from '../i18n/config'
import { relId } from '../lib/http'
import { scoreApplicant, type ApplicantData } from '../services/applicationScore'
import type { Document, Listing } from '../payload-types'

export const APPLICATION_STATUSES = opts([
  ['invited', 'Eingeladen', 'Invited'],
  ['submitted', 'Eingereicht', 'Submitted'],
  ['shortlisted', 'Engere Wahl', 'Shortlisted'],
  ['accepted', 'Zusage', 'Accepted'],
  ['rejected', 'Absage', 'Rejected'],
  ['withdrawn', 'Zurückgezogen', 'Withdrawn'],
])

export const EMPLOYMENT = opts([
  ['employed', 'Angestellt', 'Employed'],
  ['civilServant', 'Beamt*in', 'Civil servant'],
  ['selfEmployed', 'Selbstständig', 'Self-employed'],
  ['retired', 'Rente / Pension', 'Retired'],
  ['apprentice', 'Ausbildung', 'Apprentice'],
  ['student', 'Studium', 'Student'],
  ['unemployed', 'Ohne Beschäftigung', 'Not employed'],
  ['other', 'Sonstiges', 'Other'],
])

export const newApplicationToken = () => crypto.randomBytes(24).toString('base64url')

/** Rental-relevant listing facts for the score. */
export function listingFacts(listing: Listing) {
  return {
    rent: listing.prices?.totalRent || listing.prices?.coldRent || null,
    purchasePrice: listing.prices?.purchasePrice ?? null,
    rooms: listing.areas?.rooms ?? null,
    petsAllowed: (listing.features ?? []).includes('petsAllowed' as never) ? true : undefined,
    availableFrom: listing.details?.availableFrom ?? null,
  }
}

/**
 * Tenant / buyer self-disclosure ("Mieterselbstauskunft"). Prospects fill it in via a token link,
 * documents go to the private Documents collection. Rejected applications are deleted automatically
 * after `applicationRetentionMonths` (agency settings).
 */
export const Applications: CollectionConfig = {
  slug: 'applications',
  labels: { singular: L('Bewerbung / Selbstauskunft', 'Application / self-disclosure'), plural: L('Bewerbungen', 'Applications') },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['label', 'listing', 'status', 'score', 'netIncome', 'submittedAt'],
    group: L('CRM', 'CRM'),
    listSearchableFields: ['label'],
  },
  defaultSort: '-score',
  access: { read: assignedOrUnassigned('assignedTo'), create: staff, update: assignedOrUnassigned('assignedTo'), delete: admins },
  hooks: {
    beforeChange: [
      async ({ data, originalDoc, req, operation }) => {
        if (operation === 'create' && !data.token) data.token = newApplicationToken()
        if (operation === 'create' && !data.invitedAt) data.invitedAt = new Date().toISOString()
        const m = { ...originalDoc, ...data }
        const [listing, contact] = await Promise.all([
          m.listing ? (req.payload.findByID({ collection: 'listings', id: relId(m.listing)!, depth: 0, locale: DEFAULT_LOCALE, overrideAccess: true, req }) as Promise<Listing>) : null,
          m.contact ? req.payload.findByID({ collection: 'contacts', id: relId(m.contact)!, depth: 0, overrideAccess: true, req }) : null,
        ])
        data.label = [contact?.displayName, listing?.referenceNumber].filter(Boolean).join(' → ') || 'Bewerbung'
        if (!m.assignedTo && listing?.agent) data.assignedTo = relId(listing.agent)
        if (listing) data.marketingType = listing.marketingType === 'rent' ? 'rent' : 'sale'
        if (data.status && data.status !== originalDoc?.status && ['accepted', 'rejected', 'withdrawn'].includes(data.status)) data.decidedAt = new Date().toISOString()

        // score (only once something was submitted)
        if (listing && ['submitted', 'shortlisted', 'accepted', 'rejected'].includes(m.status)) {
          const docIds = (m.documents ?? []).map(relId).filter(Boolean)
          const docs = docIds.length
            ? await req.payload.find({ collection: 'documents', where: { id: { in: docIds } }, depth: 0, limit: 50, overrideAccess: true, req })
            : { docs: [] }
          const input: ApplicantData = {
            marketingType: data.marketingType,
            adults: m.adults,
            children: m.children,
            pets: m.pets,
            smoker: m.smoker,
            employment: m.employment,
            probation: m.probation,
            netIncome: m.netIncome,
            moveInDate: m.moveInDate,
            rentArrears: m.rentArrears,
            insolvency: m.insolvency,
            equity: m.equity,
            financingConfirmed: m.financingConfirmed,
            cashPurchase: m.cashPurchase,
            documentTypes: (docs.docs as Document[]).map((d) => d.type).filter(Boolean) as string[],
          }
          const r = scoreApplicant(input, listingFacts(listing))
          data.score = r.score
          data.rentToIncome = r.rentToIncome
          data.scoreDetails = { parts: r.parts, flags: r.flags }
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'label', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'listing', type: 'relationship', relationTo: 'listings', required: true, index: true, label: L('Objekt', 'Listing') },
        { name: 'contact', type: 'relationship', relationTo: 'contacts', required: true, index: true, label: L('Kontakt', 'Contact') },
        { name: 'lead', type: 'relationship', relationTo: 'leads', label: L('Anfrage', 'Lead') },
      ],
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: L('Selbstauskunft', 'Self-disclosure'),
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'adults', type: 'number', min: 1, max: 20, label: L('Erwachsene', 'Adults') },
                { name: 'children', type: 'number', min: 0, max: 20, label: L('Kinder', 'Children') },
                { name: 'moveInDate', type: 'date', label: L('Gewünschter Einzug', 'Desired move-in'), admin: { date: { pickerAppearance: 'dayOnly' } } },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'employment', type: 'select', options: EMPLOYMENT, label: L('Beschäftigung', 'Employment') },
                { name: 'employer', type: 'text', label: L('Arbeitgeber', 'Employer') },
                { name: 'employedSince', type: 'date', label: L('Beschäftigt seit', 'Employed since'), admin: { date: { pickerAppearance: 'monthOnly' } } },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'netIncome', type: 'number', min: 0, label: L('Haushaltsnettoeinkommen (€/Monat)', 'Household net income (€/month)') },
                { name: 'probation', type: 'checkbox', label: L('In der Probezeit', 'On probation') },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'pets', type: 'checkbox', label: L('Haustiere', 'Pets') },
                { name: 'petsDetails', type: 'text', label: L('Welche Haustiere?', 'Which pets?') },
                { name: 'smoker', type: 'checkbox', label: L('Raucher*in', 'Smoker') },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'currentLandlord', type: 'text', label: L('Aktuelle*r Vermieter*in', 'Current landlord') },
                { name: 'rentArrears', type: 'checkbox', label: L('Mietrückstände', 'Rent arrears') },
                { name: 'insolvency', type: 'checkbox', label: L('Insolvenz / eidesstattl. Versicherung', 'Insolvency') },
              ],
            },
            {
              type: 'collapsible',
              label: L('Kauf: Finanzierung', 'Purchase: financing'),
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'equity', type: 'number', min: 0, label: L('Eigenkapital (€)', 'Equity (€)') },
                    { name: 'financingConfirmed', type: 'checkbox', label: L('Finanzierungsbestätigung liegt vor', 'Financing confirmed') },
                    { name: 'cashPurchase', type: 'checkbox', label: L('Barkauf', 'Cash purchase') },
                  ],
                },
              ],
            },
            { name: 'message', type: 'textarea', label: L('Nachricht', 'Message') },
            {
              name: 'documents',
              type: 'relationship',
              relationTo: 'documents',
              hasMany: true,
              label: L('Unterlagen', 'Documents'),
              admin: { description: L('Vom Interessenten hochgeladen (privat)', 'Uploaded by the applicant (private)') },
            },
          ],
        },
        {
          label: L('Bewertung', 'Assessment'),
          fields: [
            { name: 'rentToIncome', type: 'number', label: L('Miete / Einkommen', 'Rent / income'), admin: { readOnly: true, step: 0.001 } },
            { name: 'scoreDetails', type: 'json', label: L('Punkte im Detail', 'Score details'), admin: { readOnly: true } },
            { name: 'notes', type: 'textarea', label: L('Interne Notizen', 'Internal notes') },
          ],
        },
      ],
    },
    // sidebar
    { name: 'status', type: 'select', required: true, defaultValue: 'invited', index: true, options: APPLICATION_STATUSES, label: L('Status', 'Status'), admin: { position: 'sidebar' } },
    {
      name: 'score',
      type: 'number',
      index: true,
      label: L('Punktzahl (0–100)', 'Score (0–100)'),
      admin: { position: 'sidebar', readOnly: true, description: L('Orientierung, keine automatische Entscheidung', 'A guide, not an automatic decision') },
    },
    {
      name: 'marketingType',
      type: 'select',
      options: opts([
        ['rent', 'Miete', 'Rent'],
        ['sale', 'Kauf', 'Sale'],
      ]),
      label: L('Art', 'Type'),
      admin: { position: 'sidebar', readOnly: true },
    },
    { name: 'assignedTo', type: 'relationship', relationTo: 'users', label: L('Zuständig', 'Assigned to'), admin: { position: 'sidebar' } },
    { name: 'invitedAt', type: 'date', label: L('Eingeladen am', 'Invited'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'submittedAt', type: 'date', label: L('Eingereicht am', 'Submitted'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'decidedAt', type: 'date', label: L('Entschieden am', 'Decided'), admin: { position: 'sidebar', readOnly: true } },
    { name: 'decisionSentAt', type: 'date', label: L('Bescheid gesendet', 'Decision sent'), admin: { position: 'sidebar', readOnly: true } },
    {
      type: 'group',
      name: 'consent',
      label: L('Einwilligung', 'Consent'),
      admin: { position: 'sidebar' },
      fields: [
        { name: 'given', type: 'checkbox', label: L('Datenverarbeitung zugestimmt', 'Data processing consented'), admin: { readOnly: true } },
        { name: 'date', type: 'date', admin: { readOnly: true } },
        { name: 'ip', type: 'text', admin: { readOnly: true } },
      ],
    },
    { name: 'token', type: 'text', unique: true, index: true, admin: { hidden: true } },
  ],
}
