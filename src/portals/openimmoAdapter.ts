import { Client } from 'basic-ftp'
import JSZip from 'jszip'
import { Readable } from 'stream'
import type { Media } from '../payload-types'
import { isMedia, readMediaFile } from '../lib/media'
import { listingUrl } from '../services/listingUrl'
import { buildOpenImmoXml, type OpenImmoAttachment } from './openimmo'
import { writeTestExport } from './exportDir'
import type { PortalAdapter, SyncContext, SyncResult } from './types'

const MAX_IMAGES = Number(process.env.OPENIMMO_MAX_IMAGES || 30)

async function buildPackage(ctx: SyncContext, action: 'CHANGE' | 'DELETE') {
  const { listing, agency, portal, agent } = ctx
  const providerId = portal.providerId || agency.openimmoProviderId || 'UNKNOWN'
  const zip = new JSZip()
  const attachments: OpenImmoAttachment[] = []

  if (action === 'CHANGE') {
    const images = (listing.images ?? []).filter(isMedia).slice(0, MAX_IMAGES) as Media[]
    const plans = (listing.floorPlans ?? []).filter(isMedia) as Media[]
    const all: [Media, OpenImmoAttachment['group']][] = [
      ...images.map((m, i) => [m, i === 0 ? 'TITELBILD' : 'BILD'] as [Media, OpenImmoAttachment['group']]),
      ...plans.map((m) => [m, 'GRUNDRISS'] as [Media, OpenImmoAttachment['group']]),
    ]
    for (const [i, [media, group]] of all.entries()) {
      const data = await readMediaFile(media, media.mimeType?.startsWith('image/') ? 'large' : undefined)
      if (!data) continue
      const ext = (media.filename?.split('.').pop() || 'jpg').toLowerCase()
      const name = `${listing.referenceNumber}_${String(i + 1).padStart(2, '0')}.${ext}`
      zip.file(name, data)
      attachments.push({ path: name, mime: media.mimeType || 'image/jpeg', title: media.caption || media.alt || undefined, group })
    }
  }

  const xml = buildOpenImmoXml({
    listing,
    agency,
    agent,
    action,
    providerId,
    attachments,
    listingUrl: await listingUrl(ctx.req.payload, listing, 'de'),
  })
  zip.file('openimmo.xml', xml)
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const filename = `${providerId}_${listing.referenceNumber}_${action.toLowerCase()}_${stamp}.zip`
  return { buffer, filename, xml, imageCount: attachments.length }
}

async function upload(ctx: SyncContext, filename: string, buffer: Buffer) {
  const p = ctx.portal
  if (!p.ftpHost || !p.ftpUser) throw new Error('OpenImmo: FTP host/user not configured for this portal')
  const client = new Client(30_000)
  try {
    await client.access({
      host: p.ftpHost,
      port: p.ftpPort ?? 21,
      user: p.ftpUser,
      password: p.ftpPassword ?? '',
      secure: Boolean(p.ftpSecure),
    })
    if (p.ftpDirectory && p.ftpDirectory !== '/') await client.ensureDir(p.ftpDirectory)
    // upload under a temp name and rename, so the portal never imports a half-written file
    await client.uploadFrom(Readable.from(buffer), `${filename}.part`)
    await client.rename(`${filename}.part`, filename)
  } finally {
    client.close()
  }
}

async function run(ctx: SyncContext, action: 'CHANGE' | 'DELETE'): Promise<SyncResult> {
  const pkg = await buildPackage(ctx, action)
  if (ctx.testMode) {
    const file = await writeTestExport(ctx.portal.name, pkg.filename, pkg.buffer)
    await writeTestExport(ctx.portal.name, pkg.filename.replace(/\.zip$/, '.xml'), pkg.xml)
    return { externalId: ctx.listing.referenceNumber, details: { testMode: true, file, images: pkg.imageCount } }
  }
  await upload(ctx, pkg.filename, pkg.buffer)
  return { externalId: ctx.listing.referenceNumber, details: { uploaded: pkg.filename, images: pkg.imageCount } }
}

export const openImmoAdapter: PortalAdapter = {
  publish: (ctx) => run(ctx, 'CHANGE'),
  unpublish: (ctx) => run(ctx, 'DELETE'),
}
