import type { CollectionConfig, Field } from 'payload'
import { admins, adminField, isStaff } from '../access/roles'
import { L, opts } from '../i18n/config'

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
      ]),
    },
    {
      name: 'leadSource',
      type: 'select',
      label: L('Lead-Quelle für Anfragen', 'Lead source for enquiries'),
      options: opts([
        ['immoscout24', 'ImmoScout24', 'ImmoScout24'],
        ['immowelt', 'Immowelt', 'Immowelt'],
        ['kleinanzeigen', 'Kleinanzeigen', 'Kleinanzeigen'],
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
      label: 'OpenImmo',
      admin: { condition: isOpenImmo },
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
            secret('ftpPassword', 'FTP-Passwort', 'FTP password', isOpenImmo),
            { name: 'ftpDirectory', type: 'text', defaultValue: '/', label: L('Zielverzeichnis', 'Remote directory'), access: { read: adminField } },
          ],
        },
        {
          name: 'providerId',
          type: 'text',
          label: L('Anbieternummer beim Portal', 'Provider ID at portal'),
          admin: { description: L('Leer = aus Agentur-Einstellungen', 'Empty = from agency settings') },
        },
      ],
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
