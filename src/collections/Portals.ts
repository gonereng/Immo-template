import type { CollectionConfig, Field } from 'payload'
import { admins, adminField, isStaff } from '../access/roles'
import { L, opts } from '../i18n/config'
import { OPENIMMO_PRESETS } from '../portals/presets'

const secret = (name: string, de: string, en: string, condition: (d: any) => boolean): Field => ({
  name,
  type: 'text',
  label: L(de, en),
  // credentials are only ever readable by admins
  access: { read: adminField, update: adminField, create: adminField },
  admin: { condition },
})

const isOpenImmo = (d: any) => d?.type === 'openimmo'
const isIs24 = (d: any) => d?.type === 'immoscout24'
const isHomegate = (d: any) => d?.type === 'homegateIdx'
const isFeed = (d: any) => d?.type === 'openimmoFeed' || d?.type === 'kyero'
const usesFtp = (d: any) => isOpenImmo(d) || isHomegate(d)


/**
 * A portal connection. One record per target:
 *  - openimmo: any portal accepting OpenImmo XML via FTP/SFTP-like upload (Immowelt, Kleinanzeigen,
 *    Immonet, Homegate/IDX-gateways, regional portals, …)
 *  - immoscout24: direct ImmoScout24 REST API (OAuth 1.0a)
 */
export const Portals: CollectionConfig = {
  slug: 'portals',
  labels: { singular: L('Portal', 'Portal'), plural: L('Portale', 'Portals') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'type', 'enabled', 'testMode'],
    group: L('Portal-Sync', 'Portal sync'),
  },
  access: {
    read: ({ req }) => isStaff(req.user),
    create: admins,
    update: admins,
    delete: admins,
  },
  hooks: {
    beforeChange: [
      ({ data }) => {
        const preset = data?.type === 'openimmo' && data.preset ? OPENIMMO_PRESETS[data.preset] : null
        if (preset && !data.leadSource) data.leadSource = preset.leadSource
        if (data?.type === 'homegateIdx' && !data.leadSource) data.leadSource = 'homegate'
        if (data?.type === 'kyero' && !data.leadSource) data.leadSource = 'kyero'
        return data
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', required: true, label: L('Name', 'Name') },
    {
      name: 'type',
      type: 'select',
      required: true,
      label: L('Schnittstelle', 'Connector'),
      options: opts([
        ['openimmo', 'OpenImmo (XML/FTP)', 'OpenImmo (XML/FTP)'],
        ['immoscout24', 'ImmoScout24 REST-API', 'ImmoScout24 REST API'],
        ['openimmoFeed', 'OpenImmo-Feed (Portal ruft URL ab)', 'OpenImmo feed (portal fetches a URL)'],
        ['kyero', 'Kyero XML-Feed (v3)', 'Kyero XML feed (v3)'],
        ['homegateIdx', 'Homegate / IDX 3.01 (FTP)', 'Homegate / IDX 3.01 (FTP)'],
      ]),
      admin: {
        description: L(
          'idealista und andere Portale mit Partner-API: eigenen Connector in src/portals/ ergänzen (siehe README).',
          'idealista and other portals with a partner API: add a connector in src/portals/ (see README).',
        ),
      },
    },
    {
      name: 'preset',
      type: 'select',
      label: L('Portal-Vorlage', 'Portal preset'),
      admin: { condition: isOpenImmo, description: L('Setzt die Lead-Quelle; Zugangsdaten kommen immer vom Portal.', 'Sets the lead source; credentials always come from the portal.') },
      options: opts([
        ['immowelt', 'Immowelt', 'Immowelt'],
        ['kleinanzeigen', 'Kleinanzeigen', 'Kleinanzeigen'],
        ['willhaben', 'willhaben (AT)', 'willhaben (AT)'],
        ['regional', 'Regionales Portal', 'Regional portal'],
      ]),
    },
    { name: 'presetNote', type: 'ui', admin: { condition: isOpenImmo, components: { Field: '@/components/PortalPresetNote' } } },
    {
      name: 'leadSource',
      type: 'select',
      label: L('Lead-Quelle für Anfragen', 'Lead source for enquiries'),
      options: opts([
        ['immoscout24', 'ImmoScout24', 'ImmoScout24'],
        ['immowelt', 'Immowelt', 'Immowelt'],
        ['kleinanzeigen', 'Kleinanzeigen', 'Kleinanzeigen'],
        ['willhaben', 'willhaben', 'willhaben'],
        ['homegate', 'Homegate', 'Homegate'],
        ['kyero', 'Kyero', 'Kyero'],
        ['idealista', 'idealista', 'idealista'],
        ['otherPortal', 'Anderes Portal', 'Other portal'],
      ]),
    },
    {
      type: 'row',
      fields: [
        { name: 'enabled', type: 'checkbox', defaultValue: true, label: L('Aktiv', 'Enabled') },
        {
          name: 'testMode',
          type: 'checkbox',
          defaultValue: true,
          label: L('Testmodus (nichts wird übertragen)', 'Test mode (nothing is sent)'),
          admin: {
            description: L(
              'Exporte werden lokal unter ./var/portal-exports gespeichert statt hochgeladen.',
              'Exports are written to ./var/portal-exports instead of being uploaded.',
            ),
          },
        },
      ],
    },
    // --- OpenImmo ---
    {
      type: 'collapsible',
      label: L('FTP-Zugang', 'FTP access'),
      admin: { condition: usesFtp },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'ftpHost', type: 'text', label: L('FTP-Host', 'FTP host'), access: { read: adminField } },
            { name: 'ftpPort', type: 'number', defaultValue: 21, label: L('Port', 'Port'), access: { read: adminField } },
            { name: 'ftpSecure', type: 'checkbox', defaultValue: false, label: 'FTPS', access: { read: adminField } },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'ftpUser', type: 'text', label: L('FTP-Benutzer', 'FTP user'), access: { read: adminField } },
            secret('ftpPassword', 'FTP-Passwort', 'FTP password', usesFtp),
            { name: 'ftpDirectory', type: 'text', defaultValue: '/', label: L('Zielverzeichnis', 'Remote directory'), access: { read: adminField } },
          ],
        },
      ],
    },
    {
      name: 'providerId',
      type: 'text',
      label: L('Anbieternummer beim Portal', 'Provider ID at portal'),
      admin: {
        condition: (d: any) => usesFtp(d) || d?.type === 'openimmoFeed',
        description: L('Leer = aus Agentur-Einstellungen. Bei IDX: AGENCY_ID.', 'Empty = from agency settings. For IDX: AGENCY_ID.'),
      },
    },
    {
      name: 'idxSenderId',
      type: 'text',
      label: L('IDX Sender-ID', 'IDX sender ID'),
      admin: { condition: isHomegate, description: L('Vom Portal vergeben (SENDER_ID). Anbieternummer = AGENCY_ID.', 'Issued by the portal (SENDER_ID). Provider ID = AGENCY_ID.') },
    },
    {
      name: 'feedToken',
      type: 'text',
      label: L('Feed-Token', 'Feed token'),
      access: { read: adminField },
      admin: {
        condition: isFeed,
        description: L(
          'Teil der geheimen Feed-URL. Leeren und speichern erzeugt ein neues Token (alte URL wird ungültig).',
          'Part of the secret feed URL. Clear and save to create a new token (the old URL stops working).',
        ),
      },
      hooks: { beforeChange: [({ value }) => value || crypto.randomUUID().replace(/-/g, '')] },
    },
    {
      name: 'feedUrlInfo',
      type: 'ui',
      admin: { condition: isFeed, components: { Field: '@/components/PortalFeedUrl' } },
    },
    // --- ImmoScout24 ---
    {
      type: 'collapsible',
      label: 'ImmoScout24',
      admin: { condition: isIs24 },
      fields: [
        { name: 'is24Sandbox', type: 'checkbox', defaultValue: true, label: L('Sandbox verwenden', 'Use sandbox'), admin: { condition: isIs24 } },
        {
          type: 'row',
          fields: [
            secret('is24ConsumerKey', 'Consumer Key', 'Consumer key', isIs24),
            secret('is24ConsumerSecret', 'Consumer Secret', 'Consumer secret', isIs24),
          ],
        },
        {
          type: 'row',
          fields: [
            secret('is24AccessToken', 'Access Token', 'Access token', isIs24),
            secret('is24AccessTokenSecret', 'Access Token Secret', 'Access token secret', isIs24),
          ],
        },
        {
          name: 'is24PublishChannel',
          type: 'number',
          defaultValue: 10000,
          label: L('Publish-Channel-ID', 'Publish channel ID'),
          admin: { condition: isIs24, description: '10000 = ImmoScout24' },
        },
        {
          name: 'is24StatsPath',
          type: 'text',
          label: L('Statistik-Endpunkt (optional)', 'Statistics endpoint (optional)'),
          admin: {
            condition: isIs24,
            placeholder: '/offer/v1.0/user/me/realestate/{id}/statistics?from={from}&to={to}',
            description: L(
              'Pfad laut Ihrem IS24-API-Vertrag (relativ zu …/restapi/api). Leer = keine Abfrage; Statistiken dann per CSV-Import.',
              'Path as given in your IS24 API contract (relative to …/restapi/api). Empty = not fetched; import CSV instead.',
            ),
          },
        },
      ],
    },
    {
      name: 'inboundToken',
      type: 'text',
      label: L('Webhook-Token für eingehende Anfragen', 'Webhook token for inbound enquiries'),
      access: { read: adminField },
      admin: {
        description: L(
          'POST /api/webhooks/portal-leads/<portal-id>?token=… – z. B. aus einem E-Mail-Parser (n8n, Zapier).',
          'POST /api/webhooks/portal-leads/<portal-id>?token=… – e.g. from an e-mail parser (n8n, Zapier).',
        ),
      },
      hooks: {
        beforeChange: [({ value }) => value || crypto.randomUUID().replace(/-/g, '')],
      },
    },
  ],
}
