import type { PayloadRequest } from 'payload'
import { relId } from '../lib/http'
import type { Contact, Deal, KycCheck, Listing } from '../payload-types'

/**
 * Anti-money-laundering checks under the German GwG (Geldwäschegesetz) for estate agents.
 * Agents must identify both parties of a purchase (and of lettings from 10,000 € monthly rent)
 * before the deal is concluded (§§ 2 (1) Nr. 14, 10, 11, 12 GwG), record the data and keep
 * it for five years after the end of the calendar year (§ 8 (4) GwG).
 */

/** monthly rent from which lettings are covered (§ 2 (1) Nr. 14 GwG) */
export const AML_RENT_THRESHOLD = 10_000

export type KycData = Pick<
  KycCheck,
  | 'personType'
  | 'firstName'
  | 'lastName'
  | 'birthDate'
  | 'birthPlace'
  | 'nationality'
  | 'address'
  | 'idType'
  | 'idNumber'
  | 'idAuthority'
  | 'idValidUntil'
  | 'method'
  | 'identifiedAt'
  | 'companyName'
  | 'registerNumber'
  | 'legalForm'
  | 'beneficialOwners'
  | 'transparencyRegisterChecked'
  | 'pep'
  | 'pepDetails'
  | 'riskLevel'
  | 'sourceOfFunds'
  | 'sanctionsChecked'
>

/** Field paths that are still missing for a complete check (empty = complete). */
export function kycMissing(k: Partial<KycData>, now = new Date()): string[] {
  const missing: string[] = []
  const need = (ok: unknown, path: string) => {
    if (ok === undefined || ok === null || ok === '' || ok === false) missing.push(path)
  }
  if (k.personType === 'legal') {
    need(k.companyName, 'companyName')
    need(k.legalForm, 'legalForm')
    need(k.registerNumber, 'registerNumber')
    need(k.address?.street && k.address?.city, 'address')
    need(k.beneficialOwners?.length, 'beneficialOwners')
    for (const [i, b] of (k.beneficialOwners ?? []).entries()) {
      if (!b.name || !b.birthDate) missing.push(`beneficialOwners.${i}`)
    }
    need(k.transparencyRegisterChecked, 'transparencyRegisterChecked')
    // the person acting for the company is identified like a natural person
  }
  need(k.firstName, 'firstName')
  need(k.lastName, 'lastName')
  need(k.birthDate, 'birthDate')
  need(k.birthPlace, 'birthPlace')
  need(k.nationality, 'nationality')
  if (k.personType !== 'legal') need(k.address?.street && k.address?.city, 'address')
  need(k.idType, 'idType')
  need(k.idNumber, 'idNumber')
  need(k.idAuthority, 'idAuthority')
  need(k.idValidUntil, 'idValidUntil')
  if (k.idValidUntil && new Date(k.idValidUntil) < now) missing.push('idValidUntil:expired')
  need(k.method, 'method')
  need(k.identifiedAt, 'identifiedAt')
  need(k.sanctionsChecked, 'sanctionsChecked')
  need(k.riskLevel, 'riskLevel')
  if (k.pep) need(k.pepDetails, 'pepDetails')
  // enhanced due diligence (§ 15 GwG): PEP or high risk needs the source of funds
  if (k.pep || k.riskLevel === 'high') need(k.sourceOfFunds, 'sourceOfFunds')
  return missing
}

/** Records must be kept until the end of the 5th calendar year after the check was completed. */
export function retainUntil(completedAt: string | Date): string {
  const y = new Date(completedAt).getFullYear() + 5
  return new Date(Date.UTC(y, 11, 31, 23, 59, 59)).toISOString()
}

/** Is a deal subject to GwG identification? */
export function amlRequired(marketingType: 'sale' | 'rent' | null | undefined, monthlyRent?: number | null) {
  if (marketingType === 'rent') return (monthlyRent ?? 0) >= AML_RENT_THRESHOLD
  return true
}

/** Steps at which both parties must be identified. */
export const AML_GATED_STATUSES = ['notary', 'signed', 'completed']

export type PartyKyc = { role: 'buyer' | 'seller'; contact: number | null; name: string | null; status: 'missing' | 'open' | 'complete'; checkId: number | null; missing: string[] }

/** KYC status of buyer and seller of a deal: the newest complete check of the contact counts. */
export async function dealKycStatus(req: PayloadRequest, deal: Pick<Deal, 'buyer' | 'seller'>): Promise<PartyKyc[]> {
  const out: PartyKyc[] = []
  for (const role of ['buyer', 'seller'] as const) {
    const contactId = relId(deal[role]) as number | undefined
    if (!contactId) {
      out.push({ role, contact: null, name: null, status: 'missing', checkId: null, missing: ['contact'] })
      continue
    }
    const contact = (await req.payload.findByID({ collection: 'contacts', id: contactId, depth: 0, overrideAccess: true, req }).catch(() => null)) as Contact | null
    const checks = (await req.payload.find({ collection: 'kyc-checks', where: { contact: { equals: contactId } }, sort: '-updatedAt', limit: 20, depth: 0, overrideAccess: true, req }))
      .docs as KycCheck[]
    const complete = checks.find((c) => c.status === 'complete' && kycMissing(c).length === 0)
    const open = checks.find((c) => c.status === 'open')
    out.push({
      role,
      contact: contactId,
      name: contact?.displayName ?? null,
      status: complete ? 'complete' : open ? 'open' : 'missing',
      checkId: (complete ?? open)?.id ?? null,
      missing: complete ? [] : open ? kycMissing(open) : ['kyc'],
    })
  }
  return out
}

/** Prefill a new check from the contact. */
export function kycFromContact(c: Contact): Partial<KycCheck> {
  return {
    contact: c.id,
    personType: c.company && !c.lastName ? 'legal' : 'natural',
    firstName: c.firstName ?? undefined,
    lastName: c.lastName ?? undefined,
    companyName: c.company ?? undefined,
    address: { street: c.address?.street ?? null, postalCode: c.address?.postalCode ?? null, city: c.address?.city ?? null, country: c.address?.country ?? 'DE' },
  }
}

export const listingMonthlyRent = (l: Pick<Listing, 'marketingType' | 'prices'> | null) => (l?.marketingType === 'rent' ? (l.prices?.coldRent ?? null) : null)

/** GDPR job: delete checks (and the ID copies) whose retention period is over. */
export async function purgeExpiredKyc(req: PayloadRequest) {
  const now = new Date()
  const fiveYearsAgo = new Date(now.getFullYear() - 6, 0, 1).toISOString()
  const due = await req.payload.find({
    collection: 'kyc-checks',
    where: { or: [{ retainUntil: { less_than: now.toISOString() } }, { and: [{ retainUntil: { exists: false } }, { updatedAt: { less_than: fiveYearsAgo } }] }] },
    depth: 0,
    limit: 500,
    overrideAccess: true,
    req,
  })
  for (const k of due.docs as KycCheck[]) {
    const docs = (k.idCopy ?? []).map(relId).filter(Boolean) as number[]
    await req.payload.delete({ collection: 'kyc-checks', id: k.id, overrideAccess: true, context: { retentionPurge: true }, req })
    if (docs.length) await req.payload.delete({ collection: 'documents', where: { id: { in: docs } }, overrideAccess: true, req })
  }
  return { deleted: due.docs.length }
}

/** Document ids that must be kept because of an AML retention period. */
export async function retainedKycDocuments(req: PayloadRequest, contactId: number | string): Promise<number[]> {
  const checks = (await req.payload.find({ collection: 'kyc-checks', where: { contact: { equals: contactId } }, depth: 0, limit: 100, overrideAccess: true, req })).docs as KycCheck[]
  return checks.flatMap((k) => (k.idCopy ?? []).map(relId)).filter(Boolean) as number[]
}
