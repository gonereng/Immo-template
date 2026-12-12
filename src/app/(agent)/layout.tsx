import type { Metadata, Viewport } from 'next'
import React from 'react'

export const metadata: Metadata = {
  title: 'Makler-App',
  manifest: '/agent/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Makler', statusBarStyle: 'default' },
  icons: { icon: '/agent/icon-192.png', apple: '/agent/apple-touch-icon.png' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#141414' },
  ],
}

/** Separate root layout for the mobile agent app (/agent), independent of the Payload admin. */
export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  )
}
