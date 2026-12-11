import type { PayloadRequest } from 'payload'
import { relId } from '../lib/http'
import type { Document, Listing, Task } from '../payload-types'

/**
 * Which documents an agent needs per listing type (what buyers, banks and notaries ask for).
 * `required: false` = recommended. Items can be switched off per listing (`checklistSkip`).
 */
export type DocType = NonNullable<Document['type']>
type Item = { type: DocType; required: boolean }

const r = (type: DocType): Item => ({ type, required: true })
const o = (type: DocType): Item => ({ type, required: false })

export function checklistFor(l: Pick<Listing, 'marketingType' | 'propertyType'>): Item[] {
  const sale = l.marketingType !== 'rent'
  const pt = l.propertyType
  if (!sale) {
    if (pt === 'apartment' || pt === 'house') return [r('contract'), r('energyCertificate'), r('floorPlan'), r('operatingCosts'), o('protocol')]
    if (pt === 'parking' || pt === 'land') return [r('contract')]
    return [r('contract'), r('energyCertificate'), r('floorPlan'), o('operatingCosts')]
  }
  switch (pt) {
    case 'apartment':
      return [
        r('contract'),
        r('energyCertificate'),
        r('landRegister'),
        r('declarationOfDivision'),
        r('floorPlan'),
        r('protocol'),
        r('economicPlan'),
        o('livingAreaCalculation'),
        o('leaseAgreement'),
      ]
    case 'house':
      return [
        r('contract'),
        r('energyCertificate'),
        r('landRegister'),
        r('siteMap'),
        r('floorPlan'),
        r('livingAreaCalculation'),
        r('encumbranceRegister'),
        o('buildingPermit'),
        o('buildingInsurance'),
      ]
    case 'land':
      return [r('contract'), r('landRegister'), r('siteMap'), r('encumbranceRegister'), r('developmentPlan')]
    case 'parking':
      return [r('contract'), r('landRegister'), o('declarationOfDivision')]
    case 'investment':
      return [r('contract'), r('energyCertificate'), r('landRegister'), r('siteMap'), r('floorPlan'), r('leaseAgreement'), r('operatingCosts'), o('encumbranceRegister')]
    default:
      return [r('contract'), r('energyCertificate'), r('landRegister'), r('siteMap'), r('floorPlan'), o('leaseAgreement'), o('encumbranceRegister')]
  }
}

export type ChecklistItem = Item & { done: boolean; skipped: boolean; documents: number[] }

/** Checklist of a listing with what is already there (documents linked to the listing). */
export async function listingChecklist(req: PayloadRequest, listing: Listing) {
  const docs = (await req.payload.find({ collection: 'documents', where: { listing: { equals: listing.id } }, depth: 0, limit: 500, overrideAccess: true, req })).docs as Document[]
  const skip = new Set<string>(listing.checklistSkip ?? [])
  // the energy certificate entered on the listing counts only with the document itself
  const items: ChecklistItem[] = checklistFor(listing).map((it) => {
    const matching = docs.filter((d) => d.type === it.type).map((d) => d.id)
    return { ...it, done: matching.length > 0, skipped: skip.has(it.type), documents: matching }
  })
  const missing = items.filter((i) => i.required && !i.done && !i.skipped).map((i) => i.type)
  return { items, missing, complete: missing.length === 0 }
}

const TASK_PREFIX = 'Unterlagen fehlen / missing documents'

/** Weekly: one open reminder task per listing with missing required documents, kept up to date. */
export async function runChecklistReminders(req: PayloadRequest, labelOf: (type: string) => string) {
  const settings = await req.payload.findGlobal({ slug: 'agency-settings', depth: 0, req })
  if (settings?.checklistReminders === false) return { tasks: 0, updated: 0 }
  let tasks = 0
  let updated = 0
  let page = 1
  for (;;) {
    const res = await req.payload.find({
      collection: 'listings',
      where: { status: { in: ['draft', 'active', 'reserved'] } },
      depth: 0,
      limit: 100,
      page,
      overrideAccess: true,
      req,
    })
    for (const l of res.docs as Listing[]) {
      const { missing } = await listingChecklist(req, l)
      const open = (
        await req.payload.find({
          collection: 'tasks',
          where: { and: [{ listing: { equals: l.id } }, { title: { like: TASK_PREFIX } }, { status: { not_equals: 'done' } }] },
          limit: 1,
          depth: 0,
          overrideAccess: true,
          req,
        })
      ).docs[0] as Task | undefined
      const description = missing.map((m) => `• ${labelOf(m)}`).join('\n')
      if (!missing.length) {
        if (open) {
          await req.payload.update({ collection: 'tasks', id: open.id, data: { status: 'done', description: '✓' }, overrideAccess: true, req })
          updated++
        }
        continue
      }
      if (open) {
        if (open.description !== description) {
          await req.payload.update({ collection: 'tasks', id: open.id, data: { description }, overrideAccess: true, req })
          updated++
        }
        continue
      }
      await req.payload.create({
        collection: 'tasks',
        data: {
          title: `${TASK_PREFIX}: ${l.referenceNumber ?? l.id}`,
          description,
          listing: l.id,
          assignedTo: relId(l.agent) as number | undefined,
          priority: l.status === 'draft' ? 'normal' : 'high',
          dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          status: 'open',
        } as never,
        overrideAccess: true,
        req,
      })
      tasks++
    }
    if (!res.hasNextPage) break
    page++
  }
  return { tasks, updated }
}
