'use client'
import { useDocumentInfo, useFormFields, useTranslation } from '@payloadcms/ui'
import React, { useState, useSyncExternalStore } from 'react'

const FILES: Record<string, string> = { openimmoFeed: 'openimmo.xml', kyero: 'kyero.xml' }

/** Portal record (pull feed): the URL to give to the portal, with a copy button. */
export default function PortalFeedUrl() {
  const { id } = useDocumentInfo()
  const { i18n } = useTranslation()
  const en = i18n.language === 'en'
  const type = useFormFields(([f]) => f.type?.value) as string | undefined
  const token = useFormFields(([f]) => f.feedToken?.value) as string | undefined
  const [copied, setCopied] = useState(false)
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => '',
  )
  const file = type ? FILES[type] : undefined
  if (!file) return null
  const url = id && token && origin ? `${origin}/api/public/feeds/${id}/${token}/${file}` : null
  return (
    <div style={{ margin: '0 0 24px' }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{en ? 'Feed URL for the portal' : 'Feed-URL für das Portal'}</div>
      {url ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <code style={{ fontSize: 12, padding: '6px 8px', background: 'var(--theme-elevation-50)', borderRadius: 4, wordBreak: 'break-all' }}>{url}</code>
          <button
            type="button"
            style={{ padding: '6px 10px', borderRadius: 4, border: '1px solid var(--theme-elevation-250)', background: 'var(--theme-elevation-50)', cursor: 'pointer', color: 'inherit' }}
            onClick={async () => {
              await navigator.clipboard.writeText(url)
              setCopied(true)
            }}
          >
            {copied ? '✓' : en ? 'Copy' : 'Kopieren'}
          </button>
        </div>
      ) : (
        <p style={{ fontSize: 13, color: 'var(--theme-elevation-500)' }}>{en ? 'Save the portal to create the URL.' : 'Portal speichern, um die URL zu erzeugen.'}</p>
      )}
      <p style={{ fontSize: 12, color: 'var(--theme-elevation-500)' }}>
        {en
          ? 'Contains every listing with this portal selected while it is active or reserved. Keep the URL secret.'
          : 'Enthält alle aktiven oder reservierten Objekte, bei denen dieses Portal ausgewählt ist. URL geheim halten.'}
      </p>
    </div>
  )
}
