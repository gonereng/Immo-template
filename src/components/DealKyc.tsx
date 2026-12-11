'use client'
import { useDocumentInfo } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

type Party = { role: 'buyer' | 'seller'; name: string | null; status: 'missing' | 'open' | 'complete'; checkId: number | null; missing: string[] }

const btn: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 4,
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-50)',
  cursor: 'pointer',
  color: 'inherit',
  textDecoration: 'none',
  fontSize: 13,
}
const ICON = { complete: '✅', open: '🟡', missing: '⛔' }
const LABEL = { complete: 'vollständig / complete', open: 'unvollständig / incomplete', missing: 'fehlt / missing' }

/** Deal tab "AML": identification status of both parties, with buttons to start a check. */
export default function DealKyc() {
  const { id } = useDocumentInfo()
  const [data, setData] = useState<{ required: boolean; parties: Party[] } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    if (!id) return
    let alive = true
    fetch(`/api/deals/${id}/kyc`, { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => alive && setData(d))
      .catch(() => alive && setMsg('Fehler / error'))
    return () => {
      alive = false
    }
  }, [id])
  if (!id) return null
  const start = async (role: string) => {
    setMsg('…')
    const res = await fetch(`/api/deals/${id}/kyc`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(`Fehler / error: ${body?.error ?? res.status}`)
    window.location.assign(`/admin/collections/kyc-checks/${body.id}`)
  }
  return (
    <div style={{ margin: '8px 0 24px' }}>
      {data && !data.required && <p style={{ fontSize: 13 }}>ℹ️ Für diesen Vorgang nicht erforderlich (Miete unter 10.000 €). / Not required for this deal (rent below €10,000).</p>}
      {data?.parties.map((p) => (
        <div key={p.role} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--theme-elevation-100)' }}>
          <div style={{ flex: 1 }}>
            <b>{p.role === 'buyer' ? 'Käufer / Buyer' : 'Verkäufer / Seller'}</b>: {p.name ?? '—'}
            <div style={{ fontSize: 13 }}>
              {ICON[p.status]} {LABEL[p.status]}
              {p.status === 'open' && p.missing.length > 0 && <span style={{ color: 'var(--theme-elevation-500)' }}> · {p.missing.join(', ')}</span>}
            </div>
          </div>
          {p.checkId ? (
            <a style={btn} href={`/admin/collections/kyc-checks/${p.checkId}`}>
              Öffnen / Open
            </a>
          ) : (
            p.name && (
              <button type="button" style={btn} onClick={() => start(p.role)}>
                Identifizieren / Identify
              </button>
            )
          )}
        </div>
      ))}
      {msg && <div style={{ fontSize: 12 }}>{msg}</div>}
    </div>
  )
}
