import type { Payload, PayloadRequest } from 'payload'
import type { Locale } from '../i18n/config'
import { t } from '../i18n/messages'

export type QueuedEmail = {
  to: string
  subject: string
  html: string
  text: string
  replyTo?: string
  attachments?: { filename: string; content: string; contentType: string }[]
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Render a simple, mail-client-safe HTML e-mail in the given language. */
export async function renderEmail(
  payload: Payload,
  locale: Locale,
  opts: { name?: string | null; paragraphs: string[]; button?: { label: string; url: string }; footerNote?: string },
): Promise<{ html: string; text: string }> {
  const settings = await payload.findGlobal({ slug: 'agency-settings', locale, depth: 0 })
  const agency = settings?.name ?? ''
  const greeting = opts.name ? t(locale, 'mail.greeting', { name: opts.name }) : t(locale, 'mail.greetingAnon')
  const footer = settings?.emailSignature || [agency, settings?.street, `${settings?.postalCode ?? ''} ${settings?.city ?? ''}`, settings?.phone, settings?.email].filter((x) => x && String(x).trim()).join('\n')

  const text = [
    greeting,
    '',
    ...opts.paragraphs.flatMap((p) => [p, '']),
    opts.button ? `${opts.button.label}: ${opts.button.url}\n` : '',
    t(locale, 'mail.regards'),
    agency,
    '',
    '--',
    footer,
    opts.footerNote ? `\n${opts.footerNote}` : '',
  ].join('\n')

  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px">
<tr><td style="padding:24px 32px;border-bottom:1px solid #e4e4e7;font-size:20px;font-weight:bold">${escapeHtml(agency)}</td></tr>
<tr><td style="padding:24px 32px;font-size:15px;line-height:1.6">
<p>${escapeHtml(greeting)}</p>
${opts.paragraphs.map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
${opts.button ? `<p style="margin:28px 0"><a href="${escapeHtml(opts.button.url)}" style="background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(opts.button.label)}</a></p>` : ''}
<p>${escapeHtml(t(locale, 'mail.regards'))}<br>${escapeHtml(agency)}</p>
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
