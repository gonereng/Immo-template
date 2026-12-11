import { describe, expect, it } from 'vitest'
import { is24Type, toIs24RealEstate } from '../../src/portals/immoscout24'
import { oauth1Header } from '../../src/portals/oauth1'
import { listingFixture } from '../fixtures'

describe('ImmoScout24 mapping', () => {
  it('maps an apartment for sale', () => {
    const body = toIs24RealEstate(listingFixture())
    const re = body['realestates.apartmentBuy'] as any
    expect(re.externalId).toBe('IM-2026-0042')
    expect(re.apartmentType).toBe('PENTHOUSE')
    expect(re.price).toEqual({ value: 450000, currency: 'EUR', marketingType: 'PURCHASE', priceIntervalType: 'ONE_TIME' })
    expect(re.lift).toBe(true)
    expect(re.buildingEnergyRatingType).toBe('ENERGY_REQUIRED')
    expect(re.energyCertificate.energyCertificateCreationDate).toBe('FROM_01_MAY_2014')
    expect(re.address.postcode).toBe('10115')
  })

  it('maps a house for rent', () => {
    const body = toIs24RealEstate(listingFixture({ propertyType: 'house', subtype: 'house_semi', marketingType: 'rent', prices: { coldRent: 2000, totalRent: 2400 } }))
    const re = body['realestates.houseRent'] as any
    expect(re.buildingType).toBe('SEMIDETACHED_HOUSE')
    expect(re.baseRent).toBe(2000)
    expect(re.courtage).toBeUndefined()
  })

  it('rejects unmapped commercial types', () => {
    expect(() => is24Type({ propertyType: 'office', marketingType: 'rent' })).toThrow(/OpenImmo/)
  })
})

describe('OAuth 1.0a', () => {
  it('matches the reference signature from the OAuth 1.0 specification', () => {
    const header = oauth1Header(
      'GET',
      'http://photos.example.net/photos?file=vacation.jpg&size=original',
      { consumerKey: 'dpf43f3p2l4k3l03', consumerSecret: 'kd94hf93k423kf44', token: 'nnch734d00sl2jdk', tokenSecret: 'pfkkdhi9sl3r4s00' },
      { nonce: 'kllo9940pd9333jh', timestamp: '1191242096' },
    )
    expect(header).toContain('oauth_signature="tR3%2BTy81lMeYAr%2FFid0kMTYa%2FWM%3D"')
  })
})
