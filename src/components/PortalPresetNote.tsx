'use client'
import { useFormFields, useTranslation } from '@payloadcms/ui'
import React from 'react'
import { OPENIMMO_PRESET_NOTES } from '../portals/presets'

/** Shows where to get the portal access for the chosen OpenImmo preset. */
export default function PortalPresetNote() {
  const { i18n } = useTranslation()
  const preset = useFormFields(([f]) => f.preset?.value) as string | undefined
  const note = preset ? OPENIMMO_PRESET_NOTES[preset] : undefined
  if (!note) return null
  return <p style={{ fontSize: 13, margin: '-8px 0 20px', color: 'var(--theme-elevation-600)' }}>ℹ️ {i18n.language === 'en' ? note.en : note.de}</p>
}
