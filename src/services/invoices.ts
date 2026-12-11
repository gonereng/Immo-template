import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { PayloadRequest } from 'payload'
import { resolveLocale, type Locale } from '../i18n/config'
import { formatAmount, formatDate, formatMoney, formatNumber, t } from '../i18n/messages'
import { relId } from '../lib/http'
import type { AgencySetting, Contact, Deal, Invoice, Listing } from '../payload-types'
import { logActivity } from './activity'
import { invoiceTotals } from './commission'
import { queueEmail, renderEmail } from './email'

export class InvoiceError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

const load = <T>(req: PayloadRequest, collection: 'invoices' | 'deals' | 'contacts' | 'listings', id: unknown, locale?: Locale) =>
  req.payload.findByID({ collection, id: relId(id)!, depth: 0, overrideAccess: true, req, ...(locale ? { locale } : {}) }) as Promise<T>

/** Draft commission invoices for the buyer/tenant and/or seller/landlord of a deal. */
export async function createDealInvoices(req: PayloadRequest, dealId: number | string, parties: ('buyer' | 'seller')[] = ['buyer', 'seller']) {
  const deal = await load<Deal>(req, 'deals', dealId)
  const created: Invoice[] = []
  for (const party of parties) {
    const contactId = relId(party === 'buyer' ? deal.buyer : deal.seller)
    const net = party === 'buyer' ? deal.commission?.buyerNet : deal.commission?.sellerNet
    const share = party === 'buyer' ? deal.commission?.buyerShare : deal.commission?.sellerShare
    if (!contactId || !net) continue
    const existing = await req.payload.count({
      collection: 'invoices',
      where: { and: [{ deal: { equals: deal.id } }, { recipient: { equals: contactId } }, { kind: { equals: 'invoice' } }, { status: { not_equals: 'cancelled' } }] },
      overrideAccess: true,
      req,
    })
    if (existing.totalDocs) continue
    const contact = await load<Contact>(req, 'contacts', contactId)
    const locale = resolveLocale(contact.preferredLanguage)
    const listing = await load<Listing>(req, 'listings', deal.listing, locale)
    const object = [listing.title, [listing.address?.street, listing.address?.houseNumber].filter(Boolean).join(' '), [listing.address?.postalCode, listing.address?.city].filter(Boolean).join(' ')]
      .filter((x) => x && String(x).trim())
      .join(', ')
    const description =
      deal.marketingType === 'rent'
        ? t(locale, 'invoice.commissionRent', { object, share: formatNumber(share, locale, 2) })
        : t(locale, 'invoice.commissionSale', { object, price: formatMoney(deal.agreedPrice, locale), share: formatNumber(share, locale, 2) })
    created.push(
      (await req.payload.create({
        collection: 'invoices',
        data: {
          deal: deal.id,
          recipient: contactId as number,
          language: locale,
          status: 'draft',
          intro: t(locale, 'invoice.intro'),
          serviceDate: deal.contractDate ?? undefined,
          items: [{ description, quantity: 1, unitPrice: net, vatRate: deal.commission?.vatRate ?? 19 }],
        },
        overrideAccess: true,
        req,
      })) as Invoice,
    )
  }
  return created
}

/** Issue (assigns the number) and e-mail the invoice with its PDF. */
export async function sendInvoice(req: PayloadRequest, id: number | string, opts: { to?: string } = {}) {
  let inv = await load<Invoice>(req, 'invoices', id)
  if (inv.status === 'cancelled' && inv.kind !== 'cancellation') throw new InvoiceError('Invoice is cancelled', 409)
  if (inv.status === 'draft') inv = (await req.payload.update({ collection: 'invoices', id: inv.id, data: { status: 'issued' }, overrideAccess: true, req })) as Invoice
  const contact = await load<Contact>(req, 'contacts', inv.recipient)
  const to = opts.to || contact.email
  if (!to) throw new InvoiceError('Recipient has no e-mail address', 400)
  const locale = resolveLocale(inv.language)
  const original = inv.cancels ? await load<Invoice>(req, 'invoices', inv.cancels) : null
  const { html, text } = await renderEmail(req.payload, locale, {
    name: [contact.firstName, contact.lastName].filter(Boolean).join(' ') || contact.company || null,
    paragraphs: [
      original
        ? t(locale, 'invoice.mail.cancellation', { number: inv.number ?? '', original: original.number ?? '' })
        : t(locale, 'invoice.mail.body', { number: inv.number ?? '', amount: formatAmount(inv.totals?.gross, locale), date: inv.dueDate ? formatDate(inv.dueDate, locale) : '' }),
    ],
  })
  await queueEmail(req, { to, subject: t(locale, 'invoice.mail.subject', { number: inv.number ?? '' }), html, text, invoiceId: inv.id as number })
  inv = (await req.payload.update({ collection: 'invoices', id: inv.id, data: { sentAt: new Date().toISOString() }, overrideAccess: true, req })) as Invoice
  await logActivity(req, { type: 'email', summary: `Rechnung / invoice ${inv.number} → ${to}`, contact: contact.id })
  return inv
}

/** Cancel an issued invoice: creates a cancellation invoice with negative amounts (GoBD-friendly). */
export async function cancelInvoice(req: PayloadRequest, id: number | string) {
  const inv = await load<Invoice>(req, 'invoices', id)
  if (inv.kind === 'cancellation') throw new InvoiceError('A cancellation invoice cannot be cancelled', 409)
  if (inv.status === 'cancelled') throw new InvoiceError('Already cancelled', 409)
  if (inv.status === 'draft') {
    // drafts have no number yet — just mark them
    return { original: await req.payload.update({ collection: 'invoices', id: inv.id, data: { status: 'cancelled' }, overrideAccess: true, req }), cancellation: null }
  }
  const cancellation = (await req.payload.create({
    collection: 'invoices',
    data: {
      kind: 'cancellation',
      cancels: inv.id,
      deal: relId(inv.deal) as number,
      recipient: relId(inv.recipient) as number,
      recipientAddress: inv.recipientAddress,
      language: inv.language,
      serviceDate: inv.serviceDate,
      status: 'issued',
      items: (inv.items ?? []).map((i) => ({ description: i.description, quantity: -(i.quantity ?? 1), unitPrice: i.unitPrice, vatRate: i.vatRate })),
    },
    overrideAccess: true,
    req,
  })) as Invoice
  const original = await req.payload.update({ collection: 'invoices', id: inv.id, data: { status: 'cancelled', cancelledBy: cancellation.id }, overrideAccess: true, req })
  return { original, cancellation }
}

/** Daily: mark overdue invoices and give the agent a follow-up task (once). */
export async function runInvoiceOverdue(req: PayloadRequest) {
  const now = new Date().toISOString()
  const r = await req.payload.find({
    collection: 'invoices',
    where: { and: [{ status: { in: ['issued', 'partiallyPaid', 'overdue'] } }, { dueDate: { less_than: now } }, { kind: { equals: 'invoice' } }] },
    depth: 0,
    limit: 500,
    overrideAccess: true,
    req,
  })
  let tasks = 0
  for (const inv of r.docs as Invoice[]) {
    const data: Partial<Invoice> = { status: 'overdue' }
    if (!inv.reminderTaskAt) {
      await req.payload.create({
        collection: 'tasks',
        data: {
          title: `Zahlung anmahnen / payment reminder: ${inv.number} (${formatAmount((inv.totals?.gross ?? 0) - (inv.paid ?? 0), 'de')})`,
          contact: relId(inv.recipient) as number,
          assignedTo: relId(inv.agent) as number,
          dueDate: now,
          priority: 'high',
        },
        overrideAccess: true,
        req,
      })
      data.reminderTaskAt = now
      tasks++
    }
    await req.payload.update({ collection: 'invoices', id: inv.id, data, overrideAccess: true, req })
  }
  return { overdue: r.docs.length, tasks }
}

// ---------------- PDF ----------------

const A4: [number, number] = [595.28, 841.89]
const M = 56
const GREY = rgb(0.42, 0.42, 0.46)
const TEXT = rgb(0.1, 0.1, 0.12)
const LINE = rgb(0.85, 0.85, 0.87)

export async function generateInvoicePdf(req: PayloadRequest, id: number | string): Promise<Uint8Array> {
  const inv = await load<Invoice>(req, 'invoices', id)
  const locale = resolveLocale(inv.language)
  const settings = (await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, locale, req })) as AgencySetting
  const original = inv.cancels ? await load<Invoice>(req, 'invoices', inv.cancels) : null
  const doc = await PDFDocument.create()
  doc.setTitle(`${inv.number ?? 'Entwurf'}`)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const safe = (s: unknown) =>
    [...String(s ?? '')]
      .map((ch) => {
        try {
          font.encodeText(ch)
          return ch
        } catch {
          return ch === ' ' || ch === ' ' ? ' ' : '?'
        }
      })
      .join('')
  let page: PDFPage = doc.addPage(A4)
  let y = A4[1] - M
  const text = (s: unknown, x: number, yy: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb>; right?: boolean } = {}) => {
    const size = o.size ?? 10
    const f = o.f ?? font
    const str = safe(s)
    const w = f.widthOfTextAtSize(str, size)
    page.drawText(str, { x: o.right ? x - w : x, y: yy, size, font: f, color: o.color ?? TEXT })
  }
  const wrap = (s: string, width: number, size = 10, f: PDFFont = font) => {
    const lines: string[] = []
    for (const para of safe(s).split('\n')) {
      let line = ''
      for (const word of para.split(/\s+/)) {
        const test = line ? `${line} ${word}` : word
        if (f.widthOfTextAtSize(test, size) > width && line) {
          lines.push(line)
          line = word
        } else line = test
      }
      lines.push(line)
    }
    return lines
  }
  const footer = () => {
    const cols = [
      [settings.legalName || settings.name, settings.street, `${settings.postalCode ?? ''} ${settings.city ?? ''}`],
      [settings.phone, settings.email, settings.website],
      [settings.taxNumber ? `${t(locale, 'invoice.taxNumber')}: ${settings.taxNumber}` : null, settings.vatId ? `${t(locale, 'invoice.vatId')}: ${settings.vatId}` : null, settings.tradeRegister],
      [settings.bankName, settings.iban ? `IBAN ${settings.iban}` : null, settings.bic ? `BIC ${settings.bic}` : null],
    ]
    const w = (A4[0] - 2 * M) / cols.length
    page.drawLine({ start: { x: M, y: 64 }, end: { x: A4[0] - M, y: 64 }, thickness: 0.5, color: LINE })
    cols.forEach((c, i) => c.filter(Boolean).forEach((l, j) => text(l, M + i * w, 52 - j * 9, { size: 7, color: GREY })))
  }
  const ensure = (h: number) => {
    if (y - h < 90) {
      footer()
      page = doc.addPage(A4)
      y = A4[1] - M
    }
  }

  // letterhead
  text(settings.name, A4[0] - M, y, { size: 16, f: bold, right: true })
  text([settings.street, `${settings.postalCode ?? ''} ${settings.city ?? ''}`.trim()].filter(Boolean).join(' · '), A4[0] - M, y - 16, { size: 8, color: GREY, right: true })
  // sender line + address window (DIN 5008)
  y = A4[1] - 140
  text([settings.legalName || settings.name, settings.street, `${settings.postalCode ?? ''} ${settings.city ?? ''}`.trim()].filter(Boolean).join(' · '), M, y + 14, { size: 7, color: GREY })
  for (const l of (inv.recipientAddress ?? '').split('\n')) {
    text(l, M, y)
    y -= 13
  }
  // meta box
  const meta: [string, string][] = [
    [t(locale, 'invoice.number'), inv.number ?? (locale === 'de' ? 'ENTWURF' : 'DRAFT')],
    [t(locale, 'invoice.date'), inv.issueDate ? formatDate(inv.issueDate, locale) : '–'],
    [t(locale, 'invoice.serviceDate'), inv.serviceDate ? formatDate(inv.serviceDate, locale) : '–'],
    ...(inv.kind !== 'cancellation' && inv.dueDate ? [[t(locale, 'invoice.dueDate'), formatDate(inv.dueDate, locale)] as [string, string]] : []),
    [t(locale, 'invoice.customer'), String(relId(inv.recipient) ?? '')],
  ]
  let my = A4[1] - 140
  for (const [k, v] of meta) {
    text(k, A4[0] - M - 190, my, { size: 9, color: GREY })
    text(v, A4[0] - M, my, { size: 9, right: true })
    my -= 13
  }
  y = Math.min(y, my) - 40
  text(t(locale, inv.kind === 'cancellation' ? 'invoice.cancellation' : 'invoice.title') + (inv.number ? ` ${inv.number}` : ''), M, y, { size: 15, f: bold })
  y -= 26
  const recipient = await load<Contact>(req, 'contacts', inv.recipient).catch(() => null)
  const personal = [recipient?.title, recipient?.firstName, recipient?.lastName].filter(Boolean).join(' ')
  const intro = [
    t(locale, 'mail.greeting', { name: personal || recipient?.company || '' }).replace(/\s+,$/, ','),
    ...(original ? [t(locale, 'invoice.cancelsNote', { number: original.number ?? '', date: original.issueDate ? formatDate(original.issueDate, locale) : '' })] : []),
    ...(inv.intro ? [inv.intro] : []),
  ]
  for (const p of intro) {
    for (const l of wrap(p, A4[0] - 2 * M)) {
      text(l, M, y)
      y -= 14
    }
    y -= 6
  }

  // items table
  const cx = { pos: M, desc: M + 30, qty: A4[0] - M - 170, unit: A4[0] - M - 80, amount: A4[0] - M }
  y -= 4
  text(t(locale, 'invoice.pos'), cx.pos, y, { size: 9, f: bold })
  text(t(locale, 'invoice.description'), cx.desc, y, { size: 9, f: bold })
  text(t(locale, 'invoice.qty'), cx.qty, y, { size: 9, f: bold, right: true })
  text(t(locale, 'invoice.unitPrice'), cx.unit, y, { size: 9, f: bold, right: true })
  text(t(locale, 'invoice.amount'), cx.amount, y, { size: 9, f: bold, right: true })
  y -= 6
  page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 0.5, color: LINE })
  y -= 14
  ;(inv.items ?? []).forEach((it, i) => {
    const lines = wrap(it.description ?? '', cx.qty - cx.desc - 50, 9)
    ensure(lines.length * 12 + 10)
    text(String(i + 1), cx.pos, y, { size: 9 })
    text(formatNumber(it.quantity ?? 1, locale, 2).replace(/[,.]00$/, ''), cx.qty, y, { size: 9, right: true })
    text(formatAmount(it.unitPrice, locale), cx.unit, y, { size: 9, right: true })
    text(formatAmount((it.quantity ?? 1) * (it.unitPrice ?? 0), locale), cx.amount, y, { size: 9, right: true })
    for (const l of lines) {
      text(l, cx.desc, y, { size: 9 })
      y -= 12
    }
    y -= 6
  })
  page.drawLine({ start: { x: M, y: y + 4 }, end: { x: A4[0] - M, y: y + 4 }, thickness: 0.5, color: LINE })
  y -= 12
  // totals
  const totals = invoiceTotals(inv.items ?? [])
  ensure(20 + totals.byRate.length * 14 + 40)
  const row = (k: string, v: string, b = false) => {
    text(k, cx.unit - 60, y, { size: 10, f: b ? bold : font, right: true })
    text(v, cx.amount, y, { size: 10, f: b ? bold : font, right: true })
    y -= 15
  }
  row(t(locale, 'invoice.net'), formatAmount(totals.net, locale))
  for (const r of totals.byRate) row(t(locale, 'invoice.vat', { rate: formatNumber(r.rate, locale) }), formatAmount(r.vat, locale))
  row(t(locale, 'invoice.gross'), formatAmount(totals.gross, locale), true)
  y -= 18

  // payment info
  if (inv.kind !== 'cancellation' && totals.gross > 0) {
    const pay = [
      t(locale, 'invoice.payment', { date: inv.dueDate ? formatDate(inv.dueDate, locale) : '–', number: inv.number ?? '' }),
      [settings.legalName || settings.name, settings.bankName, settings.iban ? `IBAN ${settings.iban}` : null, settings.bic ? `BIC ${settings.bic}` : null].filter(Boolean).join(' · '),
    ]
    for (const p of pay) {
      for (const l of wrap(p, A4[0] - 2 * M, 9)) {
        ensure(14)
        text(l, M, y, { size: 9 })
        y -= 13
      }
    }
    y -= 8
  }
  if (settings.invoiceFooter) {
    for (const l of wrap(settings.invoiceFooter, A4[0] - 2 * M, 8)) {
      ensure(12)
      text(l, M, y, { size: 8, color: GREY })
      y -= 11
    }
  }
  footer()
  return doc.save()
}
