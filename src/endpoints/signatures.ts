import type { Endpoint, PayloadRequest } from 'payload'
import { z } from 'zod'
import { isStaff } from '../access/roles'
import { resolveLocale, type Locale } from '../i18n/config'
import { formatDate, t } from '../i18n/messages'
import { binary, clientIp, errorResponse, json, rateLimit, relId } from '../lib/http'
import type { Lead, Listing, SignatureRequest } from '../payload-types'
import { earlyStartText, type SignatureKind } from '../services/signatureTemplates'
import {
  SignatureError,
  cancelSignatureRequest,
  createSignatureRequest,
  declineRequest,
  findOpenByToken,
  generateSignaturePdf,
  markViewed,
  parseSignatureImage,
  sendSignatureRequest,
  signRequest,
  textHash,
} from '../services/signatures'

const KINDS: SignatureKind[] = ['buyerAgreement', 'sellerMandate', 'viewingConfirmation', 'reservation', 'custom']
const fail = (req: PayloadRequest, err: unknown) => {
  if (err instanceof SignatureError) return errorResponse(req, err.status, err.message)
  throw err
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const ua = (req: PayloadRequest) => req.headers.get('user-agent') ?? ''

// ---------- staff ----------

/** POST /api/signature-requests/:id/send — send (or re-send) the signing link */
export const sendSignatureEndpoint: Endpoint = {
  path: '/:id/send',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    try {
      const sr = await sendSignatureRequest(req, String(req.routeParams?.id))
      return json(req, { ok: true, status: sr.status, expiresAt: sr.expiresAt })
    } catch (err) {
      return fail(req, err)
    }
  },
}

/** POST /api/signature-requests/:id/cancel — withdraw an unsigned request */
export const cancelSignatureEndpoint: Endpoint = {
  path: '/:id/cancel',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    try {
      await cancelSignatureRequest(req, String(req.routeParams?.id))
      return json(req, { ok: true })
    } catch (err) {
      return fail(req, err)
    }
  },
}

/** GET /api/signature-requests/:id/pdf — preview (draft) or the signed PDF */
export const signatureDownloadEndpoint: Endpoint = {
  path: '/:id/pdf',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const sr = (await req.payload.findByID({ collection: 'signature-requests', id: String(req.routeParams?.id), depth: 0, req })) as SignatureRequest
    const docId = relId(sr.signedDocument)
    if (docId) {
      const d = await req.payload.findByID({ collection: 'documents', id: docId, depth: 0, req })
      if (d.url) return new Response(null, { status: 302, headers: { Location: d.url } })
    }
    return binary(req, await generateSignaturePdf(req, sr), 'application/pdf', `signature-${sr.id}.pdf`)
  },
}

const createSchema = z.object({ kind: z.enum(KINDS as [SignatureKind, ...SignatureKind[]]).default('buyerAgreement'), locale: z.string().optional(), listing: z.union([z.number(), z.string()]).optional() })

/** POST /api/leads/:id/signature  { kind?, locale? } — draft for the lead's contact and listing */
export const leadSignatureEndpoint: Endpoint = {
  path: '/:id/signature',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = createSchema.safeParse((await req.json?.().catch(() => ({}))) ?? {})
    if (!b.success) return errorResponse(req, 400, 'Invalid input', b.error.flatten().fieldErrors)
    const lead = (await req.payload.findByID({ collection: 'leads', id: String(req.routeParams?.id), depth: 0, req })) as Lead
    if (!lead.contact) return errorResponse(req, 400, 'Lead has no contact')
    try {
      const sr = await createSignatureRequest(req, { kind: b.data.kind, contact: relId(lead.contact)!, listing: relId(lead.listing), lead: lead.id, locale: b.data.locale })
      return json(req, { ok: true, id: sr.id }, 201)
    } catch (err) {
      return fail(req, err)
    }
  },
}

/** POST /api/listings/:id/signature  { kind?: 'sellerMandate', locale? } — draft for the owner (seller mandate) */
export const listingSignatureEndpoint: Endpoint = {
  path: '/:id/signature',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const b = createSchema.safeParse((await req.json?.().catch(() => ({}))) ?? { kind: 'sellerMandate' })
    if (!b.success) return errorResponse(req, 400, 'Invalid input')
    const listing = (await req.payload.findByID({ collection: 'listings', id: String(req.routeParams?.id), depth: 0, req })) as Listing
    if (!listing.owner) return errorResponse(req, 400, 'Listing has no owner')
    try {
      const sr = await createSignatureRequest(req, { kind: b.data.kind ?? 'sellerMandate', contact: relId(listing.owner)!, listing: listing.id, locale: b.data.locale })
      return json(req, { ok: true, id: sr.id }, 201)
    } catch (err) {
      return fail(req, err)
    }
  },
}

// ---------- public signing page ----------

const tokenOf = (req: PayloadRequest) => String(req.routeParams?.token ?? '')

function page(req: PayloadRequest, locale: Locale, title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font-family:system-ui,Arial,sans-serif;background:#f4f4f5;color:#18181b;margin:0;padding:12px}main{max-width:760px;margin:3vh auto;background:#fff;border-radius:8px;padding:28px}h1{font-size:22px;margin:0 0 16px}.doc{white-space:pre-wrap;font-size:14px;line-height:1.55;border:1px solid #e4e4e7;border-radius:6px;padding:16px;max-height:55vh;overflow:auto;background:#fafafa}label{display:flex;gap:8px;align-items:flex-start;margin:12px 0;font-size:14px}input[type=text]{width:100%;box-sizing:border-box;padding:10px;font-size:16px;border:1px solid #d4d4d8;border-radius:4px}canvas{border:1px dashed #a1a1aa;border-radius:6px;width:100%;height:180px;touch-action:none;background:#fff}button{background:#1d4ed8;color:#fff;border:0;border-radius:6px;padding:12px 20px;font-size:15px;cursor:pointer;margin:12px 8px 0 0}button.sec{background:#e4e4e7;color:#18181b}small{color:#71717a}#msg{margin-top:12px;font-weight:600}a{color:#1d4ed8}</style></head><body><main>${body}</main></body></html>`
  const res = binary(req, html, 'text/html; charset=utf-8')
  return status === 200 ? res : new Response(res.body, { status, headers: res.headers })
}

const T = (locale: Locale, k: string) => t(locale, `signature.page.${k}` as never)

const signPage: Endpoint = {
  path: '/public/sign/:token',
  method: 'get',
  handler: async (req) => {
    let locale = resolveLocale(String(req.searchParams?.get('locale') ?? ''))
    let sr: SignatureRequest
    try {
      sr = await findOpenByToken(req, tokenOf(req))
    } catch (err) {
      if (!(err instanceof SignatureError)) throw err
      const key = err.status === 410 ? 'expired' : 'invalid'
      return page(req, locale, T(locale, `${key}Title`), `<h1>${esc(T(locale, `${key}Title`))}</h1><p>${esc(T(locale, `${key}Body`))}</p>`, err.status)
    }
    locale = resolveLocale(sr.language)
    if (sr.status === 'signed' || sr.status === 'declined') {
      const k = sr.status === 'signed' ? 'done' : 'declined'
      return page(req, locale, T(locale, `${k}Title`), `<h1>${esc(T(locale, `${k}Title`))}</h1><p>${esc(T(locale, `${k}Body`))}</p>`)
    }
    if (req.searchParams?.get('preview') !== '1') sr = await markViewed(req, sr, clientIp(req), ua(req))
    const text = [sr.body, sr.consumer && sr.withdrawalNotice ? `\n\n────────\n\n${sr.withdrawalNotice}` : ''].join('')
    const body = `<h1>${esc(sr.title)}</h1>
<p><small>${esc(T(locale, 'intro'))} ${esc(formatDate(sr.expiresAt ?? new Date().toISOString(), locale))}</small></p>
<div class="doc">${esc(text)}</div>
<p><a href="/api/public/sign/${esc(sr.token!)}/pdf">${esc(T(locale, 'download'))}</a></p>
<form id="f">
<label><input type="checkbox" name="read" required> <span>${esc(T(locale, 'readConfirm'))}</span></label>
${sr.consumer ? `<label><input type="checkbox" name="earlyStart"> <span>${esc(earlyStartText(locale))} <small>(${esc(T(locale, 'optional'))})</small></span></label>` : ''}
<p><b>${esc(T(locale, 'name'))}</b><br><input type="text" name="name" required minlength="3" autocomplete="name" value=""></p>
<p><b>${esc(T(locale, 'draw'))}</b><br><canvas id="pad" width="700" height="180"></canvas><br><button type="button" class="sec" id="clear">${esc(T(locale, 'clear'))}</button></p>
<p><small>${esc(T(locale, 'legal'))}</small></p>
<button type="submit">${esc(T(locale, 'sign'))}</button><button type="button" class="sec" id="decline">${esc(T(locale, 'decline'))}</button>
<div id="msg"></div>
</form>
<script>
(function(){
var c=document.getElementById('pad'),x=c.getContext('2d'),drawing=false,used=false;x.lineWidth=2.4;x.lineCap='round';x.strokeStyle='#111';
function pos(e){var r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]}
c.addEventListener('pointerdown',function(e){drawing=true;used=true;var p=pos(e);x.beginPath();x.moveTo(p[0],p[1]);c.setPointerCapture(e.pointerId)});
c.addEventListener('pointermove',function(e){if(!drawing)return;var p=pos(e);x.lineTo(p[0],p[1]);x.stroke()});
c.addEventListener('pointerup',function(){drawing=false});
document.getElementById('clear').onclick=function(){x.clearRect(0,0,c.width,c.height);used=false};
var f=document.getElementById('f'),el=f.elements,msg=document.getElementById('msg'),url=location.pathname;
f.onsubmit=async function(e){e.preventDefault();if(!used){msg.textContent=${JSON.stringify(T(locale, 'drawFirst'))};return}
msg.textContent='…';var r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:el.namedItem('name').value,signature:c.toDataURL('image/png'),earlyStart:!!(el.namedItem('earlyStart')&&el.namedItem('earlyStart').checked),read:el.namedItem('read').checked,hash:${JSON.stringify(textHash(sr))}})});
var b=await r.json().catch(function(){return {}});if(r.ok){location.reload()}else{msg.textContent=(b.error||r.status)+(b.details?': '+Object.values(b.details).join(' '):'')}};
document.getElementById('decline').onclick=async function(){var reason=prompt(${JSON.stringify(T(locale, 'declineReason'))});if(reason===null)return;
var r=await fetch(url+'/decline',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason:reason})});if(r.ok)location.reload()};
})();
</script>`
    return page(req, locale, sr.title, body)
  },
}

const signSchema = z.object({
  name: z.string().min(3).max(200),
  signature: z.string().max(600_000),
  read: z.literal(true, { message: 'Please confirm that you have read the document' }),
  earlyStart: z.boolean().optional(),
  hash: z.string().max(64).optional(),
})

const submitSignature: Endpoint = {
  path: '/public/sign/:token',
  method: 'post',
  handler: async (req) => {
    const ip = clientIp(req)
    if (!rateLimit(`sign:${ip}`, 10, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    const b = signSchema.safeParse((await req.json?.().catch(() => null)) ?? {})
    if (!b.success) return errorResponse(req, 400, 'Invalid input', b.error.flatten().fieldErrors)
    try {
      const png = parseSignatureImage(b.data.signature)
      const sr = await signRequest(req, tokenOf(req), { typedName: b.data.name, signaturePng: png, earlyStart: b.data.earlyStart, ip, userAgent: ua(req), hash: b.data.hash })
      return json(req, { ok: true, status: sr.status, signedAt: sr.signedAt })
    } catch (err) {
      return fail(req, err)
    }
  },
}

const decline: Endpoint = {
  path: '/public/sign/:token/decline',
  method: 'post',
  handler: async (req) => {
    const b = ((await req.json?.().catch(() => ({}))) ?? {}) as { reason?: string }
    try {
      await declineRequest(req, tokenOf(req), { reason: typeof b.reason === 'string' ? b.reason : undefined, ip: clientIp(req), userAgent: ua(req) })
      return json(req, { ok: true })
    } catch (err) {
      return fail(req, err)
    }
  },
}

/** GET /api/public/sign/:token/pdf — the document as PDF (unsigned preview, or with signature page once signed) */
const publicPdf: Endpoint = {
  path: '/public/sign/:token/pdf',
  method: 'get',
  handler: async (req) => {
    try {
      const sr = await findOpenByToken(req, tokenOf(req))
      return binary(req, await generateSignaturePdf(req, { ...sr, status: sr.status === 'signed' ? 'viewed' : sr.status }), 'application/pdf', `document-${sr.id}.pdf`)
    } catch (err) {
      return fail(req, err)
    }
  },
}

export const signaturePublicEndpoints: Endpoint[] = [signPage, submitSignature, decline, publicPdf]
