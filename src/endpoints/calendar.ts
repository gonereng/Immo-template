import type { Endpoint } from 'payload'
import { isAdminUser, isStaff } from '../access/roles'
import { binary, errorResponse, json, rateLimit, clientIp } from '../lib/http'
import type { User } from '../payload-types'
import { buildUserFeed, findConflicts, importExternalCalendars } from '../services/calendar'

/** GET /api/calendar/feed/:token.ics — private ICS subscription feed of one user (no login; the token is the secret) */
const feed: Endpoint = {
  path: '/calendar/feed/:token',
  method: 'get',
  handler: async (req) => {
    const token = String(req.routeParams?.token ?? '').replace(/\.ics$/i, '')
    if (!rateLimit(`feed:${clientIp(req)}`, 60, 60_000)) return errorResponse(req, 429, 'Too many requests')
    if (token.length < 20) return errorResponse(req, 404, 'Not found')
    const users = await req.payload.find({
      collection: 'users',
      where: { calendarToken: { equals: token }, active: { not_equals: false } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const user = users.docs[0] as User | undefined
    if (!user) return errorResponse(req, 404, 'Not found')
    const ics = await buildUserFeed(req, user)
    return binary(req, ics, 'text/calendar; charset=utf-8')
  },
}

const date = (v: string | null) => {
  const d = v ? new Date(v) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

/** GET /api/calendar/busy?agent=<id>&from=<iso>&to=<iso> — viewings + imported busy times of an agent (staff) */
const busy: Endpoint = {
  path: '/calendar/busy',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const agent = Number(req.searchParams.get('agent') ?? req.user!.id)
    const from = date(req.searchParams.get('from')) ?? new Date()
    const to = date(req.searchParams.get('to')) ?? new Date(from.getTime() + 7 * 86_400_000)
    return json(req, { agent, from, to, busy: await findConflicts(req, agent, from, to) })
  },
}

/** POST /api/calendar/import?user=<id> — import external calendars now (own calendars; admins: anyone) */
const importNow: Endpoint = {
  path: '/calendar/import',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const userId = Number(req.searchParams.get('user') ?? req.user!.id)
    if (userId !== req.user!.id && !isAdminUser(req.user)) return errorResponse(req, 403, 'Forbidden')
    return json(req, await importExternalCalendars(req, userId))
  },
}

export const calendarEndpoints: Endpoint[] = [feed, busy, importNow]
