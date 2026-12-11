import { describe, expect, it } from 'vitest'
import { checkCommission, commissionNet, invoiceTotals, nextInvoiceNumber, paymentStatus, withVat } from '../../src/services/commission'

describe('commission rules', () => {
  it('requires equal shares for apartments/houses sold to consumers (§ 656c BGB)', () => {
    const base = { marketingType: 'sale' as const, propertyType: 'apartment' }
    expect(checkCommission({ ...base, buyerShare: 3, sellerShare: 3 })).toEqual([])
    expect(checkCommission({ ...base, buyerShare: 3, sellerShare: 2 })).toEqual([{ code: 'halfSplit', severity: 'error' }])
    expect(checkCommission({ ...base, buyerShare: 5.95, sellerShare: 0 })).toEqual([{ code: 'buyerOnly', severity: 'error' }])
    expect(checkCommission({ ...base, buyerShare: 0, sellerShare: 5 })).toEqual([])
    // business buyer or commercial property: free
    expect(checkCommission({ ...base, buyerIsConsumer: false, buyerShare: 6, sellerShare: 0 })).toEqual([])
    expect(checkCommission({ marketingType: 'sale', propertyType: 'office', buyerShare: 6 })).toEqual([])
  })

  it('warns when tenants pay (Bestellerprinzip)', () => {
    expect(checkCommission({ marketingType: 'rent', buyerShare: 2, sellerShare: 0 })).toEqual([{ code: 'tenantPays', severity: 'warning' }])
    expect(checkCommission({ marketingType: 'rent', sellerShare: 2 })).toEqual([])
  })

  it('computes commission and VAT', () => {
    expect(commissionNet({ basis: 'percent', value: 3, price: 450_000 })).toBe(13_500)
    expect(withVat(13_500)).toBe(16_065)
    expect(commissionNet({ basis: 'months', value: 2, monthlyRent: 1234.5 })).toBe(2469)
  })
})

describe('invoices', () => {
  it('sums by VAT rate', () => {
    expect(invoiceTotals([{ quantity: 1, unitPrice: 13_500, vatRate: 19 }, { quantity: 2, unitPrice: 10.05, vatRate: 7 }])).toEqual({
      net: 13_520.1,
      vat: 2566.41,
      gross: 16_086.51,
      byRate: [
        { rate: 19, net: 13_500, vat: 2565 },
        { rate: 7, net: 20.1, vat: 1.41 },
      ],
    })
    expect(invoiceTotals([{ quantity: -1, unitPrice: 100 }]).gross).toBe(-119)
  })

  it('numbers per year and tracks payments', () => {
    expect(nextInvoiceNumber('RE', 2027, null)).toBe('RE-2027-0001')
    expect(nextInvoiceNumber('RE', 2027, 'RE-2027-0041')).toBe('RE-2027-0042')
    expect(nextInvoiceNumber('RE', 2028, 'RE-2027-0041')).toBe('RE-2028-0001')
    const now = new Date('2027-02-01')
    expect(paymentStatus(1190, 0, '2027-03-01', now)).toBe('issued')
    expect(paymentStatus(1190, 500, '2027-03-01', now)).toBe('partiallyPaid')
    expect(paymentStatus(1190, 500, '2027-01-15', now)).toBe('overdue')
    expect(paymentStatus(1190, 1190, '2027-01-15', now)).toBe('paid')
  })
})
