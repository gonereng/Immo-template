import type { ServerProps } from 'payload'
import { createLocalReq } from 'payload'
import React from 'react'
import { dashboardStats } from '../endpoints/staff'

const T = {
  de: {
    title: 'Übersicht',
    mine: 'Meine Zahlen',
    agency: 'Gesamte Agentur',
    active: 'Aktive Objekte',
    reserved: 'Reserviert',
    closed: 'Verkauft/vermietet (30 T.)',
    newLeads: 'Neue Leads',
    openLeads: 'Offene Leads',
    leads30: 'Leads (30 T.)',
    conversion: 'Abschlussquote (30 T.)',
    viewings: 'Anstehende Besichtigungen',
    tasks: 'Offene Aufgaben',
    overdue: 'Überfällig',
    syncErrors: 'Portal-Fehler',
  },
  en: {
    title: 'Overview',
    mine: 'My numbers',
    agency: 'Whole agency',
    active: 'Active listings',
    reserved: 'Reserved',
    closed: 'Sold/rented (30 d)',
    newLeads: 'New leads',
    openLeads: 'Open leads',
    leads30: 'Leads (30 d)',
    conversion: 'Win rate (30 d)',
    viewings: 'Upcoming viewings',
    tasks: 'Open tasks',
    overdue: 'Overdue',
    syncErrors: 'Portal errors',
  },
}

const Tile = ({ label, value, href, warn }: { label: string; value: React.ReactNode; href?: string; warn?: boolean }) => (
  <a
    href={href}
    style={{
      display: 'block',
      padding: '16px 18px',
      borderRadius: 8,
      border: `1px solid ${warn ? 'var(--theme-error-500)' : 'var(--theme-elevation-150)'}`,
      background: 'var(--theme-elevation-50)',
      textDecoration: 'none',
      color: 'inherit',
    }}
  >
    <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 6 }}>{label}</div>
    <div style={{ fontSize: 26, fontWeight: 600 }}>{value}</div>
  </a>
)

export default async function DashboardStats({ payload, user, i18n }: ServerProps) {
  if (!user) return null
  const t = i18n?.language === 'en' ? T.en : T.de
  const req = await createLocalReq({ user: user as any }, payload)
  const s = await dashboardStats(req)
  const a = '/admin/collections'
  return (
    <div style={{ marginBottom: 32 }}>
      <h2 style={{ marginBottom: 4 }}>{t.title}</h2>
      <p style={{ opacity: 0.7, marginTop: 0 }}>{s.scope === 'mine' ? t.mine : t.agency}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12 }}>
        <Tile label={t.active} value={s.listings.active} href={`${a}/listings?where[status][equals]=active`} />
        <Tile label={t.reserved} value={s.listings.reserved} href={`${a}/listings?where[status][equals]=reserved`} />
        <Tile label={t.closed} value={s.listings.closedLast30Days} />
        <Tile label={t.newLeads} value={s.leads.new} href={`${a}/leads?where[status][equals]=new`} warn={s.leads.new > 0} />
        <Tile label={t.openLeads} value={s.leads.open} href={`${a}/leads`} />
        <Tile label={t.leads30} value={s.leads.last30Days} />
        <Tile label={t.conversion} value={s.leads.conversionRateLast30Days != null ? `${s.leads.conversionRateLast30Days} %` : '–'} />
        <Tile label={t.viewings} value={s.viewings.upcoming} href={`${a}/viewings`} />
        <Tile label={t.tasks} value={s.tasks.open} href={`${a}/tasks?where[status][not_equals]=done`} />
        <Tile label={t.overdue} value={s.tasks.overdue} warn={s.tasks.overdue > 0} href={`${a}/tasks`} />
        <Tile label={t.syncErrors} value={s.portals.syncErrors} warn={s.portals.syncErrors > 0} href={`${a}/portal-publications?where[status][equals]=error`} />
      </div>
    </div>
  )
}
