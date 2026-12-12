'use client'
import Link from 'next/link'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type Lang = 'de' | 'en'
type ContactCard = { id: number; name: string | null; phone: string | null; tel: string | null; email: string | null } | null
type ListingCard = { id: number; title: string; reference?: string | null; address: string | null; maps: string | null } | null
type Viewing = {
  id: number
  start: string
  end: string | null
  status: 'scheduled' | 'confirmed' | 'done' | 'noShow' | 'cancelled'
  type: string
  meetingPoint: string | null
  notes: string | null
  feedback: { interest: string | null; comment: string | null }
  lead: number | null
  contact: ContactCard
  listing: ListingCard
}
type Task = { id: number; title: string; description: string | null; dueDate: string | null; overdue: boolean; priority: string; lead: number | null; contact: ContactCard; listing: ListingCard }
type Lead = { id: number; subject: string | null; status: string; source: string | null; message: string | null; createdAt: string; nextFollowUp: string | null; contact: ContactCard; listing: ListingCard }
type Data = { me: { name: string }; generatedAt: string; timeZone: string; today: string; viewings: Viewing[]; tasks: Task[]; leads: Lead[] }
type NoteTarget = { lead?: number; viewing?: number; listing?: number; contact?: number; title: string; kind?: 'note' | 'call' }
type Pending = { url: string; body: unknown }

const T = {
  de: {
    hello: 'Hallo',
    viewings: 'Termine',
    tasks: 'Aufgaben',
    leads: 'Leads',
    refresh: 'Aktualisieren',
    offline: 'Offline – letzte Daten von',
    queued: 'Änderungen warten auf Verbindung',
    none: { viewings: 'Keine Termine in den nächsten 7 Tagen.', tasks: 'Keine offenen Aufgaben für heute. 🎉', leads: 'Keine neuen Leads.' },
    today: 'Heute',
    tomorrow: 'Morgen',
    call: 'Anrufen',
    mail: 'E-Mail',
    route: 'Route',
    note: 'Notiz',
    confirm: 'Bestätigen',
    done: 'Erledigt',
    noShow: 'Nicht erschienen',
    interest: 'Interesse',
    interests: { high: 'hoch', medium: 'mittel', low: 'gering', none: 'keins' } as Record<string, string>,
    status: { scheduled: 'geplant', confirmed: 'bestätigt', done: 'erledigt', noShow: 'nicht erschienen', cancelled: 'abgesagt' } as Record<string, string>,
    leadStatus: { new: 'neu', contacted: 'kontaktiert', qualified: 'qualifiziert', viewing: 'Besichtigung', offer: 'Angebot' } as Record<string, string>,
    contacted: 'Kontaktiert',
    overdue: 'überfällig',
    due: 'fällig',
    noteTitle: 'Notiz zu',
    callTitle: 'Anruf zu',
    placeholder: 'Notiz eingeben oder diktieren …',
    dictate: 'Diktieren',
    stopDictate: 'Diktat beenden',
    record: 'Sprachnotiz aufnehmen',
    stopRecord: 'Aufnahme beenden',
    recorded: 'Aufnahme',
    discard: 'Verwerfen',
    save: 'Speichern',
    cancel: 'Abbrechen',
    saved: 'Gespeichert',
    error: 'Fehler',
    logCall: 'Anruf protokollieren?',
    admin: 'Zur Verwaltung',
    install: 'Zum Startbildschirm hinzufügen',
    offlineAudio: 'Sprachnotizen brauchen eine Verbindung.',
  },
  en: {
    hello: 'Hello',
    viewings: 'Viewings',
    tasks: 'Tasks',
    leads: 'Leads',
    refresh: 'Refresh',
    offline: 'Offline – data from',
    queued: 'changes waiting for a connection',
    none: { viewings: 'No viewings in the next 7 days.', tasks: 'No open tasks for today. 🎉', leads: 'No new leads.' },
    today: 'Today',
    tomorrow: 'Tomorrow',
    call: 'Call',
    mail: 'E-mail',
    route: 'Directions',
    note: 'Note',
    confirm: 'Confirm',
    done: 'Done',
    noShow: 'No-show',
    interest: 'Interest',
    interests: { high: 'high', medium: 'medium', low: 'low', none: 'none' } as Record<string, string>,
    status: { scheduled: 'scheduled', confirmed: 'confirmed', done: 'done', noShow: 'no-show', cancelled: 'cancelled' } as Record<string, string>,
    leadStatus: { new: 'new', contacted: 'contacted', qualified: 'qualified', viewing: 'viewing', offer: 'offer' } as Record<string, string>,
    contacted: 'Contacted',
    overdue: 'overdue',
    due: 'due',
    noteTitle: 'Note on',
    callTitle: 'Call with',
    placeholder: 'Type or dictate a note …',
    dictate: 'Dictate',
    stopDictate: 'Stop dictation',
    record: 'Record voice note',
    stopRecord: 'Stop recording',
    recorded: 'Recording',
    discard: 'Discard',
    save: 'Save',
    cancel: 'Cancel',
    saved: 'Saved',
    error: 'Error',
    logCall: 'Log the call?',
    admin: 'Open admin',
    install: 'Add to home screen',
    offlineAudio: 'Voice notes need a connection.',
  },
}

const CACHE_KEY = 'agent-app:today'
const QUEUE_KEY = 'agent-app:queue'

const CSS = `
:root { color-scheme: light dark; --bg: #f5f5f4; --card: #fff; --text: #1c1c1c; --muted: #6b6b6b; --line: #e5e5e5; --accent: #257de0; --accent-text: #fff; --warn: #b54708; --ok: #067647; }
@media (prefers-color-scheme: dark) { :root { --bg: #141414; --card: #1f1f1f; --text: #f0f0f0; --muted: #a3a3a3; --line: #333; --accent: #338ced; --warn: #f79009; --ok: #47cd89; } }
* { box-sizing: border-box; }
body { background: var(--bg); color: var(--text); font: 16px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; -webkit-tap-highlight-color: transparent; }
.app { max-width: 640px; margin: 0 auto; padding: calc(env(safe-area-inset-top) + 12px) 12px calc(env(safe-area-inset-bottom) + 84px); }
header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
h1 { font-size: 22px; margin: 0; }
.sub { color: var(--muted); font-size: 13px; }
.banner { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 8px 12px; font-size: 13px; margin: 8px 0; color: var(--warn); }
.card { background: var(--card); border-radius: 12px; padding: 12px 14px; margin: 10px 0; border: 1px solid var(--line); }
.card.dim { opacity: .6; }
.row { display: flex; gap: 8px; align-items: baseline; justify-content: space-between; }
.time { font-weight: 700; font-size: 18px; font-variant-numeric: tabular-nums; }
.title { font-weight: 600; margin: 2px 0; }
.meta { color: var(--muted); font-size: 14px; }
.pill { font-size: 12px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); white-space: nowrap; }
.pill.warn { color: var(--warn); border-color: currentColor; }
.pill.ok { color: var(--ok); border-color: currentColor; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.btn { min-height: 44px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line); background: transparent; color: var(--text); font: inherit; font-size: 15px; display: inline-flex; align-items: center; gap: 6px; text-decoration: none; cursor: pointer; }
.btn.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
.btn:disabled { opacity: .5; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; align-items: center; }
.chip { min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--text); font: inherit; font-size: 14px; }
.chip[aria-pressed=true] { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
.check { width: 28px; height: 28px; border-radius: 50%; border: 2px solid var(--muted); background: transparent; flex: none; margin-top: 2px; }
.check.on { background: var(--ok); border-color: var(--ok); }
.task { display: flex; gap: 12px; align-items: flex-start; }
.day { margin: 18px 4px 4px; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
nav { position: fixed; left: 0; right: 0; bottom: 0; background: var(--card); border-top: 1px solid var(--line); display: flex; padding-bottom: env(safe-area-inset-bottom); }
nav button { flex: 1; min-height: 60px; background: none; border: 0; color: var(--muted); font: inherit; font-size: 13px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
nav button[aria-current=true] { color: var(--accent); font-weight: 600; }
nav .count { font-size: 18px; font-weight: 700; }
.sheet-bg { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: flex; align-items: flex-end; z-index: 10; }
.sheet { background: var(--card); width: 100%; max-width: 640px; margin: 0 auto; border-radius: 16px 16px 0 0; padding: 16px 16px calc(env(safe-area-inset-bottom) + 16px); }
.sheet h2 { font-size: 17px; margin: 0 0 10px; }
textarea { width: 100%; min-height: 140px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--text); font: inherit; padding: 10px; }
.rec { color: #d92d20; font-weight: 600; }
.toast { position: fixed; left: 50%; bottom: calc(env(safe-area-inset-bottom) + 76px); transform: translateX(-50%); background: var(--text); color: var(--bg); padding: 8px 14px; border-radius: 999px; font-size: 14px; z-index: 20; }
a.link { color: inherit; }
`

const dayKey = (iso: string, timeZone?: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone })

type SpeechRec = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null }

function getSpeech(): (new () => SpeechRec) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export default function AgentApp({ lang, name, initial }: { lang: Lang; name: string; initial?: Data }) {
  const t = T[lang]
  const loc = lang === 'en' ? 'en-GB' : 'de-DE'
  const [data, setData] = useState<Data | null>(initial ?? null)
  const [stale, setStale] = useState(false)
  const [tab, setTab] = useState<'viewings' | 'tasks' | 'leads'>('viewings')
  const [note, setNote] = useState<NoteTarget | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [queued, setQueued] = useState(0)
  const [busy, setBusy] = useState(false)

  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2200)
  }

  // bumped on every local change: a load that started before it must not overwrite it
  const edits = useRef(0)

  const load = useCallback(async () => {
    setBusy(true)
    const startedAt = edits.current
    try {
      const res = await fetch('/api/agent/today', { credentials: 'include', cache: 'no-store' })
      if (res.status === 401) {
        location.assign('/admin/login?redirect=%2Fagent')
        return
      }
      if (!res.ok) throw new Error(String(res.status))
      const d = (await res.json()) as Data
      if (startedAt !== edits.current) return
      setData(d)
      setStale(false)
      localStorage.setItem(CACHE_KEY, JSON.stringify(d))
    } catch {
      const cached = localStorage.getItem(CACHE_KEY)
      if (cached) setData(JSON.parse(cached))
      setStale(true)
    } finally {
      setBusy(false)
    }
  }, [])

  const flush = useCallback(async () => {
    const queue = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]') as Pending[]
    const rest: Pending[] = []
    for (const p of queue) {
      try {
        const res = await fetch(p.url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p.body) })
        if (res.status >= 500) rest.push(p)
      } catch {
        rest.push(p)
      }
    }
    localStorage.setItem(QUEUE_KEY, JSON.stringify(rest))
    setQueued(rest.length)
    return queue.length - rest.length
  }, [])

  useEffect(() => {
    const init = async () => {
      await flush()
      await load()
    }
    void init()
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/agent-sw.js', { scope: '/agent' }).catch(() => {})
      // scripts and styles loaded before the worker took over: hand them over for offline use
      navigator.serviceWorker.ready
        .then((reg) => {
          const urls = performance
            .getEntriesByType('resource')
            .map((e) => e.name)
            .filter((u) => u.startsWith(location.origin) && /\/_next\/static\/|\/agent\//.test(u))
          reg.active?.postMessage({ type: 'precache', urls })
        })
        .catch(() => {})
    }
    const online = async () => {
      if ((await flush()) > 0) await load()
      else await load()
    }
    const visible = () => document.visibilityState === 'visible' && void load()
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [load, flush])

  /** POST an action; when offline it is queued and replayed later. */
  const post = async (url: string, body: unknown, optimistic: (d: Data) => Data) => {
    edits.current++
    if (data) {
      const next = optimistic(structuredClone(data))
      setData(next)
      localStorage.setItem(CACHE_KEY, JSON.stringify(next))
    }
    try {
      const res = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        flash(`${t.error}: ${e?.error ?? res.status}`)
        await load()
      }
    } catch {
      const queue = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]') as Pending[]
      queue.push({ url, body })
      localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
      setQueued(queue.length)
    }
  }

  const setViewing = (v: Viewing, patch: { status?: Viewing['status']; interest?: string }) =>
    post(`/api/agent/viewings/${v.id}`, patch, (d) => ({
      ...d,
      viewings: d.viewings.map((x) => (x.id === v.id ? { ...x, status: patch.status ?? x.status, feedback: { ...x.feedback, interest: patch.interest ?? x.feedback.interest } } : x)),
    }))

  const doneTask = (task: Task) => post(`/api/agent/tasks/${task.id}`, { done: true }, (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== task.id) }))
  const contacted = (lead: Lead) => post(`/api/agent/leads/${lead.id}`, { status: 'contacted' }, (d) => ({ ...d, leads: d.leads.map((x) => (x.id === lead.id ? { ...x, status: 'contacted' } : x)) }))

  // all dates in the agency's time zone, whatever the phone is set to
  const tz = data?.timeZone
  const time = (iso: string) => new Date(iso).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', timeZone: tz })
  const dayLabel = (iso: string) => {
    if (!data) return ''
    const k = dayKey(iso, tz)
    if (k === dayKey(data.generatedAt, tz)) return t.today
    if (k === dayKey(new Date(new Date(data.generatedAt).getTime() + 86_400_000).toISOString(), tz)) return t.tomorrow
    return new Date(iso).toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz })
  }

  const contactButtons = (c: ContactCard, target: Omit<NoteTarget, 'title'>, title: string) =>
    c && (
      <>
        {c.tel && (
          <a
            className="btn primary"
            href={c.tel}
            onClick={() => {
              // after the call, offer to log it
              setTimeout(() => setNote({ ...target, title: `${t.callTitle} ${c.name ?? title}`, kind: 'call' }), 1500)
            }}
          >
            📞 {t.call}
          </a>
        )}
        {c.email && (
          <a className="btn" href={`mailto:${c.email}`}>
            ✉️ {t.mail}
          </a>
        )}
      </>
    )

  const viewingsByDay = new Map<string, Viewing[]>()
  for (const v of data?.viewings ?? []) viewingsByDay.set(dayKey(v.start, tz), [...(viewingsByDay.get(dayKey(v.start, tz)) ?? []), v])

  return (
    <div className="app">
      <style>{CSS}</style>
      <header>
        <div>
          <h1>
            {t.hello} {name} 👋
          </h1>
          <div className="sub">{new Date().toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz })}</div>
        </div>
        <button className="btn" onClick={() => void load()} disabled={busy} aria-label={t.refresh}>
          {busy ? '…' : '↻'}
        </button>
      </header>
      {stale && data && (
        <div className="banner">
          📴 {t.offline} {time(data.generatedAt)}
        </div>
      )}
      {queued > 0 && (
        <div className="banner">
          ⏳ {queued} {t.queued}
        </div>
      )}

      {tab === 'viewings' && (
        <section>
          {data && data.viewings.length === 0 && <p className="meta">{t.none.viewings}</p>}
          {[...viewingsByDay.entries()].map(([k, list]) => (
            <div key={k}>
              <div className="day">{dayLabel(list[0].start)}</div>
              {list.map((v) => (
                <article key={v.id} className={`card${v.status === 'done' || v.status === 'noShow' ? ' dim' : ''}`}>
                  <div className="row">
                    <span className="time">
                      {time(v.start)}
                      {v.end ? `–${time(v.end)}` : ''}
                    </span>
                    <span className={`pill${v.status === 'confirmed' || v.status === 'done' ? ' ok' : v.status === 'noShow' ? ' warn' : ''}`}>{t.status[v.status]}</span>
                  </div>
                  <div className="title">{v.listing?.title}</div>
                  <div className="meta">
                    {v.listing?.address ?? ''}
                    {v.meetingPoint ? ` · ${v.meetingPoint}` : ''}
                  </div>
                  <div className="meta">👤 {v.contact?.name ?? '—'}</div>
                  {v.notes && <div className="meta" style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{v.notes}</div>}
                  <div className="actions">
                    {contactButtons(v.contact, { viewing: v.id }, v.listing?.title ?? '')}
                    {v.listing?.maps && (
                      <a className="btn" href={v.listing.maps} target="_blank" rel="noreferrer">
                        🧭 {t.route}
                      </a>
                    )}
                    <button className="btn" onClick={() => setNote({ viewing: v.id, title: `${t.noteTitle} ${v.listing?.title ?? ''}` })}>
                      🎙️ {t.note}
                    </button>
                  </div>
                  <div className="actions">
                    {v.status === 'scheduled' && (
                      <button className="btn" onClick={() => setViewing(v, { status: 'confirmed' })}>
                        ✔︎ {t.confirm}
                      </button>
                    )}
                    {v.status !== 'done' && (
                      <button className="btn" onClick={() => setViewing(v, { status: 'done' })}>
                        ✅ {t.done}
                      </button>
                    )}
                    {v.status !== 'noShow' && v.status !== 'done' && (
                      <button className="btn" onClick={() => setViewing(v, { status: 'noShow' })}>
                        🚫 {t.noShow}
                      </button>
                    )}
                  </div>
                  {(v.status === 'done' || new Date(v.start) < new Date()) && (
                    <div className="chips" role="group" aria-label={t.interest}>
                      <span className="meta">{t.interest}:</span>
                      {(['high', 'medium', 'low', 'none'] as const).map((i) => (
                        <button key={i} className="chip" aria-pressed={v.feedback.interest === i} onClick={() => setViewing(v, { interest: i })}>
                          {t.interests[i]}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          ))}
        </section>
      )}

      {tab === 'tasks' && (
        <section>
          {data && data.tasks.length === 0 && <p className="meta">{t.none.tasks}</p>}
          {data?.tasks.map((task) => (
            <article key={task.id} className="card task">
              <button className="check" aria-label={t.done} onClick={() => doneTask(task)} />
              <div style={{ flex: 1 }}>
                <div className="row">
                  <span className="title">{task.title}</span>
                  {task.dueDate && <span className={`pill${task.overdue ? ' warn' : ''}`}>{task.overdue ? t.overdue : t.due}: {new Date(task.dueDate).toLocaleDateString(loc, { day: 'numeric', month: 'short', timeZone: tz })}</span>}
                </div>
                {task.description && <div className="meta" style={{ whiteSpace: 'pre-wrap' }}>{task.description}</div>}
                {(task.contact || task.listing) && (
                  <div className="meta">
                    {task.contact?.name}
                    {task.contact && task.listing ? ' · ' : ''}
                    {task.listing?.title}
                  </div>
                )}
                {task.contact && <div className="actions">{contactButtons(task.contact, { lead: task.lead ?? undefined, contact: task.contact.id, listing: task.listing?.id }, task.title)}</div>}
              </div>
            </article>
          ))}
        </section>
      )}

      {tab === 'leads' && (
        <section>
          {data && data.leads.length === 0 && <p className="meta">{t.none.leads}</p>}
          {data?.leads.map((lead) => (
            <article key={lead.id} className="card">
              <div className="row">
                <span className="title">{lead.contact?.name ?? lead.subject ?? `#${lead.id}`}</span>
                <span className={`pill${lead.status === 'new' ? ' warn' : ''}`}>{t.leadStatus[lead.status] ?? lead.status}</span>
              </div>
              <div className="meta">
                {lead.listing?.title ?? lead.subject ?? ''}
                {lead.source ? ` · ${lead.source}` : ''} · {new Date(lead.createdAt).toLocaleDateString(loc, { day: 'numeric', month: 'short', timeZone: tz })}
              </div>
              {lead.message && <div className="meta" style={{ marginTop: 6 }}>„{lead.message}“</div>}
              <div className="actions">
                {contactButtons(lead.contact, { lead: lead.id }, lead.subject ?? '')}
                {lead.status === 'new' && (
                  <button className="btn" onClick={() => contacted(lead)}>
                    ✔︎ {t.contacted}
                  </button>
                )}
                <button className="btn" onClick={() => setNote({ lead: lead.id, title: `${t.noteTitle} ${lead.contact?.name ?? ''}` })}>
                  🎙️ {t.note}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      <p className="meta" style={{ textAlign: 'center', marginTop: 24 }}>
        <Link className="link" href="/admin">
          {t.admin}
        </Link>
      </p>

      <nav>
        {(['viewings', 'tasks', 'leads'] as const).map((k) => (
          <button key={k} aria-current={tab === k} onClick={() => setTab(k)}>
            <span className="count">{data ? data[k].filter((x) => !('status' in x) || !['done', 'noShow'].includes(String((x as { status?: string }).status))).length : '·'}</span>
            {t[k]}
          </button>
        ))}
      </nav>

      {note && (
        <NoteSheet
          lang={lang}
          target={note}
          onClose={() => setNote(null)}
          onSaved={async () => {
            setNote(null)
            flash(`✓ ${t.saved}`)
            await load()
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function NoteSheet({ lang, target, onClose, onSaved }: { lang: Lang; target: NoteTarget; onClose: () => void; onSaved: () => void }) {
  const t = T[lang]
  const [text, setText] = useState('')
  const [dictating, setDictating] = useState(false)
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [audio, setAudio] = useState<Blob | null>(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const audioUrl = useMemo(() => (audio ? URL.createObjectURL(audio) : null), [audio])
  useEffect(() => () => void (audioUrl && URL.revokeObjectURL(audioUrl)), [audioUrl])
  const rec = useRef<SpeechRec | null>(null)
  const media = useRef<MediaRecorder | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const Speech = getSpeech()
  const canRecord = typeof window !== 'undefined' && 'MediaRecorder' in window && Boolean(navigator.mediaDevices?.getUserMedia)

  useEffect(
    () => () => {
      rec.current?.stop()
      media.current?.state === 'recording' && media.current.stop()
      if (timer.current) clearInterval(timer.current)
    },
    [],
  )

  const toggleDictate = () => {
    if (!Speech) return
    if (dictating) {
      rec.current?.stop()
      return
    }
    const r = new Speech()
    r.lang = lang === 'en' ? 'en-GB' : 'de-DE'
    r.continuous = true
    r.interimResults = false
    r.onresult = (e) => {
      let add = ''
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) add += e.results[i][0].transcript
      if (add) setText((prev) => (prev ? `${prev.trimEnd()} ${add.trim()}` : add.trim()))
    }
    r.onend = () => setDictating(false)
    rec.current = r
    r.start()
    setDictating(true)
  }

  const toggleRecord = async () => {
    if (recording) {
      media.current?.stop()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m))
      const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      const chunks: BlobPart[] = []
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      mr.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop())
        setAudio(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }))
        setRecording(false)
        if (timer.current) clearInterval(timer.current)
      }
      media.current = mr
      mr.start()
      setSeconds(0)
      setRecording(true)
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000)
    } catch (e) {
      setErr(String((e as Error).message || e))
    }
  }

  const save = async () => {
    setSaving(true)
    setErr(null)
    const fields: Record<string, string> = { text, kind: target.kind ?? 'note' }
    for (const k of ['lead', 'viewing', 'listing', 'contact'] as const) if (target[k]) fields[k] = String(target[k])
    try {
      let res: Response
      if (audio) {
        if (!navigator.onLine) throw new Error(t.offlineAudio)
        const form = new FormData()
        Object.entries(fields).forEach(([k, v]) => form.append(k, v))
        form.append('audio', audio, `voice-note.${audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm'}`)
        res = await fetch('/api/agent/notes', { method: 'POST', credentials: 'include', body: form })
      } else {
        const body = { ...fields, ...Object.fromEntries(Object.entries(fields).filter(([k]) => k !== 'text' && k !== 'kind').map(([k, v]) => [k, Number(v)])) }
        try {
          res = await fetch('/api/agent/notes', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        } catch {
          // offline: queue the text note
          const queue = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]') as Pending[]
          queue.push({ url: '/api/agent/notes', body })
          localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
          onSaved()
          return
        }
      }
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        throw new Error(e?.error ?? String(res.status))
      }
      onSaved()
    } catch (e) {
      setErr(String((e as Error).message || e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="sheet-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label={target.title}>
        <h2>{target.kind === 'call' ? `📞 ${t.logCall}` : target.title}</h2>
        {target.kind === 'call' && <div className="meta" style={{ marginBottom: 8 }}>{target.title}</div>}
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} autoFocus />
        <div className="actions">
          {Speech && (
            <button className="btn" onClick={toggleDictate}>
              {dictating ? <span className="rec">● {t.stopDictate}</span> : `🗣️ ${t.dictate}`}
            </button>
          )}
          {canRecord && !audio && (
            <button className="btn" onClick={toggleRecord}>
              {recording ? (
                <span className="rec">
                  ● {t.stopRecord} {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
                </span>
              ) : (
                `🎙️ ${t.record}`
              )}
            </button>
          )}
          {audio && (
            <>
              <audio controls src={audioUrl ?? undefined} style={{ maxWidth: '100%' }} />
              <button className="btn" onClick={() => setAudio(null)}>
                🗑 {t.discard}
              </button>
            </>
          )}
        </div>
        {err && <div className="banner">{err}</div>}
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn primary" disabled={saving || recording || (!text.trim() && !audio)} onClick={save}>
            {saving ? '…' : t.save}
          </button>
        </div>
      </div>
    </div>
  )
}
