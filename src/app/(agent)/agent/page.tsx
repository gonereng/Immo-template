import { headers as nextHeaders } from 'next/headers'
import { redirect } from 'next/navigation'
import { createLocalReq, getPayload } from 'payload'
import React from 'react'
import config from '@payload-config'
import { isStaff } from '../../../access/roles'
import type { User } from '../../../payload-types'
import { agentToday } from '../../../services/agentApp'
import AgentApp from './AgentApp'

export const dynamic = 'force-dynamic'

export default async function AgentPage() {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await nextHeaders() })
  if (!user || !isStaff(user)) redirect('/admin/login?redirect=%2Fagent')
  const u = user as User
  // rendered into the HTML: the page shows the day at once, and the cached copy works offline
  const req = await createLocalReq({ user: { ...u, collection: 'users' } }, payload)
  const initial = JSON.parse(JSON.stringify(await agentToday(req)))
  return <AgentApp lang={u.language === 'en' ? 'en' : 'de'} name={u.firstName || u.email} initial={initial} />
}
