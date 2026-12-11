import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import type { PayloadRequest, Where } from 'payload'
import QRCode from 'qrcode'
import type { Locale } from '../i18n/config'
import { t } from '../i18n/messages'
import { relId } from '../lib/http'
import { isMedia, readMediaFile } from '../lib/media'
import type { Listing, User } from '../payload-types'
import { listingUrl } from './listingUrl'
import { listingFacts } from './social'

export type SignSize = 'a4' | 'a3'
const SIZES: Record<SignSize, [number, number]> = { a4: [595.28, 841.89], a3: [841.89, 1190.55] }
const ACCENT = rgb(0.11, 0.3, 0.85)
const TEXT = rgb(0.1, 0.1, 0.12)
const GREY = rgb(0.42, 0.42, 0.46)

/**
 * What the QR code points to: a short redirect on this server that counts the scan
 * (statistics channel "sign") and forwards to the listing page with UTM tags.
 * QR_BASE_URL can be a short domain that proxies to /api/public/qr.
 */
export function qrTargetUrl(l: Pick<Listing, 'id' | 'referenceNumber'>, locale: Locale) {
  const base = process.env.QR_BASE_URL || `${process.env.PAYLOAD_PUBLIC_SERVER_URL || ''}/api/public/qr`
  return `${base.replace(/\/$/, '')}/${encodeURIComponent(l.referenceNumber || String(l.id))}?l=${locale}`
}

/** Where a scan lands: the listing page with utm_source=sign (the website passes it on with the enquiry). */
export async function signLandingUrl(req: PayloadRequest, l: Listing, locale: Locale) {
  const url = await listingUrl(req.payload, l, locale)
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}utm_source=sign&utm_medium=qr&utm_campaign=${encodeURIComponent(l.referenceNumber ?? String(l.id))}`
}

export const qrPng = (text: string, width = 800) => QRCode.toBuffer(text, { type: 'png', errorCorrectionLevel: 'M', margin: 1, width })
export const qrSvg = (text: string) => QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 })

function wrap(text: string, font: PDFFont, size: number, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(next, size) <= maxWidth) line = next
    else {
      if (line) lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/\s+\S*$/, '')} …`
    return kept
  }
  return lines
}

/** Standard PDF fonts only know WinAnsi: replace anything else. */
const safe = (font: PDFFont, s: string) =>
  [...s]
    .map((ch) => {
      try {
        font.encodeText(ch)
        return ch
      } catch {
        return '?'
      }
    })
    .join('')

/**
 * Window poster / sign for a listing: headline (For sale / For rent), cover photo, title, key facts,
 * a large QR code and the agency's and agent's contact details. A4 or A3, portrait.
 */
export async function generateSignPdf(req: PayloadRequest, listingId: number | string, locale: Locale, size: SignSize = 'a4'): Promise<Uint8Array> {
  const l = (await req.payload.findByID({ collection: 'listings', id: listingId, depth: 1, locale, overrideAccess: true, req })) as Listing
  const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, locale, req })
  const agentId = relId(l.agent)
  const agent = agentId ? ((await req.payload.findByID({ collection: 'users', id: agentId, depth: 0, overrideAccess: true, req }).catch(() => null)) as User | null) : null

  const [W, H] = SIZES[size]
  const k = W / SIZES.a4[0] // scale everything for A3
  const M = 40 * k
  const doc = await PDFDocument.create()
  doc.setTitle(`${l.referenceNumber ?? l.id} – ${l.title ?? ''}`)
  const page = doc.addPage([W, H])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const text = (s: string, x: number, y: number, sz: number, f = font, color = TEXT) => page.drawText(safe(f, s), { x, y, size: sz * k, font: f, color })
  const center = (s: string, y: number, sz: number, f = font, color = TEXT) => text(s, (W - f.widthOfTextAtSize(safe(f, s), sz * k)) / 2, y, sz, f, color)

  // headline band
  const band = 90 * k
  page.drawRectangle({ x: 0, y: H - band, width: W, height: band, color: ACCENT })
  const headline = t(locale, l.marketingType === 'rent' ? 'sign.forRent' : 'sign.forSale').toUpperCase()
  center(headline, H - band + 30 * k, 40, bold, rgb(1, 1, 1))

  // photo
  let y = H - band
  const cover = (l.images ?? []).find(isMedia)
  const photo = cover ? await readMediaFile(cover, 'large').catch(() => null) : null
  if (photo) {
    const ph = 300 * k
    try {
      const sharp = (await import('sharp')).default
      const jpg = await sharp(photo).resize(Math.round(W * 2), Math.round(ph * 2), { fit: 'cover', position: 'attention' }).jpeg({ quality: 85 }).toBuffer()
      page.drawImage(await doc.embedJpg(jpg), { x: 0, y: y - ph, width: W, height: ph })
      y -= ph
    } catch {
      // unreadable image: sign without photo
    }
  }

  // title + facts
  y -= 44 * k
  for (const line of wrap(safe(bold, l.title ?? ''), bold, 24 * k, W - 2 * M, 2)) {
    center(line, y, 24, bold)
    y -= 30 * k
  }
  const facts = listingFacts(l, locale).join('  ·  ')
  if (facts) {
    center(facts, y, 16, font, GREY)
    y -= 26 * k
  }

  // QR code
  const qrSize = Math.min(220 * k, y - 170 * k)
  const qr = await doc.embedPng(await qrPng(qrTargetUrl(l, locale), 800))
  const qrY = y - qrSize - 10 * k
  page.drawImage(qr, { x: (W - qrSize) / 2, y: qrY, width: qrSize, height: qrSize })
  center(t(locale, 'sign.scan'), qrY - 24 * k, 15, bold)
  center(`${t(locale, 'sign.reference')} ${l.referenceNumber ?? l.id}`, qrY - 42 * k, 11, font, GREY)

  // contact footer
  const footH = 92 * k
  page.drawRectangle({ x: 0, y: 0, width: W, height: footH, color: rgb(0.96, 0.96, 0.97) })
  const agency = settings?.name ?? ''
  text(agency, M, footH - 32 * k, 16, bold)
  const agencyLine = [settings?.phone, settings?.email, settings?.website].filter(Boolean).join('  ·  ')
  text(agencyLine, M, footH - 52 * k, 11, font, GREY)
  if (agent) {
    const name = [agent.firstName, agent.lastName].filter(Boolean).join(' ')
    const phone = agent.mobile || agent.phone || ''
    const right = [t(locale, 'sign.contact'), name, phone].filter(Boolean)
    let ry = footH - 32 * k
    right.forEach((s, i) => {
      const f = i === 1 ? bold : font
      const sz = i === 0 ? 10 : 13
      text(s, W - M - f.widthOfTextAtSize(safe(f, s), sz * k), ry, sz, f, i === 0 ? GREY : TEXT)
      ry -= (i === 0 ? 17 : 18) * k
    })
  }
  return doc.save()
}

/** QR redirect: find the listing by reference number or id. */
export async function findListingForQr(req: PayloadRequest, ref: string) {
  const where: Where = /^\d+$/.test(ref) ? { id: { equals: Number(ref) } } : { referenceNumber: { equals: ref } }
  return (await req.payload.find({ collection: 'listings', where, limit: 1, depth: 0, overrideAccess: true, req })).docs[0] as Listing | undefined
}
