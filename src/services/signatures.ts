import crypto from 'crypto'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { PayloadRequest } from 'payload'
import { DEFAULT_LOCALE, resolveLocale, type Locale } from '../i18n/config'
import { formatDate, formatDateTime, formatMoney, t } from '../i18n/messages'
import { relId } from '../lib/http'
import type { AgencySetting, Contact, Listing, SignatureRequest, User } from '../payload-types'
import { logActivity } from './activity'
import { queueEmail, renderEmail } from './email'
import { earlyStartText, templateBody, templateTitle, withdrawalText, type SignatureKind, type TemplateContext } from './signatureTemplates'

export class SignatureError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const VALID_DAYS = 14
const OPEN = ['sent', 'viewed']
const server = () => process.env.PAYLOAD_PUBLIC_SERVER_URL || ''
export const signUrl = (sr: Pick<SignatureRequest, 'token' | 'language'>) => `${server()}/api/public/sign/${sr.token}?locale=${sr.language}`

const fullName = (c: Pick<Contact, 'firstName' | 'lastName' | 'company'>) => [c.firstName, c.lastName].filter(Boolean).join(' ') || c.company || ''
const oneLine = (a?: { street?: string | null; postalCode?: string | null; city?: string | null } | null) =>
  a ? [a.street, [a.postalCode, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''

async function templateContext(req: PayloadRequest, contact: Contact, listing: Listing | null, locale: Locale): Promise<TemplateContext> {
  const s = (await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, locale, req })) as AgencySetting
  const price = listing ? (listing.marketingType === 'rent' ? listing.prices?.coldRent : listing.prices?.purchasePrice) : null
  const mandateLabel: Record<string, Record<Locale, string>> = {
    simple: { de: 'einfacher Maklerauftrag', en: 'simple mandate' },
    exclusive: { de: 'Alleinauftrag', en: 'exclusive mandate' },
    qualifiedExclusive: { de: 'qualifizierter Alleinauftrag', en: 'qualified exclusive mandate' },
  }
  const mandate = listing?.mandate
  return {
    agency: { name: s?.legalName || s?.name || '', address: oneLine(s), phone: s?.phone, email: s?.email },
    signer: { name: fullName(contact), address: oneLine(contact.address) },
    listing: listing
      ? {
          title: listing.title,
          reference: listing.referenceNumber,
          address: [listing.address?.street && listing.address?.showFullAddress !== false ? listing.address.street : null, [listing.address?.postalCode, listing.address?.city].filter(Boolean).join(' ')]
            .filter(Boolean)
            .join(', '),
          marketingType: listing.marketingType === 'rent' ? 'rent' : 'sale',
          price: price ? formatMoney(price, locale) : null,
          buyerCommission: listing.prices?.buyerCommission ?? null,
          sellerCommission: mandate?.sellerCommission ?? null,
          mandateType: mandate?.type ? (mandateLabel[mandate.type]?.[locale] ?? mandate.type) : null,
          mandateStart: mandate?.start ? formatDate(mandate.start, locale) : null,
          mandateEnd: mandate?.end ? formatDate(mandate.end, locale) : null,
        }
      : null,
    date: formatDate(new Date().toISOString(), locale),
  }
}

/** New draft from a template, filled with the contact, listing and agency data. */
export async function createSignatureRequest(
  req: PayloadRequest,
  input: { kind: SignatureKind; contact: number | string; listing?: number | string | null; lead?: number | string | null; locale?: string | null },
): Promise<SignatureRequest> {
  const contact = (await req.payload.findByID({ collection: 'contacts', id: input.contact, depth: 0, overrideAccess: true, req })) as Contact
  if (!contact.email) throw new SignatureError(400, 'Contact has no e-mail address')
  const locale = resolveLocale(input.locale || contact.preferredLanguage)
  const listing = input.listing
    ? ((await req.payload.findByID({ collection: 'listings', id: input.listing, depth: 0, locale, overrideAccess: true, req })) as Listing)
    : null
  const ctx = await templateContext(req, contact, listing, locale)
  const consumer = !contact.company
  return (await req.payload.create({
    collection: 'signature-requests',
    data: {
      title: templateTitle(input.kind, locale, ctx),
      kind: input.kind,
      language: locale,
      contact: contact.id,
      listing: listing?.id,
      lead: input.lead ? Number(input.lead) : undefined,
      signerName: ctx.signer.name,
      signerEmail: contact.email,
      body: templateBody(input.kind, locale, ctx),
      consumer,
      withdrawalNotice: consumer ? withdrawalText(locale, ctx) : null,
      agent: req.user?.collection === 'users' ? (req.user.id as number) : relId(listing?.agent) as number | undefined,
      status: 'draft',
    },
    locale: DEFAULT_LOCALE,
    overrideAccess: true,
    req,
  })) as SignatureRequest
}

/** Exactly what the signer sees and signs; its SHA-256 goes into the audit trail. */
export const signedText = (sr: Pick<SignatureRequest, 'title' | 'body' | 'consumer' | 'withdrawalNotice'>) =>
  [sr.title, sr.body, sr.consumer && sr.withdrawalNotice ? sr.withdrawalNotice : ''].join('\n\n').trim()
export const textHash = (sr: Parameters<typeof signedText>[0]) => crypto.createHash('sha256').update(signedText(sr), 'utf8').digest('hex')

const auditEntry = (event: string, ip?: string | null, userAgent?: string | null, note?: string) => ({
  event,
  at: new Date().toISOString(),
  ip: ip ?? null,
  userAgent: userAgent?.slice(0, 250) ?? null,
  note: note ?? null,
})

async function update(req: PayloadRequest, id: number | string, data: Record<string, unknown>) {
  return (await req.payload.update({ collection: 'signature-requests', id, data, locale: DEFAULT_LOCALE, overrideAccess: true, req })) as SignatureRequest
}

/** Send (or send again) the signing link. */
export async function sendSignatureRequest(req: PayloadRequest, id: number | string): Promise<SignatureRequest> {
  const sr = (await req.payload.findByID({ collection: 'signature-requests', id, depth: 0, overrideAccess: true, req })) as SignatureRequest
  if (!['draft', ...OPEN].includes(sr.status)) throw new SignatureError(409, `Request is ${sr.status}`)
  const locale = resolveLocale(sr.language)
  const expiresAt = sr.expiresAt && new Date(sr.expiresAt) > new Date() ? sr.expiresAt : new Date(Date.now() + VALID_DAYS * 86_400_000).toISOString()
  const updated = await update(req, sr.id, {
    status: sr.status === 'draft' ? 'sent' : sr.status,
    sentAt: new Date().toISOString(),
    expiresAt,
    audit: [...(sr.audit ?? []), auditEntry(sr.status === 'draft' ? 'sent' : 'resent', null, null, `${sr.signerEmail} · ${textHash(sr).slice(0, 16)}`)],
  })
  const { html, text } = await renderEmail(req.payload, locale, {
    name: sr.signerName,
    paragraphs: [t(locale, 'signature.mail.body', { title: sr.title }), t(locale, 'signature.mail.until', { date: formatDate(expiresAt, locale) })],
    button: { label: t(locale, 'signature.mail.button'), url: signUrl(updated) },
  })
  await queueEmail(req, { to: sr.signerEmail, subject: t(locale, 'signature.mail.subject', { title: sr.title }), html, text })
  await logActivity(req, { type: 'email', summary: `Zur Unterschrift gesendet / sent for signature: ${sr.title}`, contact: relId(sr.contact), lead: relId(sr.lead), listing: relId(sr.listing) })
  return updated
}

export async function cancelSignatureRequest(req: PayloadRequest, id: number | string) {
  const sr = (await req.payload.findByID({ collection: 'signature-requests', id, depth: 0, overrideAccess: true, req })) as SignatureRequest
  if (!['draft', ...OPEN].includes(sr.status)) throw new SignatureError(409, `Request is ${sr.status}`)
  return update(req, sr.id, { status: 'cancelled', audit: [...(sr.audit ?? []), auditEntry('cancelled', null, null, (req.user as User | null)?.email ?? undefined)] })
}

/** Open request for the public signing page (expired ones are marked as such). */
export async function findOpenByToken(req: PayloadRequest, token: string): Promise<SignatureRequest> {
  if (!token || token.length < 20) throw new SignatureError(404, 'Not found')
  const sr = (await req.payload.find({ collection: 'signature-requests', where: { token: { equals: token } }, limit: 1, depth: 0, overrideAccess: true, req })).docs[0] as
    | SignatureRequest
    | undefined
  if (!sr || sr.status === 'draft' || sr.status === 'cancelled') throw new SignatureError(404, 'Not found')
  if (OPEN.includes(sr.status) && sr.expiresAt && new Date(sr.expiresAt) < new Date()) {
    await update(req, sr.id, { status: 'expired', audit: [...(sr.audit ?? []), auditEntry('expired')] })
    throw new SignatureError(410, 'expired')
  }
  if (sr.status === 'expired') throw new SignatureError(410, 'expired')
  return sr
}

export async function markViewed(req: PayloadRequest, sr: SignatureRequest, ip: string, ua: string) {
  if (sr.status !== 'sent') return sr
  return update(req, sr.id, { status: 'viewed', audit: [...(sr.audit ?? []), auditEntry('viewed', ip, ua)] })
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47])
export function parseSignatureImage(dataUrl: string): Buffer {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim())
  if (!m) throw new SignatureError(400, 'Signature image must be a PNG data URL')
  const buf = Buffer.from(m[1], 'base64')
  if (buf.length < 100 || buf.length > 400_000 || !buf.subarray(0, 4).equals(PNG_MAGIC)) throw new SignatureError(400, 'Invalid signature image')
  return buf
}

export async function signRequest(
  req: PayloadRequest,
  token: string,
  input: { typedName: string; signaturePng: Buffer; earlyStart?: boolean; ip: string; userAgent: string; hash?: string },
): Promise<SignatureRequest> {
  const sr = await findOpenByToken(req, token)
  if (!OPEN.includes(sr.status)) throw new SignatureError(409, `Request is ${sr.status}`)
  const name = input.typedName.trim().replace(/\s+/g, ' ')
  if (name.length < 3) throw new SignatureError(400, 'Please type your full name')
  const hash = textHash(sr)
  // the page sends the hash of the text it showed: the text must not have changed since
  if (input.hash && input.hash !== hash) throw new SignatureError(409, 'The document has changed, please reload')
  const locale = resolveLocale(sr.language)
  const signedAt = new Date().toISOString()
  const audit = [...(sr.audit ?? []), auditEntry('signed', input.ip, input.userAgent, `${name} · sha256 ${hash}`)]
  const signature = { typedName: name, earlyStart: Boolean(input.earlyStart && sr.consumer), ip: input.ip, userAgent: input.userAgent.slice(0, 250), documentHash: hash }
  const pdf = await generateSignaturePdf(req, { ...sr, status: 'signed', signedAt, signature, audit }, input.signaturePng)
  const safeTitle = sr.title.replace(/[^\w\- äöüÄÖÜß]+/g, '').trim().slice(0, 60) || 'vertrag'
  const doc = await req.payload.create({
    collection: 'documents',
    data: {
      title: `${sr.title} – ${t(locale, 'signature.signedSuffix')} ${formatDate(signedAt, locale)}`,
      type: 'contract',
      contact: relId(sr.contact) as number,
      listing: relId(sr.listing) as number | undefined,
      notes: `E-Signatur #${sr.id}, SHA-256 ${hash}`,
    },
    file: { name: `signed-${sr.id}-${safeTitle.replace(/\s+/g, '-')}.pdf`, mimetype: 'application/pdf', data: Buffer.from(pdf), size: pdf.length },
    overrideAccess: true,
    req,
  })
  const done = await update(req, sr.id, { status: 'signed', signedAt, signature, audit, signedDocument: doc.id })

  // copy for the signer (text form requires that they receive it) and a note to the agent
  const { html, text } = await renderEmail(req.payload, locale, {
    name: sr.signerName,
    paragraphs: [t(locale, 'signature.mail.signedBody', { title: sr.title })],
  })
  await queueEmail(req, { to: sr.signerEmail, subject: t(locale, 'signature.mail.signedSubject', { title: sr.title }), html, text, documentId: doc.id as number })
  const agentId = relId(sr.agent)
  const agent = agentId ? ((await req.payload.findByID({ collection: 'users', id: agentId, depth: 0, overrideAccess: true, req }).catch(() => null)) as User | null) : null
  if (agent?.email) {
    const al = resolveLocale(agent.language)
    const m = await renderEmail(req.payload, al, {
      name: agent.firstName,
      paragraphs: [t(al, 'signature.mail.agentSigned', { name, title: sr.title })],
      button: { label: t(al, 'mail.openInAdmin'), url: `${server()}/admin/collections/signature-requests/${sr.id}` },
    })
    await queueEmail(req, { to: agent.email, subject: `✍️ ${sr.title}`, html: m.html, text: m.text })
  }
  await logActivity(req, { type: 'system', summary: `Unterschrieben / signed: ${sr.title}`, body: `SHA-256 ${hash}`, contact: relId(sr.contact), lead: relId(sr.lead), listing: relId(sr.listing) })
  return done
}

export async function declineRequest(req: PayloadRequest, token: string, input: { reason?: string; ip: string; userAgent: string }) {
  const sr = await findOpenByToken(req, token)
  if (!OPEN.includes(sr.status)) throw new SignatureError(409, `Request is ${sr.status}`)
  const done = await update(req, sr.id, {
    status: 'declined',
    signature: { declineReason: input.reason?.slice(0, 1000) ?? null, ip: input.ip, userAgent: input.userAgent.slice(0, 250) },
    audit: [...(sr.audit ?? []), auditEntry('declined', input.ip, input.userAgent)],
  })
  await logActivity(req, { type: 'system', summary: `Unterschrift abgelehnt / declined: ${sr.title}`, body: input.reason, contact: relId(sr.contact), lead: relId(sr.lead) })
  return done
}

/** Daily: open requests past their date become "expired". */
export async function runSignatureExpiry(req: PayloadRequest) {
  const due = await req.payload.find({
    collection: 'signature-requests',
    where: { and: [{ status: { in: OPEN } }, { expiresAt: { less_than: new Date().toISOString() } }] },
    limit: 200,
    depth: 0,
    overrideAccess: true,
    req,
  })
  for (const sr of due.docs as SignatureRequest[]) await update(req, sr.id, { status: 'expired', audit: [...(sr.audit ?? []), auditEntry('expired')] })
  return { expired: due.docs.length }
}

// ---------- PDF ----------

const A4: [number, number] = [595.28, 841.89]
const M = 56
const GREY = rgb(0.42, 0.42, 0.46)
const TEXT = rgb(0.1, 0.1, 0.12)

class TextPdf {
  page!: PDFPage
  y = 0
  constructor(
    public doc: PDFDocument,
    public font: PDFFont,
    public bold: PDFFont,
    public footer: string,
  ) {
    this.newPage()
  }
  newPage() {
    this.page = this.doc.addPage(A4)
    this.y = A4[1] - M
    this.page.drawText(this.safe(this.footer), { x: M, y: 28, size: 7, font: this.font, color: GREY })
  }
  safe(s: string) {
    return [...s]
      .map((ch) => {
        try {
          this.font.encodeText(ch)
          return ch
        } catch {
          return '?'
        }
      })
      .join('')
  }
  ensure(h: number) {
    if (this.y - h < M) this.newPage()
  }
  para(text: string, size = 10, f = this.font, color = TEXT, gap = 4) {
    for (const raw of text.split('\n')) {
      if (!raw.trim()) {
        this.y -= size * 0.8
        continue
      }
      const heading = /^(§ ?\d+|\d+\. |[A-ZÄÖÜ -]{6,}$)/.test(raw.trim())
      const font = heading ? this.bold : f
      let line = ''
      const words = this.safe(raw).split(/ +/)
      for (const w of words) {
        const next = line ? `${line} ${w}` : w
        if (font.widthOfTextAtSize(next, size) > A4[0] - 2 * M && line) {
          this.ensure(size + gap)
          this.page.drawText(line, { x: M, y: this.y, size, font, color })
          this.y -= size + gap
          line = w
        } else line = next
      }
      this.ensure(size + gap)
      this.page.drawText(line, { x: M, y: this.y, size, font, color })
      this.y -= size + gap
    }
  }
}

/** Contract PDF: text, withdrawal notice, and (once signed) the signature page with audit trail. */
export async function generateSignaturePdf(req: PayloadRequest, sr: SignatureRequest, signaturePng?: Buffer): Promise<Uint8Array> {
  const locale = resolveLocale(sr.language)
  const doc = await PDFDocument.create()
  doc.setTitle(sr.title)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const hash = textHash(sr)
  const w = new TextPdf(doc, font, bold, `${sr.title} · SHA-256 ${hash}`)
  if (sr.status !== 'signed') w.para(t(locale, 'signature.pdf.draft'), 9, bold, rgb(0.8, 0.1, 0.1))
  w.para(sr.title, 16, bold)
  w.y -= 8
  w.para(sr.body, 10)
  if (sr.consumer && sr.withdrawalNotice) {
    w.newPage()
    w.para(sr.withdrawalNotice, 9)
  }

  w.newPage()
  w.para(t(locale, 'signature.pdf.signatureHeading'), 14, bold)
  w.y -= 6
  if (sr.status === 'signed' && sr.signature) {
    if (signaturePng) {
      const img = await doc.embedPng(signaturePng)
      const width = Math.min(260, img.width)
      const height = (img.height / img.width) * width
      w.ensure(height + 10)
      w.page.drawImage(img, { x: M, y: w.y - height, width, height })
      w.y -= height + 4
    }
    w.page.drawLine({ start: { x: M, y: w.y }, end: { x: M + 260, y: w.y }, thickness: 0.6, color: GREY })
    w.y -= 14
    w.para(`${sr.signature.typedName ?? ''} · ${formatDateTime(sr.signedAt!, locale)}`, 10, bold)
    if (sr.consumer) {
      w.y -= 6
      w.para(`${sr.signature.earlyStart ? '[x]' : '[ ]'} ${earlyStartText(locale)}`, 9)
    }
    w.y -= 10
    w.para(t(locale, 'signature.pdf.method'), 9, font, GREY)
  } else {
    w.para(t(locale, 'signature.pdf.notSigned'), 10, font, GREY)
  }
  w.y -= 12
  w.para(t(locale, 'signature.pdf.audit'), 11, bold)
  w.para(`${t(locale, 'signature.pdf.signer')}: ${sr.signerName} <${sr.signerEmail}>`, 8)
  w.para(`SHA-256: ${hash}`, 8)
  for (const a of sr.audit ?? []) {
    w.para(`${formatDateTime(a.at, locale)} · ${a.event}${a.ip ? ` · IP ${a.ip}` : ''}${a.note ? ` · ${a.note}` : ''}${a.userAgent ? `\n    ${a.userAgent}` : ''}`, 8)
  }
  return doc.save()
}
