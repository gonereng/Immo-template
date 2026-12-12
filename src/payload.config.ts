import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { de } from '@payloadcms/translations/languages/de'
import { en } from '@payloadcms/translations/languages/en'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { Activities } from './collections/Activities'
import { Contacts } from './collections/Contacts'
import { Documents } from './collections/Documents'
import { Leads } from './collections/Leads'
import { Listings } from './collections/Listings'
import { ListingStats } from './collections/ListingStats'
import { CalendarBusy } from './collections/CalendarBusy'
import { ViewingSlots } from './collections/ViewingSlots'
import { EmailTemplates } from './collections/EmailTemplates'
import { Messages } from './collections/Messages'
import { Valuations } from './collections/Valuations'
import { Applications } from './collections/Applications'
import { Deals } from './collections/Deals'
import { Invoices } from './collections/Invoices'
import { SocialPosts } from './collections/SocialPosts'
import { Newsletters } from './collections/Newsletters'
import { SignatureRequests } from './collections/SignatureRequests'
import { KycChecks } from './collections/KycChecks'
import { NewsletterSubscribers } from './collections/NewsletterSubscribers'
import { MarketPrices } from './collections/MarketPrices'
import { Media } from './collections/Media'
import { PortalPublications } from './collections/PortalPublications'
import { Portals } from './collections/Portals'
import { SearchProfiles } from './collections/SearchProfiles'
import { Tasks } from './collections/Tasks'
import { Users } from './collections/Users'
import { Viewings } from './collections/Viewings'
import { publicEndpoints } from './endpoints/public'
import { feedEndpoint } from './endpoints/feeds'
import { agentAppEndpoints } from './endpoints/agentApp'
import { rootStaffEndpoints } from './endpoints/staff'
import { calendarEndpoints } from './endpoints/calendar'
import { bookingPublicEndpoints } from './endpoints/booking'
import { applicationPublicEndpoints } from './endpoints/applications'
import { newsletterPublicEndpoints } from './endpoints/newsletter'
import { signPublicEndpoints } from './endpoints/signs'
import { signaturePublicEndpoints } from './endpoints/signatures'
import { AgencySettings } from './globals/AgencySettings'
import { CONTENT_LOCALES, DEFAULT_LOCALE } from './i18n/config'
import { jobs } from './jobs'
import { migrations } from './migrations'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const serverURL = process.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3000'
/** Origins allowed to call the API from a browser (your Astro site, preview deployments, …) */
const frontendOrigins = (process.env.FRONTEND_URLS || process.env.FRONTEND_URL || 'http://localhost:4321')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const useS3 = Boolean(process.env.S3_BUCKET)

export default buildConfig({
  serverURL,
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    meta: { titleSuffix: ' – Immo Backend' },
    components: {
      beforeDashboard: ['@/components/DashboardStats'],
      afterNavLinks: ['@/components/AnalyticsNavLink'],
      views: {
        analytics: { Component: '@/components/AnalyticsView', path: '/analytics' },
      },
    },
    dateFormat: 'dd.MM.yyyy HH:mm',
  },
  // Admin UI languages (each user can switch in their account settings)
  i18n: {
    supportedLanguages: { de, en },
    fallbackLanguage: 'de',
  },
  // Content languages (translatable fields)
  localization: {
    locales: CONTENT_LOCALES.map((l) => ({ code: l.code, label: l.label })),
    defaultLocale: DEFAULT_LOCALE,
    fallback: true,
  },
  collections: [
    Listings,
    ListingStats,
    Leads,
    Contacts,
    Viewings,
    ViewingSlots,
    CalendarBusy,
    Tasks,
    SearchProfiles,
    Activities,
    Messages,
    Valuations,
    Applications,
    Deals,
    Invoices,
    SignatureRequests,
    KycChecks,
    SocialPosts,
    Newsletters,
    NewsletterSubscribers,
    MarketPrices,
    EmailTemplates,
    Portals,
    PortalPublications,
    Media,
    Documents,
    Users,
  ],
  globals: [AgencySettings],
  endpoints: [...publicEndpoints, feedEndpoint, ...agentAppEndpoints, ...bookingPublicEndpoints, ...applicationPublicEndpoints, ...newsletterPublicEndpoints, ...signPublicEndpoints, ...signaturePublicEndpoints, ...rootStaffEndpoints, ...calendarEndpoints],
  cors: [serverURL, ...frontendOrigins],
  csrf: [serverURL, ...frontendOrigins],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URL || '' },
    // dev: schema is pushed automatically; production: run migrations (see README)
    push: process.env.NODE_ENV !== 'production' && process.env.DB_PUSH !== 'false',
    prodMigrations: migrations,
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  email: process.env.SMTP_HOST
    ? nodemailerAdapter({
        defaultFromAddress: process.env.EMAIL_FROM || 'noreply@example.com',
        defaultFromName: process.env.EMAIL_FROM_NAME || 'Immobilien',
        transportOptions: {
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: process.env.SMTP_SECURE === 'true',
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
        },
      })
    : undefined, // no SMTP configured → Payload logs e-mails to the console
  jobs,
  sharp,
  graphQL: { disable: process.env.DISABLE_GRAPHQL === 'true' },
  plugins: [
    s3Storage({
      enabled: useS3,
      collections: { media: true, documents: { signedDownloads: true } },
      bucket: process.env.S3_BUCKET || '',
      config: {
        region: process.env.S3_REGION || 'eu-central-1',
        endpoint: process.env.S3_ENDPOINT || undefined,
        forcePathStyle: Boolean(process.env.S3_ENDPOINT),
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
        },
      },
    }),
  ],
})
