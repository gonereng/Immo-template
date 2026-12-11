'use client'
import { useDocumentInfo, useLocale } from '@payloadcms/ui'
import React, { useState } from 'react'

/** Sidebar buttons on the listing edit view: Exposé PDF per language + "sync now". */
export default function ListingActions() {
  const { id } = useDocumentInfo()
  const locale = useLocale()
  const [msg, setMsg] = useState<string | null>(null)
  if (!id) return null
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
  return (
    <div style={{ marginBottom: 24 }}>
      <a style={btn} href={`/api/listings/${id}/expose?locale=${locale?.code ?? 'de'}`} target="_blank" rel="noreferrer">
        📄 Exposé (PDF, {String(locale?.code ?? 'de').toUpperCase()})
      </a>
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
      {msg && <div style={{ fontSize: 12, opacity: 0.8 }}>{msg}</div>}
    </div>
  )
}
