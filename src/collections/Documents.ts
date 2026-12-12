import path from 'path'
import { fileURLToPath } from 'url'
import type { CollectionConfig } from 'payload'
import { staff, admins } from '../access/roles'
import { L, opts } from '../i18n/config'

const dirname = path.dirname(fileURLToPath(import.meta.url))
export const DOCUMENTS_DIR = process.env.DOCUMENTS_DIR || path.resolve(dirname, '../../private-documents')

export const DOCUMENT_TYPES = opts([
  ['contract', 'Vertrag / Maklerauftrag', 'Contract / mandate'],
  ['landRegister', 'Grundbuchauszug', 'Land register extract'],
  ['energyCertificate', 'Energieausweis', 'Energy certificate'],
  ['floorPlan', 'Grundriss (intern)', 'Floor plan (internal)'],
  ['declarationOfDivision', 'Teilungserklärung', 'Declaration of division'],
  ['protocol', 'Protokolle (Eigentümerversammlung)', 'Minutes (owners\' meetings)'],
  ['identity', 'Ausweis / Selbstauskunft', 'ID / self-disclosure'],
  ['incomeProof', 'Einkommensnachweis', 'Proof of income'],
  ['creditReport', 'SCHUFA-Auskunft', 'Credit report (SCHUFA)'],
  ['rentClearance', 'Mietschuldenfreiheitsbescheinigung', 'Rent clearance certificate'],
  ['financingProof', 'Finanzierungsbestätigung', 'Financing confirmation'],
  ['siteMap', 'Flurkarte / Lageplan', 'Cadastral map / site plan'],
  ['livingAreaCalculation', 'Wohnflächenberechnung', 'Living area calculation'],
  ['buildingPermit', 'Baugenehmigung / Baupläne', 'Building permit / plans'],
  ['encumbranceRegister', 'Baulastenverzeichnis', 'Register of building encumbrances'],
  ['developmentPlan', 'Bebauungsplan / Auskunft Bauamt', 'Development plan'],
  ['economicPlan', 'Wirtschaftsplan / Hausgeldabrechnung', 'Service charge budget / statement'],
  ['operatingCosts', 'Nebenkostenabrechnung', 'Operating cost statement'],
  ['buildingInsurance', 'Gebäudeversicherung', 'Building insurance'],
  ['leaseAgreement', 'Bestehender Mietvertrag', 'Existing lease'],
  ['voiceNote', 'Sprachnotiz', 'Voice note'],
  ['other', 'Sonstiges', 'Other'],
])

/**
 * Private files (contracts, land register extracts, energy certificates, IDs, …).
 * Never publicly readable — only logged-in staff can download.
 */
export const Documents: CollectionConfig = {
  slug: 'documents',
  labels: { singular: L('Dokument', 'Document'), plural: L('Dokumente', 'Documents') },
  admin: { group: L('Medien', 'Media'), useAsTitle: 'title', defaultColumns: ['title', 'type', 'listing', 'contact'] },
  access: { read: staff, create: staff, update: staff, delete: admins },
  fields: [
    { name: 'title', type: 'text', required: true, label: L('Titel', 'Title') },
    {
      name: 'type',
      type: 'select',
      label: L('Art', 'Type'),
      options: DOCUMENT_TYPES,
    },
    { name: 'listing', type: 'relationship', relationTo: 'listings', label: L('Objekt', 'Listing') },
    { name: 'contact', type: 'relationship', relationTo: 'contacts', label: L('Kontakt', 'Contact') },
    { name: 'notes', type: 'textarea', label: L('Notizen', 'Notes') },
  ],
  upload: {
    staticDir: DOCUMENTS_DIR,
  },
}
