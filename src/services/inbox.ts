/**
 * IMAP inbox poller. Reads unseen e-mails from IMAP_HOST and
 *  - turns portal enquiry e-mails into leads (see services/portalMail.ts)
 *  - stores everything else as an incoming CRM message linked to the contact / lead
 * Processed e-mails are flagged as seen (and moved to IMAP_PROCESSED_FOLDER if set).
 *
 * IMAP_HOST, IMAP_PORT (993), IMAP_SECURE (true), IMAP_USER, IMAP_PASS, IMAP_MAILBOX (INBOX)
 */
import type { PayloadRequest } from 'payload'
import { storeInboundMail, type InboundMail } from './crmMail'

export const inboxEnabled = () => Boolean(process.env.IMAP_HOST && process.env.IMAP_USER)

export type InboundHandler = (req: PayloadRequest, mail: InboundMail & { html?: string }) => Promise<'handled' | 'skip'>
/** Handlers tried before the default "store as CRM message" (portal enquiry parsing registers here). */
export const inboundHandlers: InboundHandler[] = []

export async function processInbound(req: PayloadRequest, mail: InboundMail & { html?: string }) {
  for (const h of inboundHandlers) {
    if ((await h(req, mail)) === 'handled') return 'lead'
  }
  return (await storeInboundMail(req, mail)) ? 'message' : 'duplicate'
}

export async function pollInbox(req: PayloadRequest) {
  if (!inboxEnabled()) return { processed: 0, skipped: true }
  const { ImapFlow } = await import('imapflow')
  const { simpleParser } = await import('mailparser')
  const client = new ImapFlow({
    host: process.env.IMAP_HOST!,
    port: Number(process.env.IMAP_PORT ?? 993),
    secure: process.env.IMAP_SECURE !== 'false',
    auth: { user: process.env.IMAP_USER!, pass: process.env.IMAP_PASS ?? '' },
    logger: false,
  })
  await client.connect()
  const lock = await client.getMailboxLock(process.env.IMAP_MAILBOX || 'INBOX')
  const counts: Record<string, number> = { lead: 0, message: 0, duplicate: 0, error: 0 }
  try {
    const uids = (await client.search({ seen: false }, { uid: true })) || []
    for (const uid of uids.slice(0, 100)) {
      try {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true })
        if (!msg || !msg.source) continue
        const parsed = await simpleParser(msg.source)
        const addrList = (v: any): { address?: string; name?: string }[] => (Array.isArray(v) ? v.flatMap((x) => x.value) : (v?.value ?? []))
        const from = addrList(parsed.from)[0] ?? {}
        const to = [...addrList(parsed.to), ...addrList(parsed.cc)].map((a) => a.address ?? '').filter(Boolean)
        const deliveredTo = parsed.headers.get('delivered-to')
        if (typeof deliveredTo === 'string') to.push(deliveredTo)
        const result = await processInbound(req, {
          from: { address: (from.address ?? '').toLowerCase(), name: from.name },
          to,
          replyTo: addrList(parsed.replyTo)[0]?.address?.toLowerCase(),
          subject: parsed.subject ?? '',
          text: parsed.text ?? '',
          html: typeof parsed.html === 'string' ? parsed.html : undefined,
          messageId: parsed.messageId,
          inReplyTo: parsed.inReplyTo,
          date: parsed.date,
        })
        counts[result]++
        await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true })
        if (process.env.IMAP_PROCESSED_FOLDER) await client.messageMove(String(uid), process.env.IMAP_PROCESSED_FOLDER, { uid: true })
      } catch (err) {
        counts.error++
        req.payload.logger.error({ err, msg: `Inbox: message ${uid} failed` })
      }
    }
  } finally {
    lock.release()
    await client.logout().catch(() => undefined)
  }
  return counts
}
