'use client'
import { useField } from '@payloadcms/ui'
import React, { useState } from 'react'

/** Shows the private calendar feed URL with copy and "new link" buttons. */
export default function CalendarFeedField({ path }: { path: string }) {
  const { value, setValue } = useField<string>({ path })
  const [copied, setCopied] = useState(false)
  const url = value ? `${window.location.origin}/api/calendar/feed/${value}.ics` : ''
  const box: React.CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 24 }
  const btn: React.CSSProperties = {
    padding: '6px 10px',
    borderRadius: 4,
    border: '1px solid var(--theme-elevation-250)',
    background: 'var(--theme-elevation-50)',
    color: 'inherit',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  }
  return (
    <div>
      <label className="field-label">Kalender-Abo / Calendar subscription</label>
      <div style={box}>
        <input readOnly value={url || 'Wird beim Speichern erzeugt / created on save'} style={{ flex: 1, padding: 6, fontFamily: 'monospace', fontSize: 12 }} onFocus={(e) => e.target.select()} />
        {url && (
          <button
            type="button"
            style={btn}
            onClick={() => {
              navigator.clipboard?.writeText(url)
              setCopied(true)
            }}
          >
            {copied ? '✓' : 'Kopieren / Copy'}
          </button>
        )}
        <button
          type="button"
          style={btn}
          title="Alter Link funktioniert danach nicht mehr / The old link stops working"
          onClick={() => {
            if (window.confirm('Neuen Link erzeugen? Der alte funktioniert dann nicht mehr. / Create a new link? The old one stops working.')) setValue('')
          }}
        >
          Neu / Reset
        </button>
      </div>
      <p style={{ fontSize: 12, opacity: 0.7, marginTop: -16, marginBottom: 24 }}>
        In Google Kalender: „Weitere Kalender → Per URL“. Outlook: „Kalender hinzufügen → Aus dem Internet abonnieren“. Enthält Ihre Besichtigungen und Aufgaben. /
        In Google Calendar: “Other calendars → From URL”. Outlook: “Add calendar → Subscribe from web”. Contains your viewings and tasks.
      </p>
    </div>
  )
}
