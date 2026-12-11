/**
 * Shared Claude client (Anthropic API).
 *
 * - Enabled when ANTHROPIC_API_KEY is set (or AI_PROVIDER=claude with another credential
 *   source such as `ant auth login`). Otherwise `aiEnabled()` is false and callers fall
 *   back to their stub/test behaviour.
 * - Model: AI_MODEL (default claude-opus-5-5).
 * - Server-side fallbacks are enabled: if the model declines a request, the API retries it
 *   on a fallback model automatically (beta `server-side-fallback-2026-07-01`).
 *   Set AI_FALLBACKS=false to turn that off.
 */
import Anthropic from '@anthropic-ai/sdk'

export const AI_MODEL = process.env.AI_MODEL || 'claude-opus-5-5'

let client: Anthropic | null = null

export function aiEnabled(): boolean {
  if (process.env.AI_PROVIDER === 'off') return false
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.AI_PROVIDER === 'claude')
}

function getClient(): Anthropic {
  if (!client) client = new Anthropic()
  return client
}

export class AiError extends Error {
  constructor(
    message: string,
    public readonly status = 502,
  ) {
    super(message)
  }
}

export type AiContent = Anthropic.Beta.Messages.BetaContentBlockParam

type AskOptions = {
  system: string
  content: string | AiContent[]
  /** JSON schema the answer must follow (structured outputs). */
  schema?: Record<string, unknown>
  effort?: 'low' | 'medium' | 'high'
  maxTokens?: number
}

/** One request to Claude. Returns the text answer (or parsed JSON when `schema` is given). */
export async function askClaude<T = string>(opts: AskOptions): Promise<T> {
  if (!aiEnabled()) throw new AiError('AI is not configured (set ANTHROPIC_API_KEY)', 503)
  const useFallbacks = process.env.AI_FALLBACKS !== 'false'
  try {
    const stream = getClient().beta.messages.stream({
      model: AI_MODEL,
      max_tokens: opts.maxTokens ?? 8000,
      system: opts.system,
      messages: [{ role: 'user', content: opts.content }],
      output_config: {
        effort: opts.effort ?? 'medium',
        ...(opts.schema ? { format: { type: 'json_schema' as const, schema: opts.schema } } : {}),
      },
      ...(useFallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new AiError('The AI declined this request', 422)
    if (msg.stop_reason === 'max_tokens') throw new AiError('The AI answer was cut off (too long)', 502)
    const text = msg.content
      .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('')
    if (!opts.schema) return text.trim() as T
    try {
      return JSON.parse(text) as T
    } catch {
      throw new AiError('The AI returned invalid JSON', 502)
    }
  } catch (err) {
    if (err instanceof AiError) throw err
    if (err instanceof Anthropic.RateLimitError) throw new AiError('AI rate limit reached, try again shortly', 429)
    if (err instanceof Anthropic.AuthenticationError) throw new AiError('AI credentials are invalid', 503)
    if (err instanceof Anthropic.APIError) throw new AiError(`AI request failed (${err.status ?? 'network'})`, 502)
    throw err
  }
}

/** Build a base64 image block for Claude from raw bytes. */
export function imageBlock(data: Buffer, mimeType: string): AiContent {
  const media_type = (['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(mimeType) ? mimeType : 'image/jpeg') as
    | 'image/jpeg'
    | 'image/png'
    | 'image/gif'
    | 'image/webp'
  return { type: 'image', source: { type: 'base64', media_type, data: data.toString('base64') } }
}
