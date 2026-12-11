import crypto from 'crypto'

export type OAuth1Credentials = {
  consumerKey: string
  consumerSecret: string
  token?: string
  tokenSecret?: string
}

const enc = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

/**
 * RFC 5849 OAuth 1.0a HMAC-SHA1 Authorization header (used by the ImmoScout24 API).
 * Body parameters are not signed (JSON / multipart bodies).
 */
export function oauth1Header(
  method: string,
  url: string,
  creds: OAuth1Credentials,
  opts: { nonce?: string; timestamp?: string } = {},
): string {
  const u = new URL(url)
  const oauth: Record<string, string> = {
    oauth_consumer_key: creds.consumerKey,
    oauth_nonce: opts.nonce ?? crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: opts.timestamp ?? Math.floor(Date.now() / 1000).toString(),
    oauth_version: '1.0',
  }
  if (creds.token) oauth.oauth_token = creds.token

  const params: [string, string][] = [...Object.entries(oauth)]
  u.searchParams.forEach((v, k) => params.push([k, v]))
  const paramString = params
    .map(([k, v]) => [enc(k), enc(v)] as const)
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&')
  const baseUrl = `${u.protocol}//${u.host}${u.pathname}`
  const base = [method.toUpperCase(), enc(baseUrl), enc(paramString)].join('&')
  const key = `${enc(creds.consumerSecret)}&${enc(creds.tokenSecret ?? '')}`
  const signature = crypto.createHmac('sha1', key).update(base).digest('base64')
  oauth.oauth_signature = signature

  return (
    'OAuth ' +
    Object.entries(oauth)
      .map(([k, v]) => `${enc(k)}="${enc(v)}"`)
      .join(', ')
  )
}
