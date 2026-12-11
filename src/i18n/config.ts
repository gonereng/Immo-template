/**
 * Language configuration.
 *
 * - CONTENT_LOCALES: languages listing texts, SEO fields and e-mails can be written in.
 *   Add a language here (e.g. { code: 'fr', label: 'Français' }) and it appears
 *   everywhere: admin, REST/GraphQL (?locale=fr), public API, Exposé, e-mails.
 * - The admin UI language is chosen per user (Payload i18n, see payload.config.ts).
 */
export const CONTENT_LOCALES = [
  { code: 'de', label: 'Deutsch' },
  { code: 'en', label: 'English' },
] as const

export type Locale = (typeof CONTENT_LOCALES)[number]['code']

export const DEFAULT_LOCALE: Locale = 'de'

export const localeCodes = CONTENT_LOCALES.map((l) => l.code) as Locale[]

export function resolveLocale(input?: string | null): Locale {
  if (!input) return DEFAULT_LOCALE
  const short = input.toLowerCase().slice(0, 2)
  return (localeCodes as string[]).includes(short) ? (short as Locale) : DEFAULT_LOCALE
}

/** Admin label helper: L('Objekt', 'Listing') -> { de, en } */
export const L = (de: string, en: string) => ({ de, en })

/** Build select options with translated labels. */
export const opts = (items: [value: string, de: string, en: string][]) =>
  items.map(([value, de, en]) => ({ value, label: { de, en } }))
