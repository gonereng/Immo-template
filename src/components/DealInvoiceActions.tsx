'use client'
import { useDocumentInfo } from '@payloadcms/ui'
import React, { useState } from 'react'

/** Deal, commission tab: create the commission invoices (drafts). */
export default function DealInvoiceActions() {
  const { id } = useDocumentInfo()
  const [msg, setMsg] = useState<string | null>(null)
  if (!id) return null
  const create = async () => {
    setMsg('…')
    const res = await fetch(`/api/deals/${id}/invoices`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    if (!body.created?.length) return setMsg('Keine neuen Rechnungen (Provision 0 oder bereits vorhanden). / Nothing to create (no commission or already invoiced).')
    setMsg(`✓ ${body.created.length} Entwurf/Entwürfe angelegt / draft(s) created`)
    setTimeout(() => window.location.reload(), 800)
  }
  return (
    <div style={{ margin: '8px 0 24px' }}>
      <button
        type="button"
        onClick={create}
        style={{ padding: '8px 12px', borderRadius: 4, border: '1px solid var(--theme-elevation-250)', background: 'var(--theme-elevation-50)', cursor: 'pointer' }}
      >
        🧾 Provisionsrechnungen erstellen / Create commission invoices
      </button>
      <div style={{ fontSize: 12, marginTop: 4, color: 'var(--theme-elevation-600)' }}>Bitte vorher speichern. / Save first.</div>
      {msg && <div style={{ fontSize: 13, marginTop: 4 }}>{msg}</div>}
    </div>
  )
}
