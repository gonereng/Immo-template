import fs from 'fs/promises'
import path from 'path'
import type { JobsConfig } from 'payload'
import { DOCUMENTS_DIR } from '../collections/Documents'
import { isStaff } from '../access/roles'
import { runRetention } from '../services/gdpr'
import { purgeApplications } from '../services/applications'
import { generateInvoicePdf, runInvoiceOverdue } from '../services/invoices'
import { purgePendingSubscribers, runNewsletterBatch } from '../services/newsletter'
import { runSignatureExpiry } from '../services/signatures'
import { runChecklistReminders } from '../services/documentChecklist'
import { runPortalStats } from '../services/portalStats'
import { purgeExpiredKyc } from '../services/kyc'
import { DOCUMENT_TYPES } from '../collections/Documents'
import { createSocialDraft, runScheduledSocialPosts, type SocialKind } from '../services/social'
import { runOwnerReports } from '../services/ownerReport'
import { importAllExternalCalendars } from '../services/calendar'
import { runViewingReminders } from '../services/booking'
import { runMatchingForListing, runMatchingForProfile } from '../services/matching'
import { syncListingToPortal, type PortalSyncInput } from '../services/portalSync'
import type { QueuedEmail } from '../services/email'
import { generateExpose } from '../services/expose'
import { resolveLocale } from '../i18n/config'
import { pollInbox } from '../services/inbox'
import '../services/portalMail' // registers the portal enquiry parser with the inbox

export const jobs: JobsConfig = {
  access: {
    // allows GET /api/payload-jobs/run for staff or with CRON_SECRET (serverless cron)
    run: ({ req }) => {
      if (isStaff(req.user)) return true
      const secret = process.env.CRON_SECRET
      return Boolean(secret) && req.headers.get('authorization') === `Bearer ${secret}`
    },
  },
  // In a long-running Node process (Docker/VPS) jobs run automatically every minute.
  // On serverless hosting set JOBS_AUTORUN=false and call /api/payload-jobs/run from a cron.
  autoRun: process.env.JOBS_AUTORUN === 'false' ? [] : [{ cron: '* * * * *', queue: 'default', limit: 20 }],
  shouldAutoRun: () => process.env.JOBS_AUTORUN !== 'false' && process.env.NODE_ENV !== 'test',
  deleteJobOnComplete: false,
  tasks: [
    {
      slug: 'portalSync',
      label: 'Portal sync',
      retries: { attempts: 4, backoff: { type: 'exponential', delay: 60_000 } },
      inputSchema: [
        { name: 'listingId', type: 'number', required: true },
        { name: 'portalId', type: 'number', required: true },
        { name: 'action', type: 'select', options: ['publish', 'unpublish'], required: true },
        { name: 'snapshot', type: 'json' },
      ],
      outputSchema: [{ name: 'result', type: 'json' }],
      handler: async ({ input, req }) => {
        const result = await syncListingToPortal(req, input as unknown as PortalSyncInput)
        return { output: { result } }
      },
    },
    {
      slug: 'matchSearchProfiles',
      label: 'Match search profiles',
      retries: 2,
      inputSchema: [{ name: 'listingId', type: 'number', required: true }],
      outputSchema: [{ name: 'matched', type: 'number' }],
      handler: async ({ input, req }) => {
        const { matched } = await runMatchingForListing(req, input.listingId)
        return { output: { matched } }
      },
    },
    {
      slug: 'socialDraft',
      label: 'Social media draft',
      retries: 1,
      inputSchema: [
        { name: 'listingId', type: 'number', required: true },
        { name: 'kind', type: 'text', required: true },
      ],
      handler: async ({ input, req }) => {
        const post = await createSocialDraft(req, input.listingId, input.kind as SocialKind)
        return { output: { postId: post?.id ?? null } }
      },
      outputSchema: [{ name: 'postId', type: 'number' }],
    },
    {
      slug: 'socialPublish',
      label: 'Publish scheduled social posts',
      schedule: [{ cron: '0 */5 * * * *', queue: 'default' }],
      outputSchema: [
        { name: 'published', type: 'number' },
        { name: 'failed', type: 'number' },
      ],
      handler: async ({ req }) => ({ output: await runScheduledSocialPosts(req) }),
    },
    {
      slug: 'newsletterBatch',
      label: 'Newsletter: queue the next 100 e-mails',
      retries: 2,
      inputSchema: [{ name: 'newsletterId', type: 'number', required: true }],
      outputSchema: [
        { name: 'queued', type: 'number' },
        { name: 'done', type: 'checkbox' },
      ],
      handler: async ({ input, req }) => ({ output: await runNewsletterBatch(req, input.newsletterId) }),
    },
    {
      slug: 'matchProfile',
      label: 'Match one search profile against active listings',
      retries: 2,
      inputSchema: [{ name: 'profileId', type: 'number', required: true }],
      outputSchema: [{ name: 'matched', type: 'number' }],
      handler: async ({ input, req }) => {
        const { matched } = await runMatchingForProfile(req, input.profileId)
        return { output: { matched } }
      },
    },
    {
      slug: 'sendEmail',
      label: 'Send e-mail',
      retries: { attempts: 5, backoff: { type: 'exponential', delay: 30_000 } },
      inputSchema: [
        { name: 'to', type: 'text', required: true },
        { name: 'subject', type: 'text', required: true },
        { name: 'html', type: 'textarea' },
        { name: 'text', type: 'textarea' },
        { name: 'replyTo', type: 'text' },
        { name: 'attachments', type: 'json' },
        { name: 'messageRecordId', type: 'number' },
        { name: 'exposeListingId', type: 'number' },
        { name: 'exposeLocale', type: 'text' },
        { name: 'invoiceId', type: 'number' },
        { name: 'documentId', type: 'number' },
        { name: 'from', type: 'text' },
        { name: 'headers', type: 'json' },
        { name: 'newsletterId', type: 'number' },
      ],
      handler: async ({ input, req }) => {
        const mail = input as unknown as QueuedEmail
        const attachments: { filename: string; content: string | Buffer; contentType: string }[] = [...(mail.attachments ?? [])]
        try {
          if (mail.exposeListingId) {
            const locale = resolveLocale(mail.exposeLocale)
            const pdf = await generateExpose(req, mail.exposeListingId, locale, { trusted: true })
            attachments.push({ filename: `expose-${mail.exposeListingId}-${locale}.pdf`, content: Buffer.from(pdf), contentType: 'application/pdf' })
          }
          if (mail.invoiceId) {
            const pdf = await generateInvoicePdf(req, mail.invoiceId)
            const inv = await req.payload.findByID({ collection: 'invoices', id: mail.invoiceId, depth: 0, overrideAccess: true, req })
            attachments.push({ filename: `${inv.number ?? `invoice-${inv.id}`}.pdf`, content: Buffer.from(pdf), contentType: 'application/pdf' })
          }
          if (mail.documentId) {
            const d = await req.payload.findByID({ collection: 'documents', id: mail.documentId, depth: 0, overrideAccess: true, req })
            if (d.filename) {
              const content = await fs.readFile(path.join(DOCUMENTS_DIR, path.basename(d.filename)))
              attachments.push({ filename: d.filename, content, contentType: d.mimeType || 'application/octet-stream' })
            }
          }
          const info = (await req.payload.sendEmail({
            to: mail.to,
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
            replyTo: mail.replyTo || undefined,
            ...(mail.from ? { from: mail.from } : {}),
            ...(mail.headers ? { headers: mail.headers } : {}),
            attachments: attachments.length ? attachments : undefined,
          })) as { messageId?: string } | undefined
          if (mail.messageRecordId) {
            await req.payload.update({
              collection: 'messages',
              id: mail.messageRecordId,
              data: { status: 'sent', messageId: info?.messageId, sentAt: new Date().toISOString(), error: null },
              overrideAccess: true,
              req,
            })
          }
        } catch (err) {
          if (mail.messageRecordId) {
            await req.payload
              .update({ collection: 'messages', id: mail.messageRecordId, data: { status: 'failed', error: String((err as Error).message).slice(0, 250) }, overrideAccess: true, req })
              .catch(() => undefined)
          }
          throw err
        }
        return { output: {} }
      },
    },
    {
      slug: 'gdprRetention',
      label: 'GDPR retention',
      schedule: [{ cron: '0 0 3 1 * *', queue: 'default' }],
      outputSchema: [
        { name: 'anonymised', type: 'number' },
        { name: 'applicationsDeleted', type: 'number' },
        { name: 'pendingSubscribersDeleted', type: 'number' },
        { name: 'kycDeleted', type: 'number' },
      ],
      handler: async ({ req }) => {
        const { deleted } = await purgeApplications(req)
        const nl = await purgePendingSubscribers(req)
        const kyc = await purgeExpiredKyc(req)
        return { output: { ...(await runRetention(req)), applicationsDeleted: deleted, pendingSubscribersDeleted: nl.deleted, kycDeleted: kyc.deleted } }
      },
    },
    {
      slug: 'invoiceOverdue',
      label: 'Overdue invoices',
      // daily 06:10
      schedule: [{ cron: '0 10 6 * * *', queue: 'default' }],
      outputSchema: [
        { name: 'overdue', type: 'number' },
        { name: 'tasks', type: 'number' },
      ],
      handler: async ({ req }) => ({ output: await runInvoiceOverdue(req) }),
    },
    {
      slug: 'signatureExpiry',
      label: 'Expire unsigned signature requests',
      // daily 06:20
      schedule: [{ cron: '0 20 6 * * *', queue: 'default' }],
      outputSchema: [{ name: 'expired', type: 'number' }],
      handler: async ({ req }) => ({ output: await runSignatureExpiry(req) }),
    },
    {
      slug: 'documentChecklist',
      label: 'Reminder tasks for missing listing documents',
      // Mondays 07:30
      schedule: [{ cron: '0 30 7 * * 1', queue: 'default' }],
      outputSchema: [
        { name: 'tasks', type: 'number' },
        { name: 'updated', type: 'number' },
      ],
      handler: async ({ req }) => ({ output: await runChecklistReminders(req, (t) => DOCUMENT_TYPES.find((o) => o.value === t)?.label.de ?? t) }),
    },
    {
      slug: 'portalStats',
      label: 'Fetch portal statistics',
      // daily 05:40
      schedule: [{ cron: '0 40 5 * * *', queue: 'default' }],
      outputSchema: [
        { name: 'rows', type: 'number' },
        { name: 'failed', type: 'number' },
      ],
      handler: async ({ req }) => ({ output: await runPortalStats(req) }),
    },
    {
      slug: 'ownerReports',
      label: 'Owner reports',
      // every Monday 07:00 (server time); each listing's frequency decides whether it is due
      schedule: [{ cron: '0 0 7 * * 1', queue: 'default' }],
      outputSchema: [{ name: 'sent', type: 'number' }],
      handler: async ({ req }) => ({ output: await runOwnerReports(req) }),
    },
    {
      slug: 'calendarImport',
      label: 'Import external calendars',
      schedule: [{ cron: '0 */15 * * * *', queue: 'default' }],
      outputSchema: [
        { name: 'imported', type: 'number' },
        { name: 'errors', type: 'json' },
      ],
      handler: async ({ req }) => ({ output: await importAllExternalCalendars(req) }),
    },
    {
      slug: 'viewingReminders',
      label: 'Viewing reminders (e-mail + SMS)',
      schedule: [{ cron: '0 */15 * * * *', queue: 'default' }],
      outputSchema: [
        { name: 'emails', type: 'number' },
        { name: 'sms', type: 'number' },
      ],
      handler: async ({ req }) => ({ output: await runViewingReminders(req) }),
    },
    {
      slug: 'pollInbox',
      label: 'Read the IMAP inbox (replies, portal enquiries)',
      schedule: [{ cron: '0 */5 * * * *', queue: 'default' }],
      outputSchema: [{ name: 'result', type: 'json' }],
      handler: async ({ req }) => ({ output: { result: await pollInbox(req) } }),
    },
  ],
}
