'use client'
import { useDocumentInfo, useLocale } from '@payloadcms/ui'
import React, { useState } from 'react'

/** Sidebar buttons on the listing edit view: Exposé PDF per language + "sync now". */
export default function ListingActions() {
  const { id } = useDocumentInfo()
  const locale = useLocale()
  const [msg, setMsg] = useState<string | null>(null)
  const sync = async () => {
    setMsg('…')
    const res = await fetch(`/api/listings/${id}/sync`, { method: 'POST', credentials: 'include' })
    const body = await res.json().catch(() => ({}))
    setMsg(res.ok ? `✓ ${body.queued} Portal(e) / portal(s) → ${body.action}` : `Fehler / error ${res.status}`)
  }
  const translate = async () => {
    const from = String(locale?.code ?? 'de')
    if (!window.confirm(`Leere Texte in den anderen Sprachen aus ${from.toUpperCase()} übersetzen? (Bitte vorher speichern.)\nTranslate empty texts in the other languages from ${from.toUpperCase()}? (Save first.)`)) return
    setMsg('… Übersetzung läuft / translating')
    const res = await fetch(`/api/listings/${id}/translate`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    const parts = (body.result ?? []).map((r: { locale: string; fields: string[] }) => `${r.locale.toUpperCase()}: ${r.fields.length}`)
    setMsg(`✓ ${parts.join(', ')} Felder / fields (${body.result?.[0]?.provider}). Seite neu laden / reload page.`)
  }
  const sendReport = async () => {
    if (!window.confirm('Vermarktungsbericht jetzt an den Eigentümer senden?\nSend the marketing report to the owner now?')) return
    setMsg('…')
    const res = await fetch(`/api/listings/${id}/owner-report/send`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const body = await res.json().catch(() => ({}))
    setMsg(res.ok ? `✓ → ${body.to}` : `Fehler / error: ${body?.error ?? res.status}`)
  }
  const [slotForm, setSlotForm] = useState({ day: '', from: '10:00', to: '13:00', duration: '30', capacity: '1' })
  const [showSlots, setShowSlots] = useState(false)
  const mandate = async () => {
    setMsg('…')
    const res = await fetch(`/api/listings/${id}/signature`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'sellerMandate' }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    window.location.href = `/admin/collections/signature-requests/${body.id}`
  }
  const socialPost = async () => {
    setMsg('…')
    const res = await fetch(`/api/listings/${id}/social-post`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'new', locale: locale?.code }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    window.location.href = `/admin/collections/social-posts/${body.id}`
  }
  const createSlots = async () => {
    if (!slotForm.day) return setMsg('Datum fehlt / date missing')
    setMsg('…')
    const res = await fetch(`/api/listings/${id}/booking-slots`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days: [slotForm.day], from: slotForm.from, to: slotForm.to, duration: Number(slotForm.duration), capacity: Number(slotForm.capacity) }),
    })
    const body = await res.json().catch(() => ({}))
    setMsg(res.ok ? `✓ ${body.created?.length ?? 0} Termine angelegt / slots created, ${body.skipped?.length ?? 0} übersprungen / skipped (belegt / busy)` : `Fehler / error: ${body?.error ?? res.status}`)
  }
  const input: React.CSSProperties = { width: '100%', padding: 4, marginBottom: 4, fontSize: 12 }
  const btn: React.CSSProperties = {
    display: 'block',
    width: '100%',
    padding: '8px 12px',
    marginBottom: 8,
    borderRadius: 4,
    border: '1px solid var(--theme-elevation-250)',
    background: 'var(--theme-elevation-50)',
    color: 'inherit',
    textAlign: 'center',
    textDecoration: 'none',
    cursor: 'pointer',
    fontSize: 13,
  }
  if (!id) return null
  return (
    <div style={{ marginBottom: 24 }}>
      <a style={btn} href={`/api/listings/${id}/expose?locale=${locale?.code ?? 'de'}`} target="_blank" rel="noreferrer">
        📄 Exposé (PDF, {String(locale?.code ?? 'de').toUpperCase()})
      </a>
      <div style={{ display: 'flex', gap: 6 }}>
        <a style={{ ...btn, flex: 2 }} href={`/api/listings/${id}/sign?size=a4&locale=${locale?.code ?? 'de'}`} target="_blank" rel="noreferrer">
          🪧 Aushang / Sign A4
        </a>
        <a style={{ ...btn, flex: 1 }} href={`/api/listings/${id}/sign?size=a3&locale=${locale?.code ?? 'de'}`} target="_blank" rel="noreferrer">
          A3
        </a>
        <a style={{ ...btn, flex: 1 }} href={`/api/listings/${id}/qr?format=png&locale=${locale?.code ?? 'de'}`} target="_blank" rel="noreferrer">
          QR
        </a>
      </div>
      <button type="button" style={btn} onClick={sync}>
        🔄 Portale jetzt synchronisieren / Sync portals now
      </button>
      <button type="button" style={btn} onClick={translate}>
        🌐 Übersetzen / Translate ({String(locale?.code ?? 'de').toUpperCase()} →)
      </button>
      <a style={btn} href={`/api/listings/${id}/owner-report?locale=${locale?.code ?? 'de'}`} target="_blank" rel="noreferrer">
        📊 Eigentümerbericht ansehen / Owner report
      </a>
      <button type="button" style={btn} onClick={sendReport}>
        ✉️ Bericht an Eigentümer senden / Send to owner
      </button>
      <button type="button" style={btn} onClick={mandate}>
        ✍️ Maklerauftrag zur Unterschrift / Mandate for signature
      </button>
      <button type="button" style={btn} onClick={socialPost}>
        📣 Social-Media-Post erstellen / Create social post
      </button>
      <button type="button" style={btn} onClick={() => setShowSlots(!showSlots)}>
        🗓 Buchbare Termine anlegen / Add booking slots
      </button>
      {showSlots && (
        <div style={{ fontSize: 12, marginBottom: 8 }}>
          <input style={input} type="date" value={slotForm.day} onChange={(e) => setSlotForm({ ...slotForm, day: e.target.value })} />
          <div style={{ display: 'flex', gap: 4 }}>
            <input style={input} type="time" value={slotForm.from} onChange={(e) => setSlotForm({ ...slotForm, from: e.target.value })} />
            <input style={input} type="time" value={slotForm.to} onChange={(e) => setSlotForm({ ...slotForm, to: e.target.value })} />
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <label style={{ flex: 1 }}>
              Min.
              <input style={input} type="number" min={10} step={5} value={slotForm.duration} onChange={(e) => setSlotForm({ ...slotForm, duration: e.target.value })} />
            </label>
            <label style={{ flex: 1 }}>
              Plätze / places
              <input style={input} type="number" min={1} value={slotForm.capacity} onChange={(e) => setSlotForm({ ...slotForm, capacity: e.target.value })} />
            </label>
          </div>
          <button type="button" style={btn} onClick={createSlots}>
            Anlegen / Create
          </button>
        </div>
      )}
      {msg && <div style={{ fontSize: 12, opacity: 0.8 }}>{msg}</div>}
    </div>
  )
}
