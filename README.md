# Immo Backend

A backend for a real estate agent or agency, built with **Payload CMS 3 on Next.js 16** and **PostgreSQL**.
It is the admin panel and API for your properties, enquiries and portal publishing. Your website, for example built with **Astro**, reads from it over HTTP.

```
┌──────────────────────┐        REST / GraphQL        ┌───────────────────────────────┐
│  Astro website       │  ─────────────────────────►  │  Immo Backend (this repo)     │
│  (static or SSR)     │  /api/public/*  (JSON)       │  Next.js + Payload CMS        │
└──────────────────────┘                              │  /admin  → admin panel        │
                                                      │  jobs    → portal sync, mail  │
   ImmoScout24 API  ◄──── OAuth 1.0a REST ───────────┤                               │
   Immowelt, Kleinanzeigen … ◄── OpenImmo ZIP/FTP ───┤         PostgreSQL            │
                                                      └───────────────────────────────┘
```

**Why Payload on Next.js?** You wanted Next.js where possible, with Astro as the frontend. Payload runs *inside* Next.js and provides the admin UI, login, roles, translatable fields, file uploads, a job queue, and REST and GraphQL APIs. There is no React frontend in this repo, so any frontend (Astro, a mobile app, n8n) can use the API.

---

## Features

| Area | What you get |
|---|---|
| **Login & roles** | E-mail/password login, account lockout after 5 failed attempts, password reset, API keys for technical users. Roles: **Admin** (everything), **Agent** (only their own or unassigned leads, contacts, viewings and tasks), **Assistant** (back office: everything except settings and users). The first user automatically becomes admin. |
| **Multiple languages** | Content is translatable per field (title, descriptions, SEO, slug, commission text, …), with **DE + EN** set up. The admin UI is in DE and EN; each user picks their own. E-mails go out in the contact's preferred language, the Exposé PDF is available in every language, and the public API takes `?locale=`. |
| **Listings** | Sale or rent; apartment, house, land, commercial and more, with German subtypes. Prices (purchase, cold/warm rent, ancillary costs, deposit, owner association fee, commission), areas, features, condition and heating. **Energy certificate fields required by GEG § 87** (checked before a residential listing can go live). Photos, floor plans, private documents, virtual tour and video URLs, SEO fields with an automatic slug per language. Exact address hidden from the public unless released. Agency agreement details (type, term, seller commission, valuation) are visible to staff only. Version history. |
| **Portal sync** | Choose portals per listing. Saving an active or reserved listing publishes it; sold, rented, archived or deselected listings are removed automatically. Connectors: **OpenImmo 1.2.7** by FTP/FTPS with presets for Immowelt, Kleinanzeigen, willhaben (AT) and regional portals; **ImmoScout24 REST API** (OAuth 1.0a: create/update, picture upload, publish, depublish); **OpenImmo pull feed** and **Kyero XML feed** (the portal fetches a secret URL); **Homegate / IDX 3.01** (Switzerland, full export by FTP). Sync runs in the background with retries; status per listing and portal, error log and activity entries; a "Sync now" button. **Test mode** writes the files to `var/portal-exports/` instead of sending them. |
| **Leads / CRM** | Contacts (buyer, tenant, owner, seller, landlord, investor…) with GDPR consent records. Leads with pipeline (*new → contacted → qualified → viewing → offer → won/lost*), source tracking (website, IS24, Immowelt, phone, referral…), budget and financing status, follow-up date. Auto-assignment to the listing's agent, e-mail to the agent, auto-reply to the prospect in their language. Full activity timeline. |
| **Viewings** | Appointments with listing, prospect, agent and lead. Confirmation and cancellation e-mails with a calendar (.ics) attachment; the lead moves to "viewing" automatically. Feedback after the viewing. |
| **Search profiles** | Saved searches ("Suchaufträge"): area, postal codes, budget, rooms, size, required features. New listings are **matched automatically**; the agent gets a task and the prospect gets an e-mail if they opted in to marketing. New profiles are matched against existing listings too. Visitors can create profiles from the website. |
| **Tasks** | Follow-ups linked to leads, contacts and listings, with due date and priority; overdue tasks show on the dashboard. |
| **Exposé PDF** | A property brochure per listing and language: cover photo, key facts, descriptions, energy certificate, agent contact, photo gallery, disclaimer. |
| **Dashboard** | Key figures on the admin start page (agents see their own numbers): active and reserved listings, new and open leads, win rate, upcoming viewings, overdue tasks, portal errors. |
| **Mobile agent app** | `/agent`, installable on the phone's home screen: today's and the week's viewings, due tasks and new leads; tap to call, e-mail or get directions; mark viewings done with the prospect's interest; notes typed, dictated or recorded as voice notes; works offline with the last data. |
| **AI help** | Claude writes listing titles and descriptions from the listing data and photos (tone and language selectable), drafts reply e-mails to leads in the prospect's language, and summarises a lead's history with next steps and a hot/warm/cold rating. Every draft is checked by the agent before it is used; names, e-mail addresses and phone numbers are removed before sending unless the agency allows it. Without an AI key it runs in test mode. |
| **Analytics** | *Analytics* page in the admin: days on market, price changes, lead funnel, sources, agents, revenue and pipeline, 12-month charts; views and enquiries per channel with portal statistics imported from CSV/JSON exports or fetched daily. |
| **GDPR** | Consent wording and date stored per contact, data export (Art. 15/20), anonymisation (Art. 17), and a monthly retention job that anonymises inactive prospects after a configurable number of months. |
| **Compliance** | AML (GwG) identification of buyer and seller with deal gating and 5-year retention; document checklists per listing type with weekly reminder tasks. |
| **E-signature** | Brokerage agreements, seller mandates, introduction confirmations and reservations signed on screen, with withdrawal notice for consumers, audit trail and signed PDF. |
| **Signs & references** | Window posters (A4/A3) with a QR code that counts scans and tags leads as *sign*; sold and let listings as references on the website. |
| **Newsletter** | Double opt-in sign-up with consent proof, campaigns per language with listing cards, interest and language filters, test send, batch sending, one-click unsubscribe. |
| **Website API** | Listing search with filters, listing detail with slugs in every language (for `hreflang`), filter metadata with translated labels, agency and team info, contact and valuation forms, search profile sign-up. Spam protection with a honeypot field and rate limiting; CORS for your Astro domain. |

---

## Quick start

Requirements: Node 22+, pnpm, and PostgreSQL 16 (or Docker).

```bash
cp .env.example .env              # set PAYLOAD_SECRET
docker compose up -d db           # PostgreSQL on :5432 (or use your own)
pnpm install
pnpm seed                         # demo data: users, portals (test mode), listings DE/EN, leads …
pnpm dev                          # http://localhost:3000/admin
```

Demo logins created by the seed:

| Role | E-mail | Password |
|---|---|---|
| Admin | admin@example.com | admin1234 |
| Agent | makler@example.com | makler1234 |
| Assistant | assistenz@example.com | assist1234 |

To see e-mails in development, run `docker compose --profile mail up -d mailpit`, set `SMTP_HOST=localhost` and `SMTP_PORT=1025`, and open http://localhost:8025. Without `SMTP_HOST`, e-mails are printed to the console.

### Scripts

| Command | |
|---|---|
| `pnpm dev` | Dev server, admin at `/admin`. In development the DB schema is updated automatically. |
| `pnpm seed` / `pnpm seed:fresh` | Demo data (`--fresh` wipes listings and CRM data first). |
| `pnpm test` | Unit and integration tests (integration tests use the `immo_test` database or `TEST_DATABASE_URL`). |
| `pnpm typecheck` | TypeScript check. |
| `pnpm generate:types` | Regenerate `src/payload-types.ts` after changing collections. |
| `pnpm migrate:create <name>` | Create a DB migration after schema changes. **Do this before deploying.** |
| `pnpm migrate` | Apply migrations (production also does this automatically on start). |
| `pnpm build` / `pnpm start` | Production build and server. |

---

## Languages

Content languages are set in **`src/i18n/config.ts`**:

```ts
export const CONTENT_LOCALES = [
  { code: 'de', label: 'Deutsch' },
  { code: 'en', label: 'English' },
  // { code: 'fr', label: 'Français' },   ← add a language here
] as const
```

To add a language:
1. Add it to `CONTENT_LOCALES`.
2. Add a block for it to `src/i18n/messages.ts` (e-mail and Exposé texts; missing keys fall back to German).
3. Add the translations for select options in `src/collections/listingOptions.ts` (the `opts([...])` helper).
4. Optionally, add the admin UI language in `payload.config.ts` → `i18n.supportedLanguages`. Payload ships about 40 languages.
5. Run `pnpm migrate:create add-language`.

The language switcher at the top of the admin edit view changes which translation you are editing. Empty translations fall back to German.

### Automatic translation

The **🌐 Translate** button on a listing translates its texts from the language you are viewing into every other language: title, descriptions, commission texts, "available from" and SEO fields. Only empty fields are filled; send `"overwrite": true` to the API to replace existing ones. The URL slug is created from the translated title.

Each language has a **Translation** status in the sidebar: *Original*, *Machine – needs review* or *Machine, reviewed*. The public API returns `machineTranslated: true` while a translation is unchecked, so the website can show a notice.

| `TRANSLATION_PROVIDER` | Needs | |
|---|---|---|
| `deepl` | `DEEPL_API_KEY` | DeepL API (free keys ending in `:fx` work) |
| `claude` | `ANTHROPIC_API_KEY` | Claude, with instructions to keep facts, numbers and names unchanged |
| `test` | nothing | Writes `[EN] original text`, so you can try the flow without an account |

Without the variable, the backend picks DeepL if its key is set, then Claude, then test mode.

---

## API for the Astro website

All endpoints return JSON. Pass `?locale=de|en`; without it, `Accept-Language` is used. CORS and CSRF allow the origins in `FRONTEND_URL` / `FRONTEND_URLS`.

### Public endpoints (no login needed)

| Method & path | Purpose |
|---|---|
| `GET /api/public/listings` | Search. Query: `marketingType=sale\|rent`, `propertyType=apartment,house`, `city`, `postalCode` (prefix), `priceMin`, `priceMax`, `roomsMin`, `livingAreaMin`, `features=balcony,garden`, `featured=true`, `q` (free text or reference no.), `sort=newest\|price\|-price\|area\|-area`, `page`, `limit` (≤100), `includeReserved=false` |
| `GET /api/public/listings/:slug` | Detail by slug (in **any** language) or reference number. Returns `alternates: { de: 'slug-de', en: 'slug-en' }` for `hreflang` and the language switcher, plus the agent's contact card. |
| `GET /api/public/meta` | Languages, property types and features with translated labels, and cities that have active listings (for filter dropdowns). |
| `GET /api/public/agency` | Company data, legal notice, consent text, team. |
| `POST /api/public/enquiries` | Contact or enquiry form → creates or updates the contact and creates a lead (sends the auto-reply and notifies the agent). |
| `POST /api/public/search-profiles` | Visitor saves a search and gets matching offers by e-mail. |
| `POST /api/public/newsletter` | Newsletter sign-up (double opt-in): `{ email, firstName?, locale?, interests?: ["buy","rent","sell","news"], consent: true, website: "" }`. Always answers 202 with a "check your inbox" text in the visitor's language. |
| `GET /api/public/references` | Sold and let listings released as references: `locale`, `marketingType`, `city`, `page`, `limit`. No address or slug; price only if released; `closedAt` (month) and `daysOnMarket`. |
| `GET /api/public/qr/:ref?l=de` | Target of the QR codes: counts the scan and redirects to the listing page with `utm_source=sign` |
| `GET /api/public/feeds/:portalId/:token/:file` | Pull feed for a portal (`openimmo.xml`, `kyero.xml`); the token in the path is the secret |
| `GET /api/public/sign/:token` | E-signature page (built in; link from the e-mail). `POST` the same path with `{ name, signature: "data:image/png;base64,…", read: true, earlyStart?, hash? }` to sign, `POST …/decline` to decline, `GET …/pdf` for the document |
| `GET /api/public/newsletter/confirm?token=…` | Confirmation link from the e-mail (HTML page, or JSON with `Accept: application/json`) |
| `GET/POST /api/public/newsletter/unsubscribe` | Unsubscribe page with a button; the POST also accepts JSON `{ token }` and mail clients' one-click requests (RFC 8058) |

Enquiry body:

```json
{
  "name": "Maria Garcia",            // or firstName / lastName
  "email": "maria@example.com",
  "phone": "+49 151 …",
  "message": "Is a viewing possible?",
  "listing": "IM-2026-0001",          // id, reference no. or slug (optional)
  "type": "buy",                      // buy|rent|sell|letOut|valuation|other (optional)
  "property": { "livingArea": 120 },  // extra fields for seller/valuation requests (optional)
  "locale": "en",                     // language of the auto-reply
  "consent": true,                    // required (GDPR); show the consent text from /api/public/agency
  "marketingOptIn": false,
  "website": ""                       // honeypot: hide this input with CSS; bots fill it in
}
```

Search profile body: the same contact fields, plus `marketingType` (required), `propertyTypes[]`, `cities[]`, `postalCodes[]`, `priceMin`, `priceMax`, `roomsMin`, `livingAreaMin`, `plotAreaMin`, `requiredFeatures[]` and `marketingOptIn: true` (required).

Images come in several sizes (`thumbnail` 400×300, `card` 800×600, `large` up to 1920px) as absolute URLs.

### Astro example

```astro
---
// src/pages/[lang]/immobilien/[slug].astro
const API = import.meta.env.BACKEND_URL // e.g. https://backend.example.com
const { lang, slug } = Astro.params
const res = await fetch(`${API}/api/public/listings/${slug}?locale=${lang}`)
if (res.status === 404) return Astro.redirect(`/${lang}/404`)
const { listing, alternates } = await res.json()
---
<html lang={lang}>
  <head>
    <title>{listing.seo.title}</title>
    {Object.entries(alternates).map(([l, s]) => (
      <link rel="alternate" hreflang={l} href={`/${l}/immobilien/${s}`} />
    ))}
  </head>
  <body>
    <h1>{listing.title}</h1>
    <img src={listing.images[0]?.large} alt={listing.images[0]?.alt ?? ''} />
    <p>{listing.description}</p>
  </body>
</html>
```

For static builds, call `/api/public/listings?limit=100&page=N` in `getStaticPaths()` and rebuild on change, for example with an `afterChange` hook calling your host's deploy hook. Or use Astro SSR with caching.

### Authenticated API

Payload's standard REST API (`/api/listings`, `/api/leads`, … with `where`, `locale`, `depth`, `select`) and GraphQL (`/api/graphql`) respect the same roles. Log in with `POST /api/users/login`, which sets an HTTP-only cookie and returns a JWT, or use an **API key**: enable it on a user, then send `Authorization: users API-Key <key>`.

Extra staff endpoints:

| Method & path | |
|---|---|
| `GET /api/listings/:id/expose?locale=en` | Exposé PDF (public only with `PUBLIC_EXPOSE=true`) |
| `POST /api/listings/:id/sync` | Queue a portal sync now |
| `GET /api/listings/:id/owner-report?from=&to=&locale=&format=html\|json` | Preview the owner report |
| `POST /api/listings/:id/owner-report/send` | E-mail the owner report now; body `{ "from"?, "to"? }` |
| `GET /api/listings/:id/applicants?all=true` | Applicants ranked by score |
| `POST /api/listings/:id/applicants/decide` | Body `{ "accept": [ids], "shortlist": [ids], "reject": [ids], "rejectOthers": false, "notify": true }` |
| `POST /api/leads/:id/invite-application` | Create the self-disclosure and e-mail the link; body `{ "send": true }` |
| `POST /api/leads/:id/deal` | Open (or find) the deal for a lead |
| `POST /api/deals/:id/invoices` | Draft commission invoices; body `{ "parties": ["buyer", "seller"] }` |
| `GET /api/invoices/:id/pdf` | Invoice PDF (drafts are marked *draft*) |
| `POST /api/invoices/:id/send` | Issue (assigns the number) and e-mail with the PDF; body `{ "to"? }` |
| `POST /api/invoices/:id/cancel` | Cancel: creates a cancellation invoice |
| `POST /api/listings/:id/social-post` | Create a social media draft now; body `{ "kind": "new\|priceDrop\|reserved\|sold\|openHouse", "locale": "de" }` |
| `POST /api/social-posts/:id/publish` | Publish now (retries only failed channels) |
| `POST /api/social-posts/:id/image` | Render the post image again |
| `GET /api/listings/:id/sign?size=a4\|a3&locale=de` | Window poster / sign as PDF (headline, photo, key facts, QR code, contact) |
| `GET /api/listings/:id/qr?format=png\|svg&locale=de` | QR code on its own, for flyers and ads |
| `POST /api/leads/:id/signature` | Prepare a document for e-signature for the lead's contact and listing; body `{ "kind": "buyerAgreement\|viewingConfirmation\|reservation\|custom", "locale"? }` |
| `POST /api/listings/:id/signature` | Prepare the seller mandate for the listing owner |
| `GET /api/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD&agent=<id>&locale=de` | Analytics figures as JSON (default: last 90 days; agents always get their own) |
| `POST /api/listing-stats/import` | Import portal statistics; body `{ "channel": "ImmoScout24", "portal"?: <id>, "csv"?: "…" \| "json"?: [...] }` (not for agents) |
| `POST /api/signature-requests/:id/send` / `cancel` | Send (or re-send) the signing link / withdraw the request |
| `GET /api/signature-requests/:id/pdf` | Preview, or the signed PDF |
| `GET /api/deals/:id/kyc` | AML identification status of buyer and seller; `POST` with `{ "role": "buyer\|seller" }` starts a check prefilled from the contact |
| `GET /api/listings/:id/checklist?locale=de` | Document checklist for the listing (required / recommended, done, skipped) |
| `POST /api/newsletters/:id/test` | Test e-mail; body `{ "to"?: "…", "locale"?: "en" }` (default: to yourself) |
| `POST /api/newsletters/:id/send` | Send to all matching confirmed subscribers (in batches of 100) |
| `POST /api/listings/:id/translate` | Machine translation; body `{ "from": "de", "to": ["en"], "overwrite": false }` |
| `GET /api/viewings/:id/ics` | Calendar file for a viewing |
| `GET /api/dashboard/stats` | Key figures (scoped to the agent for the agent role) |
| `GET /api/contacts/:id/gdpr-export` | GDPR export (admin) |
| `POST /api/contacts/:id/gdpr-erase` | Anonymise; body `{ "force": true }` for contacts that own listings (admin) |
| `POST /api/webhooks/portal-leads/:portalId?token=…` | Inbound portal enquiries as JSON: `email`, `phone`, `firstName`, `lastName`, `message`, `listingRef`, `portalListingId`, `listingTitle`, `externalId`, `locale` |

---

## Owner reports & listing statistics

Owners get a **marketing report** ("Vermarktungsbericht") by e-mail in their language: views per channel, enquiries per source, viewings held and scheduled, feedback from viewings and days on the market, for the period and in total.

- Turn it on per listing under *Internal → Owner report*: weekly, every 2 weeks or monthly. A job runs every Monday at 07:00 and sends the reports that are due. You can hide the comments from viewing feedback.
- The listing sidebar has **Owner report** (preview) and **Send to owner** buttons.
- Daily figures are stored in **Listing statistics** (one row per listing, day and channel). Website views come from the tracking call below; portal figures are added by the portal statistics import.

Count a view from the Astro listing page:

```astro
<script define:vars={{ slug: listing.slug }}>
  navigator.sendBeacon('https://backend.example.com/api/public/track', JSON.stringify({ listing: slug }))
</script>
```

`POST /api/public/track` takes `{ "listing": <id or slug> }` and always answers `204`. Bots and repeat views from the same IP within 30 minutes are not counted.

---

## Calendar sync

- **Subscribe to your appointments:** every user has a private calendar link (*Users → Calendar sync*). Add it in Google Calendar ("Other calendars → From URL"), Outlook ("Subscribe from web") or Apple Calendar. It contains the user's viewings (with address, prospect phone and a link to the admin) and open tasks with a due date, and refreshes every 15 minutes. **Reset** makes a new link and the old one stops working.
- **Import your other calendars:** add the secret iCal address of a Google, Outlook or iCloud calendar under *External calendars*. A job imports its events every 15 minutes as **busy times** (only "busy", unless you allow titles). Recurring events, moved occurrences and time zones are handled; events marked "free" are skipped.
- **No double bookings:** saving a viewing that overlaps another viewing or a busy time of the same agent fails with a list of the conflicts. Tick *Ignore time conflict* to save it anyway.

| Method & path | |
|---|---|
| `GET /api/calendar/feed/:token.ics` | The private feed (no login; the token is the secret) |
| `GET /api/calendar/busy?agent=&from=&to=` | An agent's viewings and busy times (staff) |
| `POST /api/calendar/import?user=` | Import external calendars now (own; admins for anyone) |

---

## Online viewing booking & reminders

1. Tick **Online viewing booking** on a listing.
2. Add bookable times with **Add booking slots** in the sidebar (date, from, to, minutes per slot, places). Times that clash with the agent's viewings or external calendars are skipped. One place is a private viewing; more places make a group viewing. Slots are also editable under *CRM → Bookable slots*.
3. The website lists free slots and books them. Each booking creates a contact (with consent), a lead in the *viewing* stage and a confirmed viewing. The prospect gets the confirmation with a calendar file and a **cancel link**; the agent gets an e-mail.
4. About 24 hours before the viewing, prospects get a **reminder e-mail and an SMS** (mobile numbers only). Viewings booked less than 6 hours earlier are skipped, because the confirmation is still fresh.

| Method & path | |
|---|---|
| `GET /api/public/listings/:slug/slots` | Free slots: `{ id, start, end, free, openHouse }` (at least `BOOKING_MIN_LEAD_HOURS` ahead, default 12) |
| `POST /api/public/bookings` | `{ slot, firstName, lastName, email, phone, consent: true, message?, locale? }` |
| `GET/POST /api/public/bookings/cancel?token=` | Cancel page linked from the e-mails (also accepts JSON `{ token }`) |
| `POST /api/listings/:id/booking-slots` | Create slots (staff): `{ days: ["2027-01-05"], from: "10:00", to: "13:00", duration: 30, gap: 0, capacity: 1 }` |

**SMS providers** (`SMS_PROVIDER`): `twilio` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`), `seven` (seven.io, a German provider: `SEVEN_API_KEY`), or `test` (default; only writes the SMS to the log). `SMS_FROM` sets the sender. `SMS_REMINDERS=false` turns SMS reminders off.

---

## E-mail in the CRM

- **Write e-mails from a lead or contact** with the *Write e-mail* box. Pick a template, edit the text and send; the Exposé PDF can be attached. The agent's signature is added. Every e-mail is stored under **E-mails** on the lead and contact, with its delivery status (*queued → sent / failed*), and in the history.
- **Templates** (*Communication → E-mail templates*) have a subject and text per language. The contact's language is used. Placeholders: `{{greeting}}` (e.g. "Sehr geehrte Frau Meier," / "Dear Ms Meier,"), `{{contact.firstName}}`, `{{contact.lastName}}`, `{{contact.name}}`, `{{listing.title}}`, `{{listing.referenceNumber}}`, `{{listing.url}}`, `{{listing.price}}`, `{{listing.city}}`, `{{agent.name}}`, `{{agent.phone}}`, `{{agent.mobile}}`, `{{agent.email}}`, `{{agency.name}}`, `{{agency.phone}}`, `{{viewing.date}}`. The seed adds three examples.
- **Replies land in the CRM.** Set `INBOUND_EMAIL_ADDRESS` (e.g. `crm@agency.de`) and the IMAP settings for that mailbox. CRM e-mails then use the reply address `crm+m<id>@agency.de`, so a reply is linked to the right lead even when it comes from another address. Other mail to the inbox is linked by the sender's address. The agent gets a notification. The inbox is read every 5 minutes; processed mail is marked as read (and moved to `IMAP_PROCESSED_FOLDER` if set). Your mail provider must support plus addressing (Gmail, Google Workspace, Microsoft 365, most hosts do).

**Portal enquiries by e-mail.** Most portals send enquiries as e-mails. If the inbox above receives them (forward the portal notifications there), they become **leads automatically**: the portal is recognised by the sender (ImmoScout24, Immowelt/Immonet, Kleinanzeigen and some regional portals), name, e-mail, phone, address and message are read from the "Label: value" lines, and the listing is found by your reference number, the portal's own listing id (as stored in the sync status) or the title. The lead gets the portal as source and goes to the listing's agent; the same e-mail never creates two leads. E-mails the parser doesn't recognise are kept as normal messages, so nothing is lost. Portal formats change now and then: check a few real enquiries per portal and, if a field is missed, add its label in `src/services/portalMail.ts`.

| Method & path | |
|---|---|
| `POST /api/messages/preview` | `{ template, lead? \| contact?, locale? }` → filled `subject` and `body` |
| `POST /api/messages/send` | `{ lead? \| contact? \| to?, subject, body, attachExpose? }` (placeholders allowed) |

---

## Online valuation

"What is my property worth?" is the best way to win new listings. The website form (`POST /api/public/valuations`) creates the contact, a **valuation** and a **high-priority seller lead**, answers with a price range and e-mails it with a disclaimer. Under *Settings → Agency* you can choose *No result – call back only* instead.

How the estimate works (an indication, not an appraisal):

1. **Comparables:** your own listings of the same type and size (±50 %), sold, rented or live in the last 24 months, in the same postal code (otherwise the same city).
2. **Market prices** (*Valuation → Market prices*): average €/m² that you enter per postal code, postal code prefix (e.g. `104`) or city, for sale (€/m²) and rent (€/m² per month). Sources: the local *Gutachterausschuss*, IVD price tables or your own figures. The seed adds example values for Berlin and Potsdam.
3. With 3 or more comparables and a market price: 60 % comparables (median) and 40 % market price. Otherwise mostly the market price.
4. Adjustments: condition (first occupancy +10 % … needs renovation −15 %), age, size, plot size for houses, and features (up to +8 %). The range is ±10 %, or ±15 % with little data.

Valuations can also be entered in the admin (e.g. during a call); the estimate is recalculated on every save, and the agent can add their own value.

Request: `{ firstName, lastName, email, phone?, consent: true, locale?, marketingType: "sale"|"rent", propertyType: "apartment"|"house", street?, postalCode, city?, livingArea, plotArea?, rooms?, yearBuilt?, condition?, features?: [...], reason?, timeframe?, message? }` → `{ ok, id, result: { low, value, high, currency, perMonth } | null }`.

---

## Applicants: self-disclosure & shortlist

For popular rentals (and serious buyers) the agent collects a **self-disclosure** (*Mieterselbstauskunft*) online instead of on paper:

1. **Invite:** *Request self-disclosure* on a lead (sidebar) creates an **application** and e-mails a private link in the contact's language. Or switch on **Online applications** on a listing: the website then sends `POST /api/public/listings/:slug/apply` (`{ firstName?, lastName, email, phone?, consent: true, locale? }`) and the link goes to that e-mail address (so it is verified).
2. **Fill in:** household, move-in date, employment, net income, pets, rent arrears / insolvency (rentals) or equity, financing confirmation and cash purchase (sales), plus document uploads (proof of income, SCHUFA report, rent clearance, ID, financing confirmation; PDF/JPG/PNG/WebP/HEIC, max. 10 MB, 12 files). Uploads are stored in the private *Documents* collection. The applicant can save a draft and change the data until a decision is made.
3. **Score (0–100):** rentals: rent-to-income ratio (≤ 30 % = full points), employment, documents, household size vs. rooms, move-in date vs. availability, pets; sales: financing, equity share, documents. Rent arrears and insolvency deduct points. The score is a **guide, not a decision**: the agent decides (GDPR Art. 22). Don't ask for anything the AGG forbids (origin, religion, …).
4. **Shortlist:** the listing's **Applicants** tab ranks submissions and lets you shortlist, accept, reject, or *accept and reject all others*. Acceptances and rejections are e-mailed in each applicant's language, and the leads move to *offer* or *lost*.
5. **Deletion:** rejected, withdrawn and never-completed applications are deleted with their files after *Settings → Agency → Retention of rejected applications* (default 6 months). GDPR erase removes them right away.

The website can build its own form with the JSON API, or simply link to the **built-in form** (`/api/public/applications/:token/form?locale=en`). Set `APPLICATION_FORM_URL=https://www.agency.de/{locale}/bewerbung/{token}` to send applicants to your Astro page instead.

| Method & path | |
|---|---|
| `GET /api/public/applications/:token?locale=` | Form state: listing summary, applicant name, saved values, uploaded documents, options |
| `POST /api/public/applications/:token` | Save (`final: false`) or submit; JSON with the fields above and `consent: true` |
| `POST /api/public/applications/:token/documents` | `multipart/form-data`: `file`, `type` (`incomeProof`, `creditReport`, `rentClearance`, `identity`, `financingProof`, `other`) |

---

## Deals, commission & invoices

A **deal** (*Vorgang*) follows a sale or letting from the first offer to the handover. Open it from a lead (*Open deal* in the sidebar) or create it under *CRM → Deals*.

- **Offers:** every offer and counter-offer with amount, conditions and status. The accepted offer becomes the agreed price.
- **Process:** reservation (date, until, fee), notary (office, draft sent, signing appointment), contract and handover dates, and a **checklist** prefilled for sales (financing, AML identity check, notary documents, 14-day draft rule, …) or lettings.
- **Status sync:** *reserved / notary / signed* reserve the listing (portals show it as reserved), *completed* sets it to sold or rented (and removes it from the portals), *cancelled* makes it active again if no other deal holds it. The lead moves to *offer* and finally *won*.
- **Commission:** sale as % of the price (net), letting as number of monthly cold rents. Net amounts are calculated. The deal **refuses to save** a split that breaks **§ 656c BGB** (apartment or house sold to a consumer: both sides pay the same share) or **§ 656d BGB** (buyer-only commission); untick *buyer is a consumer* for business buyers. Letting with a tenant commission shows a warning (*Bestellerprinzip*). This is a safety net, not legal advice.

**Invoices** (*CRM → Invoices*):

- *Create commission invoices* on the deal makes drafts for buyer/tenant and seller/landlord in each contact's language (DE/EN), with the address taken from the contact.
- *Issue & send* assigns the next number (`RE-2027-0001`, per year, prefix in *Settings → Agency → Invoices*; drafts don't use numbers), sets the due date from the payment term and e-mails the PDF. The PDF has the details § 14 UStG asks for: your name and address, tax number / VAT ID, invoice and service date, number, net, VAT per rate, gross, bank details.
- Issued invoices can't be edited: **cancel** them, which creates a cancellation invoice with negative amounts, then issue a new one.
- Record **payments**: the status changes to *partially paid* or *paid*. Overdue invoices are marked daily and the agent gets a reminder task.

---

## Social media posts

When a listing goes live, gets cheaper, is reserved, or is sold or let, a **draft post** appears under *Marketing → Social media*. It has a caption in the chosen language (headline, title, price · rooms · m² · city, short description, link with UTM tags, hashtags) and a **1080×1080 image**: the cover photo with a status badge (*New*, *Price reduced*, *Reserved*, *Sold*/*Let*), title and key facts. You can also create one with *Create social post* on the listing.

Nothing is posted automatically. Edit the text, then **Publish now**, or set **Scheduled for** (this approves it) and the job posts it at that time.

Channels: a **Facebook page** (photo post) and an **Instagram business account** (media container + publish), both through the Meta Graph API. Set `META_PAGE_ID`, `META_PAGE_TOKEN` (a long-lived page access token with `pages_manage_posts`, `instagram_content_publish`) and `META_IG_USER_ID`. Instagram fetches the image from its URL, so `PAYLOAD_PUBLIC_SERVER_URL` must be publicly reachable. Without a token, **test mode** writes each post to `var/social/` and marks it published. Settings (*Settings → Agency → Social media*): automatic drafts on/off, channels, post language, your own hashtags.

---

## AML checks (GwG) & document checklists

**Identification under the Money Laundering Act.** Estate agents must identify both parties of a purchase (and of lettings from €10,000 monthly rent) before the contract is concluded. Each deal has an **AML** tab showing buyer and seller as *complete*, *incomplete* or *missing*, with a button that starts a check prefilled from the contact. A check (*Sales → AML checks*) records the person (name, date and place of birth, nationality, address), the ID document (type, number, authority, expiry, copy under Documents), how and when they were identified, sanctions-list check, PEP status and risk level. For companies it also records the register details, the beneficial owners and the transparency-register check. PEPs and high-risk cases need the source of funds (enhanced due diligence). The *Still missing* field shows what is left; the check becomes *complete* on its own.

As long as *Settings → Compliance → Enforce AML identification* is on, a deal cannot be set to *notary*, *signed* or *completed* until both parties have a complete check. A *Suspicious transaction* flag reminds you to report to the FIU (goAML); the system does not report for you and never informs the customer.

Records are kept until the end of the fifth year after the check (§ 8 GwG). They can't be deleted before then, and erasing a contact under GDPR keeps them together with the ID copies. The monthly GDPR job deletes them once the period is over.

**Document checklists.** The *Images & files* tab of every listing shows the documents buyers, banks and notaries ask for, depending on the type: for a flat, e.g. the mandate, energy certificate, land register extract, declaration of division, floor plan, owners' meeting minutes and service-charge statement; for a house, the cadastral map, living-area calculation and building-encumbrance register; for land, the development plan. Documents linked to the listing tick off their type; items that don't apply can be switched off per listing. Every Monday the agent gets one task per listing listing what is still missing; the task is updated, and closed once everything is there (*Settings → Compliance*).

---

## E-signature

Contracts can be signed online without a third-party service. On a lead, *Prepare for signature* creates a draft from a template (brokerage agreement, introduction & commission confirmation, reservation, or your own text); on a listing, *Mandate for signature* does the same for the owner's brokerage mandate. The text is filled in with the contact, listing (price, buyer commission, mandate type and term) and agency data, in the contact's language, and you can edit it freely. Contacts without a company are treated as consumers: the statutory **withdrawal notice with the model withdrawal form** is attached, and the signer can ask you to start work before the withdrawal period ends (§ 356 (4) BGB).

**Send for signature** locks the text and e-mails a link (valid for 14 days). The signer reads the document on any device, confirms they have read it, types their name and draws their signature. The system then creates a PDF with the text, the withdrawal notice, the signature and an audit trail (sent, opened, signed, with times, IP address, browser and the SHA-256 checksum of the text), stores it under *Documents* as a contract, e-mails a copy to the signer, notifies the agent and logs it on the contact and lead. Signers can also decline; unsigned requests expire after 14 days (daily job).

This is a **simple electronic signature**. It meets *text form* (§ 126b BGB), which is what § 656a BGB requires for brokerage agreements on apartments and houses. It is not enough where *written form* or a notary is required (e.g. purchase contracts). The templates are a starting point, not legal advice: have them checked by a lawyer. For qualified signatures, connect a provider such as Skribble or DocuSign instead. Erasing a contact (GDPR) deletes unsigned requests but keeps signed contracts and their PDFs, because commercial retention periods apply.

---

## Signs, QR codes & references

**Signs.** On a listing, *Sign A4* / *A3* creates a poster for the shop window or the property: *For sale* / *For rent* headline, cover photo, title, price · rooms · m² · town, a large QR code and the agency's and agent's contact details, in the language selected in the admin. *QR* downloads the code alone (PNG, or SVG with `format=svg`) for flyers and print ads.

The QR code points to `/api/public/qr/<reference no.>`, which counts the scan in the listing statistics (channel `sign`, shown in the owner report) and redirects to the listing page with `utm_source=sign&utm_medium=qr`. Once the listing is sold or let, it redirects to the listing overview instead, so printed signs never lead to a dead page. With `QR_BASE_URL` the codes use a shorter domain of your own that forwards to that path.

**Lead source.** Have the website pass the landing page's `utm_source` along with the enquiry (`"utmSource": "sign"`); the lead is then recorded with source *Sign / poster*.

**References.** Sold and let listings get a closing date automatically. Tick *Show as reference on the website* (and optionally *Show price in the reference*), and the listing appears in `GET /api/public/references` with photos, town, key facts, closing month and days on the market, but no address.

---

## Newsletter (double opt-in)

The website form posts to `POST /api/public/newsletter`. The visitor is stored as *pending* with the consent text, time and IP address, and gets an e-mail in their language with a confirmation link. Only after clicking it (time and IP are stored again) do they receive newsletters. The answer is the same for new and known addresses, so the form can't be used to find out who is subscribed. Sign-ups that are not confirmed within 30 days are deleted by the monthly GDPR job.

Write a campaign under *Marketing → Newsletter*: subject, text and closing per language (empty English text falls back to German), and any listings, which appear as cards with photo, key facts and a link with UTM tags. You can limit it to interests (buy, rent, sell, news) and languages. **Send test** sends it to you; **Send to all** queues the e-mails in batches of 100. Each subscriber gets the version in their language, with a greeting by first name, an unsubscribe link in the footer and the `List-Unsubscribe` / `List-Unsubscribe-Post` headers, so Gmail and others show their own unsubscribe button.

The GDPR export of a contact includes their newsletter subscription (matched by contact or e-mail address), and erasing a contact deletes it. For larger lists use an SMTP service that allows bulk mail (and set up SPF, DKIM and DMARC).

---

## Mobile agent app (PWA)

Open **`/agent`** on the phone and log in with the normal account. In the browser menu choose *Add to Home Screen* (iOS Safari: share button → *Add to Home Screen*); it then starts full screen like an app.

- **Viewings** for today and the next 7 days, grouped by day, in the agency time zone (`TZ_DISPLAY`). Call or e-mail the prospect, open the route in Maps, confirm, mark as done or no-show, and record the prospect's interest. Confirming or cancelling sends the usual e-mail if the viewing has it switched on.
- **Tasks** due today or overdue: tick them off.
- **Leads**: new leads and leads with a follow-up due today. Call, e-mail, mark as contacted.
- **Notes**: type, **dictate** (the phone's speech recognition, where the browser offers it: Chrome on Android, Safari on iOS) or **record a voice note**. Notes go to the activity timeline of the lead, contact and listing; notes on a viewing are also added to the viewing. Recordings are stored as private documents (type *voice note*) and linked from the activity. After a call from the app, it offers to log the call.
- **Offline**: the last state is kept on the phone. Status changes and text notes made offline are queued and sent when the connection is back; voice notes need a connection.
- Everything is limited to the logged-in user's own viewings, tasks and leads. The data is in the page and in the phone's browser storage, so lock the phone; logging out of the admin ends the session.

The app uses `GET /api/agent/today`, `POST /api/agent/viewings/:id` (`{ status?, interest?, comment? }`), `POST /api/agent/tasks/:id` (`{ done }`), `POST /api/agent/leads/:id` (`{ status?, nextFollowUp? }`) and `POST /api/agent/notes` (JSON `{ text, kind?, lead|viewing|listing|contact }`, or multipart with an `audio` file, max. 15 MB).

---

## AI help

Three helpers use Claude (`ANTHROPIC_API_KEY`, model `AI_MODEL`, default `claude-opus-5-5`). Nothing is saved or sent without the agent's click.

- **Listing texts.** *✨ Write with AI* on the listing's *General* tab drafts title, short description, description, features and location text from the **saved** listing data, in the chosen language and tone (*factual*, *warm*, *premium*). Photos are included if *use photos* is ticked (the first six, as small previews). Add anything the data does not contain as notes: the instructions tell Claude not to invent views, renovations, distances or transport links, to leave out the street unless the full address is released, and to avoid discriminating wording. Edit the drafts, tick the fields you want and click *Use selected*: in the language you are editing they go into the form (then save); in another language they are saved directly.
- **Reply e-mails.** In *Write e-mail* on a lead, *✨ AI draft* writes a reply in the contact's language from the enquiry, the last e-mails, the timeline, viewings and the listing facts. An optional hint steers it ("offer a viewing on Thursday 5 pm"). The greeting and listing link are filled in locally and your signature is added on sending, as with templates.
- **Lead summary.** The *AI summary* box in the lead sidebar summarises the history in your admin language, suggests up to three next steps and rates the lead *hot*, *warm* or *cold*. It is stored on the lead (read-only) and refreshed on demand.

**Data protection.** By default the contact's name, e-mail addresses and phone numbers are replaced with placeholders (`[Name]`, `[E-Mail]`, `[Telefon]`) before anything goes to Anthropic. Switch on *Settings → Compliance → AI may see personal data* only if you have a data processing agreement with Anthropic and mention it in your privacy policy. Listing data and photos are always sent; don't use the photo option for pictures that show people or personal documents.

**Test mode.** Without `ANTHROPIC_API_KEY` (or with `AI_PROVIDER=off`) the helpers answer with simple templates marked `[KI-Test]` / `[AI test]`, so the screens can be tried out. With a key, `AI_FALLBACKS` (on by default) lets the API retry a declined request on a fallback model; set `AI_FALLBACKS=false` to turn that off. Each user can make 30 AI requests per 10 minutes.

API: `POST /api/listings/:id/ai-text` (`{ locale?, tone?, notes?, usePhotos? }` → drafts), `POST /api/listings/:id/ai-text/apply` (`{ locale, texts: { title?, shortDescription?, description?, featuresDescription?, locationDescription? } }`), `POST /api/leads/:id/ai-reply` (`{ instructions? }` → `{ subject, body, locale }`), `POST /api/leads/:id/ai-summary`.

---

## Analytics & portal statistics

**Admin → Analytics** (`/admin/analytics`, also in the sidebar) shows figures for a date range (30 days, 90 days, 12 months, year to date or your own dates). Admins and assistants can filter by agent; agents only ever see their own figures.

- **Key figures**: active and newly published listings, closings, average days on market (sale and rent, from publication to sold/let), average price change, new leads, conversion, viewings, net revenue (invoices, including cancellations) with the paid part, and the commission still open in deals.
- **Charts for the last 12 months**: leads, closings and net revenue per month, each with a table view.
- **Lead funnel** (lead → viewing → offer → won), **lead sources** with conversion, **agents** (admins only), **reach per channel** (website, sign/QR, every portal) and the **largest price changes**.
- Every price change is stored in the listing's *price history* (read-only, under Prices).

**Portal statistics** are stored in *Listing statistics* with the portal name as the channel, so they also appear in owner reports.

- **Import**: on *Listing statistics*, open *Import portal statistics*, pick the channel and upload or paste the portal's export. CSV with `;`, `,` or tab and German or English headers (`Datum/date`, `Objektnummer/reference` or the portal's own ID, `Aufrufe/views`, `Anfragen/enquiries`, `Merkzettel/favourites`) or JSON. Rows are matched by reference number, by the portal ID stored in the sync status, or by the listing ID. Importing the same day again overwrites its values.
- **Automatic**: the `portalStats` job asks every adapter with `fetchStats`. For ImmoScout24, enter the statistics path from your API contract on the portal record (*Statistik-Endpunkt / statistics endpoint*, placeholders `{id}`, `{from}`, `{to}`). The path and the response shape depend on your contract and are not public, so check them against your IS24 documentation; the response is parsed tolerantly (any array with a date and views/visits/enquiries fields).

---

## Portal sync

1. **Settings → Agency settings → Portals**: enter your OpenImmo provider ID.
2. **Portal sync → Portals**: add one record per portal.
   - *OpenImmo*: FTP host, user, password and directory from the portal (Immowelt, Kleinanzeigen and others provide these).
   - *ImmoScout24*: consumer key/secret and access token/secret (from the IS24 API programme; use the sandbox first).
   - **Test mode is on by default**: nothing is sent and files are written to `var/portal-exports/<portal>/`. Turn it off when the credentials are correct. `PORTAL_SYNC_FORCE_TEST_MODE=true` forces test mode everywhere, for example on staging.
3. On a listing, choose the portals under **Publish to portals**. While the status is *active* or *reserved*, every save queues an update. *Sold, rented, archived* or deselecting a portal removes the listing from that portal.
4. Check **Portal sync → Sync status** (or the sidebar of the listing) for status, portal ID, link and errors. Failed syncs are retried four times with growing delays.

**Inbound portal enquiries.** Portals deliver enquiries by e-mail. Point an e-mail parser (n8n, Zapier, Make, Mailparser) at
`POST /api/webhooks/portal-leads/<portal-id>?token=<inbound token from the portal record>` with
`{ firstName, lastName, email, phone, message, listingRef, externalId }`. The contact and lead are created, assigned and deduplicated by `externalId`.

### Connectors

| Connector | How it works | Setup |
|---|---|---|
| **OpenImmo (XML/FTP)** | One ZIP (XML and pictures) per change, uploaded by FTP/FTPS | FTP access from the portal. **Presets** set the lead source and show where to get the access: Immowelt, Kleinanzeigen, willhaben (AT; fill in HWB/fGEE for Austrian listings), regional portals |
| **ImmoScout24 REST API** | Direct API calls (create, update, pictures, publish, depublish); optional statistics | Consumer key/secret and access token from the IS24 API programme |
| **OpenImmo feed** | The portal downloads `…/openimmo.xml`: a full transfer (`umfang="VOLL"`) of every listing with this portal selected, pictures as `REMOTE` URLs | Give the portal the **feed URL** shown on the portal record. `PAYLOAD_PUBLIC_SERVER_URL` must be the public address so picture URLs work |
| **Kyero XML feed (v3)** | The portal downloads `…/kyero.xml` with descriptions in every language, pictures, features and price (sale or monthly rent). Coordinates only when the address is released | Register the feed URL in your Kyero account. Check the field list against Kyero's current import documentation |
| **Homegate / IDX 3.01** | Full export on every change: `data/unload.txt` (ISO-8859-1, `#`-separated, one line per listing) and `images/`, uploaded by FTP. Listings that drop out are removed by the portal | FTP access, IDX sender ID and agency ID (provider ID) from Homegate. ⚠️ **Verify the field order** in `src/portals/homegate.ts` against the IDX 3.01 specification from Homegate before switching test mode off; the test export shows the result |

Feed URLs have the form `GET /api/public/feeds/<portal-id>/<token>/<file>`. The token is the secret: clear the *feed token* and save to issue a new one. Unknown portals, wrong tokens and disabled portals all answer 404. In test mode a feed is still served (the portal only fetches it if you give it the URL), and every sync also writes the current feed to `var/portal-exports/<portal>/`.

**idealista** (ES/IT/PT) and other portals with a partner API need a contract and their API documentation. **Adding a connector**: implement `PortalAdapter` (`publish`, `unpublish`, optional `fetchStats`) in `src/portals/`, register it in `src/portals/index.ts`, and add the type option in `src/collections/Portals.ts`. For pull feeds, reuse `portalListings()` and `pullFeedAdapter` from `src/portals/feeds.ts`.

---

## Background jobs

They run in Payload's job queue (stored in Postgres):

| Task | Trigger |
|---|---|
| `portalSync` | Listing saved or deleted, or "Sync now" |
| `matchSearchProfiles` | A listing becomes active |
| `matchProfile` | A search profile is created or its criteria change |
| `sendEmail` | All e-mails (retried if SMTP is down) |
| `socialDraft` | Listing becomes active, gets cheaper, reserved, sold or let |
| `socialPublish` | Every 5 minutes: posts scheduled social posts that are due |
| `documentChecklist` | Mondays 07:30: one reminder task per listing with missing documents |
| `portalStats` | Daily 05:40: fetches the last 7 days of statistics from portals whose adapter supports it (skipped in test mode) |
| `signatureExpiry` | Daily 06:20: marks unsigned signature requests past their date as expired |
| `newsletterBatch` | "Send to all": queues the next 100 newsletter e-mails, then the next batch |
| `invoiceOverdue` | Daily 06:10: marks overdue invoices and creates a reminder task |
| `gdprRetention` | 1st of every month, 03:00 (also deletes old rejected applications, unconfirmed newsletter sign-ups and AML records past their retention period) |

On a **long-running server** (Docker or a VPS) the queue runs every minute automatically.
On **serverless** hosting (Vercel), set `JOBS_AUTORUN=false` and `CRON_SECRET`, and have a cron call
`GET /api/payload-jobs/run` with `Authorization: Bearer $CRON_SECRET` every minute.

---

## Deployment

**Docker (recommended):**

```bash
docker build -t immo-backend .
docker run -p 3000:3000 --env-file .env -v immo-data:/data immo-backend
# or: docker compose --profile full up -d   (app + Postgres)
```

Migrations run automatically on start. Uploads go to `/data` (mount a volume) or to S3-compatible storage (`S3_*` variables: AWS, Hetzner, Cloudflare R2, MinIO). Private documents then use signed download URLs.

Before deploying a schema change: `pnpm migrate:create <name>` and commit the generated files in `src/migrations/`.

Production checklist: a strong `PAYLOAD_SECRET`, HTTPS, the correct `PAYLOAD_PUBLIC_SERVER_URL` and `FRONTEND_URL`, SMTP credentials, database backups, and the legal notice, consent text and URL pattern filled in under *Agency settings*.

---

## Project structure

```
src/
  payload.config.ts        Payload config: DB, languages, collections, CORS, e-mail, storage, jobs
  collections/             Listings, Leads, Contacts, Viewings, Tasks, SearchProfiles, Activities,
                           Portals, PortalPublications, Media, Documents, Users
  globals/AgencySettings   Company data, URL pattern, portal IDs, automation settings
  access/roles.ts          Role-based access rules
  i18n/                    Content languages + message catalogue (e-mails, Exposé)
  portals/                 OpenImmo (upload and feed), ImmoScout24, Kyero feed, Homegate IDX, FTP helper
  services/                Portal sync, matching, e-mail, notifications, Exposé PDF, GDPR, ICS, AI help
  hooks/listingSync.ts     Queues portal syncs and matching when listings change
  jobs/                    Background task definitions
  endpoints/               Public website API + staff endpoints
  components/              Admin views and actions (dashboard, analytics, listing/lead/deal actions)
  app/(agent)/agent/       Mobile agent app (PWA); public/agent/ and public/agent-sw.js hold manifest, icons, service worker
  migrations/              DB migrations for production
  seed/                    Demo data
tests/                     Unit (OpenImmo, IS24, OAuth, matching, ICS) + integration tests
```

---

## Notes & next steps

- **Check portal output with each portal before going live.** The OpenImmo output follows the 1.2.7 element order and was generated and inspected here, but not validated against the official XSD (download it from openimmo.de). The ImmoScout24 field mapping follows the public API documentation and was not run against the IS24 sandbox. The Kyero v3 feed and the Homegate IDX 3.01 field order were written from public descriptions and have not been checked against the official specifications. Each portal's onboarding usually includes a test import.
- The ImmoScout24 REST mapping covers apartments, houses and plots. Send commercial objects through an OpenImmo connection (IS24 also accepts OpenImmo imports).
- Portal credentials are stored in the database and only admins can read them. If your hosting requires it, add encryption at rest or move them to environment variables.
- AI drafts are suggestions: check facts and wording before publishing or sending. The prompts are in `src/services/aiAssist.ts`.
- Rate limiting for public forms is in memory per process. Use Redis or your proxy's rate limiting when running several instances.
