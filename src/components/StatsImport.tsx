'use client'
import { useAuth, useTranslation } from '@payloadcms/ui'
import React, { useState } from 'react'

const box: React.CSSProperties = { border: '1px solid var(--theme-elevation-150)', borderRadius: 6, padding: '8px 14px', margin: '0 0 16px' }
const input: React.CSSProperties = {
  padding: '6px 8px',
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: 4,
  background: 'var(--theme-elevation-0)',
  color: 'inherit',
  font: 'inherit',
}
const btn: React.CSSProperties = { ...input, background: 'var(--theme-elevation-50)', cursor: 'pointer' }

const T = {
  de: {
    title: 'Portal-Statistik importieren (CSV/JSON-Export)',
    channel: 'Kanal',
    file: 'Datei',
    paste: '… oder CSV hier einfügen',
    hint: 'Spalten: Datum, Objektnummer (oder Scout-ID), Aufrufe, Anfragen, Merkliste. Ein erneuter Import überschreibt die Werte des Tages.',
    import: 'Importieren',
    done: (n: number, s: number) => `✅ ${n} Zeilen importiert, ${s} übersprungen.`,
    unknown: 'Unbekannte Objekte',
    error: 'Fehler',
  },
  en: {
    title: 'Import portal statistics (CSV/JSON export)',
    channel: 'Channel',
    file: 'File',
    paste: '… or paste CSV here',
    hint: 'Columns: date, reference (or portal ID), views, enquiries, saved. Re-importing overwrites that day’s values.',
    import: 'Import',
    done: (n: number, s: number) => `✅ ${n} rows imported, ${s} skipped.`,
    unknown: 'Unknown listings',
    error: 'Error',
  },
}

/** Above the listing-stats list: upload a portal's statistics export. Back office and admins only. */
export default function StatsImport() {
  const { user } = useAuth()
  const { i18n } = useTranslation()
  const t = i18n.language === 'en' ? T.en : T.de
  const [channel, setChannel] = useState('ImmoScout24')
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<React.ReactNode>(null)
  const [busy, setBusy] = useState(false)
  if (!user || (user as { role?: string }).role === 'agent') return null

  const onFile = async (f: File | undefined) => {
    if (f) setText(await f.text())
  }
  const submit = async () => {
    setBusy(true)
    setMsg(null)
    const trimmed = text.trim()
    let body: Record<string, unknown> = { channel, csv: trimmed }
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        body = { channel, json: JSON.parse(trimmed) }
      } catch {
        /* treat as CSV */
      }
    }
    const res = await fetch('/api/listing-stats/import', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setMsg(`⚠️ ${t.error}: ${d?.error ?? res.status}${Array.isArray(d?.details) ? ` (${d.details.slice(0, 3).join('; ')})` : ''}`)
    setMsg(
      <>
        {t.done(d.imported, d.skipped)}
        {d.unknownReferences?.length > 0 && ` ${t.unknown}: ${d.unknownReferences.slice(0, 10).join(', ')}`}
        {d.errors?.length > 0 && ` · ${d.errors.slice(0, 3).join('; ')}`}
      </>,
    )
  }
  return (
    <details style={box}>
      <summary style={{ cursor: 'pointer', fontWeight: 600, padding: '4px 0' }}>{t.title}</summary>
      <p style={{ fontSize: 12, color: 'var(--theme-elevation-500)' }}>{t.hint}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        <label>
          {t.channel}:{' '}
          <input style={input} value={channel} onChange={(e) => setChannel(e.target.value)} list="stats-channels" />
          <datalist id="stats-channels">
            {['ImmoScout24', 'Immowelt', 'Kleinanzeigen', 'Homegate', 'willhaben', 'idealista'].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label>
          {t.file}: <input type="file" accept=".csv,.txt,.json,text/csv,application/json" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      </div>
      <textarea style={{ ...input, width: '100%', minHeight: 90, fontFamily: 'monospace', fontSize: 12 }} placeholder={t.paste} value={text} onChange={(e) => setText(e.target.value)} />
      <div style={{ margin: '8px 0' }}>
        <button type="button" style={btn} disabled={busy || !text.trim() || !channel.trim()} onClick={submit}>
          {busy ? '…' : t.import}
        </button>{' '}
        {msg && <span style={{ fontSize: 13 }}>{msg}</span>}
      </div>
    </details>
  )
}
