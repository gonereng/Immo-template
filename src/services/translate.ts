/**
 * Machine translation of listing texts.
 *
 * Provider (TRANSLATION_PROVIDER = deepl | claude | test, default: auto):
 *  - deepl  : DEEPL_API_KEY (free keys ending in ":fx" use api-free.deepl.com)
 *  - claude : ANTHROPIC_API_KEY (see services/ai.ts)
 *  - test   : no external call; returns "[EN] original text" so the flow can be tried out
 * Auto picks DeepL if a key is set, else Claude, else test.
 */
import type { PayloadRequest } from 'payload'
import { CONTENT_LOCALES, DEFAULT_LOCALE, localeCodes, type Locale } from '../i18n/config'
import { slugify } from '../lib/slug'
import type { Listing } from '../payload-types'
import { aiEnabled, AiError, askClaude } from './ai'

export type TranslationProvider = 'deepl' | 'claude' | 'test'

export function translationProvider(): TranslationProvider {
  const p = process.env.TRANSLATION_PROVIDER
  if (p === 'deepl' || p === 'claude' || p === 'test') return p
  if (process.env.DEEPL_API_KEY) return 'deepl'
  if (aiEnabled()) return 'claude'
  return 'test'
}

const languageName = (code: string) => CONTENT_LOCALES.find((l) => l.code === code)?.label ?? code

async function deepl(texts: string[], from: Locale, to: Locale): Promise<string[]> {
  const key = process.env.DEEPL_API_KEY
  if (!key) throw new AiError('DEEPL_API_KEY is not set', 503)
  const host = key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com'
  const code: string = to
  const target = code === 'en' ? 'EN-GB' : code === 'pt' ? 'PT-PT' : code.toUpperCase()
  const res = await fetch(`${host}/v2/translate`, {
    method: 'POST',
    headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: texts, source_lang: from.toUpperCase(), target_lang: target, preserve_formatting: true }),
  })
  if (!res.ok) throw new AiError(`DeepL request failed (${res.status})`, 502)
  const body = (await res.json()) as { translations: { text: string }[] }
  return body.translations.map((t) => t.text)
}

async function claude(texts: string[], from: Locale, to: Locale): Promise<string[]> {
  const result = await askClaude<{ translations: string[] }>({
    system:
      `You translate real estate listing texts from ${languageName(from)} into ${languageName(to)} for a property agency website and property portals. ` +
      'Write natural, appealing marketing language as a native copywriter would, but do not add, drop or embellish any facts. ' +
      'Keep numbers, prices, areas, dates, units, reference numbers, street and place names unchanged. Keep line breaks and list formatting. ' +
      'Translate legal and commission terms by meaning (e.g. "Käuferprovision" -> "buyer\'s commission"). ' +
      'You receive a JSON array of texts; return the translations in the same order, one per input text.',
    content: JSON.stringify(texts),
    schema: {
      type: 'object',
      properties: { translations: { type: 'array', items: { type: 'string' } } },
      required: ['translations'],
      additionalProperties: false,
    },
    effort: 'low',
    maxTokens: 16000,
  })
  if (!Array.isArray(result.translations) || result.translations.length !== texts.length) {
    throw new AiError('The AI returned a different number of texts', 502)
  }
  return result.translations
}

export async function translateTexts(texts: string[], from: Locale, to: Locale): Promise<string[]> {
  if (!texts.length) return []
  const provider = translationProvider()
  if (provider === 'deepl') return deepl(texts, from, to)
  if (provider === 'claude') return claude(texts, from, to)
  return texts.map((t) => `[${to.toUpperCase()}] ${t}`)
}

/** Localized listing text fields, as paths. */
export const LISTING_TEXT_FIELDS = [
  'title',
  'shortDescription',
  'description',
  'featuresDescription',
  'locationDescription',
  'otherInformation',
  'prices.buyerCommission',
  'prices.commissionNote',
  'details.availableFrom',
  'metaTitle',
  'metaDescription',
] as const

const get = (obj: any, path: string): unknown => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
const set = (obj: any, path: string, value: unknown) => {
  const keys = path.split('.')
  let o = obj
  for (const k of keys.slice(0, -1)) o = o[k] ??= {}
  o[keys[keys.length - 1]] = value
}
const filled = (v: unknown) => typeof v === 'string' && v.trim() !== ''

export type TranslateListingResult = { locale: Locale; fields: string[]; provider: TranslationProvider }[]

/**
 * Translate a listing's texts from one language into others and save them.
 * Without `overwrite`, only empty target fields are filled.
 * The target language's `translationStatus` becomes "machine" (needs review).
 */
export async function translateListing(
  req: PayloadRequest,
  id: number | string,
  opts: { from?: Locale; to?: Locale[]; overwrite?: boolean } = {},
): Promise<TranslateListingResult> {
  const from = opts.from ?? DEFAULT_LOCALE
  const targets = (opts.to?.length ? opts.to : localeCodes).filter((l) => l !== from)
  const source = (await req.payload.findByID({ collection: 'listings', id, locale: from, fallbackLocale: false, depth: 0, req })) as Listing
  const provider = translationProvider()
  const result: TranslateListingResult = []

  for (const to of targets) {
    const target = (await req.payload.findByID({ collection: 'listings', id, locale: to, fallbackLocale: false, depth: 0, req })) as Listing
    const paths = LISTING_TEXT_FIELDS.filter((p) => filled(get(source, p)) && (opts.overwrite || !filled(get(target, p))))
    if (!paths.length) {
      result.push({ locale: to, fields: [], provider })
      continue
    }
    const translated = await translateTexts(
      paths.map((p) => String(get(source, p))),
      from,
      to,
    )
    const data: Record<string, any> = {}
    paths.forEach((p, i) => set(data, p, translated[i]))
    // keep the other (non-localized) group members as they are
    if (data.prices) data.prices = { ...target.prices, ...data.prices }
    if (data.details) data.details = { ...target.details, ...data.details }
    if (data.title && (opts.overwrite || !filled(target.slug))) {
      data.slug = `${slugify(data.title)}-${slugify(String(source.referenceNumber ?? id))}`
    }
    data.translationStatus = 'machine'
    await req.payload.update({ collection: 'listings', id, locale: to, data, depth: 0, req, context: { skipMatching: true } })
    result.push({ locale: to, fields: [...paths], provider })
  }
  return result
}
