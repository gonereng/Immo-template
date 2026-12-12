import type { Portal } from '../payload-types'
import { pullFeedAdapter } from './feeds'
import { homegateIdxAdapter } from './homegate'
import { immoScout24Adapter } from './immoscout24'
import { openImmoAdapter } from './openimmoAdapter'
import type { PortalAdapter } from './types'

/** Register new connectors here (and add the type option in collections/Portals.ts). */
export const adapters: Record<Portal['type'], PortalAdapter> = {
  openimmo: openImmoAdapter,
  immoscout24: immoScout24Adapter,
  openimmoFeed: pullFeedAdapter,
  kyero: pullFeedAdapter,
  homegateIdx: homegateIdxAdapter,
}
