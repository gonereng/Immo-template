import fs from 'fs'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import config from '../../src/payload.config'
import type { Contact, User } from '../../src/payload-types'
import { eraseContact } from '../../src/services/gdpr'
import { runMatchingForProfile } from '../../src/services/matching'
import { syncListingToPortal } from '../../src/services/portalSync'
import { generateExpose } from '../../src/services/expose'
import { listingFixture } from '../fixtures'

let payload: Payload
let admin: User
let agentA: User
let agentB: User

const wipe = async () => {
  for (const c of ['activities', 'tasks', 'viewings', 'leads', 'search-profiles', 'portal-publications', 'listing-stats', 'calendar-busy', 'listings', 'contacts', 'portals', 'payload-jobs', 'users'] as const) {
    await payload.delete({ collection: c, where: { id: { exists: true } }, overrideAccess: true, context: { skipSync: true } })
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
