import type { Locale } from '../i18n/config'

/**
 * Contract templates for the built-in e-signature. They are sensible starting points for a
 * German agency, NOT legal advice: have your lawyer check them and adapt them to your business.
 * Staff can edit the text of every request before sending it.
 */
export type SignatureKind = 'buyerAgreement' | 'sellerMandate' | 'viewingConfirmation' | 'reservation' | 'custom'

export type TemplateContext = {
  agency: { name: string; address: string; phone?: string | null; email?: string | null }
  signer: { name: string; address?: string | null }
  listing?: {
    title?: string | null
    reference?: string | null
    address?: string | null
    marketingType?: 'sale' | 'rent' | null
    price?: string | null
    buyerCommission?: string | null
    sellerCommission?: string | null
    mandateType?: string | null
    mandateStart?: string | null
    mandateEnd?: string | null
  } | null
  date: string
}

const line = (label: string, v?: string | null) => (v ? `${label}: ${v}` : null)
const join = (parts: (string | null | false | undefined)[]) => parts.filter((p) => p !== null && p !== false && p !== undefined).join('\n')

export function templateTitle(kind: SignatureKind, locale: Locale, ctx: TemplateContext): string {
  const ref = ctx.listing?.reference ? ` – ${ctx.listing.reference}` : ''
  const de: Record<SignatureKind, string> = {
    buyerAgreement: `Maklervertrag (Kaufinteressent)${ref}`,
    sellerMandate: `Maklerauftrag (Verkauf)${ref}`,
    viewingConfirmation: `Nachweis- und Provisionsbestätigung${ref}`,
    reservation: `Reservierungsvereinbarung${ref}`,
    custom: `Vereinbarung${ref}`,
  }
  const en: Record<SignatureKind, string> = {
    buyerAgreement: `Brokerage agreement (prospective buyer)${ref}`,
    sellerMandate: `Brokerage mandate (sale)${ref}`,
    viewingConfirmation: `Confirmation of introduction and commission${ref}`,
    reservation: `Reservation agreement${ref}`,
    custom: `Agreement${ref}`,
  }
  return (locale === 'de' ? de : en)[kind]
}

export function templateBody(kind: SignatureKind, locale: Locale, ctx: TemplateContext): string {
  const l = ctx.listing ?? {}
  const a = ctx.agency
  if (locale === 'de') {
    const parties = join([
      'zwischen',
      `${ctx.signer.name}${ctx.signer.address ? `, ${ctx.signer.address}` : ''}`,
      kind === 'sellerMandate' ? '– nachfolgend „Auftraggeber“ –' : '– nachfolgend „Interessent“ –',
      'und',
      `${a.name}, ${a.address}`,
      '– nachfolgend „Makler“ –',
    ])
    const object = join([line('Objekt', l.title), line('Objekt-Nr.', l.reference), line('Lage', l.address), line(l.marketingType === 'rent' ? 'Miete' : 'Kaufpreis', l.price)])
    switch (kind) {
      case 'buyerAgreement':
        return join([
          parties,
          '',
          '§ 1 Gegenstand',
          `Der Makler weist dem Interessenten die Gelegenheit zum ${l.marketingType === 'rent' ? 'Abschluss eines Mietvertrags' : 'Erwerb'} über folgendes Objekt nach bzw. vermittelt diesen:`,
          object,
          '',
          '§ 2 Provision',
          `Kommt ein Hauptvertrag über das Objekt zustande, zahlt der Interessent dem Makler eine Provision von ${l.buyerCommission || '[Provision]'}. Der Anspruch entsteht mit Abschluss des Hauptvertrags und ist dann fällig. Bei Wohnungen und Einfamilienhäusern gelten zugunsten von Verbrauchern die §§ 656a–656d BGB (Textform; Provision höchstens in gleicher Höhe wie die des Verkäufers).`,
          '',
          '§ 3 Vertraulichkeit',
          'Der Interessent behandelt alle Objektinformationen vertraulich und gibt sie nicht ohne Zustimmung des Maklers an Dritte weiter. Ist ihm das Objekt bereits bekannt (Vorkenntnis), teilt er dies dem Makler unverzüglich, spätestens innerhalb von 3 Werktagen nach Erhalt der Informationen, in Textform mit.',
          '',
          '§ 4 Sonstiges',
          'Änderungen und Ergänzungen bedürfen der Textform. Sollte eine Bestimmung unwirksam sein, bleibt der Vertrag im Übrigen wirksam.',
          '',
          `${a.name}, ${ctx.date}`,
        ])
      case 'sellerMandate':
        return join([
          parties,
          '',
          '§ 1 Auftrag',
          `Der Auftraggeber beauftragt den Makler mit dem Nachweis und/oder der Vermittlung eines ${l.marketingType === 'rent' ? 'Mieters' : 'Käufers'} für folgendes Objekt:`,
          object,
          '',
          '§ 2 Art und Laufzeit',
          line('Art des Auftrags', l.mandateType) ?? 'Art des Auftrags: einfacher Maklerauftrag',
          `Laufzeit: ${l.mandateStart || ctx.date} bis ${l.mandateEnd || '[Ende]'}. Danach verlängert sich der Auftrag nicht automatisch.`,
          '',
          '§ 3 Provision',
          `Der Auftraggeber zahlt dem Makler bei Abschluss des Hauptvertrags eine Provision von ${l.sellerCommission || '[Provision]'}. Bei Wohnungen und Einfamilienhäusern und einem Käufer, der Verbraucher ist, gilt § 656c/§ 656d BGB.`,
          '',
          '§ 4 Pflichten',
          'Der Makler bewirbt das Objekt (u. a. Internetportale, eigene Website, Interessentenkartei) und informiert den Auftraggeber regelmäßig über den Stand. Der Auftraggeber stellt die erforderlichen Unterlagen (u. a. Energieausweis, Grundbuchauszug, Grundrisse) zur Verfügung.',
          '',
          '§ 5 Sonstiges',
          'Änderungen und Ergänzungen bedürfen der Textform. Sollte eine Bestimmung unwirksam sein, bleibt der Vertrag im Übrigen wirksam.',
          '',
          `${a.name}, ${ctx.date}`,
        ])
      case 'viewingConfirmation':
        return join([
          `Hiermit bestätige ich, ${ctx.signer.name}, dass mir die ${a.name} folgendes Objekt nachgewiesen hat:`,
          '',
          object,
          '',
          `Mir ist bekannt, dass bei Abschluss eines Hauptvertrags über dieses Objekt eine Provision von ${l.buyerCommission || '[Provision]'} an die ${a.name} fällig wird. Das Objekt war mir vorher nicht bekannt.`,
          '',
          `Datum: ${ctx.date}`,
        ])
      case 'reservation':
        return join([
          parties,
          '',
          '§ 1 Reservierung',
          'Der Makler wird das folgende Objekt für den Interessenten bis zum [Datum] reservieren und es in dieser Zeit keinem anderen Interessenten anbieten, soweit der Eigentümer zustimmt:',
          object,
          '',
          '§ 2 Kein Erwerbszwang',
          'Der Interessent ist nicht verpflichtet, das Objekt zu erwerben. Eine Reservierungsgebühr wird nicht erhoben.',
          '',
          `${a.name}, ${ctx.date}`,
        ])
      default:
        return join([parties, '', object, '', '[Text]', '', `${a.name}, ${ctx.date}`])
    }
  }

  const parties = join([
    'between',
    `${ctx.signer.name}${ctx.signer.address ? `, ${ctx.signer.address}` : ''}`,
    kind === 'sellerMandate' ? '("Client")' : '("Prospect")',
    'and',
    `${a.name}, ${a.address}`,
    '("Agent")',
  ])
  const object = join([line('Property', l.title), line('Reference', l.reference), line('Location', l.address), line(l.marketingType === 'rent' ? 'Rent' : 'Price', l.price)])
  switch (kind) {
    case 'buyerAgreement':
      return join([
        parties,
        '',
        '1. Subject',
        `The Agent introduces the Prospect to, and/or negotiates, the opportunity to ${l.marketingType === 'rent' ? 'rent' : 'buy'} the following property:`,
        object,
        '',
        '2. Commission',
        `If a main contract for the property is concluded, the Prospect pays the Agent a commission of ${l.buyerCommission || '[commission]'}. The claim arises and is due when the main contract is concluded. For apartments and single-family houses, sections 656a–656d of the German Civil Code (BGB) apply in favour of consumers.`,
        '',
        '3. Confidentiality',
        'The Prospect treats all information about the property as confidential and does not pass it on without the Agent\'s consent. If the Prospect already knew of the property, they inform the Agent in text form within 3 working days of receiving the information.',
        '',
        '4. Miscellaneous',
        'Changes must be made in text form. If a provision is invalid, the rest of the contract remains valid. German law applies; the German version prevails.',
        '',
        `${a.name}, ${ctx.date}`,
      ])
    case 'sellerMandate':
      return join([
        parties,
        '',
        '1. Mandate',
        `The Client instructs the Agent to find and/or negotiate with a ${l.marketingType === 'rent' ? 'tenant' : 'buyer'} for the following property:`,
        object,
        '',
        '2. Type and term',
        line('Type of mandate', l.mandateType) ?? 'Type of mandate: simple mandate',
        `Term: ${l.mandateStart || ctx.date} to ${l.mandateEnd || '[end]'}. It does not renew automatically.`,
        '',
        '3. Commission',
        `On conclusion of the main contract the Client pays the Agent a commission of ${l.sellerCommission || '[commission]'}. Sections 656c/656d BGB apply for apartments and houses sold to a consumer.`,
        '',
        '4. Duties',
        'The Agent markets the property (portals, own website, prospect database) and reports regularly. The Client provides the necessary documents (energy certificate, land register extract, floor plans).',
        '',
        '5. Miscellaneous',
        'Changes must be made in text form. If a provision is invalid, the rest of the contract remains valid. German law applies; the German version prevails.',
        '',
        `${a.name}, ${ctx.date}`,
      ])
    case 'viewingConfirmation':
      return join([
        `I, ${ctx.signer.name}, confirm that ${a.name} introduced me to the following property:`,
        '',
        object,
        '',
        `I understand that if I conclude a main contract for this property, a commission of ${l.buyerCommission || '[commission]'} is payable to ${a.name}. I did not know of the property before.`,
        '',
        `Date: ${ctx.date}`,
      ])
    case 'reservation':
      return join([
        parties,
        '',
        '1. Reservation',
        'With the owner\'s consent, the Agent reserves the following property for the Prospect until [date] and does not offer it to other prospects during that time:',
        object,
        '',
        '2. No obligation to buy',
        'The Prospect is not obliged to acquire the property. No reservation fee is charged.',
        '',
        `${a.name}, ${ctx.date}`,
      ])
    default:
      return join([parties, '', object, '', '[Text]', '', `${a.name}, ${ctx.date}`])
  }
}

/** Withdrawal notice for services (model text, Annex 1 to Art. 246a § 1 EGBGB) and model withdrawal form. */
export function withdrawalText(locale: Locale, ctx: TemplateContext): string {
  const who = [ctx.agency.name, ctx.agency.address, ctx.agency.phone, ctx.agency.email].filter(Boolean).join(', ')
  if (locale === 'de') {
    return join([
      'WIDERRUFSBELEHRUNG',
      '',
      'Widerrufsrecht',
      'Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag des Vertragsabschlusses.',
      `Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (${who}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder eine E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.`,
      'Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.',
      '',
      'Folgen des Widerrufs',
      'Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.',
      'Haben Sie verlangt, dass die Dienstleistungen während der Widerrufsfrist beginnen sollen, so haben Sie uns einen angemessenen Betrag zu zahlen, der dem Anteil der bis zu dem Zeitpunkt, zu dem Sie uns von der Ausübung des Widerrufsrechts hinsichtlich dieses Vertrags unterrichten, bereits erbrachten Dienstleistungen im Vergleich zum Gesamtumfang der im Vertrag vorgesehenen Dienstleistungen entspricht.',
      '',
      'MUSTER-WIDERRUFSFORMULAR',
      '(Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.)',
      `– An ${who}:`,
      '– Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über die Erbringung der folgenden Dienstleistung (*):',
      '– Bestellt am (*)/erhalten am (*):',
      '– Name des/der Verbraucher(s):',
      '– Anschrift des/der Verbraucher(s):',
      '– Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier):',
      '– Datum:',
      '(*) Unzutreffendes streichen.',
    ])
  }
  return join([
    'WITHDRAWAL NOTICE',
    '',
    'Right of withdrawal',
    'You have the right to withdraw from this contract within fourteen days without giving any reason. The withdrawal period expires fourteen days after the day the contract is concluded.',
    `To exercise the right of withdrawal, you must inform us (${who}) of your decision to withdraw from this contract by an unequivocal statement (e.g. a letter sent by post or an e-mail). You may use the attached model withdrawal form, but it is not obligatory.`,
    'To meet the withdrawal deadline, it is sufficient for you to send your communication concerning your exercise of the right of withdrawal before the withdrawal period has expired.',
    '',
    'Effects of withdrawal',
    'If you withdraw from this contract, we shall reimburse to you all payments received from you without undue delay and in any event not later than fourteen days from the day on which we are informed about your decision to withdraw from this contract. We will carry out such reimbursement using the same means of payment as you used for the initial transaction, unless you have expressly agreed otherwise; in any event, you will not incur any fees as a result of such reimbursement.',
    'If you requested that the services begin during the withdrawal period, you shall pay us an amount which is in proportion to what has been provided until you have communicated to us your withdrawal from this contract, in comparison with the full coverage of the contract.',
    '',
    'MODEL WITHDRAWAL FORM',
    '(Complete and return this form only if you wish to withdraw from the contract.)',
    `– To ${who}:`,
    '– I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract for the provision of the following service (*):',
    '– Ordered on (*)/received on (*):',
    '– Name of consumer(s):',
    '– Address of consumer(s):',
    '– Signature of consumer(s) (only if this form is notified on paper):',
    '– Date:',
    '(*) Delete as appropriate.',
  ])
}

/** § 356 (4) BGB: consumer asks the agent to start before the withdrawal period ends. */
export function earlyStartText(locale: Locale) {
  return locale === 'de'
    ? 'Ich verlange ausdrücklich, dass Sie vor Ablauf der Widerrufsfrist mit der Ausführung der beauftragten Dienstleistung beginnen. Mir ist bekannt, dass ich mein Widerrufsrecht bei vollständiger Vertragserfüllung durch Sie verliere.'
    : 'I expressly request that you begin providing the service before the withdrawal period ends. I understand that I lose my right of withdrawal once you have fully performed the contract.'
}
