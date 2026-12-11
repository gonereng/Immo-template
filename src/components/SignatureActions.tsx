'use client'
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import React, { useState } from 'react'

const btn: React.CSSProperties = {
  padding: '8px 12px',
  marginRight: 8,
  marginBottom: 8,
  borderRadius: 4,
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-50)',
  cursor: 'pointer',
  color: 'inherit',
  textDecoration: 'none',
  display: 'inline-block',
}

/** Signature request: preview / signed PDF, send (again), withdraw. */
export default function SignatureActions() {
  const { id } = useDocumentInfo()
  const status = useFormFields(([fields]) => fields.status?.value) as string | undefined
  const [msg, setMsg] = useState<string | null>(null)
  if (!id) return null
  const call = async (path: string, confirmText: string) => {
    if (!window.confirm(confirmText)) return
    setMsg('…')
    const res = await fetch(`/api/signature-requests/${id}/${path}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    setMsg('✓')
    setTimeout(() => window.location.reload(), 600)
  }
  const open = status === 'sent' || status === 'viewed'
  return (
    <div style={{ margin: '16px 0 24px', padding: 16, border: '1px solid var(--theme-elevation-150)', borderRadius: 4 }}>
      <a style={btn} href={`/api/signature-requests/${id}/pdf`} target="_blank" rel="noreferrer">
        📄 {status === 'signed' ? 'Unterschriebenes PDF / Signed PDF' : 'Vorschau / Preview (PDF)'}
      </a>
      {status === 'draft' && (
        <button type="button" style={{ ...btn, background: 'var(--theme-success-100)' }} onClick={() => call('send', 'Zur Unterschrift senden? Bitte vorher speichern – danach ist der Text nicht mehr änderbar.\nSend for signature? Save first – the text is locked afterwards.')}>
          ✍️ Zur Unterschrift senden / Send for signature
        </button>
      )}
      {open && (
        <button type="button" style={btn} onClick={() => call('send', 'Link erneut senden? / Send the link again?')}>
          🔁 Erneut senden / Send again
        </button>
      )}
      {(open || status === 'draft') && (
        <button type="button" style={btn} onClick={() => call('cancel', 'Anfrage zurückziehen? Der Link wird ungültig.\nWithdraw the request? The link stops working.')}>
          ✖ Zurückziehen / Withdraw
        </button>
      )}
      {msg && <div style={{ fontSize: 13 }}>{msg}</div>}
    </div>
  )
}
