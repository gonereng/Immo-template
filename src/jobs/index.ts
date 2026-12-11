import type { JobsConfig } from 'payload'
import { isStaff } from '../access/roles'
import { runRetention } from '../services/gdpr'
import { runOwnerReports } from '../services/ownerReport'
import { importAllExternalCalendars } from '../services/calendar'
import { runViewingReminders } from '../services/booking'
import { runMatchingForListing, runMatchingForProfile } from '../services/matching'
import { syncListingToPortal, type PortalSyncInput } from '../services/portalSync'
import type { QueuedEmail } from '../services/email'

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
      ],
      handler: async ({ input, req }) => {
        const mail = input as unknown as QueuedEmail
        await req.payload.sendEmail({
          to: mail.to,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          replyTo: mail.replyTo || undefined,
          attachments: mail.attachments ?? undefined,
        })
        return { output: {} }
      },
    },
    {
      slug: 'gdprRetention',
      label: 'GDPR retention',
      schedule: [{ cron: '0 0 3 1 * *', queue: 'default' }],
      outputSchema: [{ name: 'anonymised', type: 'number' }],
      handler: async ({ req }) => ({ output: await runRetention(req) }),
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
  ],
}
