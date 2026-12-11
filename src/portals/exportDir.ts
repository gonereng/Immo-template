import fs from 'fs/promises'
import path from 'path'

export const EXPORT_ROOT = process.env.PORTAL_EXPORT_DIR || path.resolve(process.cwd(), 'var/portal-exports')

/** Test mode: write the would-be upload to disk so it can be inspected / validated. */
export async function writeTestExport(portalName: string, filename: string, data: Buffer | string): Promise<string> {
  const dir = path.join(EXPORT_ROOT, portalName.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase())
  await fs.mkdir(dir, { recursive: true })
  const file = path.join(dir, filename)
  await fs.writeFile(file, data)
  return file
}
