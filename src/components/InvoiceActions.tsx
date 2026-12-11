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
  textAlign: 'center',
  textDecoration: 'none',
  color: 'inherit',
  boxSizing: 'border-box',
}

/** Invoice sidebar: PDF, issue & send, cancel. */
export default function InvoiceActions() {
  const { id } = useDocumentInfo()
  const status = useFormFields(([fields]) => fields.status?.value) as string | undefined
  const kind = useFormFields(([fields]) => fields.kind?.value) as string | undefined
  const [msg, setMsg] = useState<string | null>(null)
  if (!id) return null
  const post = async (path: string, confirmText: string) => {
    if (!window.confirm(confirmText)) return
    setMsg('…')
    const res = await fetch(`/api/invoices/${id}/${path}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    setMsg('✓')
    setTimeout(() => window.location.reload(), 600)
  }
  return (
    <div style={{ marginBottom: 24 }}>
      <a href={`/api/invoices/${id}/pdf`} target="_blank" rel="noreferrer" style={btn}>
        📄 PDF {status === 'draft' ? '(Vorschau / preview)' : ''}
      </a>
      {status !== 'cancelled' && kind !== 'cancellation' && (
        <button
          type="button"
          style={btn}
          onClick={() =>
            post(
              'send',
              status === 'draft'
                ? 'Rechnung jetzt stellen (Nummer wird vergeben, danach nicht mehr änderbar) und per E-Mail senden?\nIssue now (assigns the number, no more changes) and send by e-mail?'
                : 'Rechnung erneut per E-Mail senden?\nSend the invoice again by e-mail?',
            )
          }
        >
          ✉️ {status === 'draft' ? 'Stellen & senden / Issue & send' : 'Erneut senden / Send again'}
        </button>
      )}
      {status !== 'cancelled' && kind !== 'cancellation' && (
        <button type="button" style={btn} onClick={() => post('cancel', 'Rechnung stornieren? Es wird eine Stornorechnung erstellt.\nCancel the invoice? A cancellation invoice is created.')}>
          ↩️ Stornieren / Cancel
        </button>
      )}
      {msg && <div style={{ fontSize: 12 }}>{msg}</div>}
    </div>
  )
}
