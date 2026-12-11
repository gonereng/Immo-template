import type { PayloadRequest } from 'payload'

type ActivityInput = {
  type: 'note' | 'call' | 'email' | 'meeting' | 'viewing' | 'statusChange' | 'portalSync' | 'match' | 'system'
  summary: string
  body?: string
  lead?: number | string
  contact?: number | string
  listing?: number | string
}

/** Append an entry to the activity timeline. Never throws (logging must not break business operations). */
export async function logActivity(req: PayloadRequest, input: ActivityInput) {
  try {
    await req.payload.create({
      collection: 'activities',
      data: {
        ...input,
        summary: input.summary.slice(0, 250),
        lead: input.lead as number,
        contact: input.contact as number,
        listing: input.listing as number,
        user: req.user?.collection === 'users' ? (req.user.id as number) : undefined,
      },
      overrideAccess: true,
      req,
    })
  } catch (err) {
    req.payload.logger.error({ err, msg: 'Failed to log activity' })
  }
}
