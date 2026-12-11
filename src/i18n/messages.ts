import type { Locale } from './config'
import { DEFAULT_LOCALE } from './config'

/**
 * Server-side message catalogue used by e-mails, the Exposé PDF and public API
 * labels. Add a new top-level key per language when you add a content locale.
 * Missing keys fall back to the default locale.
 */
const messages = {
  de: {
    'common.price': 'Preis',
    'common.priceOnRequest': 'Preis auf Anfrage',
    'common.purchasePrice': 'Kaufpreis',
    'common.coldRent': 'Kaltmiete',
    'common.totalRent': 'Warmmiete',
    'common.additionalCosts': 'Nebenkosten',
    'common.heatingCosts': 'Heizkosten',
    'common.deposit': 'Kaution',
    'common.commission': 'Käuferprovision',
    'common.livingArea': 'Wohnfläche',
    'common.usableArea': 'Nutzfläche',
    'common.plotArea': 'Grundstücksfläche',
    'common.rooms': 'Zimmer',
    'common.bedrooms': 'Schlafzimmer',
    'common.bathrooms': 'Badezimmer',
    'common.floor': 'Etage',
    'common.yearBuilt': 'Baujahr',
    'common.availableFrom': 'Verfügbar ab',
    'common.reference': 'Objekt-Nr.',
    'common.location': 'Lage',
    'common.description': 'Objektbeschreibung',
    'common.features': 'Ausstattung',
    'common.otherInfo': 'Sonstiges',
    'common.contact': 'Ihr Ansprechpartner',
    'common.energy': 'Energieausweis',
    'common.energyType': 'Ausweisart',
    'common.energyValue': 'Energiekennwert',
    'common.energyClass': 'Energieeffizienzklasse',
    'common.energySource': 'Wesentlicher Energieträger',
    'common.energyValidUntil': 'Gültig bis',
    'common.energy.demand': 'Bedarfsausweis',
    'common.energy.consumption': 'Verbrauchsausweis',
    'common.energy.notRequired': 'Nicht erforderlich',
    'common.energy.pending': 'Liegt zur Besichtigung vor',
    'common.forSale': 'Zum Kauf',
    'common.forRent': 'Zur Miete',
    'expose.title': 'Exposé',
    'expose.disclaimer':
      'Alle Angaben beruhen auf Informationen des Eigentümers. Für die Richtigkeit und Vollständigkeit wird keine Gewähr übernommen.',
    'mail.greeting': 'Guten Tag {name},',
    'mail.greetingAnon': 'Guten Tag,',
    'mail.regards': 'Mit freundlichen Grüßen',
    'mail.leadAck.subject': 'Ihre Anfrage{listing} – vielen Dank',
    'mail.leadAck.body':
      'vielen Dank für Ihre Anfrage{listing}. Wir haben Ihre Nachricht erhalten und melden uns schnellstmöglich bei Ihnen.',
    'mail.newLead.subject': 'Neue Anfrage: {name}{listing}',
    'mail.newLead.body': 'Es ist eine neue Anfrage eingegangen (Quelle: {source}).',
    'mail.viewing.subject': 'Besichtigungstermin: {listing}',
    'mail.viewing.body':
      'hiermit bestätigen wir Ihren Besichtigungstermin für „{listing}“ am {date}. Den Termin finden Sie auch im Anhang als Kalendereintrag.',
    'mail.viewing.cancelled.subject': 'Besichtigung abgesagt: {listing}',
    'mail.viewing.cancelled.body': 'Ihr Besichtigungstermin für „{listing}“ am {date} wurde leider abgesagt.',
    'mail.viewing.reminder.subject': 'Erinnerung: Besichtigung {listing}',
    'mail.viewing.reminder.body': 'wir freuen uns auf Ihren Besuch und erinnern Sie an Ihren Besichtigungstermin für „{listing}“ am {date}.',
    'mail.viewing.cancelHint': 'Sie können den Termin nicht wahrnehmen? Dann sagen Sie ihn bitte kurz ab, damit andere Interessenten nachrücken können.',
    'mail.viewing.cancelButton': 'Termin absagen',
    'mail.booking.agent.subject': 'Online-Buchung: {name} – {listing}, {date}',
    'mail.booking.agent.cancelled': 'Abgesagt durch Interessent: {name} – {listing}, {date}',
    'sms.viewing.reminder': 'Erinnerung: Besichtigung „{listing}“ {date}, {location}. Absagen: {url}',
    'booking.cancel.title': 'Besichtigung absagen',
    'booking.cancel.question': 'Möchten Sie Ihren Besichtigungstermin für „{listing}“ am {date} absagen?',
    'booking.cancel.button': 'Ja, Termin absagen',
    'booking.cancel.done': 'Ihr Termin wurde abgesagt. Vielen Dank für Ihre Rückmeldung.',
    'booking.cancel.invalid': 'Dieser Link ist ungültig oder der Termin wurde bereits abgesagt.',
    'booking.cancel.past': 'Dieser Termin liegt in der Vergangenheit.',
    'mail.match.subject': 'Neues Angebot passend zu Ihrem Suchauftrag',
    'mail.match.body':
      'zu Ihrem Suchauftrag gibt es ein neues Angebot, das Sie interessieren könnte:',
    'mail.match.unsubscribe': 'Sie erhalten diese E-Mail, weil Sie einen Suchauftrag bei uns angelegt haben. Antworten Sie einfach auf diese E-Mail, um ihn zu beenden.',
    'mail.details': 'Details ansehen',
    'report.subject': 'Vermarktungsbericht: {listing}',
    'report.intro': 'hier ist der aktuelle Stand der Vermarktung Ihrer Immobilie „{listing}“ ({ref}) für den Zeitraum {from} bis {to}.',
    'report.overview': 'Überblick',
    'report.col.period': 'Zeitraum',
    'report.col.total': 'Gesamt',
    'report.views': 'Aufrufe',
    'report.enquiries': 'Anfragen',
    'report.viewingsDone': 'Durchgeführte Besichtigungen',
    'report.viewingsUpcoming': 'Geplante Besichtigungen',
    'report.daysOnMarket': 'Tage in der Vermarktung',
    'report.byChannel': 'Aufrufe nach Kanal (Zeitraum)',
    'report.bySource': 'Anfragen nach Herkunft (Zeitraum)',
    'report.feedback': 'Rückmeldungen aus Besichtigungen',
    'report.noFeedback': 'Im Berichtszeitraum gab es keine Besichtigungen mit Rückmeldung.',
    'report.interest.high': 'hohes Interesse',
    'report.interest.medium': 'mittleres Interesse',
    'report.interest.low': 'geringes Interesse',
    'report.interest.none': 'kein Interesse',
    'report.outro': 'Bei Fragen zum Bericht oder zur weiteren Vermarktung melden Sie sich gern bei uns.',
    'report.channel.website': 'Unsere Website',
    'report.noData': 'Keine Daten',
  },
  en: {
    'common.price': 'Price',
    'common.priceOnRequest': 'Price on request',
    'common.purchasePrice': 'Purchase price',
    'common.coldRent': 'Base rent',
    'common.totalRent': 'Total rent',
    'common.additionalCosts': 'Service charges',
    'common.heatingCosts': 'Heating costs',
    'common.deposit': 'Deposit',
    'common.commission': "Buyer's commission",
    'common.livingArea': 'Living area',
    'common.usableArea': 'Usable area',
    'common.plotArea': 'Plot area',
    'common.rooms': 'Rooms',
    'common.bedrooms': 'Bedrooms',
    'common.bathrooms': 'Bathrooms',
    'common.floor': 'Floor',
    'common.yearBuilt': 'Year built',
    'common.availableFrom': 'Available from',
    'common.reference': 'Ref. no.',
    'common.location': 'Location',
    'common.description': 'Description',
    'common.features': 'Features',
    'common.otherInfo': 'Other information',
    'common.contact': 'Your contact',
    'common.energy': 'Energy certificate',
    'common.energyType': 'Certificate type',
    'common.energyValue': 'Energy value',
    'common.energyClass': 'Energy efficiency class',
    'common.energySource': 'Main energy source',
    'common.energyValidUntil': 'Valid until',
    'common.energy.demand': 'Energy demand certificate',
    'common.energy.consumption': 'Energy consumption certificate',
    'common.energy.notRequired': 'Not required',
    'common.energy.pending': 'Available at viewing',
    'common.forSale': 'For sale',
    'common.forRent': 'For rent',
    'expose.title': 'Property brochure',
    'expose.disclaimer':
      "All information is based on details provided by the owner. No liability is accepted for its accuracy or completeness.",
    'mail.greeting': 'Dear {name},',
    'mail.greetingAnon': 'Hello,',
    'mail.regards': 'Kind regards',
    'mail.leadAck.subject': 'Your enquiry{listing} – thank you',
    'mail.leadAck.body':
      'thank you for your enquiry{listing}. We have received your message and will get back to you as soon as possible.',
    'mail.newLead.subject': 'New enquiry: {name}{listing}',
    'mail.newLead.body': 'A new enquiry has arrived (source: {source}).',
    'mail.viewing.subject': 'Viewing appointment: {listing}',
    'mail.viewing.body':
      'we are pleased to confirm your viewing of "{listing}" on {date}. A calendar entry is attached.',
    'mail.viewing.cancelled.subject': 'Viewing cancelled: {listing}',
    'mail.viewing.cancelled.body': 'Unfortunately your viewing of "{listing}" on {date} has been cancelled.',
    'mail.viewing.reminder.subject': 'Reminder: viewing {listing}',
    'mail.viewing.reminder.body': 'we look forward to seeing you and would like to remind you of your viewing of "{listing}" on {date}.',
    'mail.viewing.cancelHint': "Can't make it? Please cancel the appointment so that other prospects can take your place.",
    'mail.viewing.cancelButton': 'Cancel appointment',
    'mail.booking.agent.subject': 'Online booking: {name} – {listing}, {date}',
    'mail.booking.agent.cancelled': 'Cancelled by prospect: {name} – {listing}, {date}',
    'sms.viewing.reminder': 'Reminder: viewing "{listing}" {date}, {location}. Cancel: {url}',
    'booking.cancel.title': 'Cancel viewing',
    'booking.cancel.question': 'Would you like to cancel your viewing of "{listing}" on {date}?',
    'booking.cancel.button': 'Yes, cancel the appointment',
    'booking.cancel.done': 'Your appointment has been cancelled. Thank you for letting us know.',
    'booking.cancel.invalid': 'This link is invalid or the appointment has already been cancelled.',
    'booking.cancel.past': 'This appointment is in the past.',
    'mail.match.subject': 'A new property matching your search',
    'mail.match.body': 'a new property matching your saved search has just been listed:',
    'mail.match.unsubscribe': 'You receive this e-mail because you saved a search with us. Simply reply to this e-mail to stop it.',
    'mail.details': 'View details',
    'report.subject': 'Marketing report: {listing}',
    'report.intro': 'here is the latest marketing update for your property "{listing}" ({ref}) for the period {from} to {to}.',
    'report.overview': 'Overview',
    'report.col.period': 'Period',
    'report.col.total': 'Total',
    'report.views': 'Views',
    'report.enquiries': 'Enquiries',
    'report.viewingsDone': 'Viewings held',
    'report.viewingsUpcoming': 'Viewings scheduled',
    'report.daysOnMarket': 'Days on the market',
    'report.byChannel': 'Views by channel (period)',
    'report.bySource': 'Enquiries by source (period)',
    'report.feedback': 'Feedback from viewings',
    'report.noFeedback': 'There were no viewings with feedback in this period.',
    'report.interest.high': 'high interest',
    'report.interest.medium': 'medium interest',
    'report.interest.low': 'low interest',
    'report.interest.none': 'no interest',
    'report.outro': 'If you have any questions about this report or the marketing, please get in touch.',
    'report.channel.website': 'Our website',
    'report.noData': 'No data',
  },
} satisfies Record<Locale, Record<string, string>>

export type MessageKey = keyof (typeof messages)['de']

export function t(locale: Locale, key: MessageKey, vars: Record<string, string | number> = {}): string {
  const dict = (messages as Record<string, Record<string, string>>)[locale] ?? messages[DEFAULT_LOCALE]
  const template = dict[key] ?? messages[DEFAULT_LOCALE][key] ?? key
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (vars[k] !== undefined ? String(vars[k]) : ''))
}

export function formatMoney(value: number | null | undefined, locale: Locale, currency = 'EUR'): string {
  if (value === null || value === undefined) return ''
  return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatNumber(value: number | null | undefined, locale: Locale, digits = 0): string {
  if (value === null || value === undefined) return ''
  return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', { maximumFractionDigits: digits }).format(value)
}

export function formatDateTime(value: string | Date, locale: Locale, timeZone = process.env.TZ_DISPLAY || 'Europe/Berlin'): string {
  return new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(value))
}

export function formatDate(value: string | Date, locale: Locale, timeZone = process.env.TZ_DISPLAY || 'Europe/Berlin'): string {
  return new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeZone }).format(new Date(value))
}
