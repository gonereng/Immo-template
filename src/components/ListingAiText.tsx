'use client'
import { useDocumentInfo, useForm, useLocale } from '@payloadcms/ui'
import React, { useState } from 'react'
import { CONTENT_LOCALES } from '../i18n/config'

const FIELDS = [
  ['title', 'Titel / Title'],
  ['shortDescription', 'Kurzbeschreibung / Short description'],
  ['description', 'Objektbeschreibung / Description'],
  ['featuresDescription', 'Ausstattung / Features'],
  ['locationDescription', 'Lage / Location'],
] as const
type Field = (typeof FIELDS)[number][0]
type Texts = Record<Field, string>

const LOCALES = CONTENT_LOCALES.map((l) => [l.code, l.label])

const input: React.CSSProperties = { padding: 8, fontSize: 14, fontFamily: 'inherit', borderRadius: 4, border: '1px solid var(--theme-elevation-150)', background: 'var(--theme-input-bg)', color: 'inherit' }
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 4, border: '1px solid var(--theme-elevation-250)', background: 'var(--theme-elevation-100)', color: 'inherit', cursor: 'pointer' }

/**
 * "Write with AI" panel above the listing texts: Claude drafts title and descriptions from the saved
 * listing data (and photos). Chosen texts go into the form (same language) or are saved directly (other language).
 */
export default function ListingAiText() {
  const { id } = useDocumentInfo()
  const editing = String(useLocale()?.code ?? 'de')
  const { dispatchFields, setModified } = useForm()
  const [open, setOpen] = useState(false)
  const [locale, setLocale] = useState<string | null>(null)
  const [tone, setTone] = useState('warm')
  const [notes, setNotes] = useState('')
  const [usePhotos, setUsePhotos] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [result, setResult] = useState<{ texts: Texts; locale: string; provider: string } | null>(null)
  const [pick, setPick] = useState<Record<Field, boolean>>({ title: true, shortDescription: true, description: true, featuresDescription: true, locationDescription: true })
  if (!id) return null
  const target = locale ?? editing

  const generate = async () => {
    setBusy(true)
    setMsg('✨ Texte werden geschrieben … (bis zu einer Minute) / writing … (up to a minute)')
    const res = await fetch(`/api/listings/${id}/ai-text`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locale: target, tone, notes: notes.trim() || undefined, usePhotos }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setMsg(`Fehler / error: ${d.error ?? res.status}`)
    setResult(d)
    setMsg(d.provider === 'stub' ? 'Testmodus (kein KI-Schlüssel) / test mode (no AI key)' : 'Bitte prüfen und anpassen / please check and adjust')
  }

  const edit = (f: Field, v: string) => setResult((r) => (r ? { ...r, texts: { ...r.texts, [f]: v } } : r))
  const chosen = () => Object.fromEntries(FIELDS.filter(([f]) => pick[f] && result?.texts[f]).map(([f]) => [f, result!.texts[f]])) as Partial<Texts>

  const apply = async () => {
    if (!result) return
    const texts = chosen()
    if (!Object.keys(texts).length) return setMsg('Nichts ausgewählt / nothing selected')
    if (result.locale === editing) {
      // same language as the form: fill the fields, the agent saves as usual
      for (const [path, value] of Object.entries(texts)) dispatchFields({ type: 'UPDATE', path, value })
      setModified(true)
      setMsg('✓ Ins Formular übernommen – bitte speichern / copied into the form – please save')
      return
    }
    if (!window.confirm(`Texte direkt in ${result.locale.toUpperCase()} speichern? / Save the texts in ${result.locale.toUpperCase()} now?`)) return
    setBusy(true)
    const res = await fetch(`/api/listings/${id}/ai-text/apply`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locale: result.locale, texts }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    setMsg(res.ok ? `✓ ${result.locale.toUpperCase()} gespeichert / saved: ${d.fields.length}` : `Fehler / error: ${d.error ?? res.status}`)
  }

  return (
    <div style={{ margin: '8px 0 24px', padding: 16, border: '1px solid var(--theme-elevation-150)', borderRadius: 6 }}>
      <button type="button" style={btn} onClick={() => setOpen(!open)}>
        ✨ Mit KI schreiben / Write with AI {open ? '▴' : '▾'}
      </button>
      {open && (
        <div style={{ marginTop: 12 }}>
          <p style={{ fontSize: 12, margin: '0 0 10px', color: 'var(--theme-elevation-600)' }}>
            Nutzt die gespeicherten Objektdaten. Es wird nichts erfunden – fehlende Infos gern als Hinweis ergänzen. / Uses the saved listing data; add missing details as notes.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <select style={input} value={target} onChange={(e) => setLocale(e.target.value)} aria-label="Sprache / language">
              {LOCALES.map(([c, l]) => (
                <option key={c} value={c}>
                  {l}
                </option>
              ))}
            </select>
            <select style={input} value={tone} onChange={(e) => setTone(e.target.value)} aria-label="Tonalität / tone">
              <option value="factual">Sachlich / factual</option>
              <option value="warm">Einladend / warm</option>
              <option value="premium">Exklusiv / premium</option>
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={usePhotos} onChange={(e) => setUsePhotos(e.target.checked)} /> Fotos auswerten / use photos
            </label>
          </div>
          <textarea
            style={{ ...input, width: '100%', minHeight: 70, marginBottom: 8 }}
            placeholder="Hinweise, optional / notes, optional (z. B. neue Einbauküche 2024, ruhige Seitenstraße, Kita 300 m)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <button type="button" style={btn} onClick={generate} disabled={busy}>
            {busy ? '…' : result ? 'Neu schreiben / Rewrite' : 'Texte erstellen / Create texts'}
          </button>
          {msg && <span style={{ marginLeft: 12, fontSize: 13 }}>{msg}</span>}
          {result && (
            <div style={{ marginTop: 16 }}>
              {FIELDS.map(([f, label]) => (
                <div key={f} style={{ marginBottom: 12 }}>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                    <input type="checkbox" checked={pick[f]} onChange={(e) => setPick({ ...pick, [f]: e.target.checked })} /> {label}
                  </label>
                  {f === 'title' ? (
                    <input style={{ ...input, width: '100%' }} value={result.texts[f]} onChange={(e) => edit(f, e.target.value)} />
                  ) : (
                    <textarea style={{ ...input, width: '100%', minHeight: f === 'description' ? 180 : 90 }} value={result.texts[f]} onChange={(e) => edit(f, e.target.value)} />
                  )}
                </div>
              ))}
              <button type="button" style={btn} onClick={apply} disabled={busy}>
                {result.locale === editing ? 'Ausgewählte übernehmen / Use selected' : `In ${result.locale.toUpperCase()} speichern / Save in ${result.locale.toUpperCase()}`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
