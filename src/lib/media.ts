import fs from 'fs/promises'
import path from 'path'
import type { Media } from '../payload-types'
import { MEDIA_DIR } from '../collections/Media'

/** Load the bytes of a media file, from local disk or (S3 / remote storage) via its URL. */
export async function readMediaFile(media: Media, size?: 'large' | 'card' | 'thumbnail'): Promise<Buffer | null> {
  const variant = size ? media.sizes?.[size] : undefined
  const filename = variant?.filename || media.filename
  if (filename) {
    try {
      return await fs.readFile(path.join(MEDIA_DIR, filename))
    } catch {
      /* fall through to URL */
    }
  }
  const url = variant?.url || media.url
  if (!url) return null
  const absolute = url.startsWith('http') ? url : `${process.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3000'}${url}`
  try {
    const res = await fetch(absolute)
    if (!res.ok) return null
    return Buffer.from(await res.arrayBuffer())
  } catch {
    return null
  }
}

export const isMedia = (v: unknown): v is Media => Boolean(v && typeof v === 'object' && 'filename' in (v as object))

/** Absolute public URL of a media file (or one of its sizes), for feeds that portals download. */
export function mediaUrl(media: Media, size?: 'large' | 'card' | 'thumbnail'): string | null {
  const url = (size ? media.sizes?.[size]?.url : undefined) || media.url
  if (!url) return null
  return url.startsWith('http') ? url : `${(process.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '')}${url}`
}
