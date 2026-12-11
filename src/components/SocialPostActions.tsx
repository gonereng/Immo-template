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

/** Social post sidebar: publish now, render the image again. */
export default function SocialPostActions() {
  const { id } = useDocumentInfo()
  const status = useFormFields(([fields]) => fields.status?.value) as string | undefined
  const [msg, setMsg] = useState<string | null>(null)
  if (!id) return null
  const call = async (path: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setMsg('…')
    const res = await fetch(`/api/social-posts/${id}/${path}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      const errs = (body.results ?? []).filter((r: { ok: boolean }) => !r.ok).map((r: { channel: string; error: string }) => `${r.channel}: ${r.error}`)
      return setMsg(`Fehler / error: ${errs.join('; ') || body?.error || res.status}`)
    }
    setMsg('✓')
    setTimeout(() => window.location.reload(), 600)
  }
  return (
    <div style={{ marginBottom: 24 }}>
      {status !== 'published' && (
        <button type="button" style={btn} onClick={() => call('publish', 'Jetzt auf den gewählten Kanälen veröffentlichen? (Bitte vorher speichern.)\nPublish now on the selected channels? (Save first.)')}>
          📣 Jetzt veröffentlichen / Publish now
        </button>
      )}
      <button type="button" style={btn} onClick={() => call('image')}>
        🖼️ Bild neu erzeugen / Render image again
      </button>
      {msg && <div style={{ fontSize: 12 }}>{msg}</div>}
    </div>
  )
}
