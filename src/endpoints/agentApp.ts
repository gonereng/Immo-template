import type { Endpoint, PayloadRequest } from 'payload'
import { z } from 'zod'
import { isStaff } from '../access/roles'
import { errorResponse, json } from '../lib/http'
import { AgentAppError, addNote, agentToday, completeTask, updateLead, updateViewing, type NoteInput } from '../services/agentApp'

const idOf = (req: PayloadRequest) => Number((req.routeParams as { id?: string } | undefined)?.id)

async function guarded(req: PayloadRequest, fn: () => Promise<Response>) {
  if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
  try {
    return await fn()
  } catch (err) {
    if (err instanceof AgentAppError) return errorResponse(req, err.status, err.message)
    req.payload.logger.error({ err, msg: 'agent app' })
    return errorResponse(req, 500, 'Internal error')
  }
}

const body = async (req: PayloadRequest) => ((await req.json?.().catch(() => null)) ?? {}) as unknown

const viewingSchema = z.object({
  status: z.enum(['confirmed', 'done', 'noShow', 'cancelled']).optional(),
  interest: z.enum(['high', 'medium', 'low', 'none']).optional(),
  comment: z.string().max(4000).optional(),
})
const leadSchema = z.object({
  status: z.enum(['new', 'contacted', 'qualified', 'viewing', 'offer', 'won', 'lost']).optional(),
  nextFollowUp: z.string().datetime().nullable().optional(),
})
const noteSchema = z.object({
  text: z.string().max(20000).optional(),
  kind: z.enum(['note', 'call']).optional(),
  lead: z.coerce.number().int().positive().optional(),
  viewing: z.coerce.number().int().positive().optional(),
  listing: z.coerce.number().int().positive().optional(),
  contact: z.coerce.number().int().positive().optional(),
})

/** Mobile agent app API (all scoped to the logged-in user). */
export const agentAppEndpoints: Endpoint[] = [
  {
    path: '/agent/today',
    method: 'get',
    handler: (req) => guarded(req, async () => {
      const res = json(req, await agentToday(req))
      res.headers.set('Cache-Control', 'private, no-store')
      return res
    }),
  },
  {
    path: '/agent/viewings/:id',
    method: 'post',
    handler: (req) =>
      guarded(req, async () => {
        const b = viewingSchema.safeParse(await body(req))
        if (!b.success) return errorResponse(req, 400, 'Invalid input', b.error.flatten().fieldErrors)
        const v = await updateViewing(req, idOf(req), b.data)
        return json(req, { ok: true, status: v.status })
      }),
  },
  {
    path: '/agent/tasks/:id',
    method: 'post',
    handler: (req) =>
      guarded(req, async () => {
        const b = z.object({ done: z.boolean().default(true) }).safeParse(await body(req))
        if (!b.success) return errorResponse(req, 400, 'Invalid input')
        const t = await completeTask(req, idOf(req), b.data.done)
        return json(req, { ok: true, status: t.status })
      }),
  },
  {
    path: '/agent/leads/:id',
    method: 'post',
    handler: (req) =>
      guarded(req, async () => {
        const b = leadSchema.safeParse(await body(req))
        if (!b.success) return errorResponse(req, 400, 'Invalid input', b.error.flatten().fieldErrors)
        const l = await updateLead(req, idOf(req), b.data)
        return json(req, { ok: true, status: l.status })
      }),
  },
  {
    // JSON { text, lead|viewing|listing|contact } or multipart with an "audio" file
    path: '/agent/notes',
    method: 'post',
    handler: (req) =>
      guarded(req, async () => {
        let raw: Record<string, unknown> = {}
        let audio: NoteInput['audio']
        if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
          const form = await req.formData!()
          for (const k of ['text', 'kind', 'lead', 'viewing', 'listing', 'contact']) {
            const v = form.get(k)
            if (typeof v === 'string' && v !== '') raw[k] = v
          }
          const f = form.get('audio')
          if (f && typeof f === 'object' && 'arrayBuffer' in f) audio = { name: f.name || 'voice-note', mimetype: (f.type || 'audio/webm').split(';')[0], data: Buffer.from(await f.arrayBuffer()) }
        } else raw = (await body(req)) as Record<string, unknown>
        const b = noteSchema.safeParse(raw)
        if (!b.success) return errorResponse(req, 400, 'Invalid input', b.error.flatten().fieldErrors)
        return json(req, await addNote(req, { ...b.data, audio }), 201)
      }),
  },
]
