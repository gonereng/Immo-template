import crypto from 'crypto'
import type { PayloadRequest, Where } from 'payload'
import { DEFAULT_LOCALE, localeCodes, resolveLocale, type Locale } from '../i18n/config'
import { t } from '../i18n/messages'
import { isMedia } from '../lib/media'
import type { Listing, Newsletter, NewsletterSubscriber } from '../payload-types'
import { queueEmail, renderEmail, type EmailCard } from './email'
import { listingUrl } from './listingUrl'
import { listingFacts } from './social'

const BATCH = 100
const TOKEN_DAYS = 30
const token = () => crypto.randomBytes(24).toString('base64url')
const server = () => process.env.PAYLOAD_PUBLIC_SERVER_URL || ''

export const confirmUrl = (tok: string, locale: string) => `${server()}/api/public/newsletter/confirm?token=${tok}&locale=${locale}`
export const unsubscribeUrl = (tok: string, locale: string) => `${server()}/api/public/newsletter/unsubscribe?token=${tok}&locale=${locale}`

export type SubscribeInput = { email: string; firstName?: string; locale?: string; interests?: string[]; source?: string }

/**
 * Sign-up: stores the consent and sends the confirmation e-mail. The answer is the same whether
 * the address is new or known, so the form can't be used to find out who is subscribed.
 */
export async function subscribe(req: PayloadRequest, input: SubscribeInput, ip?: string) {
  const { payload } = req
  const email = input.email.trim().toLowerCase()
  const locale = resolveLocale(input.locale)
  const existing = (await payload.find({ collection: 'newsletter-subscribers', where: { email: { equals: email } }, depth: 0, limit: 1, overrideAccess: true, req }))
    .docs[0] as NewsletterSubscriber | undefined
  if (existing?.status === 'confirmed') return { sent: false }
  // don't send another confirmation within 10 minutes
  if (existing?.status === 'pending' && existing.subscribedAt && Date.now() - new Date(existing.subscribedAt).getTime() < 10 * 60_000) return { sent: false }
  const data = {
    email,
    firstName: input.firstName?.slice(0, 100) || existing?.firstName || null,
    locale,
    interests: (input.interests?.length ? input.interests : existing?.interests ?? []) as NewsletterSubscriber['interests'],
    status: 'pending' as const,
    confirmToken: token(),
    source: input.source?.slice(0, 50) || 'website',
    consentText: t(locale, 'newsletter.consent'),
    subscribedAt: new Date().toISOString(),
    subscribeIp: ip ?? null,
  }
  const sub = (
    existing
      ? await payload.update({ collection: 'newsletter-subscribers', id: existing.id, data, overrideAccess: true, req })
      : await payload.create({ collection: 'newsletter-subscribers', data, overrideAccess: true, req })
  ) as NewsletterSubscriber
  const { html, text } = await renderEmail(payload, locale, {
    name: sub.firstName,
    paragraphs: [t(locale, 'newsletter.confirm.body'), t(locale, 'newsletter.confirm.ignore')],
    button: { label: t(locale, 'newsletter.confirm.button'), url: confirmUrl(sub.confirmToken!, locale) },
  })
  await queueEmail(req, { to: email, subject: t(locale, 'newsletter.confirm.subject'), html, text })
  return { sent: true }
}

export async function confirmSubscription(req: PayloadRequest, tok: string, ip?: string): Promise<'confirmed' | 'invalid' | 'expired'> {
  if (!tok || tok.length < 20) return 'invalid'
  const sub = (await req.payload.find({ collection: 'newsletter-subscribers', where: { confirmToken: { equals: tok } }, depth: 0, limit: 1, overrideAccess: true, req }))
    .docs[0] as NewsletterSubscriber | undefined
  if (!sub) return 'invalid'
  if (sub.subscribedAt && Date.now() - new Date(sub.subscribedAt).getTime() > TOKEN_DAYS * 86_400_000) return 'expired'
  await req.payload.update({
    collection: 'newsletter-subscribers',
    id: sub.id,
    data: { status: 'confirmed', confirmedAt: new Date().toISOString(), confirmIp: ip ?? null, confirmToken: null, unsubscribeToken: sub.unsubscribeToken || token(), unsubscribedAt: null },
    overrideAccess: true,
    req,
  })
  return 'confirmed'
}

export async function unsubscribe(req: PayloadRequest, tok: string): Promise<boolean> {
  if (!tok || tok.length < 20) return false
  const sub = (await req.payload.find({ collection: 'newsletter-subscribers', where: { unsubscribeToken: { equals: tok } }, depth: 0, limit: 1, overrideAccess: true, req }))
    .docs[0] as NewsletterSubscriber | undefined
  if (!sub) return false
  if (sub.status !== 'unsubscribed') {
    await req.payload.update({ collection: 'newsletter-subscribers', id: sub.id, data: { status: 'unsubscribed', unsubscribedAt: new Date().toISOString() }, overrideAccess: true, req })
  }
  return true
}

/** Who receives a campaign */
export function audienceWhere(n: Pick<Newsletter, 'interests' | 'languages'>, afterId = 0): Where {
  const and: Where[] = [{ status: { equals: 'confirmed' } }, { id: { greater_than: afterId } }]
  if (n.interests?.length) and.push({ interests: { in: n.interests } })
  if (n.languages?.length) and.push({ locale: { in: n.languages } })
  return { and }
}

type Rendered = { subject: string; paragraphs: string[]; closing: string[]; cards: EmailCard[] }

/** Campaign content in one language (text falls back to German, listings in that language). */
async function renderCampaign(req: PayloadRequest, id: number | string, locale: Locale): Promise<Rendered> {
  const n = (await req.payload.findByID({ collection: 'newsletters', id, depth: 0, locale, fallbackLocale: DEFAULT_LOCALE, overrideAccess: true, req })) as Newsletter
  const ids = (n.listings ?? []).map((l) => (typeof l === 'object' ? l.id : l))
  const listings = ids.length
    ? ((await req.payload.find({ collection: 'listings', where: { id: { in: ids } }, depth: 1, locale, limit: 50, overrideAccess: true, req })).docs as Listing[])
    : []
  const cards: EmailCard[] = []
  for (const id2 of ids) {
    const l = listings.find((x) => x.id === id2)
    if (!l) continue
    const img = l.images?.[0]
    const rel = isMedia(img) ? img.sizes?.card?.url || img.url : null
    cards.push({
      title: l.title ?? '',
      subtitle: listingFacts(l, locale).join(' · '),
      text: l.shortDescription ?? null,
      url: `${await listingUrl(req.payload, l, locale)}?utm_source=newsletter&utm_medium=email&utm_campaign=nl${n.id}`,
      imageUrl: rel ? (rel.startsWith('http') ? rel : `${server()}${rel}`) : null,
      cta: t(locale, 'mail.details'),
    })
  }
  const paras = (s?: string | null) => (s ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  return { subject: n.subject ?? '', paragraphs: paras(n.body), closing: paras(n.closing), cards }
}

async function mailFor(req: PayloadRequest, r: Rendered, sub: Pick<NewsletterSubscriber, 'firstName' | 'unsubscribeToken'>, locale: Locale, newsletterId: number, to: string) {
  const unsub = sub.unsubscribeToken ? unsubscribeUrl(sub.unsubscribeToken, locale) : null
  const { html, text } = await renderEmail(req.payload, locale, {
    name: sub.firstName,
    paragraphs: r.paragraphs.length ? r.paragraphs : [' '],
    cards: r.cards,
    closing: r.closing,
    footerNote: unsub ? `${t(locale, 'newsletter.footer')} ${unsub}` : t(locale, 'newsletter.footer'),
  })
  return {
    to,
    subject: r.subject,
    html,
    text,
    newsletterId,
    ...(unsub ? { headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
  }
}

/** Send a test to one address (not counted). */
export async function sendTestNewsletter(req: PayloadRequest, id: number | string, to: string, locale: Locale) {
  const r = await renderCampaign(req, id, locale)
  await queueEmail(req, await mailFor(req, { ...r, subject: `[TEST] ${r.subject}` }, { firstName: null, unsubscribeToken: null }, locale, Number(id), to))
}

/** Start sending: counts the audience and queues the first batch. */
export async function startNewsletter(req: PayloadRequest, id: number | string) {
  const n = (await req.payload.findByID({ collection: 'newsletters', id, depth: 0, overrideAccess: true, req })) as Newsletter
  if (n.status !== 'draft') throw new Error(`Newsletter is ${n.status}`)
  const count = await req.payload.count({ collection: 'newsletter-subscribers', where: audienceWhere(n), overrideAccess: true, req })
  await req.payload.update({
    collection: 'newsletters',
    id,
    data: { status: 'sending', stats: { recipients: count.totalDocs, queued: 0, lastSubscriberId: 0 } },
    locale: DEFAULT_LOCALE,
    overrideAccess: true,
    req,
  })
  await req.payload.jobs.queue({ task: 'newsletterBatch', input: { newsletterId: Number(id) }, req })
  return { recipients: count.totalDocs }
}

/** One batch: queue the e-mails for the next 100 subscribers, then the next batch (or finish). */
export async function runNewsletterBatch(req: PayloadRequest, id: number | string) {
  const n = (await req.payload.findByID({ collection: 'newsletters', id, depth: 0, overrideAccess: true, req })) as Newsletter
  if (n.status !== 'sending') return { queued: 0, done: true }
  const subs = (
    await req.payload.find({ collection: 'newsletter-subscribers', where: audienceWhere(n, n.stats?.lastSubscriberId ?? 0), sort: 'id', limit: BATCH, depth: 0, overrideAccess: true, req })
  ).docs as NewsletterSubscriber[]
  const rendered = new Map<Locale, Rendered>()
  for (const s of subs) {
    const locale = (localeCodes as string[]).includes(s.locale ?? '') ? (s.locale as Locale) : DEFAULT_LOCALE
    if (!rendered.has(locale)) rendered.set(locale, await renderCampaign(req, id, locale))
    await queueEmail(req, await mailFor(req, rendered.get(locale)!, s, locale, n.id, s.email))
  }
  if (subs.length) {
    await req.payload.update({ collection: 'newsletter-subscribers', where: { id: { in: subs.map((s) => s.id) } }, data: { lastSentAt: new Date().toISOString() }, overrideAccess: true, req })
  }
  const done = subs.length < BATCH
  await req.payload.update({
    collection: 'newsletters',
    id,
    data: {
      stats: { recipients: n.stats?.recipients ?? 0, queued: (n.stats?.queued ?? 0) + subs.length, lastSubscriberId: subs.at(-1)?.id ?? n.stats?.lastSubscriberId ?? 0 },
      ...(done ? { status: 'sent' as const, sentAt: new Date().toISOString() } : {}),
    },
    locale: DEFAULT_LOCALE,
    overrideAccess: true,
    req,
  })
  if (!done) await req.payload.jobs.queue({ task: 'newsletterBatch', input: { newsletterId: n.id }, req })
  return { queued: subs.length, done }
}

/** Monthly: delete sign-ups that were never confirmed. */
export async function purgePendingSubscribers(req: PayloadRequest) {
  const cutoff = new Date(Date.now() - TOKEN_DAYS * 86_400_000).toISOString()
  const r = await req.payload.delete({
    collection: 'newsletter-subscribers',
    where: { and: [{ status: { equals: 'pending' } }, { subscribedAt: { less_than: cutoff } }] },
    overrideAccess: true,
    req,
  })
  return { deleted: r.docs.length }
}
