/**
 * E-mail inside the CRM: templates with placeholders, sending from a lead or contact,
 * a message log, and matching replies (plus-addressing) back to the conversation.
 *
 * Replies: set INBOUND_EMAIL_ADDRESS (e.g. crm@agency.de) to a mailbox the IMAP poller reads.
 * Outgoing CRM mails then use Reply-To: crm+m<messageId>@agency.de, so a reply is linked
 * to the right contact, lead and listing even if the prospect writes from another address.
 */
import type { PayloadRequest } from 'payload'
import { DEFAULT_LOCALE, resolveLocale, type Locale } from '../i18n/config'
import { formatDateTime, formatMoney } from '../i18n/messages'
import { relId } from '../lib/http'
import type { Contact, EmailTemplate, Lead, Listing, Message, User, Viewing } from '../payload-types'
import { logActivity } from './activity'
import { queueEmail, renderEmail } from './email'
import { listingUrl } from './listingUrl'

type Vars = Record<string, Record<string, string> | string>

/** Replace {{a.b}} placeholders. Unknown placeholders become empty. */
export function fillPlaceholders(template: string, vars: Vars): string {
  return template.replace(/\{\{\s*([\w]+)(?:\.([\w]+))?\s*\}\}/g, (_, a: string, b?: string) => {
    const v = vars[a]
    if (v === undefined) return ''
    if (typeof v === 'string') return b ? '' : v
    return b ? (v[b] ?? '') : ''
  })
}

const SALUTATION: Record<string, Record<string, string>> = {
  de: { mr: 'Sehr geehrter Herr', ms: 'Sehr geehrte Frau', none: 'Guten Tag' },
  en: { mr: 'Dear Mr', ms: 'Dear Ms', none: 'Dear' },
}
export function greeting(contact: Pick<Contact, 'salutation' | 'firstName' | 'lastName'> | null | undefined, locale: Locale): string {
  const s = SALUTATION[locale] ?? SALUTATION.de
  if (contact?.lastName && (contact.salutation === 'mr' || contact.salutation === 'ms')) return `${s[contact.salutation]} ${contact.lastName},`
  const name = [contact?.firstName, contact?.lastName].filter(Boolean).join(' ')
  return name ? `${s.none} ${name},` : `${locale === 'de' ? 'Guten Tag' : 'Hello'},`
}

async function byId<T>(req: PayloadRequest, collection: 'contacts' | 'leads' | 'listings' | 'users' | 'viewings', id: unknown, locale?: Locale) {
  const key = relId(id)
  if (key === undefined) return null
  return (await req.payload.findByID({ collection, id: key, depth: 0, locale, overrideAccess: true, req }).catch(() => null)) as T | null
}

export type MailContext = { contact?: Contact | null; lead?: Lead | null; listing?: Listing | null; agent?: User | null; viewing?: Viewing | null; locale: Locale }

/** Load everything a CRM e-mail can refer to (lead → contact, listing, agent). */
export async function loadMailContext(
  req: PayloadRequest,
  input: { contact?: number | string; lead?: number | string; listing?: number | string; viewing?: number | string; locale?: string },
): Promise<MailContext> {
  const lead = await byId<Lead>(req, 'leads', input.lead)
  const contact = await byId<Contact>(req, 'contacts', input.contact ?? lead?.contact)
  const locale = resolveLocale(input.locale ?? contact?.preferredLanguage ?? DEFAULT_LOCALE)
  const viewing = await byId<Viewing>(req, 'viewings', input.viewing)
  const listing = await byId<Listing>(req, 'listings', input.listing ?? lead?.listing ?? viewing?.listing, locale)
  const agentId = req.user?.collection === 'users' ? req.user.id : (lead?.assignedTo ?? contact?.assignedTo ?? listing?.agent)
  const agent = await byId<User>(req, 'users', agentId, locale)
  return { contact, lead, listing, agent, viewing, locale }
}

export async function mailVars(req: PayloadRequest, ctx: MailContext): Promise<Vars> {
  const { contact, listing, agent, viewing, locale } = ctx
  const settings = await req.payload.findGlobal({ slug: 'agency-settings', locale, depth: 0, req })
  const price = listing?.marketingType === 'rent' ? listing?.prices?.coldRent : listing?.prices?.purchasePrice
  return {
    greeting: greeting(contact, locale),
    contact: {
      firstName: contact?.firstName ?? '',
      lastName: contact?.lastName ?? '',
      name: contact?.displayName ?? '',
      email: contact?.email ?? '',
    },
    listing: {
      title: listing?.title ?? '',
      referenceNumber: listing?.referenceNumber ?? '',
      url: listing ? await listingUrl(req.payload, listing, locale) : '',
      price: listing?.prices?.priceOnRequest ? '' : formatMoney(price, locale),
      city: listing?.address?.city ?? '',
    },
    agent: {
      name: [agent?.firstName, agent?.lastName].filter(Boolean).join(' '),
      phone: agent?.phone ?? '',
      mobile: agent?.mobile ?? '',
      email: agent?.email ?? '',
    },
    agency: { name: settings?.name ?? '', phone: settings?.phone ?? '' },
    viewing: { date: viewing ? formatDateTime(viewing.start, locale) : '' },
  }
}

/** Fill a template for a lead/contact (used for the preview in the compose box). */
export async function renderTemplate(req: PayloadRequest, templateId: number | string, ctx: MailContext) {
  const tpl = (await req.payload.findByID({ collection: 'email-templates', id: templateId, locale: ctx.locale, depth: 0, overrideAccess: true, req })) as EmailTemplate
  const vars = await mailVars(req, ctx)
  return { subject: fillPlaceholders(tpl.subject, vars), body: fillPlaceholders(tpl.body, vars), attachExpose: Boolean(tpl.attachExpose) }
}

/** Plus-address for replies: crm@agency.de → crm+m42@agency.de */
export function replyAddress(messageId: number): string | undefined {
  const inbox = process.env.INBOUND_EMAIL_ADDRESS
  if (!inbox || !inbox.includes('@')) return undefined
  const [local, domain] = inbox.split('@')
  return `${local}+m${messageId}@${domain}`
}

export type SendCrmEmailInput = {
  contact?: number | string
  lead?: number | string
  listing?: number | string
  to?: string
  subject: string
  body: string
  locale?: string
  attachExpose?: boolean
  replyToMessage?: number
}

/** Send an e-mail from the CRM and log it (messages + activity). Placeholders in subject/body are filled. */
export async function sendCrmEmail(req: PayloadRequest, input: SendCrmEmailInput): Promise<Message> {
  const ctx = await loadMailContext(req, input)
  const to = input.to || ctx.contact?.email
  if (!to) throw new Error('No recipient e-mail address')
  const vars = await mailVars(req, ctx)
  const subject = fillPlaceholders(input.subject, vars)
  let body = fillPlaceholders(input.body, vars)
  const sender = req.user?.collection === 'users' ? (req.user as unknown as User) : ctx.agent
  if (sender?.signature) body += `\n\n${sender.signature}`

  const listingId = relId(ctx.listing?.id)
  const attachExpose = Boolean(input.attachExpose && listingId)
  const message = (await req.payload.create({
    collection: 'messages',
    data: {
      direction: 'out',
      status: 'queued',
      from: sender?.email ?? '',
      to,
      subject,
      text: body,
      contact: ctx.contact?.id,
      lead: ctx.lead?.id,
      listing: listingId as number | undefined,
      user: req.user?.collection === 'users' ? (req.user.id as number) : undefined,
      assignedTo: (relId(ctx.lead?.assignedTo) ?? relId(ctx.contact?.assignedTo)) as number | undefined,
      replyTo: input.replyToMessage,
      attachmentNames: attachExpose ? `expose-${ctx.listing?.referenceNumber ?? listingId}-${ctx.locale}.pdf` : undefined,
      sentAt: new Date().toISOString(),
    },
    overrideAccess: true,
    req,
  })) as Message

  const { html, text } = await renderEmail(req.payload, ctx.locale, { paragraphs: body.split(/\n{2,}/), raw: true })
  await queueEmail(req, {
    to,
    subject,
    html,
    text,
    replyTo: replyAddress(message.id) ?? sender?.email ?? undefined,
    messageRecordId: message.id,
    exposeListingId: attachExpose ? (listingId as number) : undefined,
    exposeLocale: ctx.locale,
  })
  await logActivity(req, { type: 'email', summary: `✉ ${subject} → ${to}`, body, contact: ctx.contact?.id, lead: ctx.lead?.id, listing: listingId })
  return message
}

export type InboundMail = {
  from: { address: string; name?: string }
  to: string[]
  /** Reply-To header (portals put the prospect's address here) */
  replyTo?: string
  subject: string
  text: string
  messageId?: string
  inReplyTo?: string
  date?: Date
}

/** Store an incoming e-mail and link it to the conversation. Returns null for duplicates. */
export async function storeInboundMail(req: PayloadRequest, mail: InboundMail): Promise<Message | null> {
  if (mail.messageId) {
    const dup = await req.payload.count({ collection: 'messages', where: { messageId: { equals: mail.messageId } }, overrideAccess: true, req })
    if (dup.totalDocs) return null
  }
  // 1) plus-address tag in a recipient → original message
  let original: Message | null = null
  for (const addr of mail.to) {
    const m = addr.match(/\+m(\d+)@/i)
    if (m) {
      original = (await req.payload.findByID({ collection: 'messages', id: Number(m[1]), depth: 0, overrideAccess: true, req }).catch(() => null)) as Message | null
      if (original) break
    }
  }
  // 2) sender address → contact
  let contactId = relId(original?.contact) as number | undefined
  if (!contactId) {
    const c = await req.payload.find({ collection: 'contacts', where: { email: { equals: mail.from.address.toLowerCase() } }, limit: 1, depth: 0, overrideAccess: true, req })
    contactId = c.docs[0]?.id as number | undefined
  }
  let leadId = relId(original?.lead) as number | undefined
  if (!leadId && contactId) {
    const l = await req.payload.find({ collection: 'leads', where: { contact: { equals: contactId }, status: { not_in: ['won', 'lost'] } }, sort: '-updatedAt', limit: 1, depth: 0, overrideAccess: true, req })
    leadId = l.docs[0]?.id as number | undefined
  }
  const lead = leadId ? await byId<Lead>(req, 'leads', leadId) : null
  const contact = contactId ? await byId<Contact>(req, 'contacts', contactId) : null
  const assignedTo = (relId(original?.assignedTo) ?? relId(lead?.assignedTo) ?? relId(contact?.assignedTo)) as number | undefined

  const msg = (await req.payload.create({
    collection: 'messages',
    data: {
      direction: 'in',
      status: 'received',
      from: mail.from.name ? `${mail.from.name} <${mail.from.address}>` : mail.from.address,
      to: mail.to.join(', '),
      subject: mail.subject.slice(0, 500),
      text: mail.text.slice(0, 50_000),
      contact: contactId,
      lead: leadId,
      listing: (relId(original?.listing) ?? relId(lead?.listing)) as number | undefined,
      assignedTo,
      replyTo: original?.id,
      messageId: mail.messageId,
      sentAt: (mail.date ?? new Date()).toISOString(),
    },
    overrideAccess: true,
    req,
  })) as Message
  if (contactId || leadId) {
    await logActivity(req, { type: 'email', summary: `📨 ${mail.subject}`, body: mail.text.slice(0, 5000), contact: contactId, lead: leadId, listing: relId(msg.listing) })
  }
  // tell the responsible agent
  const agent = assignedTo ? await byId<User>(req, 'users', assignedTo) : null
  if (agent?.email && agent.active !== false) {
    const locale = resolveLocale(agent.language)
    const { html, text } = await renderEmail(req.payload, locale, {
      name: agent.firstName,
      paragraphs: [
        locale === 'de' ? `Neue E-Mail von ${msg.from}: „${mail.subject}“` : `New e-mail from ${msg.from}: "${mail.subject}"`,
        mail.text.slice(0, 1500),
      ],
      button: { label: locale === 'de' ? 'Nachricht öffnen' : 'Open message', url: `${process.env.PAYLOAD_PUBLIC_SERVER_URL || ''}/admin/collections/messages/${msg.id}` },
    })
    await queueEmail(req, { to: agent.email, subject: `Re: ${mail.subject}`, html, text, replyTo: mail.from.address })
  }
  return msg
}
