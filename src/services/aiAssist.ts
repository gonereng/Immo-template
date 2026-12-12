/**
 * AI help for agents (Claude, see services/ai.ts):
 *  - listing texts from the facts (and photos)
 *  - reply suggestions for leads
 *  - lead summaries with next steps
 *
 * Without AI credentials every function answers in "stub" mode with simple template texts,
 * so the screens and flows can be tried out. Personal data (names, e-mail addresses, phone
 * numbers) is only sent to the AI when the agency switched "AI may see personal data" on;
 * otherwise it is replaced by placeholders before the request.
 */
import type { PayloadRequest } from 'payload'
import { CONTENT_LOCALES, DEFAULT_LOCALE, resolveLocale, type Locale } from '../i18n/config'
import { formatDateTime, formatMoney, formatNumber } from '../i18n/messages'
import { relId } from '../lib/http'
import { isMedia, readMediaFile } from '../lib/media'
import { CONDITIONS, FEATURES, PROPERTY_TYPES, SUBTYPES } from '../collections/listingOptions'
import type { Activity, AgencySetting, Contact, Lead, Listing, Media, Message, User, Viewing } from '../payload-types'
import { aiEnabled, AiError, askClaude, imageBlock, type AiContent } from './ai'
import { logActivity } from './activity'
import { fillPlaceholders, loadMailContext, mailVars } from './crmMail'

export type AiProvider = 'claude' | 'stub'
export const aiProvider = (): AiProvider => (aiEnabled() ? 'claude' : 'stub')

const languageName = (code: string) => CONTENT_LOCALES.find((l) => l.code === code)?.label ?? code
const label = (list: { value: string; label: { de: string; en: string } }[], v: string | null | undefined, locale: Locale) => {
  const o = list.find((x) => x.value === v)
  return o ? (o.label as Record<string, string>)[locale] ?? o.label.de : v ?? undefined
}

// ------------------------------------------------------------------ facts & privacy

/** The listing as a short list of facts (in the target language), for prompts and stubs. */
export function listingFacts(l: Listing, locale: Locale): string[] {
  const de = locale === 'de'
  const isRent = l.marketingType === 'rent'
  const a = l.address ?? {}
  const facts: (string | number | false | undefined | null)[] = [
    `${de ? 'Objektart' : 'Type'}: ${[label(PROPERTY_TYPES, l.propertyType, locale), label(SUBTYPES, l.subtype, locale)].filter(Boolean).join(' – ')}`,
    `${de ? 'Vermarktung' : 'Offer'}: ${isRent ? (de ? 'Miete' : 'rent') : de ? 'Kauf' : 'sale'}`,
    l.prices?.priceOnRequest
      ? `${de ? 'Preis' : 'Price'}: ${de ? 'auf Anfrage' : 'on request'}`
      : isRent
        ? l.prices?.coldRent && `${de ? 'Kaltmiete' : 'Net rent'}: ${formatMoney(l.prices.coldRent, locale)}${l.prices.additionalCosts ? ` + ${formatMoney(l.prices.additionalCosts, locale)} ${de ? 'Nebenkosten' : 'service charges'}` : ''}`
        : l.prices?.purchasePrice && `${de ? 'Kaufpreis' : 'Price'}: ${formatMoney(l.prices.purchasePrice, locale)}`,
    // location: city and district only; the street only if it is released for the public
    `${de ? 'Lage' : 'Location'}: ${[a.showFullAddress ? [a.street, a.houseNumber].filter(Boolean).join(' ') : null, [a.postalCode, a.city].filter(Boolean).join(' '), a.district].filter(Boolean).join(', ')}`,
    l.areas?.livingArea && `${de ? 'Wohnfläche' : 'Living area'}: ${formatNumber(l.areas.livingArea, locale, 1)} m²`,
    l.areas?.usableArea && `${de ? 'Nutzfläche' : 'Usable area'}: ${formatNumber(l.areas.usableArea, locale, 1)} m²`,
    l.areas?.plotArea && `${de ? 'Grundstück' : 'Plot'}: ${formatNumber(l.areas.plotArea, locale)} m²`,
    l.areas?.rooms && `${de ? 'Zimmer' : 'Rooms'}: ${formatNumber(l.areas.rooms, locale, 1)}`,
    l.areas?.bedrooms && `${de ? 'Schlafzimmer' : 'Bedrooms'}: ${l.areas.bedrooms}`,
    l.areas?.bathrooms && `${de ? 'Badezimmer' : 'Bathrooms'}: ${l.areas.bathrooms}`,
    l.areas?.floor != null && `${de ? 'Etage' : 'Floor'}: ${l.areas.floor}${l.areas.numberOfFloors ? ` / ${l.areas.numberOfFloors}` : ''}`,
    l.details?.yearBuilt && `${de ? 'Baujahr' : 'Year built'}: ${l.details.yearBuilt}`,
    l.details?.lastModernized && `${de ? 'Modernisiert' : 'Modernised'}: ${l.details.lastModernized}`,
    l.details?.condition && `${de ? 'Zustand' : 'Condition'}: ${label(CONDITIONS, l.details.condition, locale)}`,
    l.energy?.energyClass && `${de ? 'Energieeffizienzklasse' : 'Energy class'}: ${l.energy.energyClass.replace('plus', '+')}`,
    l.energy?.energyValue && `${de ? 'Energiekennwert' : 'Energy value'}: ${l.energy.energyValue} kWh/(m²·a)`,
    l.details?.availableFrom && `${de ? 'Verfügbar ab' : 'Available from'}: ${l.details.availableFrom}`,
    (l.features ?? []).length > 0 && `${de ? 'Ausstattung' : 'Features'}: ${(l.features ?? []).map((f) => label(FEATURES, f, locale)).join(', ')}`,
  ]
  return facts.filter((f): f is string => typeof f === 'string' && f.length > 0)
}

type Redactor = (s: string | null | undefined) => string

/** Replaces the contact's name, e-mail addresses and phone numbers (unless the agency allows sending them). */
export function redactor(allowPersonal: boolean, contact?: Pick<Contact, 'firstName' | 'lastName' | 'company' | 'displayName'> | null): Redactor {
  if (allowPersonal) return (s) => s ?? ''
  const names = [contact?.displayName, contact?.company, contact?.lastName, contact?.firstName]
    .filter((n): n is string => Boolean(n && n.trim().length > 1))
    .sort((a, b) => b.length - a.length)
  return (s) => {
    let out = s ?? ''
    out = out.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[E-Mail]')
    out = out.replace(/(?:\+|\b00|\b0)\d[\d\s/().-]{6,}\d/g, '[Telefon]')
    for (const n of names) out = out.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[Name]')
    return out
  }
}

async function settings(req: PayloadRequest, locale: Locale = DEFAULT_LOCALE) {
  return (await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, locale, req })) as AgencySetting
}

// ------------------------------------------------------------------ listing texts

export const LISTING_AI_FIELDS = ['title', 'shortDescription', 'description', 'featuresDescription', 'locationDescription'] as const
export type ListingAiField = (typeof LISTING_AI_FIELDS)[number]
export type ListingTexts = Record<ListingAiField, string>
export type ListingTone = 'factual' | 'warm' | 'premium'

const TONE: Record<ListingTone, string> = {
  factual: 'clear and factual, friendly, no superlatives',
  warm: 'warm and inviting, helps the reader picture living there, still precise',
  premium: 'elegant and understated for a high-end property, no clichés',
}

export type ListingTextInput = { locale?: Locale; tone?: ListingTone; notes?: string; usePhotos?: boolean }

export async function suggestListingTexts(req: PayloadRequest, id: number, input: ListingTextInput = {}) {
  const locale = resolveLocale(input.locale ?? DEFAULT_LOCALE)
  const listing = (await req.payload.findByID({ collection: 'listings', id, locale, depth: 1, req, overrideAccess: false, user: req.user })) as Listing
  const facts = listingFacts(listing, locale)
  const notes = input.notes?.trim()
  const provider = aiProvider()
  if (provider === 'stub') return { provider, locale, texts: stubListingTexts(listing, facts, locale, notes) }

  const content: AiContent[] = []
  if (input.usePhotos !== false) {
    const photos = ((listing.images ?? []).filter(isMedia) as Media[]).slice(0, 6)
    for (const m of photos) {
      const data = await readMediaFile(m, 'card')
      if (data) content.push(imageBlock(data, m.sizes?.card?.mimeType || m.mimeType || 'image/jpeg'))
    }
  }
  const current = LISTING_AI_FIELDS.map((f) => (listing[f] ? `${f}: ${listing[f]}` : null)).filter(Boolean)
  content.push({
    type: 'text',
    text: [
      `Facts:\n- ${facts.join('\n- ')}`,
      notes ? `Agent's notes (use them; they are facts too):\n${notes}` : null,
      current.length ? `Current texts (improve on them, keep their facts):\n${current.join('\n')}` : null,
      content.length ? `The ${content.length} image(s) above are photos of the property, in the order of the gallery.` : null,
    ]
      .filter(Boolean)
      .join('\n\n'),
  })
  const texts = await askClaude<ListingTexts>({
    system:
      `You write listing texts for a real estate agency, in ${languageName(locale)}, for the agency website and property portals. ` +
      `Tone: ${TONE[input.tone ?? 'warm']}. ` +
      'Use only the facts, the notes and what is clearly visible in the photos. Never invent facts (no views, renovations, distances, schools or transport links that are not given). ' +
      'If a photo shows something not in the facts, you may describe it only in plain terms (e.g. "bright living room with wooden floor"). ' +
      'Do not mention the street or house number unless it is in the facts. No discriminating wording (AGG): describe the property, not the ideal buyer or tenant. ' +
      'Plain text, no Markdown; short paragraphs separated by blank lines; bullet points with "• " only in featuresDescription. ' +
      'Lengths: title at most 80 characters; shortDescription 2–3 sentences; description 120–220 words; featuresDescription 4–10 bullet points; locationDescription 40–100 words, only from the given location facts and notes (keep it general if little is known).',
    content,
    schema: {
      type: 'object',
      properties: Object.fromEntries(LISTING_AI_FIELDS.map((f) => [f, { type: 'string' }])),
      required: [...LISTING_AI_FIELDS],
      additionalProperties: false,
    },
    effort: 'medium',
    maxTokens: 6000,
  })
  return { provider, locale, texts: { ...texts, title: texts.title.slice(0, 120) } }
}

function stubListingTexts(l: Listing, facts: string[], locale: Locale, notes?: string): ListingTexts {
  const de = locale === 'de'
  const type = label(SUBTYPES, l.subtype, locale) ?? label(PROPERTY_TYPES, l.propertyType, locale) ?? ''
  const rooms = l.areas?.rooms ? `${formatNumber(l.areas.rooms, locale, 1)}-${de ? 'Zimmer-' : 'room '}` : ''
  const city = l.address?.city ?? ''
  const title = de ? `${rooms}${type}${city ? ` in ${city}` : ''}` : `${rooms}${type.toLowerCase()}${city ? ` in ${city}` : ''}`
  const feats = (l.features ?? []).map((f) => label(FEATURES, f, locale))
  return {
    title: `[KI-Test] ${title}`.slice(0, 80),
    shortDescription: `[KI-Test] ${facts.slice(0, 4).join(' · ')}`,
    description: `[KI-Test] ${de ? 'Entwurf aus den Objektdaten – mit einem KI-Schlüssel entsteht hier ein ausformulierter Text.' : 'Draft from the listing data – with an AI key this becomes a written text.'}\n\n${facts.join('\n')}${notes ? `\n\n${notes}` : ''}`,
    featuresDescription: feats.length ? feats.map((f) => `• ${f}`).join('\n') : '',
    locationDescription: `[KI-Test] ${[l.address?.district, city].filter(Boolean).join(', ')}`,
  }
}

/** Save chosen texts into the listing (one language). Logged on the timeline. */
export async function applyListingTexts(req: PayloadRequest, id: number, locale: Locale, texts: Partial<ListingTexts>) {
  const data: Partial<ListingTexts> = {}
  for (const f of LISTING_AI_FIELDS) if (typeof texts[f] === 'string' && texts[f]!.trim()) data[f] = texts[f]!.trim()
  if (!Object.keys(data).length) throw new AiError('No texts to apply', 400)
  // access is checked as the user (the listing's normal update rules apply)
  await req.payload.update({ collection: 'listings', id, locale, data, overrideAccess: false, user: req.user, req, context: { skipMatching: true } })
  await logActivity(req, { type: 'system', summary: `KI-Texte übernommen / AI texts applied (${locale.toUpperCase()}): ${Object.keys(data).join(', ')}`, listing: id })
  return Object.keys(data)
}

// ------------------------------------------------------------------ leads

type LeadContext = { lead: Lead; contact: Contact | null; listing: Listing | null; messages: Message[]; activities: Activity[]; viewings: Viewing[]; locale: Locale }

async function leadContext(req: PayloadRequest, id: number): Promise<LeadContext> {
  // read as the user: agents only reach their own leads
  const lead = (await req.payload.findByID({ collection: 'leads', id, depth: 0, req, overrideAccess: false, user: req.user })) as Lead
  const contact = relId(lead.contact) ? ((await req.payload.findByID({ collection: 'contacts', id: relId(lead.contact) as number, depth: 0, req, overrideAccess: true }).catch(() => null)) as Contact | null) : null
  const locale = resolveLocale(contact?.preferredLanguage ?? DEFAULT_LOCALE)
  const listing = relId(lead.listing) ? ((await req.payload.findByID({ collection: 'listings', id: relId(lead.listing) as number, depth: 0, locale, req, overrideAccess: true }).catch(() => null)) as Listing | null) : null
  const common = { depth: 0, req, overrideAccess: true, pagination: false as const }
  const [messages, activities, viewings] = await Promise.all([
    req.payload.find({ collection: 'messages', where: { lead: { equals: id } }, sort: '-createdAt', limit: 8, ...common }),
    req.payload.find({ collection: 'activities', where: { lead: { equals: id } }, sort: '-createdAt', limit: 30, ...common }),
    req.payload.find({ collection: 'viewings', where: { lead: { equals: id } }, sort: '-start', limit: 10, ...common }),
  ])
  return { lead, contact, listing, messages: (messages.docs as Message[]).reverse(), activities: (activities.docs as Activity[]).reverse(), viewings: viewings.docs as Viewing[], locale }
}

function leadDigest(ctx: LeadContext, r: Redactor, now = new Date()): string {
  const { lead, listing, locale } = ctx
  const lines: string[] = [
    `Today: ${now.toISOString().slice(0, 10)}`,
    `Lead status: ${lead.status}; source: ${lead.source ?? '-'}; type: ${lead.type ?? '-'}; created: ${lead.createdAt.slice(0, 10)}`,
    lead.budget ? `Budget: ${formatMoney(lead.budget, locale)}` : '',
    lead.financing ? `Financing: ${lead.financing}` : '',
    lead.nextFollowUp ? `Next follow-up: ${lead.nextFollowUp.slice(0, 10)}` : '',
    lead.message ? `First enquiry:\n${r(lead.message)}` : '',
    listing ? `Listing ${listing.referenceNumber}: ${listing.title}\n- ${listingFacts(listing, locale).join('\n- ')}` : 'No listing linked.',
  ]
  if (ctx.viewings.length) lines.push(`Viewings:\n${ctx.viewings.map((v) => `- ${formatDateTime(v.start, locale)}: ${v.status}${v.feedback?.interest ? `, interest ${v.feedback.interest}` : ''}${v.feedback?.comment ? `, "${r(v.feedback.comment)}"` : ''}${v.notes ? `, notes: ${r(v.notes)}` : ''}`).join('\n')}`)
  if (ctx.messages.length)
    lines.push(`E-mails (oldest first):\n${ctx.messages.map((m) => `- ${m.createdAt.slice(0, 10)} ${m.direction === 'in' ? 'FROM prospect' : 'TO prospect'}: ${r(m.subject)}\n  ${r(m.text).slice(0, 1200).replace(/\n+/g, '\n  ')}`).join('\n')}`)
  if (ctx.activities.length) lines.push(`Timeline:\n${ctx.activities.map((a) => `- ${a.createdAt.slice(0, 10)} [${a.type}] ${r(a.summary)}${a.body ? `: ${r(a.body).slice(0, 400)}` : ''}`).join('\n')}`)
  return lines.filter(Boolean).join('\n\n')
}

export type ReplySuggestion = { subject: string; body: string }

/** A reply e-mail draft in the prospect's language; the body starts with {{greeting}}, the signature is added on sending. */
export async function suggestLeadReply(req: PayloadRequest, id: number, input: { instructions?: string } = {}) {
  const ctx = await leadContext(req, id)
  const s = await settings(req, ctx.locale)
  const r = redactor(Boolean(s.aiPersonalData), ctx.contact)
  const provider = aiProvider()
  const draft = provider === 'stub' ? stubReply(ctx) : await claudeReply(ctx, s, r, input.instructions)
  // fill {{greeting}}, {{listing.url}} … locally, so the agent sees the final text (the AI never saw the name)
  const vars = await mailVars(req, await loadMailContext(req, { lead: id }))
  return { provider, locale: ctx.locale, subject: fillPlaceholders(draft.subject, vars), body: fillPlaceholders(draft.body, vars) }
}

async function claudeReply(ctx: LeadContext, s: AgencySetting, r: Redactor, instructions?: string): Promise<ReplySuggestion> {
  const reply = await askClaude<ReplySuggestion>({
    system:
      `You draft e-mail replies for a real estate agent at "${s.name}" to a prospect, in ${languageName(ctx.locale)}. ` +
      'Answer what the prospect asked, using only the listing facts and the history given; if something is not known, say the agent will find out. Never invent facts, prices, dates or availability. ' +
      'Suggest a sensible next step (e.g. a viewing, sending documents, a call). Use the {{listing.url}} placeholder if a link to the listing helps. ' +
      'Start the body with the placeholder {{greeting}} on its own line (it becomes the salutation). Do not write a signature or the agent\'s name at the end; it is added automatically. ' +
      'Polite, personal, concise (under 180 words), plain text, no Markdown. Do not use the prospect\'s name or contact details beyond {{greeting}}. ' +
      'For German, use "Sie".',
    content: `${leadDigest(ctx, r)}\n${instructions?.trim() ? `\nAgent's instructions for this reply: ${r(instructions.trim())}` : ''}`,
    schema: { type: 'object', properties: { subject: { type: 'string' }, body: { type: 'string' } }, required: ['subject', 'body'], additionalProperties: false },
    effort: 'low',
    maxTokens: 3000,
  })
  return { subject: reply.subject, body: reply.body.trim() }
}

function stubReply(ctx: LeadContext): ReplySuggestion {
  const de = ctx.locale === 'de'
  const title = ctx.listing?.title
  return {
    subject: de ? `Ihre Anfrage${title ? `: ${title}` : ''}` : `Your enquiry${title ? `: ${title}` : ''}`,
    body: de
      ? `{{greeting}}\n\nvielen Dank für Ihre Anfrage${title ? ` zu „${title}“` : ''}. Gerne zeige ich Ihnen das Objekt bei einer Besichtigung. Welche Termine passen Ihnen in den nächsten Tagen?\n\nAlle Details finden Sie hier: {{listing.url}}\n\n[KI-Test: Mit einem KI-Schlüssel entsteht hier eine Antwort auf die konkrete Anfrage.]`
      : `{{greeting}}\n\nthank you for your enquiry${title ? ` about "${title}"` : ''}. I would be glad to show you the property. Which dates suit you in the coming days?\n\nAll details: {{listing.url}}\n\n[AI test: with an AI key, this becomes a reply to the actual enquiry.]`,
  }
}

export type LeadSummary = { summary: string; nextSteps: string[]; temperature: 'hot' | 'warm' | 'cold' }

/** Summary of the lead history with next steps; stored on the lead. */
export async function summarizeLead(req: PayloadRequest, id: number, now = new Date()) {
  const ctx = await leadContext(req, id)
  const user = req.user as User
  const uiLocale = resolveLocale(user.language ?? DEFAULT_LOCALE)
  const s = await settings(req)
  const r = redactor(Boolean(s.aiPersonalData), ctx.contact)
  const provider = aiProvider()
  const result: LeadSummary =
    provider === 'stub'
      ? stubSummary(ctx, uiLocale, now)
      : await askClaude<LeadSummary>({
          system:
            `You summarise a real estate lead for the agent, in ${languageName(uiLocale)}. ` +
            'summary: 2–4 sentences: what the prospect wants, where things stand, anything notable (budget, financing, objections, feedback). Only from the data given. ' +
            'nextSteps: 1–3 concrete actions for the agent, most urgent first. ' +
            'temperature: hot (ready to decide/offer soon), warm (interested, engaged), cold (no reaction for a while, lost interest or unsuitable). ' +
            'Refer to the prospect as "the prospect" (German: "der Interessent / die Interessentin" neutrally as "Interessent:in"), not by name.',
          content: leadDigest(ctx, r, now),
          schema: {
            type: 'object',
            properties: { summary: { type: 'string' }, nextSteps: { type: 'array', items: { type: 'string' } }, temperature: { type: 'string', enum: ['hot', 'warm', 'cold'] } },
            required: ['summary', 'nextSteps', 'temperature'],
            additionalProperties: false,
          },
          effort: 'low',
          maxTokens: 2000,
        })
  await req.payload.update({
    collection: 'leads',
    id,
    data: { aiSummary: { text: result.summary, nextSteps: result.nextSteps.map((x) => `• ${x}`).join('\n'), temperature: result.temperature, generatedAt: now.toISOString(), provider } },
    overrideAccess: true,
    req,
    locale: DEFAULT_LOCALE,
    context: { skipNotifications: true },
  })
  return { provider, ...result }
}

function stubSummary(ctx: LeadContext, locale: Locale, now: Date): LeadSummary {
  const de = locale === 'de'
  const lastIn = [...ctx.messages].reverse().find((m) => m.direction === 'in')
  const last = [ctx.lead.updatedAt, ...ctx.activities.map((a) => a.createdAt), ...ctx.messages.map((m) => m.createdAt)].sort().at(-1)!
  const idleDays = Math.floor((now.getTime() - new Date(last).getTime()) / 86_400_000)
  const done = ctx.viewings.filter((v) => v.status === 'done')
  const hot = ctx.lead.status === 'offer' || done.some((v) => v.feedback?.interest === 'high')
  const temperature: LeadSummary['temperature'] = hot ? 'hot' : idleDays > 21 ? 'cold' : 'warm'
  const summary = de
    ? `[KI-Test] Status „${ctx.lead.status}“${ctx.listing ? ` für ${ctx.listing.referenceNumber}` : ''}. ${ctx.messages.length} E-Mail(s), ${done.length} Besichtigung(en)${ctx.lead.budget ? `, Budget ${formatMoney(ctx.lead.budget, locale)}` : ''}. Letzte Aktivität vor ${idleDays} Tag(en).`
    : `[AI test] Status "${ctx.lead.status}"${ctx.listing ? ` for ${ctx.listing.referenceNumber}` : ''}. ${ctx.messages.length} e-mail(s), ${done.length} viewing(s)${ctx.lead.budget ? `, budget ${formatMoney(ctx.lead.budget, locale)}` : ''}. Last activity ${idleDays} day(s) ago.`
  const nextSteps =
    ctx.lead.status === 'new'
      ? [de ? 'Interessent:in kontaktieren' : 'Contact the prospect']
      : lastIn && idleDays > 2
        ? [de ? 'Auf die letzte E-Mail antworten' : 'Reply to the last e-mail']
        : done.length === 0
          ? [de ? 'Besichtigung anbieten' : 'Offer a viewing']
          : [de ? 'Nach der Entscheidung fragen' : 'Ask about the decision']
  return { summary, nextSteps, temperature }
}
