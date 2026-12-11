import { describe, expect, it } from 'vitest'
import { parseAvailable, scoreApplicant } from '../../src/services/applicationScore'

const flat = { rent: 1000, rooms: 3, availableFrom: '2027-03-01' }

describe('applicant score', () => {
  it('rates a solid tenant highly', () => {
    const r = scoreApplicant(
      { marketingType: 'rent', adults: 2, netIncome: 4000, employment: 'employed', moveInDate: '2027-03-01', documentTypes: ['incomeProof', 'creditReport', 'rentClearance'] },
      flat,
    )
    expect(r.rentToIncome).toBe(0.25)
    expect(r.score).toBe(98) // 40 + 18 + 15 + 10 + 10 + 5 = 98
    expect(r.flags).toEqual([])
  })

  it('penalises high rent burden, probation, crowding, pets and arrears', () => {
    const r = scoreApplicant(
      { marketingType: 'rent', adults: 3, children: 3, netIncome: 2200, employment: 'employed', probation: true, pets: true, rentArrears: true },
      { ...flat, petsAllowed: false },
    )
    expect(r.rentToIncome).toBeCloseTo(0.455, 3)
    expect(r.flags).toEqual(expect.arrayContaining(['highRentToIncome', 'overcrowded', 'petsNotAllowed', 'rentArrears']))
    // 10 + 10 + 0 + 3 + 5 + 0 - 30 = -2 → 0
    expect(r.score).toBe(0)
  })

  it('scores buyers by financing and equity', () => {
    const cash = scoreApplicant({ marketingType: 'sale', cashPurchase: true, documentTypes: ['identity'] }, { purchasePrice: 500_000 })
    const financed = scoreApplicant({ marketingType: 'sale', financingConfirmed: true, equity: 110_000, employment: 'employed', documentTypes: ['financingProof', 'identity'] }, { purchasePrice: 500_000 })
    const weak = scoreApplicant({ marketingType: 'sale', equity: 20_000 }, { purchasePrice: 500_000 })
    expect(cash.score).toBe(81) // 50 + 25 + 6 + 0
    expect(financed.score).toBe(85) // 40 + 20 + 20 + 5
    expect(weak.score).toBe(15) // 10 + 5
    expect(weak.flags).toContain('lowEquity')
  })

  it('parses availability dates', () => {
    expect(parseAvailable('01.03.2027')).toBe('2027-03-01')
    expect(parseAvailable('2027-04-15')).toBe('2027-04-15')
    expect(parseAvailable('ab sofort')).toBe(new Date().toISOString().slice(0, 10))
    expect(parseAvailable('nach Vereinbarung')).toBeNull()
  })
})
