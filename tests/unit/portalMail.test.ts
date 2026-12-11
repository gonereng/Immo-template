import { describe, expect, it } from 'vitest'
import { detectPortal, parsePortalEnquiry } from '../../src/services/portalMail'

// Shaped like typical portal notification e-mails. Real formats differ in details;
// compare with your own mails and extend the labels in portalMail.ts if needed.
const IS24 = {
  from: { address: 'noreply@immobilienscout24.de', name: 'ImmoScout24' },
  to: ['crm@agency.test'],
  replyTo: 'erika.muster@example.org',
  subject: 'Kontaktanfrage für Ihr Angebot „Helle 3-Zimmer-Wohnung“ (Scout-ID: 145678901)',
  messageId: '<is24-1@test>',
  text: `Sehr geehrte Damen und Herren,

Sie haben eine neue Anfrage zu Ihrem Angebot erhalten.

Scout-ID: 145678901
Ihre Objekt-Nr.: IM-2026-0001

Anrede: Frau
Vorname: Erika
Nachname: Mustermann
E-Mail: erika.muster@example.org
Telefon: 0171 2345678
Straße: Musterweg 5
PLZ/Ort: 10115 Berlin

Nachricht:
Guten Tag,
ich interessiere mich sehr für die Wohnung.
Ist eine Besichtigung am Samstag möglich?

-----------------------------------
Diese E-Mail wurde automatisch versendet.`,
}

const IMMOWELT_HTML = {
  from: { address: 'kontakt@immowelt.de' },
  to: ['crm@agency.test'],
  subject: 'Neue Anfrage zu Ihrer Immobilie',
  text: '',
  html: `<table><tr><td>Name:</td><td>Herr Max Interessent</td></tr><tr><td>E-Mail:</td><td><a href="mailto:max@example.net">max@example.net</a></td></tr>
<tr><td>Telefon:</td><td>+49 30 1234567</td></tr><tr><td>Online-ID:</td><td>2abc3de</td></tr><tr><td>Objekt:</td><td>Einfamilienhaus mit großem Garten in Potsdam</td></tr>
<tr><td>Nachricht:</td><td>I am interested, please send me the brochure. Kind regards</td></tr></table>`,
}

const KLEINANZEIGEN = {
  from: { address: 'noreply@mail.kleinanzeigen.de' },
  to: ['crm@agency.test'],
  replyTo: 'anfrage+abc123@mail.kleinanzeigen.de',
  subject: 'Nutzer-Anfrage zu deiner Anzeige „Gemütliche 2-Zimmer-Wohnung“',
  text: `Hallo, ist die Wohnung noch frei? Ich würde sie mir gerne ansehen.
Viele Grüße, Jonas
-----
Anzeigennummer: 2876543210`,
}

describe('portal enquiry e-mails', () => {
  it('detects portals by sender', () => {
    expect(detectPortal(IS24)?.source).toBe('immoscout24')
    expect(detectPortal({ from: { address: 'someone@gmail.com' }, subject: 'Frage' })).toBeNull()
  })

  it('parses an ImmoScout24 enquiry', () => {
    const e = parsePortalEnquiry(IS24)!
    expect(e).toMatchObject({
      source: 'immoscout24',
      salutation: 'ms',
      firstName: 'Erika',
      lastName: 'Mustermann',
      email: 'erika.muster@example.org',
      phone: '0171 2345678',
      street: 'Musterweg 5',
      postalCode: '10115',
      city: 'Berlin',
      externalId: '<is24-1@test>',
      locale: 'de',
    })
    expect(e.message).toBe('Guten Tag,\nich interessiere mich sehr für die Wohnung.\nIst eine Besichtigung am Samstag möglich?')
    expect(e.listingRefs).toContain('IM-2026-0001')
    expect(e.portalListingIds).toContain('145678901')
  })

  it('parses an HTML enquiry (Immowelt) and splits the name', () => {
    const e = parsePortalEnquiry(IMMOWELT_HTML)!
    expect(e).toMatchObject({ source: 'immowelt', salutation: 'mr', firstName: 'Max', lastName: 'Interessent', email: 'max@example.net', locale: 'en' })
    expect(e.portalListingIds).toContain('2abc3de')
    expect(e.listingTitle).toBe('Einfamilienhaus mit großem Garten in Potsdam')
  })

  it('uses the relay address and the free text for Kleinanzeigen', () => {
    const e = parsePortalEnquiry(KLEINANZEIGEN)!
    expect(e.email).toBe('anfrage+abc123@mail.kleinanzeigen.de')
    expect(e.message).toMatch(/^Hallo, ist die Wohnung noch frei\?/)
    expect(e.portalListingIds).toContain('2876543210')
    expect(e.listingTitle).toBe('Gemütliche 2-Zimmer-Wohnung')
  })

  it('ignores normal e-mails', () => {
    expect(parsePortalEnquiry({ from: { address: 'paul@example.com' }, to: [], subject: 'Hallo', text: 'E-Mail: paul@example.com' })).toBeNull()
  })
})
