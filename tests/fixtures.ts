import type { Listing } from '../src/payload-types'

export const listingFixture = (over: Partial<Listing> = {}): Listing =>
  ({
    id: 42,
    title: 'Schöne 3-Zimmer-Wohnung',
    referenceNumber: 'IM-2026-0042',
    marketingType: 'sale',
    propertyType: 'apartment',
    subtype: 'apartment_penthouse',
    status: 'active',
    description: 'Beschreibung',
    address: { street: 'Hauptstr.', houseNumber: '1', postalCode: '10115', city: 'Berlin', country: 'DE', showFullAddress: true, latitude: 52.5, longitude: 13.4 },
    prices: { purchasePrice: 450000, buyerCommission: '3,57 % inkl. MwSt.', currency: 'EUR' },
    areas: { livingArea: 80, rooms: 3, floor: 4 },
    details: { yearBuilt: 2010, condition: 'wellKept' },
    features: ['balcony', 'elevator', 'builtInKitchen'],
    energy: { certificateType: 'demand', energyValue: 75, energyClass: 'B', primaryEnergySource: 'district', issueDate: '2020-01-01' },
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...over,
  }) as Listing
