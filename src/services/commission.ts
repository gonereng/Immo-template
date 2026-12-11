/**
 * Commission and invoice maths. Pure functions (no database).
 *
 * German rules checked here (no legal advice — have your contracts reviewed):
 * - § 656c BGB: sale of an apartment or single-family house to a consumer — if both parties pay
 *   commission, they must pay the same amount (same percentage).
 * - § 656d BGB: if only the seller commissioned the agent, the buyer may be charged at most the
 *   same share the seller pays — so "buyer pays everything" is not allowed.
 * - § 2 (1a) WoVermittG ("Bestellerprinzip"): a tenant pays commission only if the agent searched
 *   exclusively on the tenant's order.
 */

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export type InvoiceItem = { description?: string | null; quantity?: number | null; unitPrice?: number | null; vatRate?: number | null }

export function invoiceTotals(items: InvoiceItem[]) {
  const byRate = new Map<number, number>()
  for (const it of items) {
    const net = round2((it.quantity ?? 1) * (it.unitPrice ?? 0))
    const rate = it.vatRate ?? 19
    byRate.set(rate, round2((byRate.get(rate) ?? 0) + net))
  }
  const rates = [...byRate.entries()].sort((a, b) => b[0] - a[0]).map(([rate, net]) => ({ rate, net, vat: round2((net * rate) / 100) }))
  const net = round2(rates.reduce((s, r) => s + r.net, 0))
  const vat = round2(rates.reduce((s, r) => s + r.vat, 0))
  return { net, vat, gross: round2(net + vat), byRate: rates }
}

/** Net commission from a percentage (sale) or a number of monthly rents (letting). */
export function commissionNet(input: { basis: 'percent' | 'months'; value?: number | null; price?: number | null; monthlyRent?: number | null }) {
  if (!input.value) return 0
  if (input.basis === 'percent') return round2(((input.price ?? 0) * input.value) / 100)
  return round2((input.monthlyRent ?? 0) * input.value)
}

export const withVat = (net: number, vatRate = 19) => round2(net * (1 + vatRate / 100))

export type CommissionCheckInput = {
  marketingType: 'sale' | 'rent'
  propertyType?: string | null
  buyerIsConsumer?: boolean | null
  /** sale: % of the price (net); rent: monthly rents */
  buyerShare?: number | null
  sellerShare?: number | null
}

export type CommissionIssue = { code: 'halfSplit' | 'buyerOnly' | 'tenantPays'; severity: 'error' | 'warning' }

export function checkCommission(c: CommissionCheckInput): CommissionIssue[] {
  const issues: CommissionIssue[] = []
  const buyer = c.buyerShare ?? 0
  const seller = c.sellerShare ?? 0
  if (c.marketingType === 'sale') {
    const residential = c.propertyType === 'apartment' || c.propertyType === 'house'
    if (residential && c.buyerIsConsumer !== false && buyer > 0) {
      if (seller <= 0) issues.push({ code: 'buyerOnly', severity: 'error' })
      else if (Math.abs(buyer - seller) > 0.0001) issues.push({ code: 'halfSplit', severity: 'error' })
    }
  } else if (buyer > 0) {
    issues.push({ code: 'tenantPays', severity: 'warning' })
  }
  return issues
}

export const COMMISSION_MESSAGES: Record<CommissionIssue['code'], { de: string; en: string }> = {
  halfSplit: {
    de: '§ 656c BGB: Bei Wohnung/Einfamilienhaus und Verbraucher als Käufer müssen beide Seiten dieselbe Provision zahlen.',
    en: '§ 656c BGB: for an apartment/house sold to a consumer, both parties must pay the same commission.',
  },
  buyerOnly: {
    de: '§ 656d BGB: Der Käufer darf höchstens so viel zahlen wie der Verkäufer – reine Käuferprovision ist unzulässig.',
    en: '§ 656d BGB: the buyer may pay at most what the seller pays – a buyer-only commission is not allowed.',
  },
  tenantPays: {
    de: 'Bestellerprinzip (§ 2 Abs. 1a WoVermittG): Mieterprovision nur, wenn ausschließlich im Auftrag des Mieters gesucht wurde.',
    en: 'Principal-pays rule (§ 2 (1a) WoVermittG): the tenant pays only if you searched exclusively on their order.',
  },
}

/** Next invoice number: PREFIX-YYYY-0001 (sequence per year). */
export function nextInvoiceNumber(prefix: string, year: number, lastNumber?: string | null) {
  const head = `${prefix}-${year}-`
  const last = lastNumber?.startsWith(head) ? Number(lastNumber.slice(head.length)) || 0 : 0
  return `${head}${String(last + 1).padStart(4, '0')}`
}

/** Payment status from what has been paid so far. */
export function paymentStatus(gross: number, paid: number, dueDate: string | null | undefined, now = new Date()): 'paid' | 'partiallyPaid' | 'overdue' | 'issued' {
  if (gross > 0 && paid >= gross - 0.005) return 'paid'
  if (gross < 0 && paid <= gross + 0.005) return 'paid'
  if (dueDate && new Date(dueDate) < now) return 'overdue'
  return paid !== 0 ? 'partiallyPaid' : 'issued'
}
