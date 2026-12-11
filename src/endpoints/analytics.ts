import type { Endpoint } from 'payload'
import { z } from 'zod'
import { isStaff } from '../access/roles'
import { resolveLocale } from '../i18n/config'
import { errorResponse, json } from '../lib/http'
import type { User } from '../payload-types'
import { computeAnalytics } from '../services/analytics'
import { importStats, parseStatsCsv, parseStatsJson } from '../services/portalStats'

const day = (s: string | null | undefined, fallback: Date, endOfDay = false) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return fallback
  return new Date(`${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`)
}

/** GET /api/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD&agent=<id>&locale=de — agents always get their own figures */
export const analyticsEndpoint: Endpoint = {
  path: '/analytics',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const q = req.searchParams
    const to = day(q?.get('to'), new Date(), true)
    const from = day(q?.get('from'), new Date(to.getTime() - 90 * 86_400_000))
    if (from > to) return errorResponse(req, 400, '"from" is after "to"')
    const user = req.user as User
    const agent = user.role === 'agent' ? user.id : q?.get('agent') ? Number(q.get('agent')) : null
    const data = await computeAnalytics(req, { from, to, agent, locale: resolveLocale(String(q?.get('locale') ?? user.language ?? '')) })
    return json(req, data)
  },
}

const importSchema = z.object({
  channel: z.string().min(1).max(60),
  portal: z.number().int().optional(),
  csv: z.string().max(5_000_000).optional(),
  json: z.unknown().optional(),
})

/** POST /api/listing-stats/import  { channel: 'ImmoScout24', portal?: <id>, csv?: '…' | json?: [...] } */
export const importStatsEndpoint: Endpoint = {
  path: '/import',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user) || (req.user as User).role === 'agent') return errorResponse(req, 403, 'Forbidden')
    const b = importSchema.safeParse((await req.json?.().catch(() => null)) ?? {})
    if (!b.success) return errorResponse(req, 400, 'Invalid input', b.error.flatten().fieldErrors)
    let rows
    let errors: string[] = []
    if (b.data.csv) ({ rows, errors } = parseStatsCsv(b.data.csv))
    else if (b.data.json !== undefined) rows = parseStatsJson(b.data.json)
    else return errorResponse(req, 400, 'csv or json required')
    if (!rows.length) return errorResponse(req, 400, 'No rows found', errors)
    const result = await importStats(req, b.data.channel.trim(), rows, b.data.portal ?? null)
    return json(req, { ...result, errors: errors.slice(0, 20) })
  },
}
