import type { PayloadRequest } from 'payload'
import type { AgencySetting, Listing, Portal, PortalPublication, User } from '../payload-types'

export type PortalAction = 'publish' | 'unpublish'

export type SyncContext = {
  req: PayloadRequest
  portal: Portal
  /** Listing in the portal language (German), depth 1 (images populated). */
  listing: Listing
  publication: PortalPublication | null
  agency: AgencySetting
  agent: User | null
  testMode: boolean
}

export type SyncResult = {
  externalId?: string | null
  externalUrl?: string | null
  details?: Record<string, unknown>
}

export interface PortalAdapter {
  publish(ctx: SyncContext): Promise<SyncResult>
  unpublish(ctx: SyncContext): Promise<SyncResult>
}
