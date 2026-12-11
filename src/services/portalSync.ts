import type { PayloadRequest } from 'payload'
import type { AgencySetting, Listing, Portal, PortalPublication, User } from '../payload-types'
import { relId } from '../lib/http'
import { adapters } from '../portals'
import type { PortalAction } from '../portals/types'
import { logActivity } from './activity'

export type PortalSyncInput = {
  listingId: number
  portalId: number
  action: PortalAction
  /** For deleted listings: the last known state (listing + publication) */
  snapshot?: { listing?: Listing; publication?: PortalPublication } | null
}

export async function syncListingToPortal(req: PayloadRequest, input: PortalSyncInput) {
  const { payload } = req
  const portal = (await payload.findByID({ collection: 'portals', id: input.portalId, overrideAccess: true, depth: 0, req }).catch(
    () => null,
  )) as Portal | null
  if (!portal) return { skipped: 'portal not found' }
  if (!portal.enabled) return { skipped: 'portal disabled' }

  let listing = input.snapshot?.listing ?? null
  if (!listing) {
    listing = (await payload
      .findByID({ collection: 'listings', id: input.listingId, overrideAccess: true, depth: 1, locale: 'de', req, context: { fullAddress: true } })
      .catch(() => null)) as Listing | null
  }
  if (!listing) return { skipped: 'listing not found' }

  // Guard against stale jobs: re-check what should happen with the listing's *current* state.
  let action = input.action
  if (!input.snapshot) {
    const live = ['active', 'reserved'].includes(listing.status)
    const selected = (listing.publishTo ?? []).map(relId).includes(portal.id)
    action = live && selected ? 'publish' : 'unpublish'
  }

  const existing = await payload.find({
    collection: 'portal-publications',
    where: { and: [{ listing: { equals: input.listingId } }, { portal: { equals: portal.id } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const publication = (existing.docs[0] as PortalPublication | undefined) ?? input.snapshot?.publication ?? null
  if (action === 'unpublish' && (!publication || publication.status === 'unpublished')) return { skipped: 'nothing to remove' }

  const [agency, agent] = await Promise.all([
    payload.findGlobal({ slug: 'agency-settings', depth: 0, locale: 'de', req }) as Promise<AgencySetting>,
    relId(listing.agent)
      ? (payload.findByID({ collection: 'users', id: relId(listing.agent)!, depth: 0, overrideAccess: true, req }).catch(() => null) as Promise<User | null>)
      : Promise.resolve(null),
  ])
  const testMode = Boolean(portal.testMode) || process.env.PORTAL_SYNC_FORCE_TEST_MODE === 'true'
  const adapter = adapters[portal.type]

  const upsert = async (data: Partial<PortalPublication>) => {
    if (input.snapshot) return // listing is being deleted – no publication row to keep
    const full = {
      label: `${listing!.referenceNumber} @ ${portal.name}`,
      listing: listing!.id,
      portal: portal.id,
      testMode,
      lastAction: action,
      ...data,
    }
    if (existing.docs[0]) {
      await payload.update({ collection: 'portal-publications', id: existing.docs[0].id, data: full, overrideAccess: true, req })
    } else {
      await payload.create({ collection: 'portal-publications', data: full as any, overrideAccess: true, req })
    }
  }

  try {
    const ctx = { req, portal, listing, publication, agency, agent, testMode }
    const result = action === 'publish' ? await adapter.publish(ctx) : await adapter.unpublish(ctx)
    await upsert({
      status: action === 'publish' ? 'published' : 'unpublished',
      externalId: result.externalId === undefined ? publication?.externalId : result.externalId,
      externalUrl: result.externalUrl === undefined ? publication?.externalUrl : result.externalUrl,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
      log: result.details ?? null,
    })
    await logActivity(req, {
      type: 'portalSync',
      summary: `${portal.name}: ${action === 'publish' ? 'veröffentlicht/aktualisiert (published)' : 'entfernt (removed)'}${testMode ? ' [TEST]' : ''}`,
      listing: input.snapshot ? undefined : listing.id,
    })
    return { action, ...result }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await upsert({ status: 'error', lastError: message.slice(0, 2000), lastSyncedAt: new Date().toISOString() })
    await logActivity(req, {
      type: 'portalSync',
      summary: `${portal.name}: Fehler / error`,
      body: message,
      listing: input.snapshot ? undefined : listing.id,
    })
    throw err // let the job queue retry
  }
}
