import { AML_GATED_STATUSES, amlRequired, dealKycStatus, listingMonthlyRent } from '../services/kyc'
import { ValidationError, type CollectionConfig, type PayloadRequest } from 'payload'
import { admins, assignedOrUnassigned, staff } from '../access/roles'
import { DEFAULT_LOCALE, L, opts } from '../i18n/config'
import { relId } from '../lib/http'
import { logActivity } from '../services/activity'
import { COMMISSION_MESSAGES, checkCommission, commissionNet } from '../services/commission'
import type { Deal, Listing } from '../payload-types'
import { createDealKycEndpoint, dealKycEndpoint } from '../endpoints/kyc'
import { dealInvoicesEndpoint } from '../endpoints/deals'

export const DEAL_STATUSES = opts([
  ['negotiation', 'Verhandlung / Angebot', 'Negotiation / offer'],
  ['reserved', 'Reserviert', 'Reserved'],
  ['notary', 'Notartermin / Vertrag in Vorbereitung', 'Notary / contract in preparation'],
  ['signed', 'Vertrag unterschrieben', 'Contract signed'],
  ['completed', 'Abgeschlossen (Übergabe)', 'Completed (handover)'],
  ['cancelled', 'Abgebrochen', 'Cancelled'],
])

/** Steps that keep the listing reserved */
export const BINDING_DEAL_STATUSES = ['reserved', 'notary', 'signed']

const CHECKLISTS: Record<'sale' | 'rent', [string, string][]> = {
  sale: [
    ['Finanzierungsbestätigung des Käufers liegt vor', "Buyer's financing confirmation received"],
    ['Identität geprüft (GwG)', 'Identity verified (AML)'],
    ['Reservierungsvereinbarung unterschrieben', 'Reservation agreement signed'],
    ['Unterlagen an Notar gesendet', 'Documents sent to the notary'],
    ['Kaufvertragsentwurf an Parteien versendet (14 Tage vor Termin)', 'Draft contract sent to the parties (14 days before)'],
    ['Notartermin', 'Notary appointment'],
    ['Provisionsrechnungen gestellt', 'Commission invoices issued'],
    ['Übergabeprotokoll', 'Handover protocol'],
  ],
  rent: [
    ['Selbstauskunft & Bonitätsnachweise geprüft', 'Self-disclosure & credit checked'],
    ['Mietvertrag erstellt', 'Lease drafted'],
    ['Mietvertrag unterschrieben', 'Lease signed'],
    ['Kaution / Mietbürgschaft erhalten', 'Deposit / guarantee received'],
    ['Provisionsrechnung gestellt', 'Commission invoice issued'],
    ['Übergabeprotokoll & Schlüssel', 'Handover protocol & keys'],
  ],
}

async function syncStatuses(req: PayloadRequest, deal: Deal, previous?: Deal) {
  if (deal.status === previous?.status) return
  const listingId = relId(deal.listing)
  const leadId = relId(deal.lead)
  const listing = listingId
    ? ((await req.payload.findByID({ collection: 'listings', id: listingId, depth: 0, locale: DEFAULT_LOCALE, overrideAccess: true, req })) as Listing)
    : null
  let listingStatus: Listing['status'] | null = null
  if (listing) {
    if (BINDING_DEAL_STATUSES.includes(deal.status) && listing.status === 'active') listingStatus = 'reserved'
    if (deal.status === 'completed' && ['active', 'reserved'].includes(listing.status)) listingStatus = listing.marketingType === 'rent' ? 'rented' : 'sold'
    if (deal.status === 'cancelled' && listing.status === 'reserved') {
      const others = await req.payload.count({
        collection: 'deals',
        where: { and: [{ listing: { equals: listing.id } }, { id: { not_equals: deal.id } }, { status: { in: BINDING_DEAL_STATUSES } }] },
        overrideAccess: true,
        req,
      })
      if (!others.totalDocs) listingStatus = 'active'
    }
    if (listingStatus) {
      await req.payload.update({
        collection: 'listings',
        id: listing.id,
        data: { status: listingStatus },
        locale: DEFAULT_LOCALE,
        overrideAccess: true,
        req,
        context: { skipMatching: true },
      })
    }
  }
  if (leadId) {
    const lead = await req.payload.findByID({ collection: 'leads', id: leadId, depth: 0, overrideAccess: true, req }).catch(() => null)
    const target = deal.status === 'completed' ? 'won' : deal.status === 'cancelled' ? null : 'offer'
    if (lead && target && lead.status !== target && lead.status !== 'won') {
      await req.payload.update({ collection: 'leads', id: leadId, data: { status: target }, overrideAccess: true, req, context: { skipNotifications: true } })
    }
  }
  await logActivity(req, {
    type: 'statusChange',
    summary: `Vorgang / deal: ${previous?.status ?? 'neu'} → ${deal.status}${listingStatus ? ` (Objekt / listing → ${listingStatus})` : ''}`,
    listing: listingId,
    lead: leadId,
    contact: relId(deal.buyer),
  })
}

/**
 * A deal ("Vorgang") from first offer to handover: offers, reservation, notary, checklist and
 * commission. Moving the deal forward updates the listing (reserved → sold/rented) and the lead.
 */
export const Deals: CollectionConfig = {
  slug: 'deals',
  labels: { singular: L('Vorgang / Abschluss', 'Deal'), plural: L('Vorgänge', 'Deals') },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'status', 'agreedPrice', 'commission.totalNet', 'agent', 'updatedAt'],
    group: L('CRM', 'CRM'),
  },
  defaultSort: '-updatedAt',
  endpoints: [dealInvoicesEndpoint, dealKycEndpoint, createDealKycEndpoint],
  access: { read: assignedOrUnassigned('agent'), create: staff, update: assignedOrUnassigned('agent'), delete: admins },
  hooks: {
    beforeChange: [
      async ({ data, originalDoc, req, operation }) => {
        const m = { ...originalDoc, ...data, commission: { ...originalDoc?.commission, ...data.commission } }
        const listing = m.listing
          ? ((await req.payload.findByID({ collection: 'listings', id: relId(m.listing)!, depth: 0, locale: DEFAULT_LOCALE, overrideAccess: true, req })) as Listing)
          : null
        const buyer = m.buyer ? await req.payload.findByID({ collection: 'contacts', id: relId(m.buyer)!, depth: 0, overrideAccess: true, req }).catch(() => null) : null
        const marketingType: 'sale' | 'rent' = listing?.marketingType === 'rent' ? 'rent' : 'sale'
        data.marketingType = marketingType
        data.title = [listing?.referenceNumber, buyer?.displayName].filter(Boolean).join(' · ') || 'Vorgang'
        if (listing) {
          if (!m.agent && listing.agent) data.agent = relId(listing.agent)
          if (!m.seller && listing.owner) data.seller = relId(listing.owner)
        }
        if (operation === 'create' && !(data.checklist ?? []).length) {
          data.checklist = CHECKLISTS[marketingType].map(([de, en]) => ({ item: req.locale === 'en' ? en : de, done: false }))
        }
        // agreed price from an accepted offer
        const accepted = (m.offers ?? []).filter((o: { status?: string }) => o.status === 'accepted').pop()
        if (!m.agreedPrice && accepted?.amount) data.agreedPrice = accepted.amount
        const price = data.agreedPrice ?? m.agreedPrice ?? (marketingType === 'rent' ? listing?.prices?.coldRent : listing?.prices?.purchasePrice) ?? null

        // commission: sale = % of the price, rent = monthly (cold) rents
        const c = m.commission ?? {}
        const basis = marketingType === 'sale' ? 'percent' : 'months'
        const monthlyRent = marketingType === 'rent' ? (data.agreedPrice ?? m.agreedPrice ?? listing?.prices?.coldRent ?? null) : null
        const buyerNet = commissionNet({ basis, value: c.buyerShare, price, monthlyRent })
        const sellerNet = commissionNet({ basis, value: c.sellerShare, price, monthlyRent })
        const issues = checkCommission({ marketingType, propertyType: listing?.propertyType, buyerIsConsumer: c.buyerIsConsumer, buyerShare: c.buyerShare, sellerShare: c.sellerShare })
        const errors = issues.filter((i) => i.severity === 'error')
        if (errors.length) {
          throw new ValidationError({
            collection: 'deals',
            errors: errors.map((e) => ({ path: 'commission.buyerShare', message: COMMISSION_MESSAGES[e.code][req.locale === 'en' ? 'en' : 'de'] })),
          })
        }
        // GwG: both parties identified before the notary appointment / signing
        const nextStatus = data.status ?? m.status
        if (AML_GATED_STATUSES.includes(nextStatus) && nextStatus !== originalDoc?.status && !req.context?.skipAml) {
          const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })
          if (settings?.amlEnforce !== false && amlRequired(marketingType, listingMonthlyRent(listing))) {
            const parties = await dealKycStatus(req, { buyer: m.buyer, seller: m.seller })
            const open = parties.filter((p) => p.status !== 'complete')
            if (open.length) {
              const who = open.map((p) => `${p.role === 'buyer' ? (req.locale === 'en' ? 'buyer' : 'Käufer') : req.locale === 'en' ? 'seller' : 'Verkäufer'}${p.name ? ` (${p.name})` : ''}`).join(', ')
              throw new ValidationError({
                collection: 'deals',
                errors: [
                  {
                    path: 'status',
                    message:
                      req.locale === 'en'
                        ? `AML (GwG): identification of the ${who} is missing or incomplete – see the "AML" tab.`
                        : `GwG: Identifizierung von ${who} fehlt oder ist unvollständig – siehe Reiter „GwG“.`,
                  },
                ],
              })
            }
          }
        }
        data.commission = {
          ...c,
          basis,
          buyerNet,
          sellerNet,
          totalNet: Math.round((buyerNet + sellerNet) * 100) / 100,
          warnings: issues.map((i) => COMMISSION_MESSAGES[i.code].de).join('\n') || null,
        }
        if (data.status === 'completed' && originalDoc?.status !== 'completed' && !m.completedAt) data.completedAt = new Date().toISOString()
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, req, context }) => {
        if (context.skipDealSync) return doc
        await syncStatuses(req, doc as Deal, previousDoc as Deal | undefined)
        return doc
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'listing', type: 'relationship', relationTo: 'listings', required: true, index: true, label: L('Objekt', 'Listing') },
        { name: 'buyer', type: 'relationship', relationTo: 'contacts', required: true, index: true, label: L('Käufer / Mieter', 'Buyer / tenant') },
        { name: 'seller', type: 'relationship', relationTo: 'contacts', label: L('Verkäufer / Vermieter', 'Seller / landlord') },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'lead', type: 'relationship', relationTo: 'leads', label: L('Anfrage', 'Lead') },
        { name: 'application', type: 'relationship', relationTo: 'applications', label: L('Bewerbung', 'Application') },
      ],
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: L('Angebote', 'Offers'),
          fields: [
            {
              name: 'offers',
              type: 'array',
              label: L('Angebote', 'Offers'),
              labels: { singular: L('Angebot', 'Offer'), plural: L('Angebote', 'Offers') },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'amount', type: 'number', required: true, min: 0, label: L('Betrag (€)', 'Amount (€)') },
                    { name: 'date', type: 'date', label: L('Datum', 'Date'), defaultValue: () => new Date().toISOString() },
                    {
                      name: 'from',
                      type: 'select',
                      defaultValue: 'buyer',
                      label: L('Von', 'From'),
                      options: opts([
                        ['buyer', 'Käufer / Mieter', 'Buyer / tenant'],
                        ['seller', 'Gegenangebot Verkäufer', 'Seller counter-offer'],
                      ]),
                    },
                    {
                      name: 'status',
                      type: 'select',
                      defaultValue: 'open',
                      label: L('Status', 'Status'),
                      options: opts([
                        ['open', 'Offen', 'Open'],
                        ['accepted', 'Angenommen', 'Accepted'],
                        ['rejected', 'Abgelehnt', 'Rejected'],
                        ['withdrawn', 'Zurückgezogen', 'Withdrawn'],
                      ]),
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'validUntil', type: 'date', label: L('Gültig bis', 'Valid until') },
                    { name: 'conditions', type: 'text', label: L('Bedingungen (z. B. Finanzierungsvorbehalt)', 'Conditions (e.g. subject to financing)') },
                  ],
                },
              ],
            },
            { name: 'agreedPrice', type: 'number', min: 0, label: L('Vereinbarter Preis / Miete (€)', 'Agreed price / rent (€)'), admin: { description: L('Leer = aus angenommenem Angebot bzw. Objektpreis', 'Empty = from the accepted offer or the listing price') } },
          ],
        },
        {
          label: L('Ablauf', 'Process'),
          fields: [
            {
              name: 'reservation',
              type: 'group',
              label: L('Reservierung', 'Reservation'),
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'date', type: 'date', label: L('Reserviert am', 'Reserved on') },
                    { name: 'until', type: 'date', label: L('Reserviert bis', 'Reserved until') },
                    { name: 'fee', type: 'number', min: 0, label: L('Reservierungsgebühr (€)', 'Reservation fee (€)') },
                  ],
                },
              ],
            },
            {
              name: 'notary',
              type: 'group',
              label: L('Notar', 'Notary'),
              admin: { condition: (data) => data?.marketingType !== 'rent' },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'name', type: 'text', label: L('Notariat', 'Notary office') },
                    { name: 'contact', type: 'text', label: L('Ansprechpartner / Telefon', 'Contact / phone') },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'draftSentAt', type: 'date', label: L('Entwurf versendet', 'Draft sent') },
                    { name: 'appointment', type: 'date', label: L('Beurkundungstermin', 'Signing appointment'), admin: { date: { pickerAppearance: 'dayAndTime' } } },
                  ],
                },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'contractDate', type: 'date', label: L('Vertrag unterschrieben am', 'Contract signed on') },
                { name: 'handoverDate', type: 'date', label: L('Übergabe', 'Handover') },
              ],
            },
            {
              name: 'checklist',
              type: 'array',
              label: L('Checkliste', 'Checklist'),
              labels: { singular: L('Punkt', 'Item'), plural: L('Punkte', 'Items') },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'done', type: 'checkbox', label: L('Erledigt', 'Done'), admin: { width: '15%' } },
                    { name: 'item', type: 'text', required: true, label: L('Punkt', 'Item') },
                    { name: 'dueDate', type: 'date', label: L('Fällig', 'Due'), admin: { width: '25%' } },
                  ],
                },
              ],
            },
            { name: 'cancelReason', type: 'text', label: L('Grund für Abbruch', 'Reason for cancellation'), admin: { condition: (data) => data?.status === 'cancelled' } },
          ],
        },
        {
          label: L('GwG', 'AML'),
          description: L(
            'Geldwäschegesetz: Käufer und Verkäufer müssen vor dem Notartermin identifiziert sein (Miete erst ab 10.000 € monatlich).',
            'Money Laundering Act: buyer and seller must be identified before the notary appointment (lettings only from €10,000/month).',
          ),
          fields: [
            { name: 'dealKyc', type: 'ui', admin: { components: { Field: '@/components/DealKyc' } } },
            { name: 'kycChecks', type: 'join', collection: 'kyc-checks', on: 'deal', label: L('Identifizierungen', 'Checks') },
          ],
        },
        {
          label: L('Provision', 'Commission'),
          fields: [
            {
              name: 'commission',
              type: 'group',
              label: false,
              fields: [
                { name: 'basis', type: 'text', admin: { hidden: true } },
                {
                  name: 'buyerIsConsumer',
                  type: 'checkbox',
                  defaultValue: true,
                  label: L('Käufer ist Verbraucher (Privatperson)', 'Buyer is a consumer (private person)'),
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'buyerShare',
                      type: 'number',
                      min: 0,
                      label: L('Käufer/Mieter: % netto bzw. Monatsmieten', 'Buyer/tenant: % net or monthly rents'),
                      admin: { step: 0.01, description: L('Verkauf: % vom Kaufpreis netto (3 = 3,57 % inkl. MwSt.). Miete: Anzahl Kaltmieten.', 'Sale: % of price, net (3 = 3.57 % incl. VAT). Rent: number of cold rents.') },
                    },
                    { name: 'sellerShare', type: 'number', min: 0, label: L('Verkäufer/Vermieter: % netto bzw. Monatsmieten', 'Seller/landlord: % net or monthly rents'), admin: { step: 0.01 } },
                    { name: 'vatRate', type: 'number', defaultValue: 19, min: 0, max: 100, label: L('MwSt. %', 'VAT %') },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'buyerNet', type: 'number', label: L('Käufer/Mieter netto (€)', 'Buyer/tenant net (€)'), admin: { readOnly: true } },
                    { name: 'sellerNet', type: 'number', label: L('Verkäufer/Vermieter netto (€)', 'Seller/landlord net (€)'), admin: { readOnly: true } },
                    { name: 'totalNet', type: 'number', label: L('Gesamt netto (€)', 'Total net (€)'), admin: { readOnly: true } },
                  ],
                },
                { name: 'warnings', type: 'textarea', label: L('Hinweise', 'Notes'), admin: { readOnly: true, condition: (_, s) => Boolean(s?.warnings) } },
              ],
            },
            { name: 'invoices', type: 'join', collection: 'invoices', on: 'deal', label: L('Rechnungen', 'Invoices') },
            { name: 'invoiceActions', type: 'ui', admin: { components: { Field: '@/components/DealInvoiceActions' } } },
          ],
        },
      ],
    },
    // sidebar
    { name: 'status', type: 'select', required: true, defaultValue: 'negotiation', index: true, options: DEAL_STATUSES, label: L('Status', 'Status'), admin: { position: 'sidebar' } },
    {
      name: 'marketingType',
      type: 'select',
      options: opts([
        ['sale', 'Verkauf', 'Sale'],
        ['rent', 'Vermietung', 'Letting'],
      ]),
      label: L('Art', 'Type'),
      admin: { position: 'sidebar', readOnly: true },
    },
    { name: 'agent', type: 'relationship', relationTo: 'users', label: L('Makler*in', 'Agent'), admin: { position: 'sidebar' } },
    { name: 'completedAt', type: 'date', label: L('Abgeschlossen am', 'Completed'), admin: { position: 'sidebar', readOnly: true } },
  ],
}
