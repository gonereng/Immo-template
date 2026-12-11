import fs from 'fs/promises'
import path from 'path'
import sharp from 'sharp'
import type { PayloadRequest } from 'payload'
import { DEFAULT_LOCALE, resolveLocale, type Locale } from '../i18n/config'
import { formatMoney, formatNumber, t, type MessageKey } from '../i18n/messages'
import { relId } from '../lib/http'
import { isMedia, readMediaFile } from '../lib/media'
import type { AgencySetting, Listing, Media, SocialPost } from '../payload-types'
import { PROPERTY_TYPES } from '../collections/listingOptions'
import { listingUrl } from './listingUrl'

export type SocialKind = 'new' | 'priceDrop' | 'reserved' | 'sold' | 'openHouse'
export type SocialChannel = 'facebook' | 'instagram'

/** "meta" when a page token is configured, otherwise "test" (writes the post to var/social/). */
export function socialProvider(): 'meta' | 'test' {
  const p = (process.env.SOCIAL_PROVIDER || '').toLowerCase()
  if (p === 'test') return 'test'
  return process.env.META_PAGE_TOKEN ? 'meta' : 'test'
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const tag = (s: string) => `#${s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase()}`

export function listingFacts(l: Listing, locale: Locale) {
  const price = l.marketingType === 'rent' ? l.prices?.coldRent : l.prices?.purchasePrice
  const priceText = price ? `${formatMoney(price, locale)}${l.marketingType === 'rent' ? (locale === 'de' ? ' kalt' : ' / month') : ''}` : null
  return [
    priceText,
    l.areas?.rooms ? `${formatNumber(l.areas.rooms, locale, l.areas.rooms % 1 ? 1 : 0)} ${locale === 'de' ? 'Zi.' : 'rooms'}` : null,
    l.areas?.livingArea ? `${formatNumber(l.areas.livingArea, locale)} m²` : null,
    l.address?.city ?? null,
  ].filter(Boolean) as string[]
}

/** Post text in the given language: headline, title, key facts, link, hashtags. */
export function buildCaption(l: Listing, kind: SocialKind, locale: Locale, url: string, extraHashtags?: string | null) {
  const type = PROPERTY_TYPES.find((p) => p.value === l.propertyType)?.label[locale] ?? ''
  const tags = [
    tag(locale === 'de' ? 'immobilien' : 'realestate'),
    l.address?.city ? tag(l.address.city) : null,
    type ? tag(type) : null,
    tag(l.marketingType === 'rent' ? (locale === 'de' ? 'miete' : 'forrent') : locale === 'de' ? 'kaufen' : 'forsale'),
    ...(extraHashtags ?? '').split(/\s+/).filter((h) => h.startsWith('#')),
  ].filter(Boolean)
  return [
    t(locale, `social.${kind}` as MessageKey),
    '',
    `🏡 ${l.title}`,
    `📍 ${listingFacts(l, locale).join(' · ')}`,
    ...(l.shortDescription ? ['', clip(l.shortDescription, 400)] : []),
    '',
    `👉 ${url}`,
    '',
    [...new Set(tags)].join(' '),
  ].join('\n')
}

/** Word-wrap into at most `maxLines` lines of about `width` characters (last line clipped). */
export function wrapWords(text: string, width: number, maxLines: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && `${line} ${word}`.length > width) {
      lines.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  if (lines.length <= maxLines) return lines
  return [...lines.slice(0, maxLines - 1), clip(lines.slice(maxLines - 1).join(' '), width)]
}

const BADGE_COLORS: Record<SocialKind, string> = { new: '#1d4ed8', priceDrop: '#c2410c', reserved: '#a16207', sold: '#15803d', openHouse: '#7c3aed' }

/** 1080×1080 JPEG: cover photo, status badge, title and key facts. */
export async function renderSocialImage(l: Listing, kind: SocialKind, locale: Locale, agency: string, photo: Buffer | null): Promise<Buffer> {
  const S = 1080
  const base = photo
    ? sharp(photo).rotate().resize(S, S, { fit: 'cover', position: 'attention' })
    : sharp({ create: { width: S, height: S, channels: 3, background: '#334155' } })
  const badge = t(locale, `social.badge.${kind === 'sold' && l.marketingType === 'rent' ? 'rented' : kind}` as MessageKey).toUpperCase()
  const titleLines = wrapWords(l.title ?? '', 32, 2)
  const facts = clip(listingFacts(l, locale).join('  ·  '), 60)
  const badgeW = Math.min(900, 60 + badge.length * 30)
  const svg = `<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.82"/></linearGradient></defs>
  <rect x="0" y="${S - 420}" width="${S}" height="420" fill="url(#g)"/>
  <rect x="48" y="48" rx="10" width="${badgeW}" height="76" fill="${BADGE_COLORS[kind]}"/>
  <text x="${48 + badgeW / 2}" y="100" font-family="Inter, DejaVu Sans, Arial, sans-serif" font-size="40" font-weight="700" fill="#fff" text-anchor="middle" letter-spacing="2">${xml(badge)}</text>
  ${titleLines.map((line, i) => `<text x="56" y="${S - 170 - (titleLines.length - 1 - i) * 62}" font-family="Inter, DejaVu Sans, Arial, sans-serif" font-size="50" font-weight="700" fill="#fff">${xml(line)}</text>`).join('')}
  <text x="56" y="${S - 105}" font-family="Inter, DejaVu Sans, Arial, sans-serif" font-size="38" fill="#e4e4e7">${xml(facts)}</text>
  <text x="56" y="${S - 50}" font-family="Inter, DejaVu Sans, Arial, sans-serif" font-size="28" fill="#a1a1aa">${xml(agency)}</text>
</svg>`
  return base.composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).jpeg({ quality: 86, mozjpeg: true }).toBuffer()
}

async function coverPhoto(req: PayloadRequest, l: Listing): Promise<Buffer | null> {
  const first = l.images?.[0]
  const id = relId(first)
  if (!id) return null
  const media = isMedia(first) ? first : ((await req.payload.findByID({ collection: 'media', id, depth: 0, overrideAccess: true, req }).catch(() => null)) as Media | null)
  return media ? readMediaFile(media, 'large') : null
}

/** Render the image, store it in Media and return the media id. */
export async function createSocialImage(req: PayloadRequest, l: Listing, kind: SocialKind, locale: Locale) {
  const settings = (await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })) as AgencySetting
  const jpg = await renderSocialImage(l, kind, locale, settings?.name ?? '', await coverPhoto(req, l))
  const media = await req.payload.create({
    collection: 'media',
    data: { alt: `${l.title} – ${kind}`, category: 'social' },
    file: { name: `social-${l.referenceNumber ?? l.id}-${kind}-${locale}-${Date.now()}.jpg`, mimetype: 'image/jpeg', data: jpg, size: jpg.length },
    overrideAccess: true,
    req,
  })
  return media.id as number
}

/** Create a draft post for a listing event. Nothing is published until someone approves it. */
export async function createSocialDraft(req: PayloadRequest, listingId: number | string, kind: SocialKind, opts: { locale?: Locale } = {}) {
  const settings = (await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })) as AgencySetting
  const locale = opts.locale ?? resolveLocale(settings?.socialLanguage ?? DEFAULT_LOCALE)
  const l = (await req.payload.findByID({ collection: 'listings', id: listingId, depth: 1, locale, overrideAccess: true, req })) as Listing
  const open = await req.payload.count({
    collection: 'social-posts',
    where: { and: [{ listing: { equals: l.id } }, { kind: { equals: kind } }, { status: { in: ['draft', 'scheduled'] } }] },
    overrideAccess: true,
    req,
  })
  if (open.totalDocs) return null // one open draft per event is enough
  const url = `${await listingUrl(req.payload, l, locale)}${kind === 'new' ? '?utm_source=social&utm_medium=post' : ''}`
  const image = await createSocialImage(req, l, kind, locale)
  return (await req.payload.create({
    collection: 'social-posts',
    data: {
      listing: l.id,
      kind,
      language: locale,
      text: buildCaption(l, kind, locale, url, settings?.socialHashtags),
      image,
      channels: (settings?.socialChannels?.length ? settings.socialChannels : ['facebook', 'instagram']) as SocialChannel[],
      status: 'draft',
    },
    overrideAccess: true,
    req,
  })) as SocialPost
}

type Result = { channel: SocialChannel; ok: boolean; externalId?: string; url?: string; error?: string }

const graph = async (pathname: string, params: Record<string, string>) => {
  const version = process.env.META_GRAPH_VERSION || 'v23.0'
  const res = await fetch(`https://graph.facebook.com/${version}/${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, access_token: process.env.META_PAGE_TOKEN || '' }),
  })
  const body = (await res.json().catch(() => ({}))) as { id?: string; post_id?: string; error?: { message?: string } }
  if (!res.ok || body.error) throw new Error(body.error?.message || `Graph API ${res.status}`)
  return body
}

async function publishMeta(channel: SocialChannel, text: string, imageUrl: string): Promise<Result> {
  try {
    if (channel === 'facebook') {
      const pageId = process.env.META_PAGE_ID
      if (!pageId) throw new Error('META_PAGE_ID is not set')
      const r = await graph(`${pageId}/photos`, { url: imageUrl, caption: text })
      const id = r.post_id || r.id
      return { channel, ok: true, externalId: id, url: id ? `https://www.facebook.com/${id}` : undefined }
    }
    const igUser = process.env.META_IG_USER_ID
    if (!igUser) throw new Error('META_IG_USER_ID is not set')
    // Instagram: create a media container, then publish it (URL must be public)
    const container = await graph(`${igUser}/media`, { image_url: imageUrl, caption: text.slice(0, 2200) })
    const r = await graph(`${igUser}/media_publish`, { creation_id: container.id! })
    return { channel, ok: true, externalId: r.id }
  } catch (err) {
    return { channel, ok: false, error: String((err as Error).message).slice(0, 300) }
  }
}

async function publishTest(post: SocialPost, channel: SocialChannel, imageUrl: string): Promise<Result> {
  const dir = path.resolve(process.cwd(), 'var/social')
  await fs.mkdir(dir, { recursive: true })
  const file = path.join(dir, `post-${post.id}-${channel}.json`)
  await fs.writeFile(file, JSON.stringify({ channel, text: post.text, imageUrl, at: new Date().toISOString() }, null, 2))
  return { channel, ok: true, externalId: `test-${post.id}-${channel}`, url: `file://${file}` }
}

/** Publish now to every selected channel. */
export async function publishSocialPost(req: PayloadRequest, postId: number | string) {
  const post = (await req.payload.findByID({ collection: 'social-posts', id: postId, depth: 1, overrideAccess: true, req })) as SocialPost
  if (post.status === 'published') return post
  const image = post.image as Media | null
  const rel = image?.url ?? ''
  const imageUrl = rel.startsWith('http') ? rel : `${process.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3000'}${rel}`
  const provider = socialProvider()
  const done = new Set((post.results ?? []).filter((r) => r.ok).map((r) => r.channel))
  const results: Result[] = []
  for (const channel of (post.channels ?? []) as SocialChannel[]) {
    if (done.has(channel)) continue // retry only what failed
    results.push(provider === 'meta' ? await publishMeta(channel, post.text, imageUrl) : await publishTest(post, channel, imageUrl))
  }
  const all = [...(post.results ?? []).filter((r) => r.ok), ...results.map((r) => ({ ...r, at: new Date().toISOString() }))]
  const ok = all.filter((r) => r.ok).length === (post.channels ?? []).length
  return (await req.payload.update({
    collection: 'social-posts',
    id: post.id,
    data: { results: all as SocialPost['results'], status: ok ? 'published' : 'failed', publishedAt: ok ? new Date().toISOString() : post.publishedAt, provider },
    overrideAccess: true,
    req,
  })) as SocialPost
}

/** Every 5 minutes: publish scheduled posts that are due. */
export async function runScheduledSocialPosts(req: PayloadRequest) {
  const due = await req.payload.find({
    collection: 'social-posts',
    where: { and: [{ status: { equals: 'scheduled' } }, { scheduledAt: { less_than_equal: new Date().toISOString() } }] },
    depth: 0,
    limit: 20,
    overrideAccess: true,
    req,
  })
  let published = 0
  for (const p of due.docs) {
    const r = await publishSocialPost(req, p.id)
    if (r.status === 'published') published++
  }
  return { published, failed: due.docs.length - published }
}

/** Which social event (if any) a listing change is. */
export function socialEventFor(doc: Listing, prev?: Listing | null): SocialKind | null {
  if (!prev) return doc.status === 'active' ? 'new' : null
  if (doc.status === 'active' && prev.status !== 'active' && prev.status !== 'reserved') return 'new'
  if (doc.status === 'reserved' && prev.status === 'active') return 'reserved'
  if ((doc.status === 'sold' || doc.status === 'rented') && prev.status !== doc.status) return 'sold'
  if (doc.status === 'active' && prev.status === 'active') {
    const p = (x: Listing) => (x.marketingType === 'rent' ? x.prices?.coldRent : x.prices?.purchasePrice) ?? 0
    if (p(prev) && p(doc) && p(doc) < p(prev)) return 'priceDrop'
  }
  return null
}
