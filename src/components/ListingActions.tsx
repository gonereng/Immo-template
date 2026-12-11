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
      {msg && <div style={{ fontSize: 12, opacity: 0.8 }}>{msg}</div>}
    </div>
  )
}
