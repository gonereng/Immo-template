import { describe, expect, it } from 'vitest'
import { adjustments, computeValuation, type ValuationInput } from '../../src/services/valuation'

const flat: ValuationInput = { marketingType: 'sale', propertyType: 'apartment', postalCode: '10115', livingArea: 80, yearBuilt: 1990, condition: 'wellKept', features: [] }
const now = new Date('2027-01-01')

describe('valuation model', () => {
  it('uses market prices when there are no comparables', () => {
    const r = computeValuation(flat, [], 5000, now)
    expect(r).toMatchObject({ basis: 'market', value: 400_000, low: 340_000, high: 460_000, pricePerSqm: 5000 })
  })

  it('mixes comparables (median) and market prices', () => {
    const r = computeValuation(flat, [5500, 6000, 6500, 100], 5000, now)
    // median of comparables 5750 → 0.6 * 5750 + 0.4 * 5000 = 5450
    expect(r.basis).toBe('mixed')
    expect(r.pricePerSqm).toBe(5450)
    expect(r.value).toBe(436_000)
    expect(r.low).toBe(392_000)
  })

  it('adjusts for condition, age, size and features (features capped at +8 %)', () => {
    const a = adjustments({ ...flat, condition: 'needsRenovation', yearBuilt: 1960, livingArea: 35, features: ['balcony', 'elevator', 'garden', 'terrace', 'heatPump'] }, now)
    expect(a).toEqual([
      { reason: 'condition:needsRenovation', percent: -15 },
      { reason: 'age:old', percent: -5 },
      { reason: 'size:small', percent: 8 },
      { reason: 'features', percent: 8 },
    ])
  })

  it('rounds rents to 10 € and returns no value without data', () => {
    expect(computeValuation({ ...flat, marketingType: 'rent' }, [], 14.2, now).value).toBe(1140)
    expect(computeValuation(flat, [], null, now).basis).toBe('none')
  })
})
