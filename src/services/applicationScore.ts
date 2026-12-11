/**
 * Applicant scoring for the shortlist. Pure functions (no database) so they are easy to test and tune.
 * The score is a guide for the agent, never an automatic decision: the final choice is always
 * made by a person (GDPR Art. 22, AGG — no discrimination by origin, religion, age, …).
 */

export type ApplicantData = {
  marketingType: 'rent' | 'sale'
  adults?: number | null
  children?: number | null
  pets?: boolean | null
  smoker?: boolean | null
  employment?: string | null
  probation?: boolean | null
  /** monthly household net income (€) */
  netIncome?: number | null
  moveInDate?: string | null
  rentArrears?: boolean | null
  insolvency?: boolean | null
  /** buyers */
  equity?: number | null
  financingConfirmed?: boolean | null
  cashPurchase?: boolean | null
  /** document types uploaded (documents.type values) */
  documentTypes?: string[]
}

export type ListingFacts = {
  /** total rent (warm) or cold rent for rentals */
  rent?: number | null
  purchasePrice?: number | null
  rooms?: number | null
  petsAllowed?: boolean
  availableFrom?: string | null
}

export type ScorePart = { key: string; points: number; max: number; note?: string }
export type ScoreResult = { score: number; parts: ScorePart[]; rentToIncome: number | null; flags: string[] }

const EMPLOYMENT_POINTS: Record<string, number> = {
  civilServant: 20,
  employed: 18,
  retired: 16,
  selfEmployed: 12,
  apprentice: 8,
  student: 6,
  unemployed: 2,
  other: 5,
}

const daysBetween = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000

/** Parse "ab sofort", "01.03.2027", "2027-03-01", "März 2027" — returns ISO date or null ("now" = today). */
export function parseAvailable(v?: string | null): string | null {
  if (!v) return null
  const s = v.trim().toLowerCase()
  if (/sofort|immediately|now|ab jetzt/.test(s)) return new Date().toISOString().slice(0, 10)
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return null
}

export function scoreApplicant(a: ApplicantData, l: ListingFacts): ScoreResult {
  const parts: ScorePart[] = []
  const flags: string[] = []
  const docs = new Set(a.documentTypes ?? [])
  let rentToIncome: number | null = null

  if (a.marketingType === 'rent') {
    // affordability (40): rule of thumb — rent ≤ 1/3 of net income
    let p = 0
    if (l.rent && a.netIncome && a.netIncome > 0) {
      rentToIncome = Math.round((l.rent / a.netIncome) * 1000) / 1000
      p = rentToIncome <= 0.3 ? 40 : rentToIncome <= 0.35 ? 32 : rentToIncome <= 0.4 ? 22 : rentToIncome <= 0.5 ? 10 : 0
      if (rentToIncome > 0.4) flags.push('highRentToIncome')
    }
    parts.push({ key: 'affordability', points: p, max: 40 })

    // employment (20)
    let e = EMPLOYMENT_POINTS[a.employment ?? ''] ?? 0
    if (a.probation && e > 10) e = 10
    parts.push({ key: 'employment', points: e, max: 20 })

    // documents (15): income proof, credit report, rent clearance
    const d = (docs.has('incomeProof') ? 6 : 0) + (docs.has('creditReport') ? 6 : 0) + (docs.has('rentClearance') ? 3 : 0)
    parts.push({ key: 'documents', points: d, max: 15 })

    // household fits the flat (10)
    const persons = (a.adults ?? 1) + (a.children ?? 0)
    let h = 10
    if (l.rooms && persons > Math.ceil(l.rooms) + 1) {
      h = 3
      flags.push('overcrowded')
    }
    parts.push({ key: 'household', points: h, max: 10 })

    // move-in date matches availability (10)
    const avail = parseAvailable(l.availableFrom)
    let mv = 5
    if (avail && a.moveInDate) mv = daysBetween(avail, a.moveInDate) <= 31 ? 10 : daysBetween(avail, a.moveInDate) <= 62 ? 6 : 2
    parts.push({ key: 'moveIn', points: mv, max: 10 })

    // pets (5)
    let pt = 5
    if (a.pets && l.petsAllowed === false) {
      pt = 0
      flags.push('petsNotAllowed')
    }
    parts.push({ key: 'pets', points: pt, max: 5 })
  } else {
    // financing (50)
    let f = 0
    if (a.cashPurchase) f = 50
    else if (a.financingConfirmed) f = 40
    else if (a.equity && l.purchasePrice) f = 10
    parts.push({ key: 'financing', points: f, max: 50 })

    // equity share (25) — banks usually want ≥ 20 % incl. ancillary costs
    let q = 0
    if (a.cashPurchase) q = 25
    else if (a.equity && l.purchasePrice) {
      const share = a.equity / l.purchasePrice
      q = share >= 0.3 ? 25 : share >= 0.2 ? 20 : share >= 0.1 ? 12 : 5
      if (share < 0.1) flags.push('lowEquity')
    }
    parts.push({ key: 'equity', points: q, max: 25 })

    // documents (20): financing confirmation, ID
    const d = (docs.has('financingProof') ? 14 : 0) + (docs.has('identity') ? 6 : 0)
    parts.push({ key: 'documents', points: d, max: 20 })

    // employment (5)
    parts.push({ key: 'employment', points: a.employment ? Math.round((EMPLOYMENT_POINTS[a.employment] ?? 0) / 4) : 0, max: 5 })
  }

  // hard negatives
  let raw = parts.reduce((s, p) => s + p.points, 0)
  if (a.rentArrears) {
    raw -= 30
    flags.push('rentArrears')
  }
  if (a.insolvency) {
    raw -= 40
    flags.push('insolvency')
  }
  const max = parts.reduce((s, p) => s + p.max, 0)
  const score = Math.max(0, Math.min(100, Math.round((raw / max) * 100)))
  return { score, parts, rentToIncome, flags }
}
