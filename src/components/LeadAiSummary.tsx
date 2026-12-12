'use client'
import { useDocumentInfo } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

type Summary = { text?: string | null; nextSteps?: string | null; temperature?: 'hot' | 'warm' | 'cold' | null; generatedAt?: string | null; provider?: string | null }

const TEMP: Record<string, { label: string; icon: string }> = {
  hot: { label: 'heiß / hot', icon: '🔥' },
  warm: { label: 'warm', icon: '🌤️' },
  cold: { label: 'kalt / cold', icon: '❄️' },
}

const box: React.CSSProperties = { border: '1px solid var(--theme-elevation-150)', borderRadius: 4, padding: 10, marginBottom: 24, fontSize: 13, lineHeight: 1.45 }

/** Lead sidebar: AI summary of the history with next steps (stored on the lead, refreshed on demand). */
export default function LeadAiSummary() {
  const { id } = useDocumentInfo()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let alive = true
    fetch(`/api/leads/${id}?depth=0&select[aiSummary]=true`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc) => alive && doc?.aiSummary?.text && setSummary(doc.aiSummary))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [id])

  if (!id) return null
  const run = async () => {
    setBusy(true)
    setErr(null)
    const res = await fetch(`/api/leads/${id}/ai-summary`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const body = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setErr(body?.error ?? String(res.status))
    setSummary({ text: body.summary, nextSteps: body.nextSteps.map((s: string) => `• ${s}`).join('\n'), temperature: body.temperature, generatedAt: new Date().toISOString(), provider: body.provider })
  }
  const t = summary?.temperature ? TEMP[summary.temperature] : null
  return (
    <div style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <strong>✨ KI-Zusammenfassung / AI summary</strong>
        {t && (
          <span title="Temperatur / temperature" style={{ fontSize: 12 }}>
            {t.icon} {t.label}
          </span>
        )}
      </div>
      {summary?.text ? (
        <>
          <p style={{ margin: '0 0 6px' }}>{summary.text}</p>
          {summary.nextSteps && <p style={{ margin: '0 0 6px', whiteSpace: 'pre-line' }}>{summary.nextSteps}</p>}
          <div style={{ fontSize: 11, color: 'var(--theme-elevation-500)' }}>
            {summary.generatedAt && new Date(summary.generatedAt).toLocaleString()}
            {summary.provider === 'stub' && ' · Testmodus / test mode'}
          </div>
        </>
      ) : (
        <p style={{ margin: '0 0 6px', color: 'var(--theme-elevation-500)' }}>Noch keine / none yet</p>
      )}
      <button type="button" onClick={run} disabled={busy} style={{ marginTop: 8, padding: '6px 10px', borderRadius: 4, border: '1px solid var(--theme-elevation-250)', background: 'var(--theme-elevation-50)', cursor: busy ? 'wait' : 'pointer', width: '100%' }}>
        {busy ? '…' : summary?.text ? 'Aktualisieren / Refresh' : 'Zusammenfassen / Summarise'}
      </button>
      {err && <div style={{ color: 'var(--theme-error-500)', fontSize: 12, marginTop: 4 }}>Fehler / error: {err}</div>}
    </div>
  )
}
