import { describe, expect, it } from 'vitest'
import { buildOpenImmoXml } from '../../src/portals/openimmo'
import { listingFixture } from '../fixtures'

const agency = { name: 'Muster Immobilien', email: 'info@example.com', openimmoProviderId: 'P1', technicalEmail: null, phone: null, openimmoAnid: null }

describe('OpenImmo XML', () => {
  it('builds a CHANGE document with core sections in XSD order', () => {
    const xml = buildOpenImmoXml({ listing: listingFixture(), agency, action: 'CHANGE', providerId: 'P1', timestamp: new Date('2026-01-01T10:00:00Z') })
    expect(xml).toContain('<uebertragung art="OFFLINE" umfang="TEIL" modus="CHANGE" version="1.2.7"')
    expect(xml).toContain('<anbieternr>P1</anbieternr>')
    expect(xml).toContain('<wohnung wohnungtyp="PENTHOUSE"/>')
    expect(xml).toContain('<kaufpreis>450000</kaufpreis>')
    expect(xml).toContain('<aussen_courtage mit_mwst="true">3,57 % inkl. MwSt.</aussen_courtage>')
    expect(xml).toContain('<fahrstuhl PERSONEN="true"/>')
    expect(xml).toContain('<epart>BEDARF</epart>')
    expect(xml).toContain('<endenergiebedarf>75</endenergiebedarf>')
    expect(xml).toContain('<aktion aktionart="CHANGE"/>')
    const order = ['<objektkategorie>', '<geo>', '<kontaktperson>', '<preise>', '<flaechen>', '<ausstattung>', '<zustand_angaben>', '<freitexte>', '<verwaltung_objekt>', '<verwaltung_techn>']
    const positions = order.map((tag) => xml.indexOf(tag))
    expect(positions.every((p) => p > 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('maps rentals and escapes XML special characters', () => {
    const xml = buildOpenImmoXml({
      listing: listingFixture({ marketingType: 'rent', title: 'Wohnung <Mitte> & mehr', prices: { coldRent: 1200, additionalCosts: 200, totalRent: 1400, deposit: 3600 } }),
      agency,
      action: 'CHANGE',
      providerId: 'P1',
    })
    expect(xml).toContain('<vermarktungsart KAUF="false" MIETE_PACHT="true"/>')
    expect(xml).toContain('<kaltmiete>1200</kaltmiete>')
    expect(xml).toContain('<kaution>3600</kaution>')
    expect(xml).not.toContain('<kaufpreis>')
    expect(xml).toContain('Wohnung &lt;Mitte&gt; &amp; mehr')
  })

  it('builds a DELETE document', () => {
    const xml = buildOpenImmoXml({ listing: listingFixture(), agency, action: 'DELETE', providerId: 'P1' })
    expect(xml).toContain('<aktion aktionart="DELETE"/>')
    expect(xml).not.toContain('<freitexte>')
  })
})
