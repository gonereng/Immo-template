import type { Endpoint, PayloadRequest } from 'payload'
import { z } from 'zod'
import { isStaff } from '../access/roles'
import { EMPLOYMENT } from '../collections/Applications'
import { PUBLIC_STATUSES } from '../collections/listingOptions'
import { localeCodes, resolveLocale, type Locale } from '../i18n/config'
import { binary, clientIp, errorResponse, json, rateLimit, relId } from '../lib/http'
import type { Document, Lead, Listing } from '../payload-types'
import {
  APPLICANT_DOC_MAX_BYTES,
  APPLICANT_DOC_TYPES,
  ApplicationError,
  addApplicationDocument,
  decideApplicants,
  findByToken,
  formListing,
  inviteApplicant,
  rankApplicants,
  submitApplication,
} from '../services/applications'
import { upsertContact } from './public'

const tokenOf = (req: PayloadRequest) => String(req.routeParams?.token ?? '')
const fail = (req: PayloadRequest, err: unknown) => {
  if (err instanceof ApplicationError) return errorResponse(req, err.status, err.message)
  throw err
}

const DISCLOSURE_FIELDS = [
  'adults',
  'children',
  'moveInDate',
  'employment',
  'employer',
  'employedSince',
  'netIncome',
  'probation',
  'pets',
  'petsDetails',
  'smoker',
  'currentLandlord',
  'rentArrears',
  'insolvency',
  'equity',
  'financingConfirmed',
  'cashPurchase',
  'message',
] as const

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}(-\d{2})?/, 'YYYY-MM-DD')
  .transform((s) => (s.length === 7 ? `${s}-01` : s.slice(0, 10)))
const disclosureSchema = z.object({
  adults: z.coerce.number().int().min(1).max(20).optional(),
  children: z.coerce.number().int().min(0).max(20).optional(),
  moveInDate: isoDate.optional(),
  employment: z.enum(EMPLOYMENT.map((o) => o.value) as [string, ...string[]]).optional(),
  employer: z.string().max(200).optional(),
  employedSince: isoDate.optional(),
  netIncome: z.coerce.number().min(0).max(10_000_000).optional(),
  probation: z.boolean().optional(),
  pets: z.boolean().optional(),
  petsDetails: z.string().max(200).optional(),
  smoker: z.boolean().optional(),
  currentLandlord: z.string().max(200).optional(),
  rentArrears: z.boolean().optional(),
  insolvency: z.boolean().optional(),
  equity: z.coerce.number().min(0).max(1_000_000_000).optional(),
  financingConfirmed: z.boolean().optional(),
  cashPurchase: z.boolean().optional(),
  message: z.string().max(3000).optional(),
  consent: z.literal(true, { message: 'Consent is required' }),
  /** false = save draft without submitting */
  final: z.boolean().optional(),
  locale: z.string().optional(),
})

/** GET /api/public/applications/:token — form state for the website */
const getForm: Endpoint = {
  path: '/public/applications/:token',
  method: 'get',
  handler: async (req) => {
    if (!rateLimit(`appget:${clientIp(req)}`, 60, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    const app = await findByToken(req, tokenOf(req))
    if (!app) return errorResponse(req, 404, 'Invalid link')
    const locale = resolveLocale(req.searchParams.get('locale'))
    const [listing, contact, settings] = await Promise.all([
      req.payload.findByID({ collection: 'listings', id: relId(app.listing)!, depth: 0, locale, overrideAccess: true, req }) as Promise<Listing>,
      req.payload.findByID({ collection: 'contacts', id: relId(app.contact)!, depth: 0, overrideAccess: true, req }),
      req.payload.findGlobal({ slug: 'agency-settings', depth: 0, locale, req }),
    ])
    const docIds = (app.documents ?? []).map(relId).filter(Boolean)
    const docs = docIds.length ? (await req.payload.find({ collection: 'documents', where: { id: { in: docIds } }, depth: 0, overrideAccess: true, req })).docs : []
    const values: Record<string, unknown> = {}
    for (const f of DISCLOSURE_FIELDS) if (app[f] !== null && app[f] !== undefined) values[f] = f.endsWith('Date') || f === 'employedSince' ? String(app[f]).slice(0, 10) : app[f]
    return json(req, {
      status: app.status,
      editable: ['invited', 'submitted'].includes(app.status),
      listing: formListing(listing, locale),
      applicant: { firstName: contact.firstName, lastName: contact.lastName, email: contact.email },
      values,
      documents: (docs as Document[]).map((d) => ({ id: d.id, type: d.type, title: d.title })),
      documentTypes: APPLICANT_DOC_TYPES,
      employmentOptions: EMPLOYMENT.map((o) => ({ value: o.value, label: o.label[locale] })),
      maxFileSize: APPLICANT_DOC_MAX_BYTES,
      consentText: settings?.consentText ?? null,
      agency: settings?.name ?? null,
    })
  },
}

/** POST /api/public/applications/:token — save / submit the self-disclosure (JSON) */
const submit: Endpoint = {
  path: '/public/applications/:token',
  method: 'post',
  handler: async (req) => {
    if (!rateLimit(`appsub:${clientIp(req)}`, 20, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    let raw: unknown = {}
    try {
      raw = await req.json?.()
    } catch {
      /* empty */
    }
    const parsed = disclosureSchema.safeParse(raw)
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten())
    const { consent: _c, final, locale: _l, ...data } = parsed.data
    try {
      const app = await submitApplication(req, tokenOf(req), data as never, { ip: clientIp(req), final })
      return json(req, { ok: true, status: app.status })
    } catch (err) {
      return fail(req, err)
    }
  },
}

/** POST /api/public/applications/:token/documents — multipart: file + type (incomeProof|creditReport|rentClearance|identity|financingProof|other) */
const upload: Endpoint = {
  path: '/public/applications/:token/documents',
  method: 'post',
  handler: async (req) => {
    if (!rateLimit(`appdoc:${clientIp(req)}`, 30, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    const len = Number(req.headers.get('content-length') ?? 0)
    if (len > APPLICANT_DOC_MAX_BYTES + 64 * 1024) return errorResponse(req, 413, 'File too large (max. 10 MB)')
    // plain multipart form (file + type), as browsers and the Astro site send it
    let file: { name: string; mimetype: string; data: Buffer } | null = null
    let type = req.searchParams.get('type') ?? 'other'
    try {
      const form = await req.formData!()
      const f = form.get('file')
      if (f && typeof f === 'object' && 'arrayBuffer' in f) file = { name: f.name || 'upload', mimetype: f.type, data: Buffer.from(await f.arrayBuffer()) }
      if (typeof form.get('type') === 'string') type = String(form.get('type'))
    } catch {
      /* not multipart */
    }
    if (!file) return errorResponse(req, 400, 'file is required (multipart/form-data)')
    try {
      const doc = await addApplicationDocument(req, tokenOf(req), file, type)
      return json(req, { ok: true, document: doc }, 201)
    } catch (err) {
      return fail(req, err)
    }
  },
}

const applySchema = z.object({
  salutation: z.enum(['mr', 'ms', 'diverse', 'company']).optional(),
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100),
  email: z.string().email().max(200),
  phone: z.string().max(50).optional(),
  locale: z.string().optional(),
  consent: z.literal(true, { message: 'Consent is required' }),
  website: z.string().max(0).optional(),
})

/**
 * POST /api/public/listings/:slug/apply — prospect applies on the website (listing must have
 * "online applications" switched on). The form link is only sent by e-mail (proves the address).
 */
const apply: Endpoint = {
  path: '/public/listings/:slug/apply',
  method: 'post',
  handler: async (req) => {
    if (!rateLimit(`apply:${clientIp(req)}`, 5, 10 * 60_000)) return errorResponse(req, 429, 'Too many requests')
    let raw: unknown = {}
    try {
      raw = await req.json?.()
    } catch {
      /* empty */
    }
    const parsed = applySchema.safeParse(raw)
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten())
    const input = parsed.data
    if (input.website) return json(req, { ok: true }, 202)
    const ref = String(req.routeParams?.slug ?? '')
    let listing: Listing | null = null
    for (const locale of localeCodes) {
      const r = await req.payload.find({
        collection: 'listings',
        where: {
          and: [
            { status: { in: [...PUBLIC_STATUSES] } },
            { or: [...(/^\d+$/.test(ref) ? [{ id: { equals: Number(ref) } }] : []), { slug: { equals: ref } }, { referenceNumber: { equals: ref } }] },
          ],
        },
        locale,
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
      })
      if ((listing = (r.docs[0] as Listing) ?? null)) break
    }
    if (!listing) return errorResponse(req, 404, 'Not found')
    if (!listing.acceptApplications) return errorResponse(req, 403, 'Applications are not open for this listing')
    const rent = listing.marketingType === 'rent'
    const contact = await upsertContact(req, input, [rent ? 'tenant' : 'buyer'])
    // reuse an open lead for this listing, else create one
    const leads = await req.payload.find({
      collection: 'leads',
      where: { and: [{ contact: { equals: contact.id } }, { listing: { equals: listing.id } }, { status: { not_in: ['won', 'lost'] } }] },
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
    })
    const lead =
      (leads.docs[0] as Lead | undefined) ??
      ((await req.payload.create({
        collection: 'leads',
        data: { contact: contact.id, listing: listing.id, type: rent ? 'rent' : 'buy', source: 'website', status: 'qualified', message: 'Online-Bewerbung / online application' },
        overrideAccess: true,
        req,
        context: { skipNotifications: true },
      })) as Lead)
    await inviteApplicant(req, { listing: listing.id, contact: contact.id, lead: lead.id })
    return json(req, { ok: true }, 202)
  },
}

// ---------- built-in form (used when APPLICATION_FORM_URL is not set) ----------

const FORM_TEXT: Record<Locale, Record<string, string>> = {
  de: {
    title: 'Selbstauskunft',
    household: 'Haushalt',
    adults: 'Erwachsene',
    children: 'Kinder',
    moveInDate: 'Gewünschter Einzug',
    work: 'Beruf & Einkommen',
    employment: 'Beschäftigung',
    employer: 'Arbeitgeber',
    employedSince: 'Beschäftigt seit',
    netIncome: 'Haushaltsnettoeinkommen (€ / Monat)',
    probation: 'Ich bin in der Probezeit',
    living: 'Wohnen',
    pets: 'Haustiere',
    petsDetails: 'Welche Haustiere?',
    smoker: 'Raucher*in',
    currentLandlord: 'Aktuelle*r Vermieter*in',
    rentArrears: 'Es bestehen Mietrückstände',
    insolvency: 'Insolvenzverfahren / eidesstattliche Versicherung in den letzten 5 Jahren',
    financing: 'Finanzierung',
    equity: 'Eigenkapital (€)',
    financingConfirmed: 'Eine Finanzierungsbestätigung meiner Bank liegt vor',
    cashPurchase: 'Barkauf ohne Finanzierung',
    message: 'Nachricht',
    docs: 'Unterlagen (PDF/JPG/PNG, max. 10 MB)',
    upload: 'Hochladen',
    incomeProof: 'Einkommensnachweis',
    creditReport: 'SCHUFA-Auskunft',
    rentClearance: 'Mietschuldenfreiheitsbescheinigung',
    identity: 'Ausweis',
    financingProof: 'Finanzierungsbestätigung',
    other: 'Sonstiges',
    consent: 'Ich willige ein, dass meine Angaben und Unterlagen zur Auswahl für dieses Objekt verarbeitet und an den Eigentümer weitergegeben werden. Bei einer Absage werden sie nach spätestens 6 Monaten gelöscht.',
    save: 'Zwischenspeichern',
    submit: 'Absenden',
    saved: 'Gespeichert.',
    sent: 'Vielen Dank! Ihre Selbstauskunft ist bei uns eingegangen. Sie können sie bis zur Entscheidung noch ändern.',
    locked: 'Diese Bewerbung ist abgeschlossen und kann nicht mehr geändert werden.',
    invalid: 'Dieser Link ist ungültig oder abgelaufen.',
    error: 'Fehler',
    select: 'Bitte wählen',
  },
  en: {
    title: 'Self-disclosure',
    household: 'Household',
    adults: 'Adults',
    children: 'Children',
    moveInDate: 'Desired move-in date',
    work: 'Work & income',
    employment: 'Employment',
    employer: 'Employer',
    employedSince: 'Employed since',
    netIncome: 'Household net income (€ / month)',
    probation: 'I am on probation',
    living: 'Living',
    pets: 'Pets',
    petsDetails: 'Which pets?',
    smoker: 'Smoker',
    currentLandlord: 'Current landlord',
    rentArrears: 'I have rent arrears',
    insolvency: 'Insolvency proceedings in the last 5 years',
    financing: 'Financing',
    equity: 'Equity (€)',
    financingConfirmed: 'I have a financing confirmation from my bank',
    cashPurchase: 'Cash purchase without financing',
    message: 'Message',
    docs: 'Documents (PDF/JPG/PNG, max. 10 MB)',
    upload: 'Upload',
    incomeProof: 'Proof of income',
    creditReport: 'Credit report (SCHUFA)',
    rentClearance: 'Rent clearance certificate',
    identity: 'ID',
    financingProof: 'Financing confirmation',
    other: 'Other',
    consent: 'I consent to my details and documents being processed for the selection for this property and passed on to the owner. If I am not selected, they will be deleted within 6 months.',
    save: 'Save draft',
    submit: 'Submit',
    saved: 'Saved.',
    sent: 'Thank you! We have received your self-disclosure. You can still change it until a decision is made.',
    locked: 'This application is closed and can no longer be changed.',
    invalid: 'This link is invalid or has expired.',
    error: 'Error',
    select: 'Please choose',
  },
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** GET /api/public/applications/:token/form?locale=de — self-contained HTML form */
const formPage: Endpoint = {
  path: '/public/applications/:token/form',
  method: 'get',
  handler: async (req) => {
    const locale = resolveLocale(req.searchParams.get('locale'))
    const T = FORM_TEXT[locale] ?? FORM_TEXT.de
    const token = tokenOf(req)
    const app = await findByToken(req, token)
    const shell = (body: string) =>
      binary(
        req,
        `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${T.title}</title>
<style>body{font-family:system-ui,Arial,sans-serif;background:#f4f4f5;color:#18181b;margin:0;padding:16px}main{max-width:640px;margin:4vh auto;background:#fff;border-radius:8px;padding:28px}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:24px 0 8px;border-bottom:1px solid #e4e4e7;padding-bottom:4px}label{display:block;margin:8px 0;font-size:14px}input[type=text],input[type=number],input[type=date],input[type=month],select,textarea{display:block;width:100%;box-sizing:border-box;padding:8px;margin-top:4px;border:1px solid #d4d4d8;border-radius:4px;font-size:15px}label.cb{display:flex;gap:8px;align-items:flex-start}.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}button{background:#1d4ed8;color:#fff;border:0;border-radius:6px;padding:12px 20px;font-size:15px;cursor:pointer;margin:16px 8px 0 0}button.sec{background:#e4e4e7;color:#18181b}small{color:#71717a}#msg{margin-top:12px;font-weight:600}ul{padding-left:18px}</style></head><body><main>${body}</main></body></html>`,
        'text/html; charset=utf-8',
      )
    if (!app) return shell(`<h1>${T.title}</h1><p>${T.invalid}</p>`)
    const listing = (await req.payload.findByID({ collection: 'listings', id: relId(app.listing)!, depth: 0, locale, overrideAccess: true, req })) as Listing
    const info = formListing(listing, locale)
    if (!['invited', 'submitted'].includes(app.status)) return shell(`<h1>${T.title}</h1><p><b>${esc(info.title)}</b></p><p>${T.locked}</p>`)
    const rent = info.marketingType === 'rent'
    const docTypes = rent ? ['incomeProof', 'creditReport', 'rentClearance', 'identity', 'other'] : ['financingProof', 'identity', 'other']
    const cb = (n: string) => `<label class="cb"><input type="checkbox" name="${n}"> ${T[n]}</label>`
    const body = `<small>${esc(info.referenceNumber)} · ${esc(info.city)} · ${esc(info.priceFormatted)}</small><h1>${T.title}</h1><p><b>${esc(info.title)}</b></p>
<form id="f">
<h2>${T.household}</h2><div class="row"><label>${T.adults}<input type="number" name="adults" min="1" max="20" value="1"></label><label>${T.children}<input type="number" name="children" min="0" max="20" value="0"></label></div>
${rent ? `<label>${T.moveInDate}<input type="date" name="moveInDate"></label>` : ''}
<h2>${T.work}</h2><label>${T.employment}<select name="employment"><option value="">${T.select}</option>${EMPLOYMENT.map((o) => `<option value="${o.value}">${esc(o.label[locale])}</option>`).join('')}</select></label>
<div class="row"><label>${T.employer}<input type="text" name="employer" maxlength="200"></label><label>${T.employedSince}<input type="month" name="employedSince"></label></div>
<label>${T.netIncome}<input type="number" name="netIncome" min="0" step="10"></label>${rent ? cb('probation') : ''}
${
  rent
    ? `<h2>${T.living}</h2>${cb('pets')}<label>${T.petsDetails}<input type="text" name="petsDetails" maxlength="200"></label>${cb('smoker')}<label>${T.currentLandlord}<input type="text" name="currentLandlord" maxlength="200"></label>${cb('rentArrears')}${cb('insolvency')}`
    : `<h2>${T.financing}</h2><label>${T.equity}<input type="number" name="equity" min="0" step="1000"></label>${cb('financingConfirmed')}${cb('cashPurchase')}${cb('insolvency')}`
}
<label>${T.message}<textarea name="message" rows="3" maxlength="3000"></textarea></label>
<h2>${T.docs}</h2><ul id="docs"></ul><div class="row"><select id="dt">${docTypes.map((d) => `<option value="${d}">${T[d]}</option>`).join('')}</select><input type="file" id="file" accept=".pdf,image/jpeg,image/png,image/webp,image/heic"></div><button type="button" class="sec" id="up">${T.upload}</button>
<h2></h2><label class="cb"><input type="checkbox" name="consent" required> ${T.consent}</label>
<button type="button" class="sec" id="save">${T.save}</button><button type="submit">${T.submit}</button><div id="msg"></div></form>
<script>
const api=${JSON.stringify(`/api/public/applications/${token}`)},T=${JSON.stringify({ saved: T.saved, sent: T.sent, error: T.error, ...Object.fromEntries(APPLICANT_DOC_TYPES.map((d) => [d, T[d]])) })},f=document.getElementById('f'),msg=document.getElementById('msg');
const showDocs=(d)=>{document.getElementById('docs').innerHTML=d.map(x=>'<li>'+(T[x.type]||x.type)+': '+x.title.replace(/[<>&]/g,'')+'</li>').join('')};
fetch(api+'?locale=${locale}').then(r=>r.json()).then(s=>{for(const[k,v]of Object.entries(s.values||{})){const el=f.elements[k];if(!el)continue;if(el.type==='checkbox')el.checked=!!v;else el.value=k==='employedSince'?String(v).slice(0,7):v}showDocs(s.documents||[])});
const send=async(final)=>{const d={final,consent:f.elements.consent.checked};for(const el of f.elements){if(!el.name||el.name==='consent')continue;if(el.type==='checkbox')d[el.name]=el.checked;else if(el.value!=='')d[el.name]=el.type==='number'?Number(el.value):el.value}
if(!d.consent){f.elements.consent.reportValidity();return}const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});const b=await r.json().catch(()=>({}));msg.textContent=r.ok?(final?T.sent:T.saved):T.error+': '+(b.error||r.status)};
f.addEventListener('submit',e=>{e.preventDefault();send(true)});document.getElementById('save').onclick=()=>send(false);
document.getElementById('up').onclick=async()=>{const file=document.getElementById('file').files[0];if(!file)return;const fd=new FormData();fd.append('file',file);fd.append('type',document.getElementById('dt').value);msg.textContent='…';const r=await fetch(api+'/documents',{method:'POST',body:fd});const b=await r.json().catch(()=>({}));if(!r.ok){msg.textContent=T.error+': '+(b.error||r.status);return}msg.textContent='✓ '+b.document.name;document.getElementById('file').value='';const s=await (await fetch(api)).json();showDocs(s.documents||[])};
</script>`
    return shell(body)
  },
}

export const applicationPublicEndpoints: Endpoint[] = [formPage, upload, getForm, submit, apply]

// ---------- staff ----------

/** POST /api/leads/:id/invite-application  { send?: true } — create the application and e-mail the link */
export const inviteApplicationEndpoint: Endpoint = {
  path: '/:id/invite-application',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const lead = (await req.payload.findByID({ collection: 'leads', id: String(req.routeParams?.id), depth: 0, overrideAccess: false, req }).catch(() => null)) as Lead | null
    if (!lead) return errorResponse(req, 404, 'Not found')
    if (!lead.listing) return errorResponse(req, 400, 'The lead has no listing')
    const b = ((await req.json?.().catch(() => ({}))) ?? {}) as { send?: boolean }
    const res = await inviteApplicant(req, { listing: relId(lead.listing)!, contact: relId(lead.contact)!, lead: lead.id }, { send: b.send !== false })
    return json(req, { ok: true, id: res.application.id, reused: res.reused, url: res.url }, res.reused ? 200 : 201)
  },
}

/** GET /api/listings/:id/applicants?all=true — ranked applicants (best first) */
export const applicantsEndpoint: Endpoint = {
  path: '/:id/applicants',
  method: 'get',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const id = String(req.routeParams?.id)
    const applicants = await rankApplicants(req, id, { includeClosed: req.searchParams.get('all') === 'true' })
    return json(req, { listing: Number(id), applicants })
  },
}

const decideSchema = z.object({
  accept: z.array(z.union([z.number(), z.string()])).optional(),
  reject: z.array(z.union([z.number(), z.string()])).optional(),
  shortlist: z.array(z.union([z.number(), z.string()])).optional(),
  rejectOthers: z.boolean().optional(),
  notify: z.boolean().optional(),
})

/** POST /api/listings/:id/applicants/decide  { accept: [ids], shortlist: [ids], reject: [ids], rejectOthers?: bool, notify?: true } */
export const decideApplicantsEndpoint: Endpoint = {
  path: '/:id/applicants/decide',
  method: 'post',
  handler: async (req) => {
    if (!isStaff(req.user)) return errorResponse(req, 401, 'Unauthorized')
    const parsed = decideSchema.safeParse(await req.json?.().catch(() => ({})))
    if (!parsed.success) return errorResponse(req, 400, 'Invalid input', parsed.error.flatten())
    return json(req, await decideApplicants(req, String(req.routeParams?.id), parsed.data))
  },
}

