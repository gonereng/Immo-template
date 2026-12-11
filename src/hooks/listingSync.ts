import type { CollectionAfterChangeHook, CollectionBeforeDeleteHook } from 'payload'
import type { Listing, PortalPublication } from '../payload-types'
import { relId } from '../lib/http'
import { socialEventFor } from '../services/social'

const LIVE = ['active', 'reserved']

/**
 * After a listing is saved:
 *  - queue a portal sync for every selected portal (publish while live, unpublish otherwise)
 *  - queue an unpublish for portals that were deselected
 *  - queue search-profile matching when the listing becomes active
 */
export const listingAfterChange: CollectionAfterChangeHook<Listing> = async ({ doc, previousDoc, req, context }) => {
  if (context.skipSync) return doc
  const now = (doc.publishTo ?? []).map(relId).filter(Boolean) as number[]
  const before = (previousDoc?.publishTo ?? []).map(relId).filter(Boolean) as number[]
  const isLive = LIVE.includes(doc.status)
  const wasLive = previousDoc ? LIVE.includes(previousDoc.status) : false

  const jobs: { portalId: number; action: 'publish' | 'unpublish' }[] = []
  for (const portalId of now) {
    if (isLive) jobs.push({ portalId, action: 'publish' })
    else if (wasLive) jobs.push({ portalId, action: 'unpublish' })
  }
  for (const portalId of before) if (!now.includes(portalId) && wasLive) jobs.push({ portalId, action: 'unpublish' })

  for (const job of jobs) {
    await req.payload.jobs.queue({ task: 'portalSync', input: { listingId: doc.id, ...job }, req })
  }

  if (doc.status === 'active' && previousDoc?.status !== 'active' && !context.skipMatching) {
    const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })
    if (settings?.autoMatchSearchProfiles !== false) {
      await req.payload.jobs.queue({ task: 'matchSearchProfiles', input: { listingId: doc.id }, req })
    }
  }

  const social = context.skipSocial ? null : socialEventFor(doc, previousDoc)
  if (social) {
    const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })
    if (settings?.socialAutoDrafts !== false) await req.payload.jobs.queue({ task: 'socialDraft', input: { listingId: doc.id, kind: social }, req })
  }
  return doc
}

/** Before deleting: take a snapshot and queue removal from every portal it is published on. */
export const listingBeforeDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const pubs = await req.payload.find({
    collection: 'portal-publications',
    where: { listing: { equals: id } },
    depth: 0,
    limit: 100,
    overrideAccess: true,
    req,
  })
  if (!pubs.docs.length) return
  const listing = await req.payload.findByID({ collection: 'listings', id, depth: 1, locale: 'de', overrideAccess: true, req, context: { fullAddress: true } })
  for (const pub of pubs.docs as PortalPublication[]) {
    if (pub.status === 'published' || pub.status === 'error') {
      await req.payload.jobs.queue({
        task: 'portalSync',
        input: { listingId: Number(id), portalId: relId(pub.portal) as number, action: 'unpublish', snapshot: { listing, publication: pub } },
        req,
      })
    }
  }
  await req.payload.delete({ collection: 'portal-publications', where: { listing: { equals: id } }, overrideAccess: true, req })
}
