'use client'
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import React, { useState } from 'react'

/** Lead sidebar: send the self-disclosure link for the lead's listing. */
export default function InviteApplication() {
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
  return (
    <div style={{ marginBottom: 24 }}>
      <button
        type="button"
        onClick={invite}
        style={{ width: '100%', padding: '8px 12px', borderRadius: 4, border: '1px solid var(--theme-elevation-250)', background: 'var(--theme-elevation-50)', cursor: 'pointer' }}
      >
        Selbstauskunft anfordern / Request self-disclosure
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
