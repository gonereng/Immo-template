import type { Portal } from '../payload-types'
import { immoScout24Adapter } from './immoscout24'
import { openImmoAdapter } from './openimmoAdapter'
import type { PortalAdapter } from './types'

/** Register new connectors here (e.g. 'willhaben', 'idealista', 'homegate-idx'). */
export const adapters: Record<Portal['type'], PortalAdapter> = {
  openimmo: openImmoAdapter,
  immoscout24: immoScout24Adapter,
}
