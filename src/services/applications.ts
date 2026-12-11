import type { PayloadRequest, Where } from 'payload'
import type { Application, Contact, Lead, Listing, User } from '../payload-types'
import { DEFAULT_LOCALE, resolveLocale, type Locale } from '../i18n/config'
import { formatMoney, t } from '../i18n/messages'
import { relId } from '../lib/http'
import { logActivity } from './activity'
import { queueEmail, renderEmail } from './email'

export class ApplicationError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

/** Upload rules for applicant documents */
export const APPLICANT_DOC_TYPES = ['incomeProof', 'creditReport', 'rentClearance', 'identity', 'financingProof', 'other'] as const
export const APPLICANT_DOC_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic']
export const APPLICANT_DOC_MAX_BYTES = 10 * 1024 * 1024
export const APPLICANT_DOC_MAX_COUNT = 12

const OPEN: Application['status'][] = ['invited', 'submitted', 'shortlisted']

/** Link to the self-disclosure form: the website's page (APPLICATION_FORM_URL with {token}/{locale}) or the built-in form. */
export function applicationUrl(token: string, locale: string) {
  const pattern = process.env.APPLICATION_FORM_URL
  if (pattern) return pattern.replace('{token}', token).replace('{locale}', locale)
  return `${process.env.PAYLOAD_PUBLIC_SERVER_URL || ''}/api/public/applications/${token}/form?locale=${locale}`
}

const fullName = (c?: Contact | null) => [c?.firstName, c?.lastName].filter(Boolean).join(' ') || null

export async function findByToken(req: PayloadRequest, token: string): Promise<Application | null> {
  if (!token || token.length < 20) return null
  const r = await req.payload.find({ collection: 'applications', where: { token: { equals: token } }, depth: 0, limit: 1, overrideAccess: true, req })
  return (r.docs[0] as Application) ?? null
}

/** Create (or reuse) an application for contact + listing and e-mail the link. */
export async function inviteApplicant(
  req: PayloadRequest,
  input: { listing: number | string; contact: number | string; lead?: number | string | null },
  opts: { send?: boolean } = {},
): Promise<{ application: Application; reused: boolean; url: string }> {
  const { payload } = req
  const existing = await payload.find({
    collection: 'applications',
    where: { and: [{ listing: { equals: input.listing } }, { contact: { equals: input.contact } }, { status: { in: OPEN } }] },
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
  })
  let application = existing.docs[0] as Application | undefined
  const reused = Boolean(application)
  if (!application) {
    application = (await payload.create({
      collection: 'applications',
      data: { listing: Number(input.listing), contact: Number(input.contact), lead: input.lead ? Number(input.lead) : undefined, status: 'invited' },
      overrideAccess: true,
      req,
    })) as Application
  }
  const contact = (await payload.findByID({ collection: 'contacts', id: input.contact, depth: 0, overrideAccess: true, req })) as Contact
  const locale = resolveLocale(contact.preferredLanguage)
  const url = applicationUrl(application.token!, locale)
  if (opts.send !== false && contact.email) {
    const listing = (await payload.findByID({ collection: 'listings', id: input.listing, depth: 0, locale, overrideAccess: true, req })) as Listing
    const key = listing.marketingType === 'rent' ? 'application.invite.bodyRent' : 'application.invite.bodySale'
    const { html, text } = await renderEmail(payload, locale, {
      name: fullName(contact),
      paragraphs: [t(locale, key, { listing: listing.title ?? '' }), t(locale, 'application.invite.privacy')],
      button: { label: t(locale, 'application.invite.button'), url },
    })
    await queueEmail(req, { to: contact.email, subject: t(locale, 'application.invite.subject', { listing: listing.title ?? '' }), html, text })
    await logActivity(req, {
      type: 'email',
      summary: `Selbstauskunft angefordert / self-disclosure requested: ${listing.referenceNumber ?? ''}`,
      contact: contact.id,
      listing: listing.id,
      lead: input.lead ?? undefined,
    })
  }
  return { application, reused, url }
}

/** Fields an applicant may fill in (whitelist). */
export type DisclosureInput = Partial<
  Pick<
    Application,
    | 'adults'
    | 'children'
    | 'moveInDate'
    | 'employment'
    | 'employer'
    | 'employedSince'
    | 'netIncome'
    | 'probation'
    | 'pets'
    | 'petsDetails'
    | 'smoker'
    | 'currentLandlord'
    | 'rentArrears'
    | 'insolvency'
    | 'equity'
    | 'financingConfirmed'
    | 'cashPurchase'
    | 'message'
  >
>

export async function submitApplication(req: PayloadRequest, token: string, data: DisclosureInput, meta: { ip?: string; final?: boolean } = {}) {
  const app = await findByToken(req, token)
  if (!app) throw new ApplicationError('Invalid link', 404)
  if (!['invited', 'submitted'].includes(app.status)) throw new ApplicationError('This application can no longer be changed', 409)
  const firstSubmit = app.status === 'invited' && meta.final !== false
  const updated = (await req.payload.update({
    collection: 'applications',
    id: app.id,
    data: {
      ...data,
      ...(meta.final !== false ? { status: 'submitted' as const, submittedAt: new Date().toISOString() } : {}),
      consent: { given: true, date: new Date().toISOString(), ip: meta.ip ?? null },
    },
    overrideAccess: true,
    req,
  })) as Application
  if (firstSubmit) await notifyAgentOfSubmission(req, updated)
  return updated
}

/** Store an uploaded file as a private document and link it to the application. */
export async function addApplicationDocument(
  req: PayloadRequest,
  token: string,
  file: { name: string; mimetype: string; data: Buffer },
  type: string,
) {
  const app = await findByToken(req, token)
  if (!app) throw new ApplicationError('Invalid link', 404)
  if (!['invited', 'submitted'].includes(app.status)) throw new ApplicationError('This application can no longer be changed', 409)
  if (!APPLICANT_DOC_MIME.includes(file.mimetype)) throw new ApplicationError('Only PDF, JPEG, PNG, WebP or HEIC files are allowed', 415)
  if (file.data.length > APPLICANT_DOC_MAX_BYTES) throw new ApplicationError('File too large (max. 10 MB)', 413)
  const existing = (app.documents ?? []).map(relId).filter(Boolean) as number[]
  if (existing.length >= APPLICANT_DOC_MAX_COUNT) throw new ApplicationError('Too many files', 409)
  const docType = (APPLICANT_DOC_TYPES as readonly string[]).includes(type) ? type : 'other'
  const safeName = file.name.replace(/[^\w.\- ]+/g, '_').slice(-80) || 'upload'
  const doc = await req.payload.create({
    collection: 'documents',
    data: {
      title: `Bewerbung #${app.id}: ${safeName}`,
      type: docType as never,
      listing: relId(app.listing) as number,
      contact: relId(app.contact) as number,
      notes: 'Upload Selbstauskunft / applicant upload',
    },
    file: { name: `app${app.id}-${Date.now()}-${safeName}`, mimetype: file.mimetype, data: file.data, size: file.data.length },
    overrideAccess: true,
    req,
  })
  await req.payload.update({
    collection: 'applications',
    id: app.id,
    data: { documents: [...existing, doc.id as number] },
    overrideAccess: true,
    req,
  })
  return { id: doc.id, type: docType, name: safeName }
}

async function notifyAgentOfSubmission(req: PayloadRequest, app: Application) {
  const agentId = relId(app.assignedTo)
  const agents: User[] = agentId
    ? [(await req.payload.findByID({ collection: 'users', id: agentId, depth: 0, overrideAccess: true, req })) as User]
    : ((await req.payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, depth: 0, overrideAccess: true, req })).docs as User[])
  for (const user of agents) {
    if (!user?.email || user.active === false) continue
    const locale = resolveLocale(user.language)
    const { html, text } = await renderEmail(req.payload, locale, {
      name: user.firstName,
      paragraphs: [t(locale, 'application.agent.body', { label: app.label ?? '', score: String(app.score ?? '–') })],
      button: { label: locale === 'de' ? 'Bewerbung öffnen' : 'Open application', url: `${process.env.PAYLOAD_PUBLIC_SERVER_URL || ''}/admin/collections/applications/${app.id}` },
    })
    await queueEmail(req, { to: user.email, subject: t(locale, 'application.agent.subject', { label: app.label ?? '' }), html, text })
  }
  await logActivity(req, {
    type: 'system',
    summary: `Selbstauskunft eingereicht (Score ${app.score ?? '–'}) / self-disclosure submitted`,
    contact: relId(app.contact),
    listing: relId(app.listing),
    lead: relId(app.lead),
  })
}

/** Applicants of a listing, best first. */
export async function rankApplicants(req: PayloadRequest, listingId: number | string, opts: { includeClosed?: boolean } = {}) {
  const where: Where = { listing: { equals: listingId } }
  const statuses = opts.includeClosed ? undefined : ['submitted', 'shortlisted', 'accepted']
  const r = await req.payload.find({
    collection: 'applications',
    where: statuses ? { and: [where, { status: { in: statuses } }] } : where,
    depth: 1,
    limit: 500,
    sort: '-score',
    overrideAccess: false,
    req,
  })
  const statusOrder: Record<string, number> = { accepted: 0, shortlisted: 1, submitted: 2, invited: 3, rejected: 4, withdrawn: 5 }
  const docs = (r.docs as Application[]).sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) || (b.score ?? -1) - (a.score ?? -1))
  return docs.map((a, i) => {
    const c = a.contact as Contact
    return {
      rank: i + 1,
      id: a.id,
      status: a.status,
      score: a.score ?? null,
      rentToIncome: a.rentToIncome ?? null,
      flags: ((a.scoreDetails as { flags?: string[] } | null)?.flags ?? []) as string[],
      name: c?.displayName ?? fullName(c),
      email: c?.email ?? null,
      phone: c?.phone ?? c?.mobile ?? null,
      persons: (a.adults ?? 0) + (a.children ?? 0) || null,
      netIncome: a.netIncome ?? null,
      employment: a.employment ?? null,
      moveInDate: a.moveInDate ?? null,
      pets: a.pets ?? null,
      documents: (a.documents ?? []).length,
      submittedAt: a.submittedAt ?? null,
    }
  })
}

/**
 * Accept / reject / shortlist applicants in one go and e-mail the decisions in each applicant's
 * language. `rejectOthers` rejects every other open application of the listing.
 */
export async function decideApplicants(
  req: PayloadRequest,
  listingId: number | string,
  input: { accept?: (number | string)[]; reject?: (number | string)[]; shortlist?: (number | string)[]; rejectOthers?: boolean; notify?: boolean },
) {
  const { payload } = req
  const all = await payload.find({ collection: 'applications', where: { listing: { equals: listingId } }, depth: 0, limit: 1000, overrideAccess: false, req })
  const byId = new Map((all.docs as Application[]).map((a) => [String(a.id), a]))
  const accept = new Set((input.accept ?? []).map(String).filter((id) => byId.has(id)))
  const shortlist = new Set((input.shortlist ?? []).map(String).filter((id) => byId.has(id) && !accept.has(id)))
  const reject = new Set((input.reject ?? []).map(String).filter((id) => byId.has(id) && !accept.has(id) && !shortlist.has(id)))
  if (input.rejectOthers) {
    for (const a of byId.values()) if (OPEN.includes(a.status) && !accept.has(String(a.id)) && !shortlist.has(String(a.id))) reject.add(String(a.id))
  }
  const listingDe = (await payload.findByID({ collection: 'listings', id: listingId, depth: 0, locale: DEFAULT_LOCALE, overrideAccess: true, req })) as Listing
  const result = { accepted: [] as number[], shortlisted: [] as number[], rejected: [] as number[], emailed: 0 }

  const apply = async (id: string, status: 'accepted' | 'rejected' | 'shortlisted') => {
    const a = byId.get(id)!
    if (a.status === status) return
    await payload.update({ collection: 'applications', id: a.id, data: { status }, overrideAccess: true, req, locale: DEFAULT_LOCALE })
    result[status].push(a.id as number)
    const leadId = relId(a.lead)
    if (leadId && status !== 'shortlisted') {
      const lead = (await payload.findByID({ collection: 'leads', id: leadId, depth: 0, overrideAccess: true, req }).catch(() => null)) as Lead | null
      if (lead && !['won', 'lost'].includes(lead.status)) {
        await payload.update({
          collection: 'leads',
          id: leadId,
          data: status === 'accepted' ? { status: 'offer' } : { status: 'lost', lostReason: 'Absage nach Selbstauskunft / rejected after application' },
          overrideAccess: true,
          req,
          context: { skipNotifications: true },
        })
      }
    }
    if (input.notify === false || status === 'shortlisted') return
    const contact = (await payload.findByID({ collection: 'contacts', id: relId(a.contact)!, depth: 0, overrideAccess: true, req })) as Contact
    if (!contact.email) return
    const locale = resolveLocale(contact.preferredLanguage) as Locale
    const listing = locale === DEFAULT_LOCALE ? listingDe : ((await payload.findByID({ collection: 'listings', id: listingId, depth: 0, locale, overrideAccess: true, req })) as Listing)
    const kind = status === 'accepted' ? 'accept' : 'reject'
    const { html, text } = await renderEmail(payload, locale, {
      name: fullName(contact),
      paragraphs: [
        t(locale, `application.${kind}.body`, { listing: listing.title ?? '' }),
        ...(status === 'rejected' ? [t(locale, 'application.reject.privacy')] : []),
      ],
    })
    await queueEmail(req, { to: contact.email, subject: t(locale, `application.${kind}.subject`, { listing: listing.title ?? '' }), html, text })
    await payload.update({ collection: 'applications', id: a.id, data: { decisionSentAt: new Date().toISOString() }, overrideAccess: true, req, locale: DEFAULT_LOCALE })
    result.emailed++
  }

  for (const id of accept) await apply(id, 'accepted')
  for (const id of shortlist) await apply(id, 'shortlisted')
  for (const id of reject) await apply(id, 'rejected')
  if (result.accepted.length || result.rejected.length) {
    await logActivity(req, {
      type: 'statusChange',
      summary: `Bewerber: ${result.accepted.length} Zusage(n), ${result.rejected.length} Absage(n) / applicants decided`,
      listing: listingId,
    })
  }
  return result
}

/** Monthly: delete rejected / withdrawn / never-submitted applications and their documents after N months. */
export async function purgeApplications(req: PayloadRequest) {
  const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })
  const months = settings?.applicationRetentionMonths ?? 6
  if (!months) return { deleted: 0 }
  const cutoff = new Date()
  cutoff.setMonth(cutoff.getMonth() - months)
  const iso = cutoff.toISOString()
  const r = await req.payload.find({
    collection: 'applications',
    where: {
      or: [
        { and: [{ status: { in: ['rejected', 'withdrawn'] } }, { decidedAt: { less_than: iso } }] },
        { and: [{ status: { equals: 'invited' } }, { invitedAt: { less_than: iso } }] },
      ],
    },
    depth: 0,
    limit: 500,
    overrideAccess: true,
    req,
  })
  for (const a of r.docs as Application[]) await deleteApplication(req, a)
  return { deleted: r.docs.length }
}

/** Delete an application together with the files the applicant uploaded. */
export async function deleteApplication(req: PayloadRequest, a: Application) {
  const docIds = (a.documents ?? []).map(relId).filter(Boolean) as number[]
  await req.payload.delete({ collection: 'applications', id: a.id, overrideAccess: true, req })
  if (docIds.length) await req.payload.delete({ collection: 'documents', where: { id: { in: docIds } }, overrideAccess: true, req })
}

/** Public summary of the listing for the form header */
export function formListing(listing: Listing, locale: Locale) {
  const price = listing.marketingType === 'rent' ? listing.prices?.totalRent || listing.prices?.coldRent : listing.prices?.purchasePrice
  return {
    title: listing.title,
    referenceNumber: listing.referenceNumber,
    marketingType: listing.marketingType === 'rent' ? 'rent' : 'sale',
    city: listing.address?.city ?? null,
    price: price ?? null,
    priceFormatted: price ? formatMoney(price, locale) : null,
  }
}
