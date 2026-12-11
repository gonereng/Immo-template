/**
 * Demo data: admin + agent, two portals in test mode, listings in DE/EN, contacts, leads,
 * a viewing, a search profile and agency settings.
 *
 *   pnpm seed            (keeps existing data, skips if listings exist)
 *   pnpm seed --fresh    (wipes CRM/listing data first)
 */
import 'dotenv/config'
import sharp from 'sharp'
import { getPayload } from 'payload'
import config from '../payload.config'

const fresh = process.argv.includes('--fresh')
const ctx = { skipNotifications: true, skipSync: false }

async function placeholder(label: string, hue: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue},55%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},55%,30%)"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <text x="50%" y="50%" font-family="Arial" font-size="72" fill="white" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer()
}

async function main() {
  const payload = await getPayload({ config })
  const log = (m: string) => payload.logger.info(`[seed] ${m}`)

  if (fresh) {
    for (const c of ['messages', 'kyc-checks', 'signature-requests', 'social-posts', 'newsletters', 'newsletter-subscribers', 'invoices', 'deals', 'applications', 'documents', 'email-templates', 'valuations', 'market-prices', 'activities', 'tasks', 'viewings', 'viewing-slots', 'calendar-busy', 'leads', 'search-profiles', 'portal-publications', 'listing-stats', 'listings', 'contacts', 'portals', 'media'] as const) {
      await payload.delete({ collection: c, where: { id: { exists: true } }, overrideAccess: true, context: { skipSync: true, retentionPurge: true } })
    }
    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } }, overrideAccess: true })
    log('wiped existing data')
  } else if ((await payload.count({ collection: 'listings' })).totalDocs > 0) {
    log('listings exist – skipping (use --fresh to reset)')
    process.exit(0)
  }

  // --- users
  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@example.com'
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'admin1234'
  const ensureUser = async (data: any) => {
    const existing = await payload.find({ collection: 'users', where: { email: { equals: data.email } }, limit: 1 })
    return existing.docs[0] ?? (await payload.create({ collection: 'users', data, overrideAccess: true }))
  }
  const admin = await ensureUser({ email: adminEmail, password: adminPassword, role: 'admin', firstName: 'Anna', lastName: 'Admin', language: 'de', phone: '+49 30 1234560' })
  const agent = await ensureUser({ email: 'makler@example.com', password: 'makler1234', role: 'agent', firstName: 'Max', lastName: 'Makler', language: 'de', phone: '+49 30 1234561', mobile: '+49 170 1234567', position: 'Immobilienberater' })
  await payload.update({ collection: 'users', id: agent.id, locale: 'en', data: { position: 'Property consultant' }, overrideAccess: true })
  await ensureUser({ email: 'assistenz@example.com', password: 'assist1234', role: 'assistant', firstName: 'Lena', lastName: 'Backoffice', language: 'en' })
  log(`users ready (admin: ${adminEmail} / ${adminPassword})`)

  // --- agency settings
  await payload.updateGlobal({
    slug: 'agency-settings',
    locale: 'de',
    data: {
      name: 'Muster Immobilien GmbH',
      street: 'Friedrichstraße 100',
      postalCode: '10117',
      city: 'Berlin',
      phone: '+49 30 1234560',
      email: 'info@example.com',
      website: 'https://www.example.com',
      listingUrlPattern: 'http://localhost:4321/{locale}/immobilien/{slug}',
      openimmoProviderId: 'MUSTER001',
      technicalEmail: 'it@example.com',
      consentText: 'Ich willige ein, dass meine Angaben zur Bearbeitung meiner Anfrage gespeichert und verarbeitet werden.',
      defaultBuyerCommission: '3,57 % inkl. MwSt.',
      vatId: 'DE123456789',
      taxNumber: '30/123/45678',
      bankName: 'Musterbank Berlin',
      iban: 'DE02 1001 0010 0006 8201 01',
      bic: 'PBNKDEFF',
    },
  })
  await payload.updateGlobal({
    slug: 'agency-settings',
    locale: 'en',
    data: {
      consentText: 'I consent to my details being stored and processed to handle my enquiry.',
      defaultBuyerCommission: '3.57 % incl. VAT',
    },
  })

  // --- portals (test mode: exports land in ./var/portal-exports)
  const is24 = await payload.create({
    collection: 'portals',
    data: { name: 'ImmoScout24', type: 'immoscout24', enabled: true, testMode: true, is24Sandbox: true, leadSource: 'immoscout24' },
  })
  const immowelt = await payload.create({
    collection: 'portals',
    data: { name: 'Immowelt (OpenImmo)', type: 'openimmo', enabled: true, testMode: true, ftpHost: 'ftp.immowelt.example', ftpUser: 'demo', ftpDirectory: '/', leadSource: 'immowelt' },
  })
  const kleinanzeigen = await payload.create({
    collection: 'portals',
    data: { name: 'Kleinanzeigen (OpenImmo)', type: 'openimmo', enabled: true, testMode: true, ftpHost: 'ftp.kleinanzeigen.example', ftpUser: 'demo', leadSource: 'kleinanzeigen' },
  })
  log('portals created (test mode)')

  // --- contacts
  const owner = await payload.create({
    collection: 'contacts',
    data: { salutation: 'ms', firstName: 'Erika', lastName: 'Mustermann', email: 'erika@example.com', phone: '+49 30 555123', types: ['owner', 'seller'], preferredLanguage: 'de', assignedTo: agent.id, gdpr: { consentGiven: true, consentSource: 'mandate' } },
  })
  const buyer = await payload.create({
    collection: 'contacts',
    data: { salutation: 'mr', firstName: 'John', lastName: 'Smith', email: 'john.smith@example.com', phone: '+44 20 7946 0000', types: ['buyer'], preferredLanguage: 'en', gdpr: { consentGiven: true, marketingOptIn: true, consentSource: 'website-form' } },
  })

  // --- listings
  const mk = async (label: string, hue: number) => {
    const data = await placeholder(label, hue)
    return payload.create({
      collection: 'media',
      data: { alt: label, category: 'photo' },
      file: { data, mimetype: 'image/jpeg', name: `${label.toLowerCase().replace(/\W+/g, '-')}.jpg`, size: data.length },
    })
  }
  const img = await Promise.all([mk('Wohnzimmer', 210), mk('Kueche', 30), mk('Balkon', 120), mk('Bad', 190)])
  const houseImg = await Promise.all([mk('Haus Aussenansicht', 95), mk('Garten', 140)])

  const apartment = await payload.create({
    collection: 'listings',
    locale: 'de',
    context: ctx,
    data: {
      title: 'Helle 3-Zimmer-Altbauwohnung mit Balkon in Prenzlauer Berg',
      marketingType: 'sale',
      propertyType: 'apartment',
      subtype: 'apartment_floor',
      status: 'active',
      shortDescription: 'Lichtdurchflutete Altbauwohnung mit Stuck, Dielen und Südbalkon.',
      description: 'Diese charmante Altbauwohnung im 3. Obergeschoss besticht durch hohe Decken, originale Dielenböden und einen sonnigen Südbalkon.\n\nDie Wohnung wurde 2021 umfassend modernisiert.',
      featuresDescription: 'Einbauküche, Tageslichtbad mit Wanne, Kellerabteil, Fahrradkeller.',
      locationDescription: 'Ruhige Seitenstraße nahe Kollwitzplatz. U-Bahn Senefelderplatz in 5 Minuten.',
      address: { street: 'Musterstraße', houseNumber: '12', postalCode: '10405', city: 'Berlin', district: 'Prenzlauer Berg', state: 'Berlin', country: 'DE', latitude: 52.5355, longitude: 13.4178, showFullAddress: false },
      prices: { purchasePrice: 549000, housingAllowance: 320, buyerCommission: '3,57 % inkl. MwSt.', currency: 'EUR' },
      areas: { livingArea: 86.5, rooms: 3, bedrooms: 2, bathrooms: 1, floor: 3, numberOfFloors: 5 },
      details: { yearBuilt: 1905, lastModernized: 2021, condition: 'modernised', availableFrom: 'nach Absprache', heatingType: 'central' },
      features: ['balcony', 'builtInKitchen', 'cellar', 'fibre'],
      energy: { certificateType: 'consumption', energyValue: 112.4, energyClass: 'D', primaryEnergySource: 'gas', buildingYear: 1905, issueDate: '2022-03-01', validUntil: '2032-02-28', includesHotWater: true },
      images: img.map((m) => m.id),
      agent: agent.id,
      owner: owner.id,
      publishTo: [is24.id, immowelt.id],
      featured: true,
      mandate: { type: 'qualifiedExclusive', start: '2026-10-01', end: '2027-03-31', sellerCommission: '3,57 % inkl. MwSt.', valuation: 560000 },
    },
  })
  await payload.update({
    collection: 'listings',
    id: apartment.id,
    locale: 'en',
    context: { ...ctx, skipSync: true },
    data: {
      title: 'Bright 3-room period apartment with balcony in Prenzlauer Berg',
      shortDescription: 'Sun-filled pre-war apartment with stucco, wooden floors and a south-facing balcony.',
      description: 'This charming period apartment on the 3rd floor features high ceilings, original floorboards and a sunny south-facing balcony.\n\nThe apartment was extensively modernised in 2021.',
      featuresDescription: 'Fitted kitchen, bathroom with window and bathtub, cellar storage, bike room.',
      locationDescription: 'Quiet side street near Kollwitzplatz. Senefelderplatz underground station within 5 minutes.',
      prices: { buyerCommission: '3.57 % incl. VAT' },
      details: { availableFrom: 'by arrangement' },
    },
  })

  const house = await payload.create({
    collection: 'listings',
    locale: 'de',
    context: ctx,
    data: {
      title: 'Einfamilienhaus mit großem Garten in Potsdam',
      marketingType: 'rent',
      propertyType: 'house',
      subtype: 'house_detached',
      status: 'active',
      shortDescription: 'Familienfreundliches Haus mit Garten, Garage und Wärmepumpe.',
      description: 'Modernes Einfamilienhaus (Baujahr 2016) mit offener Wohnküche, vier Zimmern und großem Garten.',
      address: { street: 'Gartenweg', houseNumber: '3', postalCode: '14469', city: 'Potsdam', country: 'DE', latitude: 52.42, longitude: 13.05, showFullAddress: true },
      prices: { coldRent: 2450, additionalCosts: 280, heatingCosts: 120, deposit: 7350, currency: 'EUR' },
      areas: { livingArea: 145, plotArea: 620, rooms: 5, bedrooms: 4, bathrooms: 2, numberOfFloors: 2, parkingSpaces: 1 },
      details: { yearBuilt: 2016, condition: 'wellKept', availableFrom: '01.02.2027', heatingType: 'underfloor' },
      features: ['garden', 'terrace', 'garage', 'guestToilet', 'builtInKitchen', 'heatPump', 'petsAllowed'],
      energy: { certificateType: 'demand', energyValue: 38.2, energyClass: 'Aplus', primaryEnergySource: 'heatPump', buildingYear: 2016, issueDate: '2016-08-01', validUntil: '2026-07-31' },
      images: houseImg.map((m) => m.id),
      agent: agent.id,
      publishTo: [kleinanzeigen.id, is24.id],
    },
  })
  await payload.update({
    collection: 'listings',
    id: house.id,
    locale: 'en',
    context: { ...ctx, skipSync: true },
    data: {
      title: 'Detached family home with large garden in Potsdam',
      shortDescription: 'Family-friendly house with garden, garage and heat pump.',
      description: 'Modern detached house (built 2016) with open-plan kitchen, four bedrooms and a large garden.',
    },
  })

  await payload.create({
    collection: 'listings',
    locale: 'de',
    context: ctx,
    data: {
      title: 'Baugrundstück in ruhiger Lage',
      marketingType: 'sale',
      propertyType: 'land',
      status: 'draft',
      address: { postalCode: '15732', city: 'Schulzendorf', country: 'DE' },
      prices: { purchasePrice: 189000, buyerCommission: '3,57 % inkl. MwSt.' },
      areas: { plotArea: 780 },
      agent: admin.id,
    },
  })
  log('listings created')

  // --- CRM
  const lead = await payload.create({
    collection: 'leads',
    context: ctx,
    data: {
      contact: buyer.id,
      listing: apartment.id,
      source: 'immoscout24',
      type: 'buy',
      status: 'contacted',
      message: 'Hello, I am interested in the apartment. Is a viewing possible next week?',
      budget: 600000,
      financing: 'approved',
    },
  })
  await payload.create({
    collection: 'viewings',
    context: ctx,
    data: {
      listing: apartment.id,
      contact: buyer.id,
      lead: lead.id,
      start: new Date(Date.now() + 3 * 86400_000).toISOString(),
      status: 'scheduled',
      sendConfirmation: false,
    },
  })
  await payload.create({
    collection: 'search-profiles',
    data: {
      name: 'Kauf Berlin bis 650 T€, ab 3 Zi.',
      contact: buyer.id,
      marketingType: 'sale',
      propertyTypes: ['apartment'],
      cities: ['Berlin'],
      priceMax: 650000,
      roomsMin: 3,
      notifyContact: true,
    },
  })
  await payload.create({
    collection: 'tasks',
    data: { title: 'Grundbuchauszug anfordern', listing: apartment.id, assignedTo: agent.id, dueDate: new Date(Date.now() + 2 * 86400_000).toISOString(), priority: 'high' },
  })
  log('CRM data created')

  // --- e-mail templates (DE + EN)
  const templates: { name: string; category: 'enquiry' | 'followUp' | 'rejection'; attachExpose?: boolean; de: [string, string]; en: [string, string] }[] = [
    {
      name: 'Anfrage beantworten + Exposé',
      category: 'enquiry',
      attachExpose: true,
      de: [
        'Ihre Anfrage: {{listing.title}}',
        '{{greeting}}\n\nvielen Dank für Ihr Interesse an „{{listing.title}}“ (Objekt-Nr. {{listing.referenceNumber}}). Im Anhang finden Sie das ausführliche Exposé.\n\nGerne zeige ich Ihnen die Immobilie persönlich. Nennen Sie mir einfach zwei, drei Terminwünsche oder buchen Sie direkt online: {{listing.url}}\n\nMit freundlichen Grüßen\n{{agent.name}}\n{{agent.phone}}',
      ],
      en: [
        'Your enquiry: {{listing.title}}',
        '{{greeting}}\n\nthank you for your interest in "{{listing.title}}" (ref. {{listing.referenceNumber}}). Please find the detailed brochure attached.\n\nI would be happy to show you the property. Just send me a few times that suit you or book online: {{listing.url}}\n\nKind regards\n{{agent.name}}\n{{agent.phone}}',
      ],
    },
    {
      name: 'Nachfassen nach Besichtigung',
      category: 'followUp',
      de: [
        'Ihre Besichtigung: {{listing.title}}',
        '{{greeting}}\n\nvielen Dank, dass Sie sich „{{listing.title}}“ angesehen haben. Wie hat Ihnen die Immobilie gefallen? Haben Sie noch Fragen, oder möchten Sie ein Angebot abgeben?\n\nIch freue mich auf Ihre Rückmeldung.\n\nMit freundlichen Grüßen\n{{agent.name}}',
      ],
      en: [
        'Your viewing: {{listing.title}}',
        '{{greeting}}\n\nthank you for viewing "{{listing.title}}". How did you like the property? Do you have any questions, or would you like to make an offer?\n\nI look forward to hearing from you.\n\nKind regards\n{{agent.name}}',
      ],
    },
    {
      name: 'Absage (Objekt vergeben)',
      category: 'rejection',
      de: [
        '{{listing.title}} – bereits vergeben',
        '{{greeting}}\n\nleider ist „{{listing.title}}“ inzwischen vergeben. Gerne informieren wir Sie über ähnliche Angebote – legen Sie dazu einfach einen Suchauftrag bei uns an.\n\nMit freundlichen Grüßen\n{{agent.name}}',
      ],
      en: [
        '{{listing.title}} – no longer available',
        '{{greeting}}\n\nunfortunately "{{listing.title}}" is no longer available. We would be happy to let you know about similar properties – just save a search with us.\n\nKind regards\n{{agent.name}}',
      ],
    },
  ]
  for (const tpl of templates) {
    const doc = await payload.create({
      collection: 'email-templates',
      locale: 'de',
      data: { name: tpl.name, category: tpl.category, attachExpose: tpl.attachExpose ?? false, subject: tpl.de[0], body: tpl.de[1] },
    })
    await payload.update({ collection: 'email-templates', id: doc.id, locale: 'en', data: { subject: tpl.en[0], body: tpl.en[1] } })
  }
  log('e-mail templates created')

  // --- example market prices for the online valuation (replace with your own figures)
  const prices: [string | null, string, 'sale' | 'rent', 'apartment' | 'house' | 'all', number][] = [
    [null, 'Berlin', 'sale', 'apartment', 5600],
    [null, 'Berlin', 'sale', 'house', 5000],
    [null, 'Berlin', 'rent', 'apartment', 15.5],
    ['104', 'Berlin', 'sale', 'apartment', 6400],
    ['104', 'Berlin', 'rent', 'apartment', 17],
    [null, 'Potsdam', 'sale', 'all', 4900],
    [null, 'Potsdam', 'rent', 'all', 13.5],
  ]
  for (const [postalCode, city, marketingType, propertyType, pricePerSqm] of prices) {
    await payload.create({
      collection: 'market-prices',
      data: { postalCode: postalCode ?? undefined, city, marketingType, propertyType, pricePerSqm, validFrom: new Date().toISOString(), source: 'Beispielwerte / example values' },
    })
  }
  log('market prices created')
  log('done ✔  – open http://localhost:3000/admin')
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
