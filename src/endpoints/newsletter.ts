import type { Endpoint, PayloadRequest } from 'payload'
import { z } from 'zod'
import { isStaff } from '../access/roles'
import { NEWSLETTER_INTERESTS } from '../collections/NewsletterSubscribers'
import { localeCodes, resolveLocale, type Locale } from '../i18n/config'
import { t } from '../i18n/messages'
import { binary, clientIp, errorResponse, json, rateLimit } from '../lib/http'
import { confirmSubscription, sendTestNewsletter, startNewsletter, subscribe, unsubscribe } from '../services/newsletter'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function page(req: PayloadRequest, locale: Locale, title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font-family:system-ui,Arial,sans-serif;background:#f4f4f5;color:#18181b;margin:0;padding:16px}main{max-width:520px;margin:10vh auto;background:#fff;border-radius:8px;padding:28px}h1{font-size:22px;margin:0 0 12px}button{background:#1d4ed8;color:#fff;border:0;border-radius:6px;padding:12px 20px;font-size:15px;cursor:pointer}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main></body></html>`
  const res = binary(req, html, 'text/html; charset=utf-8')
  return status === 200 ? res : new Response(res.body, { status, headers: res.headers })
}

const wantsJson = (req: PayloadRequest) => (req.headers.get('accept') ?? '').includes('application/json')
const localeOf = (req: PayloadRequest) => resolveLocale(String(req.searchParams?.get('locale') ?? ''))

const subscribeSchema = z.object({
  email: z.string().email().max(200),
  firstName: z.string().max(100).optional(),
  locale: z.string().optional(),
  interests: z.array(z.enum(NEWSLETTER_INTERESTS.map((o) => o.value) as [string, ...string[]])).max(10).optional(),
  consent: z.literal(true, { message: 'Consent is required' }),
  source: z.string().max(50).optional(),
  /** honeypot: must stay empty */
  website: z.string().max(0).optional(),
})

/** POST /api/public/newsletter — sign up; sends the confirmation e-mail (double opt-in) */
const subscribeEndpoint: Endpoint = {
  path: '/public/newsletter',
  method: 'post',
  handler: async (req) => {
    const ip = clientIp(req)
    if (!rateLimit(`nl:${ip}`, 5, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    const raw = (await req.json?.().catch(() => null)) as Record<string, unknown> | null
    if (raw && typeof raw.website === 'string' && raw.website) return json(req, { ok: true }, 202) // bot: pretend success
    const parsed = subscribeSchema.safeParse(raw ?? {})
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten().fieldErrors)
    await subscribe(req, parsed.data, ip)
    // same answer for new, pending and confirmed addresses
    return json(req, { ok: true, message: t(resolveLocale(parsed.data.locale), 'newsletter.checkInbox') }, 202)
  },
}

/** GET /api/public/newsletter/confirm?token=…&locale=de — link from the confirmation e-mail */
const confirmEndpoint: Endpoint = {
  path: '/public/newsletter/confirm',
  method: 'get',
  handler: async (req) => {
    const locale = localeOf(req)
    const result = await confirmSubscription(req, String(req.searchParams?.get('token') ?? ''), clientIp(req))
    if (wantsJson(req)) return json(req, { status: result }, result === 'confirmed' ? 200 : 400)
    if (result === 'confirmed') return page(req, locale, t(locale, 'newsletter.confirmed.title'), `<p>${esc(t(locale, 'newsletter.confirmed.body'))}</p>`)
    return page(req, locale, t(locale, 'newsletter.invalid.title'), `<p>${esc(t(locale, 'newsletter.invalid.body'))}</p>`, 400)
  },
}

/** GET /api/public/newsletter/unsubscribe?token=… — page with a button (mail scanners don't unsubscribe anyone) */
const unsubscribePage: Endpoint = {
  path: '/public/newsletter/unsubscribe',
  method: 'get',
  handler: async (req) => {
    const locale = localeOf(req)
    const token = String(req.searchParams?.get('token') ?? '')
    return page(
      req,
      locale,
      t(locale, 'newsletter.unsubscribe.title'),
      `<p>${esc(t(locale, 'newsletter.unsubscribe.body'))}</p><form method="post"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="locale" value="${locale}"><button type="submit">${esc(t(locale, 'newsletter.unsubscribe.button'))}</button></form>`,
    )
  },
}

/**
 * POST /api/public/newsletter/unsubscribe — the page's button, JSON {token} from the website, or
 * the mail client's one-click request (RFC 8058: token in the URL, body "List-Unsubscribe=One-Click").
 */
const unsubscribeEndpoint: Endpoint = {
  path: '/public/newsletter/unsubscribe',
  method: 'post',
  handler: async (req) => {
    let token = String(req.searchParams?.get('token') ?? '')
    let locale = localeOf(req)
    const type = req.headers.get('content-type') ?? ''
    let oneClick = false
    if (type.includes('application/json')) {
      const b = ((await req.json?.().catch(() => ({}))) ?? {}) as { token?: string; locale?: string }
      token = b.token || token
      if (b.locale) locale = resolveLocale(b.locale)
    } else if (type.includes('form')) {
      const f = await req.formData?.().catch(() => null)
      token = String(f?.get('token') ?? '') || token
      if (f?.get('locale')) locale = resolveLocale(String(f.get('locale')))
      oneClick = f?.get('List-Unsubscribe') === 'One-Click'
    }
    const ok = await unsubscribe(req, token)
    if (oneClick || wantsJson(req) || !type.includes('form')) {
      return json(req, { ok }, ok ? 200 : 400)
    }
    return ok
      ? page(req, locale, t(locale, 'newsletter.unsubscribed.title'), `<p>${esc(t(locale, 'newsletter.unsubscribed.body'))}</p>`)
      : page(req, locale, t(locale, 'newsletter.invalid.title'), `<p>${esc(t(locale, 'newsletter.invalid.body'))}</p>`, 400)
  },
}

export const newsletterPublicEndpoints: Endpoint[] = [subscribeEndpoint, confirmEndpoint, unsubscribePage, unsubscribeEndpoint]

// ---------- staff ----------

/** POST /api/newsletters/:id/send — send to all matching confirmed subscribers (in batches) */
export const sendNewsletterEndpoint: Endpoint = {
  path: '/:id/send',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    try {
      const r = await startNewsletter(req, String(req.routeParams?.id))
      return json(req, { ok: true, ...r }, 202)
    } catch (err) {
      return errorResponse(req, 409, (err as Error).message)
    }
  },
}

/** POST /api/newsletters/:id/test  { to?: string, locale?: 'de' } — test e-mail (default: yourself) */
export const testNewsletterEndpoint: Endpoint = {
  path: '/:id/test',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = ((await req.json?.().catch(() => ({}))) ?? {}) as { to?: string; locale?: string }
    const to = b.to || (req.user as { email?: string }).email
    if (!to || !z.string().email().safeParse(to).success) return errorResponse(req, 400, 'Invalid address')
    const locale = (localeCodes as string[]).includes(b.locale ?? '') ? (b.locale as Locale) : resolveLocale(req.locale)
    await sendTestNewsletter(req, String(req.routeParams?.id), to, locale)
    return json(req, { ok: true, to })
  },
}
