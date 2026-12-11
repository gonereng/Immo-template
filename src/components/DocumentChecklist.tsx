'use client'
import { useDocumentInfo, useLocale } from '@payloadcms/ui'
import Link from 'next/link'
import React, { useEffect, useState } from 'react'

type Item = { type: string; label: string; required: boolean; done: boolean; skipped: boolean; documents: number[] }

/** Listing "Media & documents" tab: document checklist for this listing type. */
export default function DocumentChecklist() {
  const { id } = useDocumentInfo()
  const locale = useLocale()
  const [data, setData] = useState<{ items: Item[]; missing: string[] } | null>(null)
  useEffect(() => {
    if (!id) return
    let alive = true
    fetch(`/api/listings/${id}/checklist?locale=${locale?.code ?? 'de'}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => alive && setData(d))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [id, locale?.code])
  if (!id || !data?.items) return null
  const done = data.items.filter((i) => i.done || i.skipped).length
  return (
    <div style={{ margin: '8px 0 24px', padding: 16, border: '1px solid var(--theme-elevation-150)', borderRadius: 4 }}>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>
        📋 Unterlagen-Checkliste / Document checklist ({done}/{data.items.length})
        {data.missing.length === 0 ? ' ✅' : ''}
      </div>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 14 }}>
        {data.items.map((i) => (
          <li key={i.type} style={{ padding: '3px 0', opacity: i.skipped ? 0.5 : 1 }}>
            {i.done ? '✅' : i.skipped ? '➖' : i.required ? '⛔' : '◻️'} {i.label}
            {!i.required && <small style={{ color: 'var(--theme-elevation-500)' }}> (empfohlen / recommended)</small>}
            {i.skipped && <small> – entfällt / not needed</small>}
            {i.documents.map((d) => (
              <a key={d} href={`/admin/collections/documents/${d}`} style={{ marginLeft: 8, fontSize: 12 }}>
                #{d}
              </a>
            ))}
          </li>
        ))}
      </ul>
      <Link href="/admin/collections/documents/create" style={{ fontSize: 13, display: 'inline-block', marginTop: 8 }}>
        + Dokument hochladen / Upload document
      </Link>
    </div>
  )
}
