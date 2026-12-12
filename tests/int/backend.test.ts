import fs from 'fs'
import sharp from 'sharp'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import config from '../../src/payload.config'
import type { Contact, User } from '../../src/payload-types'
import { eraseContact } from '../../src/services/gdpr'
import { runMatchingForProfile } from '../../src/services/matching'
import { syncListingToPortal } from '../../src/services/portalSync'
import { generateExpose } from '../../src/services/expose'
import { listingFixture } from '../fixtures'
import { relId } from '../../src/lib/http'
import { createSocialDraft, publishSocialPost, runScheduledSocialPosts } from '../../src/services/social'
import { cancelInvoice, createDealInvoices, generateInvoicePdf, runInvoiceOverdue, sendInvoice } from '../../src/services/invoices'
import { confirmSubscription, purgePendingSubscribers, runNewsletterBatch, sendTestNewsletter, startNewsletter, subscribe, unsubscribe } from '../../src/services/newsletter'
import { generateSignPdf } from '../../src/services/signs'
import { listingChecklist, runChecklistReminders } from '../../src/services/documentChecklist'
import { purgeExpiredKyc } from '../../src/services/kyc'
import { createSignatureRequest, declineRequest, findOpenByToken, runSignatureExpiry, sendSignatureRequest, signRequest, textHash } from '../../src/services/signatures'
import { signPublicEndpoints } from '../../src/endpoints/signs'
import { computeAnalytics } from '../../src/services/analytics'
import { importStats, parseStatsCsv } from '../../src/services/portalStats'
import { adapters } from '../../src/portals'
import { feedEndpoint } from '../../src/endpoints/feeds'
import { addNote, agentToday, completeTask, updateLead, updateViewing } from '../../src/services/agentApp'
import { applyListingTexts, suggestLeadReply, suggestListingTexts, summarizeLead } from '../../src/services/aiAssist'
import { addApplicationDocument, decideApplicants, inviteApplicant, purgeApplications, rankApplicants, submitApplication } from '../../src/services/applications'

let payload: Payload
let admin: User
let agentA: User
let agentB: User

const wipe = async () => {
  for (const c of ['messages', 'kyc-checks', 'signature-requests', 'newsletters', 'newsletter-subscribers', 'social-posts', 'invoices', 'deals', 'applications', 'documents', 'activities', 'tasks', 'viewings', 'leads', 'search-profiles', 'portal-publications', 'listing-stats', 'calendar-busy', 'viewing-slots', 'email-templates', 'valuations', 'market-prices', 'listings', 'contacts', 'portals', 'payload-jobs', 'users'] as const) {
    await payload.delete({ collection: c, where: { id: { exists: true } }, overrideAccess: true, context: { skipSync: true, retentionPurge: true } })
  }
}

const baseListing = () => {
  const { id: _id, referenceNumber: _r, updatedAt: _u, createdAt: _c, ...rest } = listingFixture()
  return rest
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await wipe()
  admin = (await payload.create({ collection: 'users', data: { email: 'admin@test.dev', password: 'pw123456', role: 'admin' } })) as User
  agentA = (await payload.create({ collection: 'users', data: { email: 'a@test.dev', password: 'pw123456', role: 'agent' } })) as User
  agentB = (await payload.create({ collection: 'users', data: { email: 'b@test.dev', password: 'pw123456', role: 'agent' } })) as User
})

afterAll(async () => {
  await payload?.destroy?.()
})

describe('users', () => {
  it('first user became admin, others keep their role', () => {
    expect(admin.role).toBe('admin')
    expect(agentA.role).toBe('agent')
  })
})

describe('listings', () => {
  it('generates reference number and per-locale slugs; public only sees active listings without internals', async () => {
    const created = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), status: 'active', agent: agentA.id, internalNotes: 'geheim', address: { ...baseListing().address!, showFullAddress: false } },
      context: { skipSync: true, skipMatching: true },
    })
    await payload.update({ collection: 'listings', id: created.id, locale: 'en', data: { title: 'Nice 3-room flat' }, context: { skipSync: true } })
    await payload.create({ collection: 'listings', data: { ...baseListing(), status: 'draft', title: 'Entwurf' }, context: { skipSync: true } })

    expect(created.referenceNumber).toMatch(/^IM-\d{4}-\d{4}/)
    const all = (await payload.findByID({ collection: 'listings', id: created.id, locale: 'all', depth: 0 })) as any
    expect(all.slug.de).toMatch(/^schoene-3-zimmer-wohnung-/)
    expect(all.slug.en).toMatch(/^nice-3-room-flat-/)

    const pub = await payload.find({ collection: 'listings', overrideAccess: false, depth: 0 })
    expect(pub.docs).toHaveLength(1)
    expect(pub.docs[0].internalNotes).toBeUndefined()
    expect(pub.docs[0].address?.street).toBeNull()

    const staff = await payload.find({ collection: 'listings', overrideAccess: false, user: agentB, depth: 0 })
    expect(staff.docs).toHaveLength(2)
  })

  it('enforces GEG energy certificate for active residential listings', async () => {
    await expect(
      payload.create({ collection: 'listings', data: { ...baseListing(), status: 'active', energy: {} }, context: { skipSync: true } }),
    ).rejects.toThrow()
  })

  it('renders an Exposé PDF in English', async () => {
    const l = (await payload.find({ collection: 'listings', where: { status: { equals: 'active' } }, limit: 1 })).docs[0]
    const req = await createLocalReq({ user: admin as any }, payload)
    const pdf = await generateExpose(req, l.id, 'en')
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.length).toBeGreaterThan(1000)
  })
})

describe('CRM access control', () => {
  it('agents only see their own and unassigned leads', async () => {
    const c = (await payload.create({ collection: 'contacts', data: { lastName: 'Kunde', email: 'k@test.dev' } })) as Contact
    const ctx = { skipNotifications: true }
    await payload.create({ collection: 'leads', data: { contact: c.id, assignedTo: agentA.id, status: 'new' }, context: ctx })
    await payload.create({ collection: 'leads', data: { contact: c.id, assignedTo: agentB.id, status: 'new' }, context: ctx })
    await payload.create({ collection: 'leads', data: { contact: c.id, status: 'new' }, context: ctx })

    const forA = await payload.find({ collection: 'leads', overrideAccess: false, user: agentA })
    expect(forA.totalDocs).toBe(2)
    const forAdmin = await payload.find({ collection: 'leads', overrideAccess: false, user: admin })
    expect(forAdmin.totalDocs).toBe(3)
    const anon = await payload.find({ collection: 'leads', overrideAccess: false }).catch(() => null)
    expect(anon?.totalDocs ?? 0).toBe(0)
  })

  it('auto-assigns a lead to the listing agent and logs activity', async () => {
    const l = (await payload.find({ collection: 'listings', where: { status: { equals: 'active' } }, limit: 1 })).docs[0]
    const c = (await payload.create({ collection: 'contacts', data: { lastName: 'Auto', email: 'auto@test.dev' } })) as Contact
    const lead = await payload.create({ collection: 'leads', data: { contact: c.id, listing: l.id, status: 'new' }, context: { skipNotifications: true } })
    expect(typeof lead.assignedTo === 'object' ? lead.assignedTo?.id : lead.assignedTo).toBe(agentA.id)
    const acts = await payload.count({ collection: 'activities', where: { lead: { equals: lead.id } } })
    expect(acts.totalDocs).toBe(1)
  })
})

describe('search profiles', () => {
  it('matches active listings, records the match and creates a task', async () => {
    const c = (await payload.create({
      collection: 'contacts',
      data: { lastName: 'Sucher', email: 's@test.dev', preferredLanguage: 'en', gdpr: { consentGiven: true, marketingOptIn: true } },
    })) as Contact
    const p = await payload.create({
      collection: 'search-profiles',
      data: { contact: c.id, marketingType: 'sale', cities: ['Berlin'], priceMax: 500000 },
      context: { skipMatching: true },
    })
    const req = await createLocalReq({}, payload)
    const res = await runMatchingForProfile(req, p.id)
    expect(res.matched).toBe(1)
    const again = await runMatchingForProfile(req, p.id)
    expect(again.matched).toBe(0)
    const tasks = await payload.count({ collection: 'tasks', where: { contact: { equals: c.id } } })
    expect(tasks.totalDocs).toBe(1)
  })
})

describe('portal sync (test mode)', () => {
  it('exports OpenImmo and IS24 payloads and tracks publication status', async () => {
    const oi = await payload.create({ collection: 'portals', data: { name: 'OI Test', type: 'openimmo', testMode: true, enabled: true } })
    const is = await payload.create({ collection: 'portals', data: { name: 'IS24 Test', type: 'immoscout24', testMode: true, enabled: true } })
    const l = (await payload.find({ collection: 'listings', where: { status: { equals: 'active' } }, limit: 1 })).docs[0]
    await payload.update({ collection: 'listings', id: l.id, data: { publishTo: [oi.id, is.id] }, context: { skipSync: true } })
    const req = await createLocalReq({}, payload)
    await syncListingToPortal(req, { listingId: l.id, portalId: oi.id, action: 'publish' })
    await syncListingToPortal(req, { listingId: l.id, portalId: is.id, action: 'publish' })
    const pubs = await payload.find({ collection: 'portal-publications', where: { listing: { equals: l.id } }, depth: 0 })
    expect(pubs.docs.map((d) => d.status)).toEqual(['published', 'published'])
    expect(fs.readdirSync('./var/test-portal-exports/oi_test').some((f) => f.endsWith('.zip'))).toBe(true)
    expect(fs.existsSync(`./var/test-portal-exports/is24_test/${l.referenceNumber}.json`)).toBe(true)
    // the export contains the full street although the public address is hidden
    const xml = fs.readdirSync('./var/test-portal-exports/oi_test').find((f) => f.endsWith('.xml'))!
    expect(fs.readFileSync(`./var/test-portal-exports/oi_test/${xml}`, 'utf8')).toContain('<strasse>Hauptstr.</strasse>')

    // archiving removes it from portals
    await payload.update({ collection: 'listings', id: l.id, data: { status: 'archived' }, context: { skipSync: true } })
    await syncListingToPortal(req, { listingId: l.id, portalId: is.id, action: 'unpublish' })
    const after = await payload.find({ collection: 'portal-publications', where: { portal: { equals: is.id } }, depth: 0 })
    expect(after.docs[0].status).toBe('unpublished')
  })

  it('queues sync jobs when a live listing is saved', async () => {
    const portal = (await payload.find({ collection: 'portals', limit: 1 })).docs[0]
    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
    await payload.create({ collection: 'listings', data: { ...baseListing(), status: 'active', publishTo: [portal.id] }, context: { skipMatching: true } })
    const jobs = await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'portalSync' } } })
    expect(jobs.totalDocs).toBe(1)
  })
})

describe('GDPR', () => {
  it('anonymises a contact and removes search profiles', async () => {
    const c = (await payload.find({ collection: 'contacts', where: { email: { equals: 's@test.dev' } } })).docs[0] as Contact
    const req = await createLocalReq({ user: admin as any }, payload)
    const res = await eraseContact(req, c.id)
    expect(res.ok).toBe(true)
    const after = (await payload.findByID({ collection: 'contacts', id: c.id })) as Contact
    expect(after.email).toBeNull()
    expect(after.gdpr?.erasedAt).toBeTruthy()
    expect((await payload.count({ collection: 'search-profiles', where: { contact: { equals: c.id } } })).totalDocs).toBe(0)
  })
})

describe('translation', () => {
  it('fills empty target texts, keeps other fields and marks them as machine-translated', async () => {
    const { translateListing } = await import('../../src/services/translate')
    const l = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'Helle Wohnung', status: 'draft' },
      context: { skipSync: true },
    })
    await payload.update({ collection: 'listings', id: l.id, locale: 'en', data: { title: 'Bright flat', description: 'Own text' }, context: { skipSync: true } })
    const req = await createLocalReq({ user: admin as any }, payload)
    const res = await translateListing(req, l.id, { from: 'de' })
    expect(res[0].locale).toBe('en')
    expect(res[0].fields).toContain('prices.buyerCommission')
    expect(res[0].fields).not.toContain('title')
    expect(res[0].fields).not.toContain('description')

    const en = (await payload.findByID({ collection: 'listings', id: l.id, locale: 'en', fallbackLocale: false, depth: 0 })) as any
    expect(en.title).toBe('Bright flat')
    expect(en.description).toBe('Own text')
    expect(en.prices.buyerCommission).toBe('[EN] 3,57 % inkl. MwSt.')
    expect(en.prices.purchasePrice).toBe(450000)
    expect(en.translationStatus).toBe('machine')
    const de = (await payload.findByID({ collection: 'listings', id: l.id, locale: 'de', depth: 0 })) as any
    expect(de.title).toBe('Helle Wohnung')
    expect(de.translationStatus).toBe('original')

    const again = await translateListing(req, l.id, { from: 'de', overwrite: true })
    expect(again[0].fields).toContain('description')
    const en2 = (await payload.findByID({ collection: 'listings', id: l.id, locale: 'en', depth: 0 })) as any
    expect(en2.title).toBe('[EN] Helle Wohnung')
    expect(en2.slug).toMatch(/^en-helle-wohnung-im-/)
  })
})

describe('owner reports', () => {
  it('counts views and builds and sends the report in the owner language', async () => {
    const { addStat, sumStats } = await import('../../src/services/stats')
    const { buildOwnerReport, sendOwnerReport, runOwnerReports } = await import('../../src/services/ownerReport')
    const req = await createLocalReq({ user: admin as any }, payload)
    const owner = await payload.create({ collection: 'contacts', data: { lastName: 'Owner', email: 'owner@test.dev', preferredLanguage: 'en', types: ['owner'] } as any })
    const l = await payload.create({
      collection: 'listings',
      data: { ...baseListing(), status: 'active', owner: owner.id, ownerReport: { enabled: true, frequency: 'weekly' } },
      context: { skipSync: true, skipMatching: true },
    })
    await addStat(req, { listing: l.id, channel: 'website', field: 'views' })
    await addStat(req, { listing: l.id, channel: 'website', field: 'views' })
    await addStat(req, { listing: l.id, channel: 'ImmoScout24', field: 'views', value: 40, mode: 'set' })
    await addStat(req, { listing: l.id, channel: 'ImmoScout24', field: 'views', value: 42, mode: 'set' })
    const contact = await payload.create({ collection: 'contacts', data: { lastName: 'Interested', email: 'int@test.dev' } as any })
    await payload.create({ collection: 'leads', data: { contact: contact.id, listing: l.id, status: 'new', source: 'immoscout24' } as any, context: { skipNotifications: true } })
    await payload.create({
      collection: 'viewings',
      data: { listing: l.id, contact: contact.id, start: new Date(Date.now() - 86_400_000).toISOString(), status: 'done', feedback: { interest: 'high', comment: 'Love the balcony' }, sendConfirmation: false } as any,
      context: { skipNotifications: true },
    })

    expect((await sumStats(req, l.id)).views).toBe(44)
    const data = await buildOwnerReport(req, l.id)
    expect(data.views.period.byChannel.ImmoScout24.views).toBe(42)
    expect(data.enquiries.period).toBe(1)
    expect(data.enquiries.bySource.immoscout24).toBe(1)
    expect(data.viewings.done).toBe(1)
    expect(data.viewings.feedback[0].comment).toBe('Love the balcony')

    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
    const res = await sendOwnerReport(req, l.id)
    expect(res.sent).toBe(true)
    const mail = (await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } } })).docs.find((j: any) => j.input.to === 'owner@test.dev') as any
    expect(mail.input.subject).toMatch(/^Marketing report:/)
    expect(mail.input.html).toContain('Love the balcony')
    expect(mail.input.text).toContain('ImmoScout24 | 42')

    // just sent → not due again
    expect((await runOwnerReports(req)).sent).toBe(0)
  })
})

describe('calendar', () => {
  it('gives every user a feed token, lists their viewings and blocks double bookings', async () => {
    const { buildUserFeed } = await import('../../src/services/calendar')
    const saved = (await payload.findByID({ collection: 'users', id: agentB.id })) as User
    expect(saved.calendarToken?.length).toBeGreaterThan(20)
    // emptying the token (the "reset" button) creates a new one
    const reset = (await payload.update({ collection: 'users', id: agentB.id, data: { calendarToken: '' } })) as User
    expect(reset.calendarToken).not.toBe(saved.calendarToken)

    const l = await payload.create({ collection: 'listings', data: { ...baseListing(), status: 'active', agent: agentB.id }, context: { skipSync: true, skipMatching: true } })
    const c = await payload.create({ collection: 'contacts', data: { lastName: 'Cal', email: 'cal@test.dev' } as any })
    const start = new Date(Date.now() + 2 * 86_400_000)
    start.setUTCHours(9, 0, 0, 0)
    const base = { listing: l.id, contact: c.id, agent: agentB.id, sendConfirmation: false } as any
    await payload.create({ collection: 'viewings', data: { ...base, start: start.toISOString() } })

    const overlapping = new Date(start.getTime() + 15 * 60_000).toISOString()
    const conflictMessage = (p: Promise<unknown>) => p.then(() => 'saved', (e: any) => String(e.data?.errors?.[0]?.message ?? e.message))
    expect(await conflictMessage(payload.create({ collection: 'viewings', data: { ...base, start: overlapping } }))).toMatch(/Terminkonflikt/)
    // external busy time blocks too
    await payload.create({
      collection: 'calendar-busy',
      data: { user: agentB.id, start: new Date(start.getTime() + 3 * 3_600_000).toISOString(), end: new Date(start.getTime() + 4 * 3_600_000).toISOString(), source: 'Google' },
    })
    expect(await conflictMessage(payload.create({ collection: 'viewings', data: { ...base, start: new Date(start.getTime() + 3.5 * 3_600_000).toISOString() } }))).toMatch(/Google/)
    // explicit override works
    await payload.create({ collection: 'viewings', data: { ...base, start: overlapping, ignoreConflicts: true } })
    // back to back is fine
    await payload.create({ collection: 'viewings', data: { ...base, start: new Date(start.getTime() + 60 * 60_000).toISOString() } })

    const req = await createLocalReq({}, payload)
    const ics = await buildUserFeed(req, reset)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3)
    expect(ics).toContain('LOCATION:Hauptstr.')
  })
})

describe('online booking', () => {
  it('generates slots in local time, books, blocks overbooking, cancels by token and sends reminders', async () => {
    const { generateSlots, publicSlots, bookSlot, cancelByToken, runViewingReminders, zonedDate } = await import('../../src/services/booking')
    expect(zonedDate('2027-01-05', '10:00').toISOString()).toBe('2027-01-05T09:00:00.000Z')
    expect(zonedDate('2027-07-05', '10:00').toISOString()).toBe('2027-07-05T08:00:00.000Z')

    const req = await createLocalReq({ user: admin as any }, payload)
    const agent = (await payload.create({ collection: 'users', data: { email: 'book@test.dev', password: 'pw123456', role: 'agent' } })) as User
    const l = await payload.create({ collection: 'listings', data: { ...baseListing(), status: 'active', agent: agent.id, onlineBooking: true }, context: { skipSync: true, skipMatching: true } })
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
    // the agent is busy 11:00–11:30 local time
    await payload.create({ collection: 'calendar-busy', data: { user: agent.id, start: zonedDate(day, '11:00').toISOString(), end: zonedDate(day, '11:30').toISOString(), source: 'Outlook' } })
    const gen = await generateSlots(req, l.id, { days: [day], from: '10:00', to: '12:00', duration: 30 })
    expect(gen.created).toHaveLength(3)
    expect(gen.skipped).toHaveLength(1)
    // running it again doesn't duplicate
    expect((await generateSlots(req, l.id, { days: [day], from: '10:00', to: '12:00', duration: 30 })).created).toHaveLength(0)

    const listing = (await payload.findByID({ collection: 'listings', id: l.id })) as any
    const free = await publicSlots(req, listing)
    expect(free).toHaveLength(3)

    const c1 = await payload.create({ collection: 'contacts', data: { lastName: 'One', email: 'one@test.dev', mobile: '0171 1234567' } as any })
    const c2 = await payload.create({ collection: 'contacts', data: { lastName: 'Two', email: 'two@test.dev' } as any })
    const v = await bookSlot(req, free[0].id, c1, { message: 'Hallo' })
    expect(v.status).toBe('confirmed')
    expect(v.bookedOnline).toBe(true)
    await expect(bookSlot(req, free[0].id, c2)).rejects.toThrow(/fully booked/)
    expect(await publicSlots(req, listing)).toHaveLength(2)
    // the agent can't be double booked by hand either
    const clash = await payload.create({ collection: 'viewings', data: { listing: l.id, contact: c2.id, agent: agent.id, start: free[0].start, sendConfirmation: false } as any }).then(
      () => 'saved',
      () => 'blocked',
    )
    expect(clash).toBe('blocked')

    // reminder: pretend it was booked a day ago and starts within 24 h
    await payload.update({
      collection: 'viewings',
      id: v.id,
      data: { start: new Date(Date.now() + 20 * 3_600_000).toISOString(), end: new Date(Date.now() + 20.5 * 3_600_000).toISOString(), ignoreConflicts: true },
    })
    await payload.db.updateOne({ collection: 'viewings', id: v.id, data: { createdAt: new Date(Date.now() - 86_400_000).toISOString() } })
    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
    const sent = await runViewingReminders(req)
    expect(sent).toEqual({ emails: 1, sms: 1 })
    const mails = (await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } } })).docs.map((j: any) => j.input)
    const reminder = mails.find((m: any) => m.to === 'one@test.dev')
    expect(reminder.subject).toMatch(/Erinnerung/)
    expect(reminder.html).toContain('/api/public/bookings/cancel?token=')
    expect((await runViewingReminders(req)).emails).toBe(0)

    const token = ((await payload.findByID({ collection: 'viewings', id: v.id, showHiddenFields: true })) as any).cancelToken
    expect((await cancelByToken(req, token)).ok).toBe(true)
    expect((await cancelByToken(req, token)).ok).toBe(false)
    expect(await publicSlots(req, listing)).toHaveLength(3)
  })
})

describe('CRM e-mail', () => {
  it('fills placeholders, logs the message, sets a plus-address reply-to and links replies', async () => {
    process.env.INBOUND_EMAIL_ADDRESS = 'crm@agency.test'
    const { fillPlaceholders, sendCrmEmail, storeInboundMail, greeting } = await import('../../src/services/crmMail')
    expect(fillPlaceholders('Hi {{contact.firstName}} {{unknown.x}}{{greeting}}', { contact: { firstName: 'Eva' }, greeting: 'G' })).toBe('Hi Eva G')
    expect(greeting({ salutation: 'ms', lastName: 'Meier' } as any, 'de')).toBe('Sehr geehrte Frau Meier,')
    expect(greeting({ firstName: 'Tom', lastName: 'Lee' } as any, 'en')).toBe('Dear Tom Lee,')

    const req = await createLocalReq({ user: agentA as any }, payload)
    const l = await payload.create({ collection: 'listings', data: { ...baseListing(), status: 'active', agent: agentA.id }, context: { skipSync: true, skipMatching: true } })
    const c = await payload.create({ collection: 'contacts', data: { salutation: 'mr', firstName: 'Paul', lastName: 'Kunde', email: 'paul@test.dev', preferredLanguage: 'de', assignedTo: agentA.id } as any })
    const lead = await payload.create({ collection: 'leads', data: { contact: c.id, listing: l.id, status: 'new', assignedTo: agentA.id } as any, context: { skipNotifications: true } })
    const tpl = await payload.create({ collection: 'email-templates', locale: 'de', data: { name: 'T', subject: 'Zu {{listing.referenceNumber}}', body: '{{greeting}}\n\nPreis: {{listing.price}}', attachExpose: true } })

    const { renderTemplate, loadMailContext } = await import('../../src/services/crmMail')
    const rendered = await renderTemplate(req, tpl.id, await loadMailContext(req, { lead: lead.id }))
    expect(rendered.body).toMatch(/^Sehr geehrter Herr Kunde,\n\nPreis: 450\.000\s€$/)

    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
    const msg = await sendCrmEmail(req, { lead: lead.id, subject: rendered.subject, body: rendered.body, attachExpose: true })
    expect(msg.to).toBe('paul@test.dev')
    expect(msg.status).toBe('queued')
    const job = (await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } } })).docs[0] as any
    expect(job.input.replyTo).toBe(`crm+m${msg.id}@agency.test`)
    expect(job.input.exposeListingId).toBe(l.id)

    // the job sends it (console adapter in tests) with the Exposé and marks the message as sent
    await payload.jobs.runByID({ id: job.id })
    const after = (await payload.findByID({ collection: 'messages', id: msg.id })) as any
    expect(after.status).toBe('sent')

    // reply from another address is matched by the plus tag
    const reply = await storeInboundMail(req, {
      from: { address: 'paul.private@test.dev', name: 'Paul' },
      to: [`crm+m${msg.id}@agency.test`],
      subject: `Re: ${rendered.subject}`,
      text: 'Gerne Besichtigung am Samstag',
      messageId: '<abc@test>',
    })
    expect(relId(reply?.lead)).toBe(lead.id)
    expect(relId(reply?.replyTo)).toBe(msg.id)
    expect(await storeInboundMail(req, { from: { address: 'x@y.z' }, to: ['crm@agency.test'], subject: 'x', text: '', messageId: '<abc@test>' })).toBeNull()
    // a mail from a known address without tag is linked by sender
    const byAddress = await storeInboundMail(req, { from: { address: 'paul@test.dev' }, to: ['crm@agency.test'], subject: 'Frage', text: '?' })
    expect(relId(byAddress?.contact)).toBe(c.id)
    expect(relId(byAddress?.lead)).toBe(lead.id)
    // the agent is notified
    const notes = (await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } } })).docs.map((j: any) => j.input.to)
    expect(notes).toContain(agentA.email)
  })
})

describe('portal enquiry e-mails', () => {
  it('turns an ImmoScout24 mail into a lead for the right listing, once', async () => {
    await import('../../src/services/portalMail')
    const { processInbound } = await import('../../src/services/inbox')
    const req = await createLocalReq({}, payload)
    const l = await payload.create({ collection: 'listings', data: { ...baseListing(), status: 'active', agent: agentA.id }, context: { skipSync: true, skipMatching: true } })
    const mail = {
      from: { address: 'noreply@immobilienscout24.de' },
      to: ['crm@agency.test'],
      subject: 'Kontaktanfrage',
      messageId: '<portal-1@test>',
      text: `Ihre Objekt-Nr.: ${l.referenceNumber}\nVorname: Lena\nNachname: Portal\nE-Mail: lena@test.dev\nTelefon: 0170 1111111\nNachricht: Noch frei?`,
    }
    expect(await processInbound(req, mail)).toBe('lead')
    expect(await processInbound(req, mail)).toBe('lead') // duplicate is recognised, no second lead
    const leads = await payload.find({ collection: 'leads', where: { externalId: { equals: '<portal-1@test>' } }, depth: 0 })
    expect(leads.totalDocs).toBe(1)
    const lead = leads.docs[0] as any
    expect(lead.source).toBe('immoscout24')
    expect(lead.listing).toBe(l.id)
    expect(lead.assignedTo).toBe(agentA.id)
    expect(lead.message).toBe('Noch frei?')
    // ordinary mail is stored as a message instead
    expect(await processInbound(req, { from: { address: 'friend@example.com' }, to: ['crm@agency.test'], subject: 'Hi', text: 'Hallo' })).toBe('message')
  })
})

describe('online valuation', () => {
  it('estimates from comparables and market prices and stores the result', async () => {
    await payload.create({ collection: 'market-prices', data: { postalCode: '994', marketingType: 'sale', propertyType: 'apartment', pricePerSqm: 6000 } })
    await payload.create({ collection: 'market-prices', data: { city: 'Teststadt', marketingType: 'sale', propertyType: 'all', pricePerSqm: 4000 } })
    const v = await payload.create({
      collection: 'valuations',
      data: { marketingType: 'sale', propertyType: 'apartment', address: { postalCode: '99437', city: 'Teststadt' }, livingArea: 70, yearBuilt: 2000, condition: 'wellKept' },
    })
    // the more specific prefix (994) wins over the city row
    expect(v.estimate?.basis).toBe('market')
    expect(v.estimate?.pricePerSqm).toBeGreaterThan(5900)
    expect(v.estimate?.value).toBeGreaterThan(400_000)
    expect(v.label).toContain('99437')
  })
})

describe('applications (self-disclosure + shortlist)', () => {
  it('invites by token, scores submissions, ranks them and sends the decisions', async () => {
    const req = await createLocalReq({ user: { ...admin, collection: 'users' } as any }, payload)
    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: {
        ...baseListing(),
        title: 'Mietwohnung Bewerbung',
        marketingType: 'rent',
        status: 'active',
        agent: agentA.id,
        prices: { coldRent: 800, additionalCosts: 150, heatingCosts: 50 },
        areas: { ...baseListing().areas, rooms: 3 },
      } as any,
      context: { skipSync: true, skipMatching: true },
    })
    expect(listing.prices?.totalRent).toBe(1000)
    const mk = async (email: string, lang: 'de' | 'en') => {
      const c = await payload.create({ collection: 'contacts', data: { lastName: email.split('@')[0], email, preferredLanguage: lang } })
      const l = await payload.create({ collection: 'leads', data: { contact: c.id, listing: listing.id, type: 'rent', status: 'viewing' }, context: { skipNotifications: true } })
      return { c, l }
    }
    const good = await mk('good@test.dev', 'en')
    const weak = await mk('weak@test.dev', 'de')
    const jobsBefore = (await payload.count({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } } })).totalDocs

    const invGood = await inviteApplicant(req, { listing: listing.id, contact: good.c.id, lead: good.l.id })
    const invAgain = await inviteApplicant(req, { listing: listing.id, contact: good.c.id, lead: good.l.id })
    expect(invAgain.reused).toBe(true)
    expect(invAgain.application.id).toBe(invGood.application.id)
    expect(relId(invGood.application.assignedTo)).toBe(agentA.id)
    expect(invGood.url).toContain(`/api/public/applications/${invGood.application.token}/form?locale=en`)
    const invWeak = await inviteApplicant(req, { listing: listing.id, contact: weak.c.id, lead: weak.l.id })

    const tokenGood = invGood.application.token!
    const doc = await addApplicationDocument(req, tokenGood, { name: 'Gehalt <1>.pdf', mimetype: 'application/pdf', data: Buffer.from('%PDF-1.4 test') }, 'incomeProof')
    expect(doc.type).toBe('incomeProof')
    expect(doc.name).toBe('Gehalt _1_.pdf')
    await expect(addApplicationDocument(req, tokenGood, { name: 'x.exe', mimetype: 'application/x-msdownload', data: Buffer.from('MZ') }, 'other')).rejects.toThrow(/Only PDF/)

    const subGood = await submitApplication(req, tokenGood, { adults: 2, netIncome: 4000, employment: 'employed', moveInDate: '2027-01-01' }, { ip: '127.0.0.1' })
    expect(subGood.status).toBe('submitted')
    expect(subGood.rentToIncome).toBe(0.25)
    expect(subGood.consent?.given).toBe(true)
    const subWeak = await submitApplication(req, invWeak.application.token!, { adults: 1, netIncome: 2000, employment: 'student' })
    expect(subWeak.score!).toBeLessThan(subGood.score!)
    await expect(submitApplication(req, 'x'.repeat(32), {})).rejects.toThrow(/Invalid link/)

    const ranked = await rankApplicants(req, listing.id)
    expect(ranked.map((r) => r.id)).toEqual([subGood.id, subWeak.id])
    expect(ranked[0]).toMatchObject({ rank: 1, documents: 1, persons: 2 })
    expect(ranked[1].flags).toContain('highRentToIncome')

    const res = await decideApplicants(req, listing.id, { accept: [subGood.id], rejectOthers: true })
    expect(res).toMatchObject({ accepted: [subGood.id], rejected: [subWeak.id], emailed: 2 })
    const leadGood = await payload.findByID({ collection: 'leads', id: good.l.id })
    const leadWeak = await payload.findByID({ collection: 'leads', id: weak.l.id })
    expect(leadGood.status).toBe('offer')
    expect(leadWeak.status).toBe('lost')
    // closed applications can't be changed any more
    await expect(submitApplication(req, invWeak.application.token!, { adults: 3 })).rejects.toThrow(/no longer/)
    // 3 invites (the repeated one is sent again) + 2 agent notifications + 2 decisions
    const jobsAfter = await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } }, limit: 100, sort: '-createdAt' })
    expect(jobsAfter.totalDocs - jobsBefore).toBe(7)
    const subjects = jobsAfter.docs.map((j: any) => j.input.subject)
    expect(subjects).toEqual(expect.arrayContaining(['Good news: "Mietwohnung Bewerbung"', 'Ihre Bewerbung für „Mietwohnung Bewerbung“']))

    // retention: rejected applications older than the retention period are deleted with their files
    await payload.update({ collection: 'applications', id: subWeak.id, data: { decidedAt: '2020-01-01T00:00:00.000Z' } })
    await payload.update({ collection: 'applications', id: subGood.id, data: { decidedAt: '2020-01-01T00:00:00.000Z' } })
    const purged = await purgeApplications(req)
    expect(purged.deleted).toBe(1)
    expect((await payload.count({ collection: 'applications', where: { listing: { equals: listing.id } } })).totalDocs).toBe(1)
    expect((await payload.count({ collection: 'documents', where: { id: { equals: doc.id } } })).totalDocs).toBe(1)
  })
})

describe('deals & invoices', () => {
  it('checks the commission split, syncs statuses, numbers, sends, pays and cancels invoices', async () => {
    const req = await createLocalReq({ user: { ...admin, collection: 'users' } as any }, payload)
    const owner = await payload.create({ collection: 'contacts', data: { firstName: 'Olga', lastName: 'Owner', email: 'owner-deal@test.dev', address: { street: 'Weg 1', postalCode: '10115', city: 'Berlin' } } })
    const buyer = await payload.create({ collection: 'contacts', data: { firstName: 'Bert', lastName: 'Buyer', email: 'buyer-deal@test.dev', preferredLanguage: 'en' } })
    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'Deal-Wohnung', status: 'active', propertyType: 'apartment', marketingType: 'sale', owner: owner.id, agent: agentA.id } as any,
      context: { skipSync: true, skipMatching: true },
    })
    const lead = await payload.create({ collection: 'leads', data: { contact: buyer.id, listing: listing.id, type: 'buy', status: 'viewing' }, context: { skipNotifications: true } })

    const bad = await payload
      .create({ collection: 'deals', data: { listing: listing.id, buyer: buyer.id, commission: { buyerShare: 3, sellerShare: 2 } } as any })
      .catch((e) => e)
    expect(bad.data?.errors?.[0]?.message).toContain('656c')

    const deal = await payload.create({
      collection: 'deals',
      data: { listing: listing.id, buyer: buyer.id, lead: lead.id, offers: [{ amount: 470_000, status: 'rejected' }, { amount: 480_000, status: 'accepted' }], commission: { buyerShare: 3, sellerShare: 3 } } as any,
    })
    expect(deal.agreedPrice).toBe(480_000)
    expect(deal.commission).toMatchObject({ buyerNet: 14_400, sellerNet: 14_400, totalNet: 28_800 })
    expect(relId(deal.seller)).toBe(owner.id)
    expect(relId(deal.agent)).toBe(agentA.id)
    expect(deal.checklist!.length).toBeGreaterThan(5)
    expect((await payload.findByID({ collection: 'leads', id: lead.id })).status).toBe('offer')

    await payload.update({ collection: 'deals', id: deal.id, data: { status: 'reserved' } })
    expect((await payload.findByID({ collection: 'listings', id: listing.id })).status).toBe('reserved')

    const drafts = await createDealInvoices(req, deal.id)
    expect(drafts).toHaveLength(2)
    expect(await createDealInvoices(req, deal.id)).toHaveLength(0) // no duplicates
    const toBuyer = drafts.find((d) => relId(d.recipient) === buyer.id)!
    const toOwner = drafts.find((d) => relId(d.recipient) === owner.id)!
    expect(toBuyer.totals).toEqual({ net: 14_400, vat: 2736, gross: 17_136 })
    expect(toBuyer.language).toBe('en')
    expect(toOwner.recipientAddress).toBe('Olga Owner\nWeg 1\n10115 Berlin')
    expect(toBuyer.number).toBeFalsy()

    const year = new Date().getFullYear()
    const sent = await sendInvoice(req, toBuyer.id)
    expect(sent.number).toBe(`RE-${year}-0001`)
    expect(sent.status).toBe('issued')
    expect(sent.dueDate).toBeTruthy()
    const sentOwner = await sendInvoice(req, toOwner.id)
    expect(sentOwner.number).toBe(`RE-${year}-0002`)
    const mails = await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } }, sort: '-createdAt', limit: 2 })
    expect((mails.docs[1] as any).input).toMatchObject({ invoiceId: toBuyer.id, subject: `Invoice RE-${year}-0001`, to: 'buyer-deal@test.dev' })

    // issued invoices are frozen
    const frozen = await payload.update({ collection: 'invoices', id: sent.id, data: { items: [{ description: 'x', unitPrice: 1 }] } }).catch((e) => e)
    expect(frozen.data?.errors?.[0]?.path).toBe('items')

    const part = await payload.update({ collection: 'invoices', id: sent.id, data: { payments: [{ date: new Date().toISOString(), amount: 10_000 }] } })
    expect(part).toMatchObject({ status: 'partiallyPaid', paid: 10_000 })
    const full = await payload.update({ collection: 'invoices', id: sent.id, data: { payments: [...part.payments!, { date: new Date().toISOString(), amount: 7136 }] } })
    expect(full.status).toBe('paid')

    const pdf = Buffer.from(await generateInvoicePdf(req, sent.id))
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')

    const { cancellation } = await cancelInvoice(req, sentOwner.id)
    expect(cancellation!.number).toBe(`RE-${year}-0003`)
    expect(cancellation!.totals?.gross).toBe(-17_136)
    expect((await payload.findByID({ collection: 'invoices', id: sentOwner.id })).status).toBe('cancelled')
    await expect(cancelInvoice(req, sentOwner.id)).rejects.toThrow(/Already cancelled/)

    // overdue: one more invoice, due yesterday
    const late = await payload.create({
      collection: 'invoices',
      data: { recipient: owner.id, deal: deal.id, status: 'issued', dueDate: new Date(Date.now() - 86_400_000).toISOString(), items: [{ description: 'Provision', unitPrice: 100 }] } as any,
    })
    expect(late.status).toBe('overdue')
    const od = await runInvoiceOverdue(req)
    expect(od.tasks).toBe(1)
    expect((await runInvoiceOverdue(req)).tasks).toBe(0)

    // AML checks are covered in their own test
    await payload.update({ collection: 'deals', id: deal.id, data: { status: 'completed' }, context: { skipAml: true } })
    expect((await payload.findByID({ collection: 'listings', id: listing.id })).status).toBe('sold')
    expect((await payload.findByID({ collection: 'leads', id: lead.id })).status).toBe('won')
  })
})

describe('social media posts', () => {
  it('queues a draft on listing events, renders the image and publishes in test mode', async () => {
    const req = await createLocalReq({ user: { ...admin, collection: 'users' } as any }, payload)
    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'Social-Wohnung', status: 'draft' } as any,
      context: { skipSync: true },
    })
    await payload.update({ collection: 'listings', id: listing.id, locale: 'de', data: { status: 'active' }, context: { skipMatching: true } })
    const jobs = await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'socialDraft' } }, sort: '-createdAt', limit: 1 })
    expect((jobs.docs[0] as any).input).toEqual({ listingId: listing.id, kind: 'new' })

    const post = await createSocialDraft(req, listing.id, 'new')
    expect(post!.status).toBe('draft')
    expect(post!.text).toContain('Social-Wohnung')
    expect(post!.channels).toEqual(['facebook', 'instagram'])
    const media = await payload.findByID({ collection: 'media', id: relId(post!.image)! })
    expect([media.mimeType, media.width, media.category]).toEqual(['image/jpeg', 1080, 'social'])
    expect(await createSocialDraft(req, listing.id, 'new')).toBeNull() // one open draft per occasion

    const published = await publishSocialPost(req, post!.id)
    expect(published.status).toBe('published')
    expect(published.provider).toBe('test')
    expect(published.results!.map((r) => [r.channel, r.ok])).toEqual([['facebook', true], ['instagram', true]])
    expect(fs.existsSync(`var/social/post-${post!.id}-instagram.json`)).toBe(true)

    const scheduled = await payload.create({ collection: 'social-posts', data: { listing: listing.id, text: 'Geplant', channels: ['facebook'], status: 'draft' } })
    const s2 = await payload.update({ collection: 'social-posts', id: scheduled.id, data: { scheduledAt: new Date(Date.now() - 1000).toISOString() } })
    expect(s2.status).toBe('scheduled')
    expect(await runScheduledSocialPosts(req)).toEqual({ published: 1, failed: 0 })
    await payload.delete({ collection: 'media', where: { category: { equals: 'social' } } })
  })
})

describe('newsletter (double opt-in)', () => {
  it('confirms by token, sends per language with one-click unsubscribe, unsubscribes and purges stale sign-ups', async () => {
    const req = await createLocalReq({ user: { ...admin, collection: 'users' } as any }, payload)
    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
    const mails = async () => (await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } }, sort: 'createdAt', limit: 100 })).docs.map((j: any) => j.input)

    expect(await subscribe(req, { email: 'Anna@Test.dev', firstName: 'Anna', locale: 'de', interests: ['buy'] }, '1.2.3.4')).toEqual({ sent: true })
    expect(await subscribe(req, { email: 'anna@test.dev' })).toEqual({ sent: false }) // no resend within 10 minutes
    await subscribe(req, { email: 'bob@test.dev', firstName: 'Bob', locale: 'en', interests: ['rent'] })
    await subscribe(req, { email: 'carl@test.dev', locale: 'de' }) // never confirms
    const confirmMails = await mails()
    expect(confirmMails.map((m) => m.to)).toEqual(['anna@test.dev', 'bob@test.dev', 'carl@test.dev'])
    expect(confirmMails[1].subject).toBe('Please confirm your newsletter subscription')

    const subs = (await payload.find({ collection: 'newsletter-subscribers', sort: 'email' })).docs
    expect(subs.map((s) => s.status)).toEqual(['pending', 'pending', 'pending'])
    expect(subs[0].subscribeIp).toBe('1.2.3.4')
    expect(confirmMails[0].text).toContain(subs[0].confirmToken)
    expect(await confirmSubscription(req, subs[0].confirmToken!, '5.6.7.8')).toBe('confirmed')
    expect(await confirmSubscription(req, subs[0].confirmToken!)).toBe('invalid') // single use
    expect(await confirmSubscription(req, subs[1].confirmToken!)).toBe('confirmed')
    const anna = await payload.findByID({ collection: 'newsletter-subscribers', id: subs[0].id })
    expect([anna.status, anna.confirmIp, Boolean(anna.unsubscribeToken)]).toEqual(['confirmed', '5.6.7.8', true])
    expect(await subscribe(req, { email: 'anna@test.dev' })).toEqual({ sent: false }) // already confirmed: nothing sent

    const listing = await payload.create({ collection: 'listings', locale: 'de', data: { ...baseListing(), title: 'Newsletter-Wohnung', status: 'active' } as any, context: { skipSync: true, skipMatching: true, skipSocial: true } })
    await payload.update({ collection: 'listings', id: listing.id, locale: 'en', data: { title: 'Newsletter flat' }, context: { skipSync: true, skipSocial: true } })
    const nl = await payload.create({ collection: 'newsletters', locale: 'de', data: { subject: 'Neue Angebote', body: 'Absatz eins.\n\nAbsatz zwei.', listings: [listing.id] } as any })
    await payload.update({ collection: 'newsletters', id: nl.id, locale: 'en', data: { subject: 'New offers', body: 'Paragraph one.' } })

    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
    await sendTestNewsletter(req, nl.id, 'me@test.dev', 'en')
    expect((await mails())[0].subject).toBe('[TEST] New offers')

    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
    expect(await startNewsletter(req, nl.id)).toEqual({ recipients: 2 })
    await expect(startNewsletter(req, nl.id)).rejects.toThrow() // not twice
    expect(await runNewsletterBatch(req, nl.id)).toEqual({ queued: 2, done: true })
    const sent = await mails()
    const de = sent.find((m) => m.to === 'anna@test.dev')
    const en = sent.find((m) => m.to === 'bob@test.dev')
    expect([de.subject, en.subject]).toEqual(['Neue Angebote', 'New offers'])
    expect(de.text).toContain('Anna,')
    expect(de.text).toContain('Newsletter-Wohnung')
    expect(en.text).toContain('Newsletter flat')
    expect(de.html).toContain('utm_source=newsletter')
    expect(de.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(de.headers['List-Unsubscribe']).toContain(anna.unsubscribeToken)
    expect(de.newsletterId).toBe(nl.id)
    const done = await payload.findByID({ collection: 'newsletters', id: nl.id })
    expect([done.status, done.stats?.recipients, done.stats?.queued, Boolean(done.sentAt)]).toEqual(['sent', 2, 2, true])

    // interest filter
    const rentOnly = await payload.create({ collection: 'newsletters', data: { subject: 'Miete', interests: ['rent'] } as any })
    expect(await startNewsletter(req, rentOnly.id)).toEqual({ recipients: 1 })

    expect(await unsubscribe(req, anna.unsubscribeToken!)).toBe(true)
    expect((await payload.findByID({ collection: 'newsletter-subscribers', id: anna.id })).status).toBe('unsubscribed')
    expect(await unsubscribe(req, 'x'.repeat(30))).toBe(false)

    await payload.update({ collection: 'newsletter-subscribers', id: subs[2].id, data: { subscribedAt: '2020-01-01T00:00:00.000Z' } })
    expect(await purgePendingSubscribers(req)).toEqual({ deleted: 1 })
    expect(await confirmSubscription(req, subs[2].confirmToken!)).toBe('invalid')
  })
})

describe('signs, QR codes and references', () => {
  it('renders the sign, counts QR scans and lists released references without address', async () => {
    const req = await createLocalReq({ user: { ...admin, collection: 'users' } as any }, payload)
    const ep = (path: string) => signPublicEndpoints.find((e) => e.path === path)!
    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'Schild-Haus', status: 'active', agent: agentA.id } as any,
      context: { skipSync: true, skipMatching: true, skipSocial: true },
    })
    const pdf = await generateSignPdf(req, listing.id, 'de', 'a3')
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-')

    // QR redirect: counts once per visitor, lands on the listing with utm_source=sign
    const qrReq = await createLocalReq({}, payload)
    ;(qrReq as any).routeParams = { ref: listing.referenceNumber }
    ;(qrReq as any).searchParams = new URLSearchParams('l=de')
    ;(qrReq as any).headers = new Headers({ 'x-forwarded-for': '9.9.9.9', 'user-agent': 'Mozilla/5.0' })
    const res = await ep('/public/qr/:ref').handler(qrReq)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toMatch(/schild-haus.*utm_source=sign&utm_medium=qr/)
    await ep('/public/qr/:ref').handler(qrReq)
    const stats = await payload.find({ collection: 'listing-stats', where: { listing: { equals: listing.id }, channel: { equals: 'sign' } } })
    expect(stats.docs.map((d) => d.views)).toEqual([1])

    // sold: closing date set, QR goes to the overview, reference only when released
    await payload.update({ collection: 'listings', id: listing.id, data: { status: 'sold' }, context: { skipSync: true, skipSocial: true } })
    expect((await ep('/public/qr/:ref').handler(qrReq)).headers.get('location')).toContain('/de/immobilien?utm_source=sign')
    const refReq = await createLocalReq({}, payload)
    ;(refReq as any).searchParams = new URLSearchParams('locale=de')
    const list = async () => (await (await ep('/public/references').handler(refReq)).json()) as any
    expect((await list()).totalDocs).toBe(0)
    const sold = await payload.update({ collection: 'listings', id: listing.id, data: { showAsReference: true }, context: { skipSync: true, skipSocial: true } })
    expect(sold.closedAt).toBeTruthy()
    const refs = await list()
    expect(refs.totalDocs).toBe(1)
    expect(refs.docs[0].title).toBe('Schild-Haus')
    expect(refs.docs[0].price).toBeNull()
    expect(refs.docs[0]).not.toHaveProperty('slug')
    expect(JSON.stringify(refs.docs[0])).not.toContain(baseListing().address!.street!)
    await payload.update({ collection: 'listings', id: listing.id, data: { referenceShowPrice: true }, context: { skipSync: true, skipSocial: true } })
    expect((await list()).docs[0].price).toBe(baseListing().prices!.purchasePrice)
  })
})

describe('e-signature', () => {
  it('fills the template, locks the text once sent, signs with audit trail and stores the PDF', async () => {
    const req = await createLocalReq({ user: { ...agentA, collection: 'users' } as any }, payload)
    const contact = await payload.create({ collection: 'contacts', data: { firstName: 'Sina', lastName: 'Signer', email: 'sina@test.dev', preferredLanguage: 'de', address: { street: 'Weg 1', postalCode: '10115', city: 'Berlin' } } as any })
    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'Vertragswohnung', status: 'active', prices: { ...baseListing().prices, buyerCommission: '3,57 % inkl. MwSt.' } } as any,
      context: { skipSync: true, skipMatching: true, skipSocial: true },
    })
    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })

    const sr = await createSignatureRequest(req, { kind: 'buyerAgreement', contact: contact.id, listing: listing.id })
    expect(sr.status).toBe('draft')
    expect(sr.title).toContain('Maklervertrag')
    expect(sr.body).toContain('Sina Signer, Weg 1, 10115 Berlin')
    expect(sr.body).toContain('3,57 % inkl. MwSt.')
    expect(sr.consumer).toBe(true)
    expect(sr.withdrawalNotice).toContain('WIDERRUFSBELEHRUNG')
    await expect(findOpenByToken(req, sr.token!)).rejects.toThrow() // drafts have no public page

    const sent = await sendSignatureRequest(req, sr.id)
    expect(sent.status).toBe('sent')
    expect(sent.expiresAt).toBeTruthy()
    const mail = (await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } } })).docs.map((j: any) => j.input).find((m) => m.to === 'sina@test.dev')
    expect(mail.text).toContain(`/api/public/sign/${sr.token}`)
    await expect(payload.update({ collection: 'signature-requests', id: sr.id, data: { body: 'geändert' } })).rejects.toThrow()

    const png = await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } })
      .composite([{ input: Buffer.from('<svg width="300" height="100"><path d="M10 80 C 60 10, 120 90, 290 20" stroke="black" stroke-width="3" fill="none"/></svg>') }])
      .png()
      .toBuffer()
    await expect(signRequest(req, sr.token!, { typedName: 'Sina Signer', signaturePng: png, ip: '1.1.1.1', userAgent: 'UA', hash: 'x'.repeat(64) })).rejects.toThrow(/changed/)
    const signed = await signRequest(req, sr.token!, { typedName: ' Sina  Signer ', signaturePng: png, earlyStart: true, ip: '1.1.1.1', userAgent: 'Test/1.0', hash: textHash(sr) })
    expect(signed.status).toBe('signed')
    expect(signed.signature).toMatchObject({ typedName: 'Sina Signer', earlyStart: true, ip: '1.1.1.1', documentHash: textHash(sr) })
    expect(signed.audit!.map((a) => a.event)).toEqual(['sent', 'signed'])
    const doc = await payload.findByID({ collection: 'documents', id: relId(signed.signedDocument)! })
    expect([doc.type, doc.mimeType, relId(doc.contact)]).toEqual(['contract', 'application/pdf', contact.id])
    const copy = (await payload.find({ collection: 'payload-jobs', where: { taskSlug: { equals: 'sendEmail' } }, limit: 50 })).docs.map((j: any) => j.input).find((m) => m.documentId === doc.id)
    expect(copy.to).toBe('sina@test.dev')
    await expect(signRequest(req, sr.token!, { typedName: 'Sina Signer', signaturePng: png, ip: '1', userAgent: '' })).rejects.toThrow()

    // decline and expiry
    const sr2 = await sendSignatureRequest(req, (await createSignatureRequest(req, { kind: 'viewingConfirmation', contact: contact.id, listing: listing.id, locale: 'en' })).id)
    expect(sr2.title).toContain('Confirmation of introduction')
    expect((await declineRequest(req, sr2.token!, { reason: 'Zu teuer', ip: '2.2.2.2', userAgent: 'UA' })).status).toBe('declined')
    const sr3 = await sendSignatureRequest(req, (await createSignatureRequest(req, { kind: 'reservation', contact: contact.id })).id)
    await payload.update({ collection: 'signature-requests', id: sr3.id, data: { expiresAt: '2020-01-01T00:00:00.000Z' } })
    expect(await runSignatureExpiry(req)).toEqual({ expired: 1 })

    // GDPR erase keeps the signed contract
    expect((await eraseContact(req, contact.id)).ok).toBe(true)
    expect((await payload.find({ collection: 'signature-requests', where: { contact: { equals: contact.id } } })).docs.map((d) => d.status)).toEqual(['signed'])
    expect(await payload.findByID({ collection: 'documents', id: doc.id })).toBeTruthy()
  })
})

const validationMessage = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (err) {
    return ((err as any).data?.errors ?? []).map((e: any) => e.message).join(' ')
  }
  return 'no error'
}

describe('AML (GwG) checks', () => {
  it('blocks the notary step until both parties are identified and keeps the records', async () => {
    const req = await createLocalReq({ user: { ...admin, collection: 'users' } as any }, payload)
    const seller = await payload.create({ collection: 'contacts', data: { firstName: 'Vera', lastName: 'Verkauf', email: 'vera@test.dev' } })
    const buyer = await payload.create({ collection: 'contacts', data: { firstName: 'Karl', lastName: 'Kauf', email: 'karl@test.dev' } })
    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'GwG-Haus', status: 'active', owner: seller.id } as any,
      context: { skipSync: true, skipMatching: true, skipSocial: true },
    })
    const deal = await payload.create({ collection: 'deals', data: { listing: listing.id, buyer: buyer.id } as any })
    expect(await validationMessage(payload.update({ collection: 'deals', id: deal.id, data: { status: 'notary' } }))).toMatch(/GwG: Identifizierung von Käufer \(Karl Kauf\), Verkäufer \(Vera Verkauf\)/)

    const id = { birthDate: '1980-01-01', birthPlace: 'Berlin', nationality: 'deutsch', idType: 'idCard', idNumber: 'X1', idAuthority: 'Berlin', idValidUntil: '2031-01-01', method: 'inPerson', identifiedAt: '2026-12-01', sanctionsChecked: true, riskLevel: 'normal' }
    const idDoc = await payload.create({ collection: 'documents', data: { title: 'Ausweis Karl', type: 'identity', contact: buyer.id }, file: { name: 'ausweis.pdf', mimetype: 'application/pdf', data: Buffer.from('%PDF-1.4 test'), size: 13 } })
    const k1 = await payload.create({ collection: 'kyc-checks', data: { contact: buyer.id, deal: deal.id, role: 'buyer', firstName: 'Karl', lastName: 'Kauf', address: { street: 'A 1', city: 'Berlin' }, ...id, idCopy: [idDoc.id] } as any, req })
    expect([k1.status, k1.missing, k1.retainUntil?.slice(0, 4)]).toEqual(['complete', null, String(new Date().getFullYear() + 5)])
    const k2 = await payload.create({ collection: 'kyc-checks', data: { contact: seller.id, role: 'seller', firstName: 'Vera', lastName: 'Verkauf', address: { street: 'B 2', city: 'Berlin' }, ...id, riskLevel: 'high' } as any, req })
    expect([k2.status, k2.missing]).toEqual(['open', 'sourceOfFunds'])
    expect(await validationMessage(payload.update({ collection: 'deals', id: deal.id, data: { status: 'notary' } }))).toMatch(/von Verkäufer \(Vera/)
    await payload.update({ collection: 'kyc-checks', id: k2.id, data: { sourceOfFunds: 'Verkauf Vorobjekt' }, req })
    expect((await payload.update({ collection: 'deals', id: deal.id, data: { status: 'notary' } })).status).toBe('notary')

    // retention: no deletion, GDPR erase keeps check and ID copy, purge after the period
    await expect(payload.delete({ collection: 'kyc-checks', id: k1.id })).rejects.toThrow(/2031|must be kept|Aufbewahrung/)
    expect((await eraseContact(req, buyer.id)).ok).toBe(true)
    expect(await payload.findByID({ collection: 'kyc-checks', id: k1.id })).toBeTruthy()
    expect(await payload.findByID({ collection: 'documents', id: idDoc.id })).toBeTruthy()
    await payload.update({ collection: 'kyc-checks', id: k1.id, data: { retainUntil: '2020-12-31T23:59:59.000Z' } })
    expect(await purgeExpiredKyc(req)).toEqual({ deleted: 1 })
    await expect(payload.findByID({ collection: 'documents', id: idDoc.id })).rejects.toThrow()
  })
})

describe('document checklist', () => {
  it('shows missing documents and keeps one reminder task per listing up to date', async () => {
    const req = await createLocalReq({ user: { ...admin, collection: 'users' } as any }, payload)
    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'Checklisten-Wohnung', status: 'active', marketingType: 'sale', propertyType: 'apartment', agent: agentA.id } as any,
      context: { skipSync: true, skipMatching: true, skipSocial: true },
    })
    const before = await listingChecklist(req, listing)
    expect(before.missing).toEqual(['contract', 'energyCertificate', 'landRegister', 'declarationOfDivision', 'floorPlan', 'protocol', 'economicPlan'])
    const label = (t: string) => t
    expect((await runChecklistReminders(req, label)).tasks).toBeGreaterThanOrEqual(1)
    expect(await runChecklistReminders(req, label)).toEqual({ tasks: 0, updated: 0 }) // no duplicates
    const own = (await payload.find({ collection: 'tasks', where: { listing: { equals: listing.id } } })).docs
    expect(own.length).toBe(1)
    const task = own[0]
    expect(task.description).toContain('• declarationOfDivision')
    expect([relId(task.assignedTo), task.priority]).toEqual([agentA.id, 'high'])

    for (const type of ['contract', 'energyCertificate', 'landRegister', 'floorPlan', 'protocol', 'economicPlan'] as const) {
      await payload.create({ collection: 'documents', data: { title: type, type, listing: listing.id }, file: { name: `${type}.pdf`, mimetype: 'application/pdf', data: Buffer.from('%PDF-1.4'), size: 8 } })
    }
    const l2 = await payload.update({ collection: 'listings', id: listing.id, data: { checklistSkip: ['declarationOfDivision'] }, context: { skipSync: true, skipSocial: true } })
    const after = await listingChecklist(req, l2)
    expect(after.complete).toBe(true)
    expect(after.items.find((i) => i.type === 'declarationOfDivision')!.skipped).toBe(true)
    expect((await runChecklistReminders(req, label)).updated).toBe(1)
    expect((await payload.findByID({ collection: 'tasks', id: task.id })).status).toBe('done')
  })
})

describe('analytics & portal statistics', () => {
  it('records price changes, computes agent figures and imports portal statistics', async () => {
    const agentC = (await payload.create({ collection: 'users', data: { email: 'c@test.dev', password: 'pw123456', role: 'agent' } })) as User
    const req = await createLocalReq({ user: { ...admin, collection: 'users' } as any }, payload)
    const ctx = { skipSync: true, skipMatching: true, skipSocial: true }
    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'Statistik-Haus', status: 'active', agent: agentC.id, publishedAt: new Date(Date.now() - 20 * 86_400_000).toISOString() } as any,
      context: ctx,
    })
    expect(listing.prices?.priceHistory?.map((h) => h.price)).toEqual([baseListing().prices!.purchasePrice])
    const first = baseListing().prices!.purchasePrice!
    await payload.update({ collection: 'listings', id: listing.id, data: { prices: { purchasePrice: first * 0.95 } } as any, context: ctx })
    const updated = await payload.update({ collection: 'listings', id: listing.id, data: { title: 'Statistik-Haus' }, context: ctx })
    expect(updated.prices?.priceHistory?.map((h) => h.price)).toEqual([first, first * 0.95])

    const c = (await payload.create({ collection: 'contacts', data: { lastName: 'Analyse', email: 'analyse@test.dev' } })) as Contact
    const nctx = { skipNotifications: true }
    await payload.create({ collection: 'leads', data: { contact: c.id, listing: listing.id, assignedTo: agentC.id, status: 'won' }, context: nctx })
    await payload.create({ collection: 'leads', data: { contact: c.id, listing: listing.id, assignedTo: agentC.id, status: 'new' }, context: nctx })

    // portal statistics: by reference number and by the portal's own id
    const portal = await payload.create({ collection: 'portals', data: { name: 'IS24 Stats', type: 'immoscout24', testMode: true, enabled: true } })
    await payload.create({ collection: 'portal-publications', data: { listing: listing.id, portal: portal.id, status: 'published', externalId: '987654' } as any })
    const today = new Date().toISOString().slice(0, 10)
    const { rows } = parseStatsCsv(`Datum;Objektnummer;Aufrufe;Anfragen\n${today};${listing.referenceNumber};100;3\n${today};987654;50;1\n${today};UNKNOWN;5;0`)
    const res = await importStats(req, 'ImmoScout24', rows, portal.id)
    expect(res).toMatchObject({ imported: 2, skipped: 1, unknownReferences: ['UNKNOWN'] })
    // re-import overwrites the day instead of adding up
    await importStats(req, 'ImmoScout24', rows.slice(0, 1), portal.id)
    const stat = await payload.find({ collection: 'listing-stats', where: { listing: { equals: listing.id }, channel: { equals: 'ImmoScout24' } } })
    expect(stat.docs.map((d) => [d.views, d.enquiries])).toEqual([[100, 3]])

    const from = new Date(Date.now() - 30 * 86_400_000)
    const a = await computeAnalytics(req, { from, to: new Date(), agent: agentC.id, locale: 'de' })
    expect(a.kpis).toMatchObject({ activeListings: 1, newListings: 1, newLeads: 2, wonLeads: 1, conversionPct: 50, avgPriceReductionPct: -5 })
    expect(a.funnel.map((f) => f.count)).toEqual([2, 1, 1, 1])
    expect(a.agents).toEqual([])
    expect(a.channels).toEqual([{ channel: 'ImmoScout24', views: 100, enquiries: 3, favourites: 0 }])
    expect(a.priceReductions[0]).toMatchObject({ id: listing.id, first, current: first * 0.95, changePct: -5 })
    expect(a.monthly).toHaveLength(12)
    expect(a.monthly.at(-1)!.leads).toBeGreaterThanOrEqual(2)

    const all = await computeAnalytics(req, { from, to: new Date(), agent: null, locale: 'en' })
    expect(all.agents.find((x) => x.id === agentC.id)).toMatchObject({ leads: 2, won: 1 })

    // IS24 statistics API: path placeholders and tolerant JSON parsing (no request in test mode)
    const is24 = adapters.immoscout24
    expect(await is24.fetchStats!({ portal: { ...portal, is24StatsPath: '/x/{id}' }, publication: { externalId: '987654' }, testMode: true } as any, { from: today, to: today })).toEqual([])
  })
})

describe('more portals', () => {
  it('serves pull feeds by secret URL, writes the IDX export and applies presets', async () => {
    const req = await createLocalReq({}, payload)
    const ctx = { skipSync: true, skipMatching: true, skipSocial: true }
    const feed = await payload.create({ collection: 'portals', data: { name: 'Kyero Feed', type: 'kyero', testMode: true, enabled: true } })
    const oiFeed = await payload.create({ collection: 'portals', data: { name: 'OI Feed', type: 'openimmoFeed', testMode: true, enabled: true } })
    const idx = await payload.create({ collection: 'portals', data: { name: 'Homegate IDX', type: 'homegateIdx', testMode: true, enabled: true, idxSenderId: 'MUSTER' } as any })
    const preset = await payload.create({ collection: 'portals', data: { name: 'willhaben', type: 'openimmo', preset: 'willhaben', testMode: true, enabled: true } as any })
    expect(preset.leadSource).toBe('willhaben')
    expect(idx.leadSource).toBe('homegate')
    expect(feed.feedToken).toMatch(/^[a-f0-9]{32}$/)

    const listing = await payload.create({
      collection: 'listings',
      locale: 'de',
      data: { ...baseListing(), title: 'Feed-Haus', status: 'active', publishTo: [feed.id, oiFeed.id, idx.id] } as any,
      context: ctx,
    })
    for (const p of [feed, oiFeed, idx]) await syncListingToPortal(req, { listingId: listing.id, portalId: p.id, action: 'publish' })
    const pubs = await payload.find({ collection: 'portal-publications', where: { listing: { equals: listing.id } }, depth: 0 })
    expect(pubs.docs.map((d) => d.status)).toEqual(['published', 'published', 'published'])

    const get = async (portalId: number, token: string, file: string) => {
      const r = await createLocalReq({}, payload)
      ;(r as any).routeParams = { portalId: String(portalId), token, file }
      ;(r as any).headers = new Headers({ 'x-forwarded-for': '7.7.7.7' })
      return feedEndpoint.handler(r)
    }
    expect((await get(feed.id, 'wrong'.padEnd(32, '0'), 'kyero.xml')).status).toBe(404)
    expect((await get(feed.id, feed.feedToken!, 'openimmo.xml')).status).toBe(404)
    const kyero = await get(feed.id, feed.feedToken!, 'kyero.xml')
    expect(kyero.status).toBe(200)
    const kxml = await kyero.text()
    expect(kxml).toContain(`<ref>${listing.referenceNumber}</ref>`)
    const oxml = await (await get(oiFeed.id, oiFeed.feedToken!, 'openimmo.xml')).text()
    expect(oxml).toContain('umfang="VOLL"')
    expect(oxml).toContain(`<objektnr_extern>${listing.referenceNumber}</objektnr_extern>`)

    // IDX: full export written in test mode
    const unload = fs.readFileSync('./var/test-portal-exports/homegate_idx/unload.txt', 'latin1')
    expect(unload).toContain(`IDX3.01#MUSTER#`)
    expect(unload).toContain(`#${listing.referenceNumber}#`)

    // archived: drops out of the feed and the IDX export
    await payload.update({ collection: 'listings', id: listing.id, data: { status: 'archived' }, context: ctx })
    for (const p of [feed, idx]) await syncListingToPortal(req, { listingId: listing.id, portalId: p.id, action: 'unpublish' })
    expect(await (await get(feed.id, feed.feedToken!, 'kyero.xml')).text()).not.toContain(listing.referenceNumber!)
    expect(fs.readFileSync('./var/test-portal-exports/homegate_idx/unload.txt', 'latin1')).not.toContain(listing.referenceNumber!)
  })
})

describe('mobile agent app', () => {
  it('shows only my day, checks ownership and stores notes with voice recordings', async () => {
    const asA = await createLocalReq({ user: { ...agentA, collection: 'users' } as any }, payload)
    const asB = await createLocalReq({ user: { ...agentB, collection: 'users' } as any }, payload)
    const ctx = { skipSync: true, skipMatching: true, skipSocial: true }
    const listing = await payload.create({ collection: 'listings', locale: 'de', data: { ...baseListing(), title: 'App-Haus', status: 'active', agent: agentA.id } as any, context: ctx })
    const c = (await payload.create({ collection: 'contacts', data: { firstName: 'Mia', lastName: 'App', mobile: '+49 (171) 555-0100' } })) as Contact
    const inTwoHours = new Date(Date.now() + 2 * 3600_000)
    const mine = await payload.create({ collection: 'viewings', data: { listing: listing.id, contact: c.id, agent: agentA.id, start: inTwoHours.toISOString(), status: 'scheduled', ignoreConflicts: true } as any })
    await payload.create({ collection: 'viewings', data: { listing: listing.id, contact: c.id, agent: agentB.id, start: inTwoHours.toISOString(), status: 'scheduled', ignoreConflicts: true } as any })
    await payload.create({ collection: 'viewings', data: { listing: listing.id, contact: c.id, agent: agentA.id, start: new Date(Date.now() + 10 * 86_400_000).toISOString(), status: 'scheduled', ignoreConflicts: true } as any })
    const task = await payload.create({ collection: 'tasks', data: { title: 'App-Aufgabe', assignedTo: agentA.id, dueDate: new Date().toISOString(), status: 'open' } })
    const lead = await payload.create({ collection: 'leads', data: { contact: c.id, listing: listing.id, assignedTo: agentA.id, status: 'new' }, context: { skipNotifications: true } })

    const day = await agentToday(asA)
    const appViewings = day.viewings.filter((v) => v.listing?.title === 'App-Haus')
    expect(appViewings.map((v) => v.id)).toEqual([mine.id])
    expect(appViewings[0].contact).toMatchObject({ name: 'Mia App', tel: 'tel:+491715550100' })
    expect(appViewings[0].listing?.maps).toContain('google.com/maps')
    expect(day.tasks.map((t) => t.id)).toContain(task.id)
    expect(day.leads.map((l) => l.id)).toContain(lead.id)
    expect((await agentToday(asB)).tasks.map((t) => t.id)).not.toContain(task.id)

    // other agents cannot change my items
    await expect(updateViewing(asB, mine.id, { status: 'done' })).rejects.toMatchObject({ status: 403 })
    await expect(completeTask(asB, task.id)).rejects.toMatchObject({ status: 403 })
    expect((await updateViewing(asA, mine.id, { status: 'done', interest: 'high' })).feedback?.interest).toBe('high')
    expect((await completeTask(asA, task.id)).status).toBe('done')
    expect((await updateLead(asA, lead.id, { status: 'contacted' })).status).toBe('contacted')

    // notes: on a viewing (copied to the viewing notes) and a voice note on the lead
    await addNote(asA, { viewing: mine.id, text: 'Gefällt der Garten sehr.' })
    expect((await payload.findByID({ collection: 'viewings', id: mine.id })).notes).toContain('Gefällt der Garten sehr.')
    const voice = await addNote(asA, { lead: lead.id, text: 'Rückruf vereinbart', kind: 'call', audio: { name: 'v.webm', mimetype: 'audio/webm', data: Buffer.from('fake-opus-data') } })
    expect(voice.document).toBeTruthy()
    const doc = await payload.findByID({ collection: 'documents', id: voice.document! })
    expect(doc).toMatchObject({ type: 'voiceNote', mimeType: 'audio/webm', contact: expect.anything() })
    const act = await payload.findByID({ collection: 'activities', id: voice.activity, depth: 0 })
    expect(act).toMatchObject({ type: 'call', lead: lead.id, listing: listing.id, contact: c.id, attachment: voice.document })
    await expect(addNote(asA, { lead: lead.id })).rejects.toMatchObject({ status: 400 })
    await expect(addNote(asB, { lead: lead.id, text: 'x' })).rejects.toMatchObject({ status: 403 })
    await expect(addNote(asA, { lead: lead.id, audio: { name: 'x.exe', mimetype: 'application/octet-stream', data: Buffer.from('x') } })).rejects.toMatchObject({ status: 400 })
  })
})

describe('AI help (test mode)', () => {
  it('drafts listing texts, reply e-mails and lead summaries, and keeps agents to their own records', async () => {
    const prev = process.env.AI_PROVIDER
    process.env.AI_PROVIDER = 'off'
    try {
      const asA = await createLocalReq({ user: { ...agentA, collection: 'users' } as any }, payload)
      const asB = await createLocalReq({ user: { ...agentB, collection: 'users' } as any }, payload)
      const ctx = { skipSync: true, skipMatching: true, skipSocial: true }
      const listing = await payload.create({ collection: 'listings', locale: 'de', data: { ...baseListing(), title: 'KI-Haus', status: 'active', agent: agentA.id } as any, context: ctx })

      const texts = await suggestListingTexts(asA, listing.id, { locale: 'en', tone: 'factual', notes: 'New kitchen 2024' })
      expect(texts.provider).toBe('stub')
      expect(texts.locale).toBe('en')
      expect(texts.texts.title).toContain('Berlin')
      expect(texts.texts.description).toContain('New kitchen 2024')

      // apply in English only; German texts stay
      expect(await applyListingTexts(asA, listing.id, 'en', { title: 'Bright flat in Berlin', description: 'English text', locationDescription: '  ' })).toEqual(['title', 'description'])
      const en = await payload.findByID({ collection: 'listings', id: listing.id, locale: 'en', fallbackLocale: false as any })
      const de = await payload.findByID({ collection: 'listings', id: listing.id, locale: 'de' })
      expect(en).toMatchObject({ title: 'Bright flat in Berlin', description: 'English text' })
      expect(de.title).toBe('KI-Haus')
      const anon = await createLocalReq({}, payload)
      await expect(applyListingTexts(anon, listing.id, 'en', { title: 'Hijack' })).rejects.toMatchObject({ status: 403 })

      const c = (await payload.create({ collection: 'contacts', data: { salutation: 'ms', firstName: 'Ida', lastName: 'Klug', email: 'ida@example.org', preferredLanguage: 'de' } as any })) as Contact
      const lead = await payload.create({ collection: 'leads', data: { contact: c.id, listing: listing.id, assignedTo: agentA.id, status: 'contacted', message: 'Ist die Wohnung noch frei?' }, context: { skipNotifications: true } })

      const reply = await suggestLeadReply(asA, lead.id, { instructions: 'Termin anbieten' })
      expect(reply).toMatchObject({ provider: 'stub', locale: 'de' })
      expect(reply.subject).toContain('KI-Haus')
      expect(reply.body).not.toContain('{{')
      expect(reply.body).toContain('Klug') // greeting filled in locally
      await expect(suggestLeadReply(asB, lead.id)).rejects.toMatchObject({ status: 404 })

      const summary = await summarizeLead(asA, lead.id)
      expect(summary).toMatchObject({ provider: 'stub', temperature: 'warm' })
      expect(summary.nextSteps.length).toBeGreaterThan(0)
      const stored = await payload.findByID({ collection: 'leads', id: lead.id, depth: 0 })
      expect(stored.aiSummary).toMatchObject({ text: summary.summary, temperature: 'warm', provider: 'stub' })
      await expect(summarizeLead(asB, lead.id)).rejects.toMatchObject({ status: 404 })
      // the summary cannot be written through the API
      await payload.update({ collection: 'leads', id: lead.id, data: { aiSummary: { text: 'manipuliert' } } as any, overrideAccess: false, user: agentA, context: { skipNotifications: true } })
      expect((await payload.findByID({ collection: 'leads', id: lead.id, depth: 0 })).aiSummary?.text).toBe(summary.summary)
    } finally {
      if (prev === undefined) delete process.env.AI_PROVIDER
      else process.env.AI_PROVIDER = prev
    }
  })
})
