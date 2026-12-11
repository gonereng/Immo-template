'use client'
import { useDocumentInfo } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

type Applicant = {
  rank: number
  id: number
  status: string
  score: number | null
  rentToIncome: number | null
  flags: string[]
  name: string | null
  email: string | null
  phone: string | null
  persons: number | null
  netIncome: number | null
  employment: string | null
  moveInDate: string | null
  documents: number
}

const STATUS: Record<string, string> = {
  invited: 'Eingeladen / invited',
  submitted: 'Eingereicht / submitted',
  shortlisted: 'Engere Wahl / shortlist',
  accepted: 'Zusage / accepted',
  rejected: 'Absage / rejected',
  withdrawn: 'Zurückgezogen / withdrawn',
}
const FLAG: Record<string, string> = {
  highRentToIncome: 'Miete > 40 % Einkommen',
  overcrowded: 'Haushalt zu groß',
  petsNotAllowed: 'Haustiere',
  rentArrears: 'Mietrückstände',
  insolvency: 'Insolvenz',
  lowEquity: 'Wenig Eigenkapital',
}

/** Listing tab "Applicants": ranked self-disclosures, bulk shortlist / accept / reject with e-mails. */
export default function ApplicantRanking() {
  const { id } = useDocumentInfo()
  const [rows, setRows] = useState<Applicant[]>([])
  const [all, setAll] = useState(false)
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [msg, setMsg] = useState<string | null>(null)

  const [reload, setReload] = useState(0)
  const load = () => setReload((n) => n + 1)
  useEffect(() => {
    if (!id) return
    let cancelled = false
    fetch(`/api/listings/${id}/applicants${all ? '?all=true' : ''}`, { credentials: 'include' })
      .then((res) => res.json())
      .then((body) => {
        if (cancelled) return
        setRows(body.applicants ?? [])
        setSel(new Set())
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [id, all, reload])

  if (!id) return null

  const decide = async (action: 'accept' | 'shortlist' | 'reject', rejectOthers = false) => {
    if (!sel.size) return setMsg('Bitte Bewerber auswählen / select applicants')
    const q =
      action === 'accept'
        ? `${sel.size} Zusage(n) senden${rejectOthers ? ' und allen anderen absagen' : ''}?\nSend ${sel.size} acceptance(s)${rejectOthers ? ' and reject all others' : ''}?`
        : action === 'reject'
          ? `${sel.size} Absage(n) per E-Mail senden?\nSend ${sel.size} rejection(s) by e-mail?`
          : null
    if (q && !window.confirm(q)) return
    setMsg('…')
    const res = await fetch(`/api/listings/${id}/applicants/decide`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [action]: [...sel], rejectOthers }),
    })
    const body = await res.json().catch(() => ({}))
    setMsg(res.ok ? `✓ ${body.accepted.length} Zusage, ${body.shortlisted.length} engere Wahl, ${body.rejected.length} Absage · ${body.emailed} E-Mail(s)` : `Fehler / error: ${body?.error ?? res.status}`)
    load()
  }

  const toggle = (rid: number) => {
    const next = new Set(sel)
    if (next.has(rid)) next.delete(rid)
    else next.add(rid)
    setSel(next)
  }
  const td: React.CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--theme-elevation-100)', fontSize: 13, verticalAlign: 'top' }
  const btn: React.CSSProperties = { padding: '6px 12px', marginRight: 8, borderRadius: 4, border: '1px solid var(--theme-elevation-250)', background: 'var(--theme-elevation-50)', cursor: 'pointer' }
  const money = (n: number | null) => (n === null ? '–' : `${n.toLocaleString('de-DE')} €`)

  return (
    <div style={{ marginBottom: 32 }}>
      <p style={{ fontSize: 13, color: 'var(--theme-elevation-600)' }}>
        Rangliste nach Punktzahl – eine Orientierung, die Entscheidung treffen Sie. / Ranked by score – a guide; you make the decision.
      </p>
      <div style={{ margin: '8px 0' }}>
        <button type="button" style={btn} onClick={() => decide('shortlist')}>
          Engere Wahl / Shortlist
        </button>
        <button type="button" style={btn} onClick={() => decide('accept')}>
          Zusage / Accept
        </button>
        <button type="button" style={btn} onClick={() => decide('accept', true)}>
          Zusage + Rest absagen / Accept + reject others
        </button>
        <button type="button" style={btn} onClick={() => decide('reject')}>
          Absage / Reject
        </button>
        <label style={{ fontSize: 13, marginLeft: 8 }}>
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> alle anzeigen / show all
        </label>
      </div>
      {msg && <div style={{ fontSize: 13, margin: '4px 0 8px' }}>{msg}</div>}
      {rows.length === 0 ? (
        <p style={{ fontSize: 13 }}>Noch keine eingereichten Selbstauskünfte. / No submitted self-disclosures yet.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['', '#', 'Name', 'Score', 'Status', 'Pers.', 'Netto / net', 'Miete/Eink.', 'Einzug', 'Dok.', 'Hinweise / flags'].map((h) => (
                <th key={h} style={{ ...td, textAlign: 'left', fontWeight: 600 }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={td}>
                  <input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} />
                </td>
                <td style={td}>{r.rank}</td>
                <td style={td}>
                  <a href={`/admin/collections/applications/${r.id}`}>{r.name ?? '–'}</a>
                  <div style={{ fontSize: 11, color: 'var(--theme-elevation-500)' }}>{[r.email, r.phone].filter(Boolean).join(' · ')}</div>
                </td>
                <td style={{ ...td, fontWeight: 700 }}>{r.score ?? '–'}</td>
                <td style={td}>{STATUS[r.status] ?? r.status}</td>
                <td style={td}>{r.persons ?? '–'}</td>
                <td style={td}>{money(r.netIncome)}</td>
                <td style={td}>{r.rentToIncome === null ? '–' : `${Math.round(r.rentToIncome * 100)} %`}</td>
                <td style={td}>{r.moveInDate ? r.moveInDate.slice(0, 10) : '–'}</td>
                <td style={td}>{r.documents}</td>
                <td style={{ ...td, color: '#b91c1c' }}>{r.flags.map((f) => FLAG[f] ?? f).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
