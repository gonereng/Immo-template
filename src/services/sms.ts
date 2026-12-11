/**
 * SMS sending with a small provider abstraction.
 * SMS_PROVIDER = twilio | seven | test (default: test, which only logs)
 *  - twilio: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, SMS_FROM (number or sender name)
 *  - seven : SEVEN_API_KEY (seven.io, formerly sms77; German provider), SMS_FROM (max 11 chars)
 */
import type { PayloadRequest } from 'payload'

export type SmsProvider = 'twilio' | 'seven' | 'test'
export const smsProvider = (): SmsProvider => {
  const p = process.env.SMS_PROVIDER
  return p === 'twilio' || p === 'seven' ? p : 'test'
}

/** Normalise a phone number to E.164 (+49…). Numbers without country code are taken as German. */
export function toE164(raw: string | null | undefined, defaultCountryCode = process.env.SMS_DEFAULT_COUNTRY_CODE || '49'): string | null {
  if (!raw) return null
  let n = raw.replace(/[^\d+]/g, '')
  if (n.startsWith('00')) n = `+${n.slice(2)}`
  else if (n.startsWith('0')) n = `+${defaultCountryCode}${n.slice(1)}`
  else if (!n.startsWith('+')) n = `+${defaultCountryCode}${n}`
  return /^\+\d{8,15}$/.test(n) ? n : null
}

/** Only mobile numbers can receive SMS. German mobile prefixes: 015x, 016x, 017x. */
export const isLikelyMobile = (e164: string) => !e164.startsWith('+49') || /^\+491[567]/.test(e164)

export async function sendSms(req: PayloadRequest, to: string, text: string): Promise<{ provider: SmsProvider; id?: string }> {
  const number = toE164(to)
  if (!number) throw new Error(`Invalid phone number: ${to}`)
  const from = process.env.SMS_FROM || 'Immobilien'
  const provider = smsProvider()
  if (provider === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID
    const token = process.env.TWILIO_AUTH_TOKEN
    if (!sid || !token) throw new Error('TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN missing')
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: number, From: from, Body: text }),
    })
    const body = (await res.json().catch(() => ({}))) as { sid?: string; message?: string }
    if (!res.ok) throw new Error(`Twilio ${res.status}: ${body.message ?? ''}`)
    return { provider, id: body.sid }
  }
  if (provider === 'seven') {
    const key = process.env.SEVEN_API_KEY
    if (!key) throw new Error('SEVEN_API_KEY missing')
    const res = await fetch('https://gateway.seven.io/api/sms', {
      method: 'POST',
      headers: { 'X-Api-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ to: number, text, from: from.slice(0, 11) }),
    })
    const body = (await res.json().catch(() => ({}))) as { success?: string; messages?: { id?: string }[] }
    if (!res.ok || (body.success && body.success !== '100')) throw new Error(`seven.io ${res.status} (${body.success ?? ''})`)
    return { provider, id: body.messages?.[0]?.id }
  }
  req.payload.logger.info(`[SMS test mode] to ${number}: ${text}`)
  return { provider }
}
