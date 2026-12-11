import { PDFDocument, PDFFont, PDFImage, PDFPage, StandardFonts, rgb } from 'pdf-lib'
import type { PayloadRequest } from 'payload'
import type { Locale } from '../i18n/config'
import { formatMoney, formatNumber, t, type MessageKey } from '../i18n/messages'
import type { AgencySetting, Listing, Media, User } from '../payload-types'
import { isMedia, readMediaFile } from '../lib/media'
import { relId } from '../lib/http'
import { ENERGY_SOURCES, FEATURES, PROPERTY_TYPES } from '../collections/listingOptions'

const A4: [number, number] = [595.28, 841.89]
const M = 48
const ACCENT = rgb(0.11, 0.3, 0.85)
const GREY = rgb(0.42, 0.42, 0.46)
const TEXT = rgb(0.1, 0.1, 0.12)

class Writer {
  doc: PDFDocument
  page!: PDFPage
  y = 0
  font!: PDFFont
  bold!: PDFFont
  private safeChars = new Map<string, boolean>()
  footer: string

  constructor(doc: PDFDocument, footer: string) {
    this.doc = doc
    this.footer = footer
  }

  async init() {
    this.font = await this.doc.embedFont(StandardFonts.Helvetica)
    this.bold = await this.doc.embedFont(StandardFonts.HelveticaBold)
    this.newPage()
  }

  newPage() {
    this.page = this.doc.addPage(A4)
    this.y = A4[1] - M
  }

  /** Standard PDF fonts only support WinAnsi — replace anything else. */
  safe(text: string): string {
    let out = ''
    for (const ch of text.replace(/\t/g, '  ')) {
      if (ch === '\n') {
        out += ch
        continue
      }
      let ok = this.safeChars.get(ch)
      if (ok === undefined) {
        try {
          this.font.encodeText(ch)
          ok = true
        } catch {
          ok = false
        }
        this.safeChars.set(ch, ok)
      }
      out += ok ? ch : '?'
    }
    return out
  }

  ensure(height: number) {
    if (this.y - height < M + 30) this.newPage()
  }

  wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const lines: string[] = []
    for (const para of this.safe(text).split('\n')) {
      const words = para.split(/\s+/).filter(Boolean)
      if (!words.length) {
        lines.push('')
        continue
      }
      let line = ''
      for (const w of words) {
        const candidate = line ? `${line} ${w}` : w
        if (font.widthOfTextAtSize(candidate, size) > width && line) {
          lines.push(line)
          line = w
        } else line = candidate
      }
      lines.push(line)
    }
    return lines
  }

  text(text: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; gap?: number; x?: number; width?: number } = {}) {
    const size = opts.size ?? 10
    const font = opts.bold ? this.bold : this.font
    const x = opts.x ?? M
    const width = opts.width ?? A4[0] - x - M
    const lh = size * 1.4
    for (const line of this.wrap(text, font, size, width)) {
      this.ensure(lh)
      this.page.drawText(line, { x, y: this.y - size, size, font, color: opts.color ?? TEXT })
      this.y -= lh
    }
    this.y -= opts.gap ?? 4
  }

  heading(text: string) {
    this.ensure(40)
    this.y -= 8
    this.text(text, { size: 13, bold: true, color: ACCENT, gap: 2 })
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: A4[0] - M, y: this.y }, thickness: 0.6, color: ACCENT })
    this.y -= 8
  }

  /** Truncate text to a width with an ellipsis. */
  fit(text: string, font: PDFFont, size: number, width: number): string {
    let s = this.safe(text)
    if (font.widthOfTextAtSize(s, size) <= width) return s
    while (s.length > 1 && font.widthOfTextAtSize(`${s}...`, size) > width) s = s.slice(0, -1)
    return `${s}...`
  }

  facts(rows: [string, string][], cols = 2) {
    const colW = (A4[0] - 2 * M) / cols
    const labelW = cols === 1 ? 170 : 115
    const lh = 16
    for (let i = 0; i < rows.length; i += cols) {
      this.ensure(lh)
      for (let c = 0; c < cols; c++) {
        const row = rows[i + c]
        if (!row) continue
        const x = M + c * colW
        this.page.drawText(this.fit(row[0], this.font, 9.5, labelW - 6), { x, y: this.y - 10, size: 9.5, font: this.font, color: GREY })
        this.page.drawText(this.fit(row[1], this.bold, 9.5, colW - labelW - 10), { x: x + labelW, y: this.y - 10, size: 9.5, font: this.bold, color: TEXT })
      }
      this.y -= lh
    }
    this.y -= 6
  }

  image(img: PDFImage, maxW: number, maxH: number, x = M) {
    const scale = Math.min(maxW / img.width, maxH / img.height)
    const w = img.width * scale
    const h = img.height * scale
    this.ensure(h + 6)
    this.page.drawImage(img, { x, y: this.y - h, width: w, height: h })
    this.y -= h + 10
  }

  finish() {
    const pages = this.doc.getPages()
    pages.forEach((p, i) => {
      p.drawText(this.safe(this.footer), { x: M, y: 24, size: 8, font: this.font, color: GREY })
      const label = `${i + 1} / ${pages.length}`
      p.drawText(label, { x: A4[0] - M - this.font.widthOfTextAtSize(label, 8), y: 24, size: 8, font: this.font, color: GREY })
    })
  }
}

async function embed(doc: PDFDocument, media: Media | null | undefined, size: 'large' | 'card' = 'large'): Promise<PDFImage | null> {
  if (!media || !media.mimeType) return null
  const data = await readMediaFile(media, size)
  if (!data) return null
  try {
    if (media.mimeType === 'image/png') return await doc.embedPng(data)
    if (media.mimeType === 'image/jpeg' || media.mimeType === 'image/jpg') return await doc.embedJpg(data)
    // other formats (webp/avif): convert with sharp
    const sharp = (await import('sharp')).default
    return await doc.embedJpg(await sharp(data).jpeg({ quality: 82 }).toBuffer())
  } catch {
    return null
  }
}

const optionLabel = (options: { value: string; label: Record<string, string> }[], value: string | null | undefined, locale: Locale) =>
  options.find((o) => o.value === value)?.label[locale] ?? value ?? ''

/** Generate a multi-page Exposé PDF for a listing in the requested language. */
/**
 * `trusted`: called by the system (e.g. the e-mail job) — any status may be read; the exact
 * address is still hidden unless released, because there is no logged-in user.
 */
export async function generateExpose(req: PayloadRequest, listingId: number | string, locale: Locale, opts: { trusted?: boolean } = {}): Promise<Uint8Array> {
  const { payload } = req
  const listing = (await payload.findByID({ collection: 'listings', id: listingId, depth: 1, locale, req, overrideAccess: Boolean(opts.trusted) })) as Listing
  const agency = (await payload.findGlobal({ slug: 'agency-settings', depth: 1, locale, req })) as AgencySetting
  const agentId = relId(listing.agent)
  const agent = agentId
    ? ((await payload.findByID({ collection: 'users', id: agentId, depth: 0, locale, overrideAccess: true, req }).catch(() => null)) as User | null)
    : null

  const doc = await PDFDocument.create()
  doc.setTitle(`${t(locale, 'expose.title')} ${listing.referenceNumber} – ${listing.title}`)
  doc.setAuthor(agency?.name ?? '')
  doc.setLanguage(locale)
  doc.setCreator('immo-backend')

  const w = new Writer(doc, [agency?.name, agency?.street, [agency?.postalCode, agency?.city].filter(Boolean).join(' '), agency?.phone, agency?.website].filter(Boolean).join(' · '))
  await w.init()

  // Header
  const logo = isMedia(agency?.logo) ? await embed(doc, agency.logo as Media, 'card') : null
  if (logo) {
    const scale = Math.min(140 / logo.width, 40 / logo.height)
    w.page.drawImage(logo, { x: A4[0] - M - logo.width * scale, y: w.y - logo.height * scale, width: logo.width * scale, height: logo.height * scale })
  }
  w.text(agency?.name ?? '', { size: 10, bold: true, color: ACCENT, gap: 0 })
  w.text(`${t(locale, 'expose.title')} · ${t(locale, 'common.reference')} ${listing.referenceNumber}`, { size: 9, color: GREY, gap: 14 })

  w.text(listing.title, { size: 20, bold: true, gap: 2 })
  const a = listing.address
  const place = [a?.showFullAddress ? [a?.street, a?.houseNumber].filter(Boolean).join(' ') : null, [a?.postalCode, a?.city].filter(Boolean).join(' '), a?.district]
    .filter(Boolean)
    .join(', ')
  w.text(`${place} · ${optionLabel(PROPERTY_TYPES, listing.propertyType, locale)} · ${t(locale, listing.marketingType === 'rent' ? 'common.forRent' : 'common.forSale')}`, {
    size: 10.5,
    color: GREY,
    gap: 12,
  })

  const images = (listing.images ?? []).filter(isMedia) as Media[]
  const cover = await embed(doc, images[0])
  if (cover) w.image(cover, A4[0] - 2 * M, 300)

  // Key facts
  const p = listing.prices ?? {}
  const ar = listing.areas ?? {}
  const d = listing.details ?? {}
  const money = (v?: number | null) => (v != null ? formatMoney(v, locale, p.currency || 'EUR') : '')
  const sqm = (v?: number | null) => (v != null ? `${formatNumber(v, locale, 1)} m²` : '')
  const rows: [string, string][] = []
  const push = (key: MessageKey, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && value !== '') rows.push([t(locale, key), String(value)])
  }
  if (p.priceOnRequest) push('common.price', t(locale, 'common.priceOnRequest'))
  else if (listing.marketingType === 'rent') {
    push('common.coldRent', money(p.coldRent))
    push('common.additionalCosts', money(p.additionalCosts))
    push('common.heatingCosts', money(p.heatingCosts))
    push('common.totalRent', money(p.totalRent))
    push('common.deposit', money(p.deposit))
  } else push('common.purchasePrice', money(p.purchasePrice))
  push('common.commission', p.buyerCommission)
  push('common.livingArea', sqm(ar.livingArea))
  push('common.usableArea', sqm(ar.usableArea))
  push('common.plotArea', sqm(ar.plotArea))
  push('common.rooms', ar.rooms != null ? formatNumber(ar.rooms, locale, 1) : null)
  push('common.bedrooms', ar.bedrooms)
  push('common.bathrooms', ar.bathrooms)
  push('common.floor', ar.floor)
  push('common.yearBuilt', d.yearBuilt)
  push('common.availableFrom', d.availableFrom)
  w.heading(t(locale, 'common.price') + ' & Facts')
  w.facts(rows)

  const section = (key: MessageKey, body?: string | null) => {
    if (!body) return
    w.heading(t(locale, key))
    w.text(body, { size: 10 })
  }
  section('common.description', listing.description)
  const featureLabels = (listing.features ?? []).map((f) => optionLabel(FEATURES, f, locale))
  if (featureLabels.length || listing.featuresDescription) {
    w.heading(t(locale, 'common.features'))
    if (featureLabels.length) w.text(featureLabels.map((f) => `• ${f}`).join('   '), { size: 10, gap: 6 })
    if (listing.featuresDescription) w.text(listing.featuresDescription, { size: 10 })
  }
  section('common.location', listing.locationDescription)

  // Energy certificate (mandatory information under GEG § 87)
  const e = listing.energy
  if (e?.certificateType) {
    w.heading(t(locale, 'common.energy'))
    const er: [string, string][] = []
    const typeKey: Record<string, MessageKey> = {
      demand: 'common.energy.demand',
      consumption: 'common.energy.consumption',
      notRequired: 'common.energy.notRequired',
      pending: 'common.energy.pending',
    }
    er.push([t(locale, 'common.energyType'), t(locale, typeKey[e.certificateType])])
    if (e.energyValue != null) er.push([t(locale, 'common.energyValue'), `${formatNumber(e.energyValue, locale, 1)} kWh/(m²·a)`])
    if (e.energyClass) er.push([t(locale, 'common.energyClass'), e.energyClass.replace('plus', '+')])
    if (e.primaryEnergySource) er.push([t(locale, 'common.energySource'), optionLabel(ENERGY_SOURCES, e.primaryEnergySource, locale)])
    if (e.buildingYear) er.push([t(locale, 'common.yearBuilt'), String(e.buildingYear)])
    if (e.validUntil) er.push([t(locale, 'common.energyValidUntil'), new Date(e.validUntil).toLocaleDateString(locale === 'de' ? 'de-DE' : 'en-GB')])
    w.facts(er, 1)
  }
  section('common.otherInfo', listing.otherInformation)
  if (p.commissionNote) section('common.commission', p.commissionNote)

  // Contact
  w.heading(t(locale, 'common.contact'))
  const agentName = agent ? [agent.firstName, agent.lastName].filter(Boolean).join(' ') : ''
  w.text([agentName, agent?.position, agency?.name].filter(Boolean).join(' · '), { size: 10.5, bold: true, gap: 2 })
  w.text([agent?.phone || agency?.phone, agent?.mobile, agent?.email || agency?.email].filter(Boolean).join(' · '), { size: 10 })

  // Gallery: remaining images and floor plans, two per page row
  const gallery = [...images.slice(1, 13), ...((listing.floorPlans ?? []).filter(isMedia) as Media[])]
  if (gallery.length) {
    w.newPage()
    const colW = (A4[0] - 2 * M - 12) / 2
    for (let i = 0; i < gallery.length; i += 2) {
      const pair = await Promise.all([embed(doc, gallery[i], 'card'), embed(doc, gallery[i + 1], 'card')])
      const heights = pair.map((img) => (img ? img.height * Math.min(colW / img.width, 220 / img.height) : 0))
      const h = Math.max(...heights)
      if (!h) continue
      w.ensure(h + 24)
      pair.forEach((img, c) => {
        if (!img) return
        const s = Math.min(colW / img.width, 220 / img.height)
        w.page.drawImage(img, { x: M + c * (colW + 12), y: w.y - img.height * s, width: img.width * s, height: img.height * s })
        const caption = gallery[i + c]?.caption
        if (caption) w.page.drawText(w.safe(caption).slice(0, 70), { x: M + c * (colW + 12), y: w.y - h - 11, size: 8, font: w.font, color: GREY })
      })
      w.y -= h + 22
    }
  }

  w.y -= 10
  w.text(t(locale, 'expose.disclaimer'), { size: 8, color: GREY })
  w.finish()
  return doc.save()
}
