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

/** Lead sidebar: request the self-disclosure, prepare a document for e-signature, start a deal. */
export default function LeadActions() {
  const { id } = useDocumentInfo()
  const listing = useFormFields(([fields]) => fields.listing?.value)
  const [msg, setMsg] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [kind, setKind] = useState('buyerAgreement')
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
  const signature = async () => {
    setMsg('…')
    const res = await fetch(`/api/leads/${id}/signature`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }) })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    window.location.href = `/admin/collections/signature-requests/${body.id}`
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
      <div style={{ display: 'flex', gap: 6 }}>
        <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ ...btn, flex: 1, marginBottom: 8 }}>
          <option value="buyerAgreement">Maklervertrag / Brokerage agreement</option>
          <option value="viewingConfirmation">Nachweisbestätigung / Introduction confirmation</option>
          <option value="reservation">Reservierung / Reservation</option>
          <option value="custom">Eigener Text / Custom</option>
        </select>
      </div>
      <button type="button" onClick={signature} style={btn}>
        ✍️ Zur Unterschrift vorbereiten / Prepare for signature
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
