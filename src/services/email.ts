import type { Payload, PayloadRequest } from 'payload'
import type { Locale } from '../i18n/config'
import { t } from '../i18n/messages'

export type QueuedEmail = {
  to: string
  /** id of the `messages` record to update with the delivery status */
  messageRecordId?: number
  /** attach the Exposé PDF of this listing (generated when the e-mail is sent) */
  exposeListingId?: number
  exposeLocale?: string
  /** attach the PDF of this invoice (generated when the e-mail is sent) */
  invoiceId?: number
  /** attach this stored document (private file, read when the e-mail is sent) */
  documentId?: number
  /** newsletter this e-mail belongs to (for the sent counter) */
  newsletterId?: number
  from?: string
  headers?: Record<string, string>
  subject: string
  html: string
  text: string
  replyTo?: string
  attachments?: { filename: string; content: string; contentType: string }[]
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const cell = 'padding:6px 8px;border-bottom:1px solid #e4e4e7;text-align:left;vertical-align:top'
function renderTable(tb: { title?: string; header?: string[]; rows: string[][] }): string {
  const head = tb.header ? `<tr>${tb.header.map((h) => `<th style="${cell};font-size:13px;color:#52525b">${escapeHtml(h)}</th>`).join('')}</tr>` : ''
  const body = tb.rows.map((r) => `<tr>${r.map((c, i) => `<td style="${cell}${i > 0 ? ';white-space:nowrap' : ''}">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')
  return `${tb.title ? `<h3 style="font-size:15px;margin:24px 0 8px">${escapeHtml(tb.title)}</h3>` : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px">${head}${body}</table>`
}

export type EmailCard = { title: string; subtitle?: string | null; text?: string | null; url: string; imageUrl?: string | null; cta?: string }

function renderCard(c: EmailCard): string {
  const img = c.imageUrl
    ? `<a href="${escapeHtml(c.url)}"><img src="${escapeHtml(c.imageUrl)}" width="536" alt="${escapeHtml(c.title)}" style="display:block;width:100%;max-width:536px;height:auto;border-radius:6px 6px 0 0;border:0"></a>`
    : ''
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border:1px solid #e4e4e7;border-radius:6px"><tr><td>${img}</td></tr>
<tr><td style="padding:14px 16px"><a href="${escapeHtml(c.url)}" style="font-size:17px;font-weight:bold;color:#18181b;text-decoration:none">${escapeHtml(c.title)}</a>
${c.subtitle ? `<div style="font-size:14px;color:#52525b;margin-top:4px">${escapeHtml(c.subtitle)}</div>` : ''}
${c.text ? `<div style="font-size:14px;margin-top:8px">${escapeHtml(c.text)}</div>` : ''}
<div style="margin-top:10px"><a href="${escapeHtml(c.url)}" style="color:#1d4ed8;font-size:14px">${escapeHtml(c.cta ?? '→')}</a></div></td></tr></table>`
}

/** Render a simple, mail-client-safe HTML e-mail in the given language. */
export async function renderEmail(
  payload: Payload,
  locale: Locale,
  opts: {
    name?: string | null
    paragraphs: string[]
    /** simple tables after the paragraphs (first row is the header when `header` is set) */
    tables?: { title?: string; header?: string[]; rows: string[][] }[]
    /** listing cards (image, title, facts, link) after the paragraphs */
    cards?: EmailCard[]
    /** paragraphs after the tables */
    closing?: string[]
    button?: { label: string; url: string }
    footerNote?: string
    /** the paragraphs are the whole letter: no automatic greeting / regards */
    raw?: boolean
  },
): Promise<{ html: string; text: string }> {
  const settings = await payload.findGlobal({ slug: 'agency-settings', locale, depth: 0 })
  const agency = settings?.name ?? ''
  const greeting = opts.name ? t(locale, 'mail.greeting', { name: opts.name }) : t(locale, 'mail.greetingAnon')
  const footer = settings?.emailSignature || [agency, settings?.street, `${settings?.postalCode ?? ''} ${settings?.city ?? ''}`, settings?.phone, settings?.email].filter((x) => x && String(x).trim()).join('\n')

  const text = [
    ...(opts.raw ? [] : [greeting, '']),
    ...opts.paragraphs.flatMap((p) => [p, '']),
    ...(opts.cards ?? []).flatMap((c) => [c.title, ...(c.subtitle ? [c.subtitle] : []), ...(c.text ? [c.text] : []), c.url, '']),
    ...(opts.tables ?? []).flatMap((tb) => [
      ...(tb.title ? [tb.title.toUpperCase()] : []),
      ...(tb.header ? [tb.header.join(' | ')] : []),
      ...tb.rows.map((r) => r.join(' | ')),
      '',
    ]),
    ...(opts.closing ?? []).flatMap((p) => [p, '']),
    opts.button ? `${opts.button.label}: ${opts.button.url}\n` : '',
    ...(opts.raw ? [] : [t(locale, 'mail.regards'), agency, '']),
    '--',
    footer,
    opts.footerNote ? `\n${opts.footerNote}` : '',
  ].join('\n')

  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px">
<tr><td style="padding:24px 32px;border-bottom:1px solid #e4e4e7;font-size:20px;font-weight:bold">${escapeHtml(agency)}</td></tr>
<tr><td style="padding:24px 32px;font-size:15px;line-height:1.6">
${opts.raw ? '' : `<p>${escapeHtml(greeting)}</p>`}
${opts.paragraphs.map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
${(opts.cards ?? []).map(renderCard).join('\n')}
${(opts.tables ?? []).map(renderTable).join('\n')}
${(opts.closing ?? []).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
${opts.button ? `<p style="margin:28px 0"><a href="${escapeHtml(opts.button.url)}" style="background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(opts.button.label)}</a></p>` : ''}
${opts.raw ? '' : `<p>${escapeHtml(t(locale, 'mail.regards'))}<br>${escapeHtml(agency)}</p>`}
</td></tr>
<tr><td style="padding:16px 32px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a;white-space:pre-line">${escapeHtml(footer)}${opts.footerNote ? `<br><br>${escapeHtml(opts.footerNote)}` : ''}</td></tr>
</table></td></tr></table></body></html>`

  return { html, text }
}

/** Put an e-mail on the job queue (retries on SMTP failure, doesn't slow down saving). */
export async function queueEmail(req: PayloadRequest, email: QueuedEmail) {
  if (!email.to) return
  await req.payload.jobs.queue({ task: 'sendEmail', input: email as any, queue: 'default', req })
}
