'use client'
import { useTranslation } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

/** Sidebar link to the analytics view (/admin/analytics). */
export default function AnalyticsNavLink() {
  const { i18n } = useTranslation()
  const active = usePathname()?.startsWith('/admin/analytics')
  return (
    <Link
      href="/admin/analytics"
      className="nav__link"
      style={{ display: 'block', padding: '4px 0', fontWeight: active ? 600 : undefined, textDecoration: 'none', color: 'inherit' }}
    >
      📊 {i18n.language === 'en' ? 'Analytics' : 'Auswertungen'}
    </Link>
  )
}
