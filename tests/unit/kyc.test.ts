import { describe, expect, it } from 'vitest'
import { amlRequired, kycMissing, retainUntil } from '../../src/services/kyc'
import { checklistFor } from '../../src/services/documentChecklist'

const person = {
  personType: 'natural' as const,
  firstName: 'Max',
  lastName: 'Muster',
  birthDate: '1980-01-01',
  birthPlace: 'Köln',
  nationality: 'deutsch',
  address: { street: 'Weg 1', postalCode: '50667', city: 'Köln', country: 'DE' },
  idType: 'idCard' as const,
  idNumber: 'L01X00T47',
  idAuthority: 'Stadt Köln',
  idValidUntil: '2030-01-01',
  method: 'inPerson' as const,
  identifiedAt: '2026-12-01',
  sanctionsChecked: true,
  riskLevel: 'normal' as const,
}

describe('GwG identification', () => {
  it('lists what is missing', () => {
    expect(kycMissing(person, new Date('2026-12-11'))).toEqual([])
    expect(kycMissing({ ...person, idNumber: '', sanctionsChecked: false })).toEqual(['idNumber', 'sanctionsChecked'])
    expect(kycMissing({ ...person, idValidUntil: '2025-01-01' }, new Date('2026-12-11'))).toEqual(['idValidUntil:expired'])
  })
  it('needs the source of funds for PEPs and high risk', () => {
    expect(kycMissing({ ...person, riskLevel: 'high' })).toEqual(['sourceOfFunds'])
    expect(kycMissing({ ...person, pep: true })).toEqual(['pepDetails', 'sourceOfFunds'])
    expect(kycMissing({ ...person, pep: true, pepDetails: 'MdB', sourceOfFunds: 'Gehalt' })).toEqual([])
  })
  it('needs company data and beneficial owners for legal entities', () => {
    const missing = kycMissing({ ...person, personType: 'legal', companyName: 'X GmbH' })
    expect(missing).toEqual(['legalForm', 'registerNumber', 'beneficialOwners', 'transparencyRegisterChecked'])
    expect(
      kycMissing({ ...person, personType: 'legal', companyName: 'X GmbH', legalForm: 'GmbH', registerNumber: 'HRB 1', beneficialOwners: [{ name: 'A', birthDate: '1970-01-01' }], transparencyRegisterChecked: true }),
    ).toEqual([])
  })
  it('keeps records until the end of the fifth year and applies to sales and big lettings', () => {
    expect(retainUntil('2026-03-15T10:00:00Z')).toBe('2031-12-31T23:59:59.000Z')
    expect(amlRequired('sale')).toBe(true)
    expect(amlRequired('rent', 1_500)).toBe(false)
    expect(amlRequired('rent', 12_000)).toBe(true)
  })
})

describe('document checklist', () => {
  it('depends on marketing and property type', () => {
    const apt = checklistFor({ marketingType: 'sale', propertyType: 'apartment' }).filter((i) => i.required).map((i) => i.type)
    expect(apt).toContain('declarationOfDivision')
    expect(apt).toContain('protocol')
    const house = checklistFor({ marketingType: 'sale', propertyType: 'house' }).map((i) => i.type)
    expect(house).toContain('siteMap')
    expect(house).not.toContain('declarationOfDivision')
    expect(checklistFor({ marketingType: 'rent', propertyType: 'apartment' }).map((i) => i.type)).toEqual(['contract', 'energyCertificate', 'floorPlan', 'operatingCosts', 'protocol'])
  })
})
