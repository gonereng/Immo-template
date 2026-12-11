import { retainedKycDocuments } from './kyc'
import type { PayloadRequest, Where } from 'payload'

/** GDPR Art. 15/20: everything stored about a contact, as JSON. */
export async function exportContactData(req: PayloadRequest, contactId: number | string) {
  const { payload } = req
  const base = { depth: 0, overrideAccess: true, req, limit: 1000, pagination: false } as const
  const contact = await payload.findByID({ collection: 'contacts', id: contactId, depth: 0, overrideAccess: true, req })
  const by = { contact: { equals: contactId } }
  const nlWhere: Where = contact.email ? { or: [{ contact: { equals: contactId } }, { email: { equals: contact.email.toLowerCase() } }] } : by
  const [leads, viewings, activities, searchProfiles, tasks, documents, ownedListings, applications] = await Promise.all([
    payload.find({ collection: 'leads', where: by, ...base }),
    payload.find({ collection: 'viewings', where: by, ...base }),
    payload.find({ collection: 'activities', where: by, ...base }),
    payload.find({ collection: 'search-profiles', where: by, ...base }),
    payload.find({ collection: 'tasks', where: by, ...base }),
    payload.find({ collection: 'documents', where: by, ...base }),
    payload.find({ collection: 'listings', where: { owner: { equals: contactId } }, ...base }),
    payload.find({ collection: 'applications', where: by, ...base }),
  ])
  const newsletter = await payload.find({ collection: 'newsletter-subscribers', where: nlWhere, ...base })
  const signatures = await payload.find({ collection: 'signature-requests', where: by, ...base })
  const kycChecks = await payload.find({ collection: 'kyc-checks', where: by, ...base })
  return {
    exportedAt: new Date().toISOString(),
    contact,
    leads: leads.docs,
    viewings: viewings.docs,
    activities: activities.docs,
    searchProfiles: searchProfiles.docs,
    tasks: tasks.docs,
    applications: applications.docs.map(({ token: _t, ...a }) => a),
    kycChecks: kycChecks.docs,
    signatureRequests: signatures.docs.map(({ token: _t, ...s }) => s),
    newsletter: newsletter.docs.map(({ confirmToken: _c, unsubscribeToken: _u, ...n }) => n),
    documents: documents.docs.map((d) => ({ id: d.id, title: d.title, type: d.type, filename: d.filename })),
    ownedListings: ownedListings.docs.map((l) => ({ id: l.id, referenceNumber: l.referenceNumber, title: l.title })),
  }
}

/**
 * GDPR Art. 17: anonymise a contact. Personal data is removed, statistical records (lead counts,
 * pipeline) stay. Contacts that own listings are refused unless `force` (contracts are subject to
 * statutory retention periods — check with your data protection officer).
 */
export async function eraseContact(req: PayloadRequest, contactId: number | string, opts: { force?: boolean } = {}) {
  const { payload } = req
  const common = { overrideAccess: true, req } as const
  const owned = await payload.count({ collection: 'listings', where: { owner: { equals: contactId } }, ...common })
  if (owned.totalDocs && !opts.force) {
    return { ok: false as const, reason: 'Contact owns listings – use force=true after checking retention obligations.' }
  }
  const by = { contact: { equals: contactId } }
  const before = await payload.findByID({ collection: 'contacts', id: contactId, depth: 0, ...common })
  await payload.delete({
    collection: 'newsletter-subscribers',
    where: before.email ? { or: [by, { email: { equals: before.email.toLowerCase() } }] } : by,
    ...common,
  })

  await payload.update({
    collection: 'contacts',
    id: contactId,
    data: {
      salutation: null,
      title: null,
      firstName: null,
      lastName: `Anonymisiert #${contactId}`,
      company: null,
      email: null,
      phone: null,
      mobile: null,
      address: { street: null, postalCode: null, city: null, country: null },
      notes: null,
      tags: [],
      gdpr: { consentGiven: false, marketingOptIn: false, consentText: null, consentSource: null, erasedAt: new Date().toISOString() },
    },
    ...common,
  })
  await payload.update({ collection: 'leads', where: by, data: { message: null, subject: `Anonymisiert #${contactId}` }, ...common })
  await payload.update({ collection: 'viewings', where: by, data: { notes: null, feedback: { comment: null } }, ...common })
  await payload.update({ collection: 'activities', where: by, data: { body: null }, ...common })
  await payload.delete({ collection: 'search-profiles', where: by, ...common })
  await payload.delete({ collection: 'applications', where: by, ...common })
  // signed contracts are kept (commercial retention periods); unsigned requests are deleted
  await payload.delete({ collection: 'signature-requests', where: { and: [by, { status: { not_equals: 'signed' } }] }, ...common })
  const signed = await payload.find({ collection: 'signature-requests', where: { and: [by, { status: { equals: 'signed' } }] }, depth: 0, limit: 1000, ...common })
  // signed contracts and AML ID copies are subject to retention periods and stay
  const keep = [
    ...(signed.docs.map((d) => (typeof d.signedDocument === 'object' ? d.signedDocument?.id : d.signedDocument)).filter(Boolean) as number[]),
    ...(await retainedKycDocuments(req, contactId)),
  ]
  await payload.delete({ collection: 'documents', where: keep.length ? { and: [by, { id: { not_in: keep } }] } : by, ...common })
  return { ok: true as const }
}

/** Monthly retention job: anonymise prospects without any activity for N months. */
export async function runRetention(req: PayloadRequest) {
  const { payload } = req
  const settings = await payload.findGlobal({ slug: 'agency-settings', depth: 0, req })
  const months = settings?.dataRetentionMonths ?? 0
  if (!months) return { anonymised: 0 }
  const cutoff = new Date()
  cutoff.setMonth(cutoff.getMonth() - months)
  const candidates = await payload.find({
    collection: 'contacts',
    where: { and: [{ updatedAt: { less_than: cutoff.toISOString() } }, { 'gdpr.erasedAt': { exists: false } }] },
    depth: 0,
    limit: 500,
    overrideAccess: true,
    req,
  })
  let anonymised = 0
  for (const c of candidates.docs) {
    const recent: Where = { and: [{ contact: { equals: c.id } }, { updatedAt: { greater_than: cutoff.toISOString() } }] }
    const [acts, leads, profiles] = await Promise.all([
      payload.count({ collection: 'activities', where: recent, overrideAccess: true, req }),
      payload.count({ collection: 'leads', where: recent, overrideAccess: true, req }),
      payload.count({ collection: 'search-profiles', where: { and: [{ contact: { equals: c.id } }, { active: { equals: true } }] }, overrideAccess: true, req }),
    ])
    if (acts.totalDocs || leads.totalDocs || profiles.totalDocs) continue
    const res = await eraseContact(req, c.id)
    if (res.ok) anonymised++
  }
  return { anonymised }
}
