import type { GlobalConfig } from 'payload'
import { adminField, anyone, admins } from '../access/roles'
import { L, opts } from '../i18n/config'

export const AgencySettings: GlobalConfig = {
  slug: 'agency-settings',
  label: L('Agentur-Einstellungen', 'Agency settings'),
  admin: { group: L('Einstellungen', 'Settings') },
  access: { read: anyone, update: admins },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: L('Firma', 'Company'),
          fields: [
            { name: 'name', type: 'text', required: true, defaultValue: 'Muster Immobilien', label: L('Firmenname', 'Company name') },
            { name: 'legalName', type: 'text', label: L('Rechtlicher Name', 'Legal name') },
            { name: 'logo', type: 'upload', relationTo: 'media', label: 'Logo' },
            {
              type: 'row',
              fields: [
                { name: 'street', type: 'text', label: L('Straße & Nr.', 'Street & no.') },
                { name: 'postalCode', type: 'text', label: L('PLZ', 'Postal code') },
                { name: 'city', type: 'text', label: L('Ort', 'City') },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'phone', type: 'text', label: L('Telefon', 'Phone') },
                { name: 'email', type: 'email', label: L('E-Mail', 'E-mail') },
                { name: 'website', type: 'text', label: L('Website', 'Website') },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'vatId', type: 'text', label: L('USt-IdNr.', 'VAT ID') },
                { name: 'tradeRegister', type: 'text', label: L('Handelsregister', 'Trade register') },
                { name: 'permit34c', type: 'text', label: L('Erlaubnis § 34c GewO (Behörde)', 'Licence § 34c GewO (authority)') },
              ],
            },
            { name: 'imprint', type: 'textarea', localized: true, label: L('Impressum', 'Legal notice') },
            { name: 'privacyPolicyUrl', type: 'text', localized: true, label: L('Datenschutz-URL', 'Privacy policy URL') },
            {
              name: 'consentText',
              type: 'textarea',
              localized: true,
              label: L('Einwilligungstext Kontaktformular', 'Contact form consent text'),
              defaultValue:
                'Ich willige ein, dass meine Angaben zur Bearbeitung meiner Anfrage gespeichert und verarbeitet werden.',
            },
          ],
        },
        {
          label: L('Website & E-Mail', 'Website & e-mail'),
          fields: [
            {
              name: 'listingUrlPattern',
              type: 'text',
              label: L('URL-Muster für Objektseiten', 'Listing page URL pattern'),
              defaultValue: 'https://www.example.com/{locale}/immobilien/{slug}',
              admin: {
                description: L(
                  'Platzhalter: {locale}, {slug}, {id}, {ref}. Wird in E-Mails und Portal-Exporten verwendet.',
                  'Placeholders: {locale}, {slug}, {id}, {ref}. Used in e-mails and portal exports.',
                ),
              },
            },
            { name: 'emailSignature', type: 'textarea', localized: true, label: L('E-Mail-Fußzeile', 'E-mail footer') },
            { name: 'defaultBuyerCommission', type: 'text', localized: true, label: L('Standard-Käuferprovision', 'Default buyer commission'), defaultValue: '3,57 % inkl. MwSt.' },
          ],
        },
        {
          label: L('Compliance', 'Compliance'),
          fields: [
            {
              name: 'amlEnforce',
              type: 'checkbox',
              defaultValue: true,
              label: L('GwG-Identifizierung erzwingen', 'Enforce AML identification'),
              admin: {
                description: L(
                  'Vorgänge können erst auf „Notartermin“, „Unterschrieben“ oder „Abgeschlossen“ gesetzt werden, wenn Käufer und Verkäufer vollständig identifiziert sind.',
                  'Deals can only be set to "notary", "signed" or "completed" when buyer and seller are fully identified.',
                ),
              },
            },
            {
              name: 'checklistReminders',
              type: 'checkbox',
              defaultValue: true,
              label: L('Erinnerungsaufgaben für fehlende Unterlagen', 'Reminder tasks for missing documents'),
              admin: { description: L('Wöchentlich (Montag) je Objekt eine Aufgabe für den Betreuer.', 'Weekly (Monday), one task per listing for its agent.') },
            },
            {
              name: 'aiPersonalData',
              type: 'checkbox',
              defaultValue: false,
              label: L('KI darf personenbezogene Daten sehen', 'AI may see personal data'),
              admin: {
                description: L(
                  'Aus: Namen, E-Mail-Adressen und Telefonnummern werden vor dem Senden an die KI (Anthropic) durch Platzhalter ersetzt. Ein: nur mit Auftragsverarbeitungsvertrag (AVV) und Hinweis in der Datenschutzerklärung.',
                  'Off: names, e-mail addresses and phone numbers are replaced by placeholders before anything is sent to the AI (Anthropic). On: only with a data processing agreement (DPA) and a note in the privacy policy.',
                ),
              },
            },
          ],
        },
        {
          label: L('Rechnungen', 'Invoices'),
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'invoicePrefix', type: 'text', defaultValue: 'RE', label: L('Nummernkreis-Präfix', 'Number prefix'), admin: { description: 'RE → RE-2027-0001' } },
                { name: 'paymentTermDays', type: 'number', defaultValue: 14, min: 0, label: L('Zahlungsziel (Tage)', 'Payment term (days)') },
                { name: 'taxNumber', type: 'text', label: L('Steuernummer', 'Tax number') },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'bankName', type: 'text', label: L('Bank', 'Bank') },
                { name: 'iban', type: 'text', label: 'IBAN' },
                { name: 'bic', type: 'text', label: 'BIC' },
              ],
            },
            { name: 'invoiceFooter', type: 'textarea', localized: true, label: L('Zusatztext auf Rechnungen', 'Extra text on invoices') },
          ],
        },
        {
          label: L('Social Media', 'Social media'),
          fields: [
            {
              name: 'socialAutoDrafts',
              type: 'checkbox',
              defaultValue: true,
              label: L('Entwürfe automatisch anlegen', 'Create drafts automatically'),
              admin: { description: L('Bei neuem Objekt, Preissenkung, Reservierung, Verkauf/Vermietung. Veröffentlicht wird erst nach Freigabe.', 'For new listings, price drops, reservations, sold/let. Nothing is posted without approval.') },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'socialChannels',
                  type: 'select',
                  hasMany: true,
                  defaultValue: ['facebook', 'instagram'],
                  label: L('Kanäle', 'Channels'),
                  options: [
                    { value: 'facebook', label: 'Facebook' },
                    { value: 'instagram', label: 'Instagram' },
                  ],
                },
                {
                  name: 'socialLanguage',
                  type: 'select',
                  defaultValue: 'de',
                  label: L('Sprache der Posts', 'Post language'),
                  options: [
                    { value: 'de', label: 'Deutsch' },
                    { value: 'en', label: 'English' },
                  ],
                },
              ],
            },
            { name: 'socialHashtags', type: 'text', label: L('Eigene Hashtags', 'Own hashtags'), admin: { placeholder: '#musterimmobilien #berlin' } },
          ],
        },
        {
          label: L('Portale', 'Portals'),
          fields: [
            { name: 'openimmoProviderId', type: 'text', label: L('OpenImmo-Anbieternummer', 'OpenImmo provider ID') },
            { name: 'openimmoAnid', type: 'text', label: 'OpenImmo ANID', access: { read: adminField } },
            { name: 'technicalEmail', type: 'email', label: L('Technische E-Mail (für Portale)', 'Technical e-mail (for portals)') },
          ],
        },
        {
          label: L('Automatisierung', 'Automation'),
          fields: [
            {
              name: 'autoMatchSearchProfiles',
              type: 'checkbox',
              defaultValue: true,
              label: L('Neue Objekte automatisch mit Suchaufträgen abgleichen', 'Match new listings against search profiles automatically'),
            },
            {
              name: 'leadAutoReply',
              type: 'checkbox',
              defaultValue: true,
              label: L('Eingangsbestätigung an Interessenten senden', 'Send acknowledgement e-mail to prospects'),
            },
            {
              name: 'valuationResult',
              type: 'select',
              defaultValue: 'range',
              label: L('Online-Bewertung: Ergebnis zeigen', 'Online valuation: show result'),
              options: opts([
                ['range', 'Preisspanne sofort zeigen und mailen', 'Show and e-mail the price range'],
                ['none', 'Kein Ergebnis – nur Rückruf', 'No result – call back only'],
              ]),
            },
            {
              name: 'applicationRetentionMonths',
              type: 'number',
              defaultValue: 6,
              min: 0,
              label: L('Aufbewahrung abgelehnter Bewerbungen (Monate)', 'Retention of rejected applications (months)'),
              admin: {
                description: L(
                  'Abgesagte, zurückgezogene und nie ausgefüllte Selbstauskünfte werden danach samt Unterlagen gelöscht. 0 = aus.',
                  'Rejected, withdrawn and never completed self-disclosures are deleted with their documents after this period. 0 = off.',
                ),
              },
            },
            {
              name: 'dataRetentionMonths',
              type: 'number',
              defaultValue: 24,
              label: L('Aufbewahrung inaktiver Interessenten (Monate)', 'Retention of inactive prospects (months)'),
              admin: {
                description: L(
                  'Kontakte ohne Aktivität, ohne Objekte und ohne aktive Suchaufträge werden danach monatlich anonymisiert. 0 = aus.',
                  'Contacts without activity, listings or active search profiles are anonymised monthly after this period. 0 = off.',
                ),
              },
            },
          ],
        },
      ],
    },
  ],
}
