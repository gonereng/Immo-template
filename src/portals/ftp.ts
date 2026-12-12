import { Client } from 'basic-ftp'
import { Readable } from 'stream'
import type { Portal } from '../payload-types'

/**
 * Upload files to the portal's FTP/FTPS account. Each file is written under a temporary name and
 * renamed afterwards, so the portal never imports a half-written file. Paths are relative to the
 * portal's remote directory and may contain sub folders ("images/x.jpg").
 */
export async function ftpUpload(portal: Portal, files: { path: string; data: Buffer }[], label = 'FTP') {
  if (!portal.ftpHost || !portal.ftpUser) throw new Error(`${label}: FTP host/user not configured for this portal`)
  const client = new Client(30_000)
  try {
    await client.access({
      host: portal.ftpHost,
      port: portal.ftpPort ?? 21,
      user: portal.ftpUser,
      password: portal.ftpPassword ?? '',
      secure: Boolean(portal.ftpSecure),
    })
    const home = await client.pwd()
    const root = portal.ftpDirectory && portal.ftpDirectory !== '/' ? portal.ftpDirectory.replace(/\/$/, '') : ''
    // upload in sub folders first, the main data file last
    for (const f of files) {
      const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : ''
      await client.cd(home)
      if (root || dir) await client.ensureDir([root, dir].filter(Boolean).join('/'))
      const name = f.path.slice(f.path.lastIndexOf('/') + 1)
      await client.uploadFrom(Readable.from(f.data), `${name}.part`)
      await client.rename(`${name}.part`, name)
    }
  } finally {
    client.close()
  }
}
