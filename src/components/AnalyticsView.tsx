import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import React from 'react'
import { isStaff } from '../access/roles'
import type { User } from '../payload-types'
import AnalyticsClient from './AnalyticsClient'

/** Custom admin view /admin/analytics: KPIs, monthly charts, funnel, sources, agents, channels. */
export default async function AnalyticsView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  if (!req.user) redirect('/admin/login?redirect=%2Fadmin%2Fanalytics')
  if (!isStaff(req.user)) redirect('/admin')
  const user = req.user as User
  let agents: { id: number; name: string }[] = []
  if (user.role !== 'agent') {
    const res = await req.payload.find({ collection: 'users', limit: 200, depth: 0, pagination: false, sort: 'lastName' })
    agents = (res.docs as User[]).map((u) => ({ id: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email }))
  }
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <AnalyticsClient lang={req.i18n.language === 'en' ? 'en' : 'de'} agents={agents} isAgent={user.role === 'agent'} />
      </Gutter>
    </DefaultTemplate>
  )
}
