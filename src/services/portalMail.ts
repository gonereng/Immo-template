/**
 * Turns enquiry e-mails from property portals into leads.
 *
 * Portals send enquiries as e-mails with "Label: value" lines. This parser recognises the
 * portal by the sender domain (or subject), reads the usual German and English labels and
 * finds the listing by our reference number, the portal's own listing id (Scout-ID,
 * Online-ID …, matched against the sync status) or the title.
 *
 * Formats change from time to time: check a few real enquiry e-mails from each portal and
 * extend LABELS / PORTALS below if a field is missed. Unrecognised mails fall through to the
 * normal inbox (stored as a CRM message), so nothing is lost.
 */
import type { PayloadRequest } from 'payload'
import type { Lead } from '../payload-types'
import type { InboundMail } from './crmMail'
import { inboundHandlers } from './inbox'
import { createPortalLead, type PortalEnquiry } from './portalLeads'

export const PORTALS: { source: Lead['source']; name: string; domains: string[]; subject?: RegExp }[] = [
  { source: 'immoscout24', name: 'ImmoScout24', domains: ['immobilienscout24.de', 'is24.de', 'immoscout24.de'], subject: /immo(bilien)?scout/i },
  { source: 'immowelt', name: 'Immowelt', domains: ['immowelt.de', 'immonet.de', 'immowelt.ch', 'immowelt.at'], subject: /immowelt|immonet/i },
  { source: 'kleinanzeigen', name: 'Kleinanzeigen', domains: ['kleinanzeigen.de', 'ebay-kleinanzeigen.de', 'mail.kleinanzeigen.de'], subject: /kleinanzeigen/i },
  { source: 'otherPortal', name: 'Immobilo / regional', domains: ['immobilo.de', 'immo.inberlinwohnen.de', 'wohnungsboerse.net', 'meinestadt.de', 'immopool.de'] },
]

/** Field labels (lower case, without colon). The first matching line wins. */
const LABELS: Record<keyof Omit<PortalEnquiry, 'source' | 'portalName' | 'listingRefs' | 'portalListingIds' | 'externalId' | 'locale'> | 'name' | 'ref' | 'portalId', string[]> = {
  salutation: ['anrede', 'salutation', 'title'],
  firstName: ['vorname', 'first name', 'firstname'],
  lastName: ['nachname', 'name (nachname)', 'last name', 'lastname', 'surname'],
  name: ['name', 'interessent', 'absender', 'kontaktperson', 'your name'],
  email: ['e-mail', 'email', 'e-mail-adresse', 'e-mail adresse', 'mail'],
  phone: ['telefon', 'telefonnummer', 'tel', 'tel.', 'mobil', 'handy', 'phone', 'phone number', 'mobile'],
  street: ['straße', 'strasse', 'straße und hausnummer', 'adresse', 'street'],
  postalCode: ['plz', 'postleitzahl', 'zip', 'postal code'],
  city: ['ort', 'wohnort', 'stadt', 'city', 'plz/ort', 'plz / ort'],
  message: ['nachricht', 'ihre nachricht', 'anfrage', 'mitteilung', 'message', 'kommentar', 'text'],
  listingTitle: ['objekt', 'objekttitel', 'angebot', 'anzeige', 'titel', 'listing', 'property'],
  ref: ['objekt-nr', 'objekt-nr.', 'objektnummer', 'objektnr', 'ihre objekt-nr', 'ihre objektnummer', 'anbieter-objekt-id', 'anbieter objekt-id', 'externe objekt-id', 'kennung', 'referenz', 'referenznummer', 'ihre referenz', 'reference', 'reference number', 'ref'],
  portalId: ['scout-id', 'scout id', 'objekt-id', 'online-id', 'immowelt-id', 'anzeigen-id', 'anzeigennummer', 'expose-id', 'exposé-id', 'listing id'],
}

const PORTAL_SENDER = /no-?reply|noreply|kontakt|service|anfrage|info/i

export function detectPortal(mail: Pick<InboundMail, 'from' | 'subject'>) {
  const domain = mail.from.address.split('@')[1]?.toLowerCase() ?? ''
  return PORTALS.find((p) => p.domains.some((d) => domain === d || domain.endsWith(`.${d}`))) ?? PORTALS.find((p) => p.subject?.test(mail.subject) && PORTAL_SENDER.test(mail.from.address)) ?? null
}

const htmlToText = (html: string) =>
  html
    .replace(/<(br|\/p|\/div|\/tr|\/h\d)[^>]*>/gi, '\n')
    .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, ': ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/:\s*:\s*/g, ': ')

const norm = (s: string) => s.toLowerCase().replace(/[*_]/g, '').replace(/\s+/g, ' ').trim()

/** Parse "Label: value" lines. A label alone on its line takes the next non-empty line(s) as value. */
function labelledValues(text: string): { label: string; value: string; index: number }[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/ /g, ' ').trimEnd())
  const out: { label: string; value: string; index: number }[] = []
  lines.forEach((line, i) => {
    const m = line.match(/^\s*[*-]?\s*([^:]{1,40}?)\s*:\s*(.*)$/)
    if (!m) return
    let value = m[2].trim()
    if (!value) {
      const next = lines.slice(i + 1).find((l) => l.trim())
      value = next?.trim() ?? ''
    }
    out.push({ label: norm(m[1]), value, index: i })
  })
  return out
}

const EMAIL_RE = /[\w.+-]+@[\w-]+(\.[\w-]+)+/

export function parsePortalEnquiry(mail: InboundMail & { html?: string; replyTo?: string }): PortalEnquiry | null {
  const portal = detectPortal(mail)
  if (!portal) return null
  const text = (mail.text?.trim() ? mail.text : htmlToText(mail.html ?? '')).replace(/\r/g, '')
  const values = labelledValues(text)
  const get = (key: keyof typeof LABELS) => values.find((v) => LABELS[key].includes(v.label))?.value?.trim() || undefined
  const getAll = (key: keyof typeof LABELS) => values.filter((v) => LABELS[key].includes(v.label)).map((v) => v.value.trim())

  // message: everything after the label up to the next known label or a separator
  let message: string | undefined
  const msgLine = values.find((v) => LABELS.message.includes(v.label))
  if (msgLine) {
    const lines = text.split('\n')
    const allLabels = new Set(Object.values(LABELS).flat())
    // value on the label line itself, or (label alone on its line) nothing yet
    const sameLine = lines[msgLine.index].split(':').slice(1).join(':').trim()
    const body: string[] = sameLine ? [sameLine] : []
    for (let i = msgLine.index + 1; i < lines.length; i++) {
      const l = lines[i]
      const lm = l.match(/^\s*([^:]{1,40}?)\s*:/)
      if ((lm && allLabels.has(norm(lm[1]))) || /^\s*(-{3,}|_{3,}|={3,})/.test(l)) break
      body.push(l)
    }
    message = body.join('\n').trim().replace(/\n{3,}/g, '\n\n') || undefined
  }

  if (!message) {
    // no "Nachricht:" label (e.g. Kleinanzeigen): take the text up to the first separator
    message = text.split(/\n\s*(?:-{3,}|_{3,}|={3,})/)[0].trim().slice(0, 3000) || undefined
  }

  let firstName = get('firstName')
  let lastName = get('lastName')
  const fullName = get('name')
  if (!firstName && !lastName && fullName) {
    const parts = fullName.replace(/^(herr|frau|mr\.?|mrs\.?|ms\.?)\s+/i, '').split(/\s+/)
    lastName = parts.pop()
    firstName = parts.join(' ') || undefined
  }
  const sal = (get('salutation') ?? fullName ?? '').toLowerCase()
  const salutation = /^(frau|ms|mrs)/.test(sal) ? 'ms' : /^(herr|mr)/.test(sal) ? 'mr' : null

  const portalDomains = new Set(PORTALS.flatMap((p) => p.domains))
  const isPortalAddress = (a: string) => portalDomains.has(a.split('@')[1]?.toLowerCase() ?? '') && !/relay|reply\+|anfrage\+/i.test(a)
  let email = get('email')?.match(EMAIL_RE)?.[0]
  if (!email && mail.replyTo && !isPortalAddress(mail.replyTo)) email = mail.replyTo
  if (!email && mail.replyTo) email = mail.replyTo // Kleinanzeigen relays answers through its own address
  if (!email) email = text.match(new RegExp(EMAIL_RE.source, 'g'))?.find((a) => !isPortalAddress(a))

  let postalCode = get('postalCode')
  let city = get('city')
  if (city && !postalCode) {
    const m = city.match(/^(\d{4,5})\s+(.+)$/)
    if (m) [postalCode, city] = [m[1], m[2]]
  }

  const refPrefix = process.env.LISTING_REF_PREFIX || 'IM'
  const ourRefs = text.match(new RegExp(`\\b${refPrefix}-\\d{4}-\\d{4}(-[A-Z0-9]{4})?\\b`, 'g')) ?? []
  const subjectIds = [...mail.subject.matchAll(/(?:scout-?id|objekt-?id|online-?id|anzeige)[:\s#]*([\w-]{5,})/gi)].map((m) => m[1])

  const phone = get('phone')?.replace(/[^\d+/ ()-]/g, '').trim()
  const enquiry: PortalEnquiry = {
    source: portal.source,
    portalName: portal.name,
    salutation,
    firstName,
    lastName,
    email: email?.toLowerCase(),
    phone: phone || undefined,
    street: get('street'),
    postalCode,
    city,
    message,
    listingRefs: [...new Set([...getAll('ref'), ...ourRefs])],
    portalListingIds: [...new Set([...getAll('portalId').map((v) => v.split(/\s/)[0]), ...subjectIds])],
    listingTitle: get('listingTitle') ?? mail.subject.match(/[„"»](.+?)[“"«]/)?.[1],
    externalId: mail.messageId ?? undefined,
    locale: /\b(dear|regards|hello|interested)\b/i.test(message ?? '') ? 'en' : 'de',
  }
  if (!enquiry.email && !enquiry.phone) return null
  return enquiry
}

/** Inbox handler: portal enquiry → lead. */
export async function handlePortalMail(req: PayloadRequest, mail: InboundMail & { html?: string; replyTo?: string }): Promise<'handled' | 'skip'> {
  const enquiry = parsePortalEnquiry(mail)
  if (!enquiry) return 'skip'
  const res = await createPortalLead(req, enquiry)
  if (!res.lead) return 'skip'
  if (!res.duplicate) req.payload.logger.info(`Portal enquiry (${enquiry.portalName}) → lead ${res.lead.id}${res.listing ? ` for ${res.listing.referenceNumber}` : ' (listing not found)'}`)
  return 'handled'
}

inboundHandlers.push(handlePortalMail)
