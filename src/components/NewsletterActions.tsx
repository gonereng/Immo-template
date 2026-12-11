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
}

/** Newsletter: test e-mail to yourself (or another address) and send to all subscribers. */
export default function NewsletterActions() {
  const { id } = useDocumentInfo()
  const status = useFormFields(([fields]) => fields.status?.value) as string | undefined
  const [to, setTo] = useState('')
  const [locale, setLocale] = useState('de')
  const [msg, setMsg] = useState<string | null>(null)
  if (!id) return <p style={{ fontSize: 13, color: 'var(--theme-elevation-500)' }}>Bitte zuerst speichern. / Save first.</p>
  const call = async (path: string, body: object) => {
    setMsg('…')
    const res = await fetch(`/api/newsletters/${id}/${path}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const r = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${r?.error ?? res.status}`)
    return r
  }
  const test = async () => {
    const r = await call('test', { to: to || undefined, locale })
    if (r) setMsg(`✓ Test an / sent to ${r.to}`)
  }
  const send = async () => {
    if (!window.confirm('Newsletter jetzt an alle passenden Abonnenten senden? Bitte vorher speichern.\nSend the newsletter to all matching subscribers now? Save first.')) return
    const r = await call('send', {})
    if (r) {
      setMsg(`✓ ${r.recipients} Empfänger / recipients`)
      setTimeout(() => window.location.reload(), 800)
    }
  }
  return (
    <div style={{ margin: '16px 0 24px', padding: 16, border: '1px solid var(--theme-elevation-150)', borderRadius: 4 }}>
      <div style={{ marginBottom: 8 }}>
        <input type="email" placeholder="Test an (leer = an mich) / test to (empty = me)" value={to} onChange={(e) => setTo(e.target.value)} style={{ padding: 6, width: 280, marginRight: 8 }} />
        <select value={locale} onChange={(e) => setLocale(e.target.value)} style={{ padding: 6, marginRight: 8 }}>
          <option value="de">DE</option>
          <option value="en">EN</option>
        </select>
        <button type="button" style={btn} onClick={test}>
          ✉️ Test senden / Send test
        </button>
      </div>
      {status === 'draft' && (
        <button type="button" style={{ ...btn, background: 'var(--theme-success-100)' }} onClick={send}>
          📨 An alle senden / Send to all
        </button>
      )}
      {msg && <div style={{ fontSize: 13 }}>{msg}</div>}
    </div>
  )
}
