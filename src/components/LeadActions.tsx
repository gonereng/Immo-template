'use client'
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import React, { useState } from 'react'

const btn: React.CSSProperties = {
  display: 'block',
  width: '100%',
  padding: '8px 12px',
  marginBottom: 8,
  borderRadius: 4,
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-50)',
  cursor: 'pointer',
}

/** Lead sidebar: request the self-disclosure, start a deal. */
export default function LeadActions() {
  const { id } = useDocumentInfo()
  const listing = useFormFields(([fields]) => fields.listing?.value)
  const [msg, setMsg] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  if (!id || !listing) return null
  const invite = async () => {
    if (!window.confirm('Link zur Selbstauskunft per E-Mail senden?\nSend the self-disclosure link by e-mail?')) return
    setMsg('…')
    const res = await fetch(`/api/leads/${id}/invite-application`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    setUrl(body.url)
    setMsg(`✓ ${body.reused ? 'erneut gesendet / sent again' : 'gesendet / sent'}`)
  }
  const deal = async () => {
    setMsg('…')
    const res = await fetch(`/api/leads/${id}/deal`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    window.location.href = `/admin/collections/deals/${body.id}`
  }
  return (
    <div style={{ marginBottom: 24 }}>
      <button type="button" onClick={invite} style={btn}>
        📋 Selbstauskunft anfordern / Request self-disclosure
      </button>
      <button type="button" onClick={deal} style={btn}>
        🤝 Vorgang öffnen / Open deal
      </button>
      {msg && <div style={{ fontSize: 12, marginTop: 4 }}>{msg}</div>}
      {url && (
        <a href={url} target="_blank" rel="noreferrer" style={{ fontSize: 12, wordBreak: 'break-all' }}>
          {url}
        </a>
      )}
    </div>
  )
}
