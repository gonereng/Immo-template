/**
 * Presets for OpenImmo portals: they fill the lead source and show where the FTP access comes
 * from. Hosts and accounts are always issued by the portal, so they are not guessed here.
 */
export const OPENIMMO_PRESETS: Record<string, { leadSource: string; note: { de: string; en: string } }> = {
  immowelt: { leadSource: 'immowelt', note: { de: 'FTP-Zugang im Immowelt-Kundenbereich bzw. über Ihren Kundenbetreuer.', en: 'FTP access in the Immowelt customer area or from your account manager.' } },
  kleinanzeigen: { leadSource: 'kleinanzeigen', note: { de: 'Schnittstelle für gewerbliche Anbieter beim Kleinanzeigen-Immobilien-Support beantragen.', en: 'Request the interface for commercial sellers from Kleinanzeigen real estate support.' } },
  willhaben: { leadSource: 'willhaben', note: { de: 'willhaben (AT) nimmt OpenImmo an; Zugang über den willhaben-Immobilien-Vertrieb. Für Österreich HWB/fGEE im Energieausweis pflegen.', en: 'willhaben (AT) accepts OpenImmo; access from willhaben real estate sales. For Austria, fill in HWB/fGEE in the energy certificate.' } },
  regional: { leadSource: 'otherPortal', note: { de: 'Regionale Portale und Zeitungsportale: Zugangsdaten vom jeweiligen Portal.', en: 'Regional and newspaper portals: credentials from the portal.' } },
}

export const OPENIMMO_PRESET_NOTES = Object.fromEntries(Object.entries(OPENIMMO_PRESETS).map(([k, v]) => [k, v.note]))
