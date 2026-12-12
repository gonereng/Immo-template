'use client'
import { useDocumentInfo } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

type Template = { id: number; name: string }

/** "Write e-mail" box on leads and contacts: pick a template, edit, send. Logged under "E-mails". */
export default function ComposeEmail() {
  const { id, collectionSlug } = useDocumentInfo()
  const [open, setOpen] = useState(false)
  const [templates, setTemplates] = useState<Template[]>([])
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [to, setTo] = useState<string | null>(null)
  const [attachExpose, setAttachExpose] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [instructions, setInstructions] = useState('')
  const ref = collectionSlug === 'leads' ? { lead: id } : { contact: id }

  useEffect(() => {
    if (!open || templates.length) return
    fetch('/api/email-templates?limit=200&depth=0&sort=name', { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => setTemplates((d.docs ?? []).map((t: Template) => ({ id: t.id, name: t.name }))))
      .catch(() => undefined)
  }, [open, templates.length])

  if (!id) return null

  const applyTemplate = async (templateId: string) => {
    if (!templateId) return
    setBusy(true)
    const res = await fetch('/api/messages/preview', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template: Number(templateId), ...ref }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setMsg(`Fehler / error: ${d.error ?? res.status}`)
    setSubject(d.subject)
    setBody(d.body)
    setAttachExpose(Boolean(d.attachExpose))
    setTo(d.to)
  }

  const suggest = async () => {
    if ((subject.trim() || body.trim()) && !window.confirm('Aktuellen Text ersetzen? / Replace the current text?')) return
    setBusy(true)
    setMsg('✨ …')
    const res = await fetch(`/api/leads/${id}/ai-reply`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instructions: instructions.trim() || undefined }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setMsg(`Fehler / error: ${d.error ?? res.status}`)
    setSubject(d.subject)
    setBody(d.body)
    setMsg(`✨ KI-Entwurf (${String(d.locale).toUpperCase()}) – bitte prüfen / AI draft – please check${d.provider === 'stub' ? ' · Testmodus / test mode' : ''}`)
  }

  const send = async () => {
    if (!subject.trim() || !body.trim()) return setMsg('Betreff und Text fehlen / subject and text missing')
    setBusy(true)
    const res = await fetch('/api/messages/send', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...ref, subject, body, attachExpose }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setMsg(`Fehler / error: ${d.error ?? res.status}`)
    setMsg(`✓ Gesendet an / sent to ${d.to}`)
    setSubject('')
    setBody('')
    // reload so the "E-mails" and "History" lists show the new entry
    setTimeout(() => window.location.reload(), 800)
  }

  const field: React.CSSProperties = { width: '100%', padding: 8, marginBottom: 8, fontSize: 14, fontFamily: 'inherit', borderRadius: 4, border: '1px solid var(--theme-elevation-150)', background: 'var(--theme-input-bg)', color: 'inherit' }
  const btn: React.CSSProperties = { padding: '8px 16px', borderRadius: 4, border: '1px solid var(--theme-elevation-250)', background: 'var(--theme-elevation-100)', color: 'inherit', cursor: 'pointer' }

  return (
    <div style={{ margin: '24px 0', padding: 16, border: '1px solid var(--theme-elevation-150)', borderRadius: 6 }}>
      <button type="button" style={btn} onClick={() => setOpen(!open)}>
        ✉️ E-Mail schreiben / Write e-mail {open ? '▴' : '▾'}
      </button>
      {open && (
        <div style={{ marginTop: 12 }}>
          <select style={field} defaultValue="" onChange={(e) => applyTemplate(e.target.value)} disabled={busy}>
            <option value="">— Vorlage wählen / choose template —</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {collectionSlug === 'leads' && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <input style={{ ...field, marginBottom: 0, flex: 1 }} placeholder="KI-Hinweis, optional / AI hint, optional (z. B. Besichtigung Do. 17 Uhr anbieten)" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
              <button type="button" style={{ ...btn, whiteSpace: 'nowrap' }} onClick={suggest} disabled={busy}>
                ✨ KI-Vorschlag / AI draft
              </button>
            </div>
          )}
          {to && <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 6 }}>An / to: {to}</div>}
          <input style={field} placeholder="Betreff / subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <textarea style={{ ...field, minHeight: 200 }} placeholder="Text ({{greeting}}, {{listing.url}} …)" value={body} onChange={(e) => setBody(e.target.value)} />
          <label style={{ display: 'block', fontSize: 13, marginBottom: 12 }}>
            <input type="checkbox" checked={attachExpose} onChange={(e) => setAttachExpose(e.target.checked)} /> Exposé anhängen / attach Exposé
          </label>
          <button type="button" style={btn} onClick={send} disabled={busy}>
            {busy ? '…' : 'Senden / Send'}
          </button>
          <span style={{ marginLeft: 12, fontSize: 13 }}>{msg}</span>
        </div>
      )}
    </div>
  )
}
