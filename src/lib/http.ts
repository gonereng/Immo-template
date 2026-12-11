import { headersWithCors, type PayloadRequest } from 'payload'

export function json(req: PayloadRequest, body: unknown, status = 200, extraHeaders?: HeadersInit) {
  const headers = headersWithCors({ headers: new Headers(extraHeaders), req })
  headers.set('Content-Type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify(body), { status, headers })
}

export function errorResponse(req: PayloadRequest, status: number, message: string, details?: unknown) {
  return json(req, { error: message, ...(details ? { details } : {}) }, status)
}

export function binary(req: PayloadRequest, data: Uint8Array | string, contentType: string, filename?: string) {
  const headers = headersWithCors({ headers: new Headers(), req })
  headers.set('Content-Type', contentType)
  if (filename) headers.set('Content-Disposition', `inline; filename="${filename}"`)
  return new Response(data as BodyInit, { status: 200, headers })
}

export function clientIp(req: PayloadRequest): string {
  const fwd = req.headers.get('x-forwarded-for')
  return (fwd?.split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim()
}

/** Tiny in-memory fixed-window rate limiter (per process). Use a shared store (Redis) when scaling horizontally. */
const buckets = new Map<string, { count: number; resetAt: number }>()
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    if (buckets.size > 10_000) {
      for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k)
    }
    return true
  }
  b.count++
  return b.count <= limit
}

export const relId = (v: unknown): number | string | undefined => {
  if (v === null || v === undefined) return undefined
  if (typeof v === 'object') return (v as { id?: number | string }).id
  return v as number | string
}
