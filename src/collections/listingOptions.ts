import { opts } from '../i18n/config'

export const PUBLIC_STATUSES = ['active', 'reserved'] as const
export const RESIDENTIAL_TYPES = ['apartment', 'house']

export const PROPERTY_TYPES = opts([
  ['apartment', 'Wohnung', 'Apartment'],
  ['house', 'Haus', 'House'],
  ['land', 'Grundstück', 'Land / plot'],
  ['office', 'Büro / Praxis', 'Office / practice'],
  ['retail', 'Einzelhandel', 'Retail'],
  ['hospitality', 'Gastronomie / Hotel', 'Hospitality'],
  ['industrial', 'Halle / Produktion', 'Industrial / warehouse'],
  ['investment', 'Anlageobjekt', 'Investment property'],
  ['parking', 'Stellplatz / Garage', 'Parking / garage'],
  ['other', 'Sonstiges', 'Other'],
])

export const SUBTYPES = opts([
  // apartments
  ['apartment_floor', 'Etagenwohnung', 'Floor apartment'],
  ['apartment_ground', 'Erdgeschosswohnung', 'Ground floor apartment'],
  ['apartment_penthouse', 'Penthouse', 'Penthouse'],
  ['apartment_maisonette', 'Maisonette', 'Maisonette'],
  ['apartment_loft', 'Loft', 'Loft'],
  ['apartment_attic', 'Dachgeschoss', 'Attic apartment'],
  ['apartment_souterrain', 'Souterrain', 'Basement apartment'],
  // houses
  ['house_detached', 'Einfamilienhaus', 'Detached house'],
  ['house_semi', 'Doppelhaushälfte', 'Semi-detached house'],
  ['house_terraced', 'Reihenhaus', 'Terraced house'],
  ['house_multi', 'Mehrfamilienhaus', 'Multi-family house'],
  ['house_villa', 'Villa', 'Villa'],
  ['house_bungalow', 'Bungalow', 'Bungalow'],
  ['house_farm', 'Bauernhaus / Resthof', 'Farmhouse'],
])

export const FEATURES = opts([
  ['balcony', 'Balkon', 'Balcony'],
  ['terrace', 'Terrasse', 'Terrace'],
  ['garden', 'Garten', 'Garden'],
  ['elevator', 'Aufzug', 'Elevator'],
  ['cellar', 'Keller', 'Cellar'],
  ['builtInKitchen', 'Einbauküche', 'Fitted kitchen'],
  ['guestToilet', 'Gäste-WC', 'Guest toilet'],
  ['barrierFree', 'Barrierefrei', 'Barrier-free'],
  ['stepFree', 'Stufenloser Zugang', 'Step-free access'],
  ['garage', 'Garage', 'Garage'],
  ['parkingSpace', 'Stellplatz', 'Parking space'],
  ['undergroundParking', 'Tiefgarage', 'Underground parking'],
  ['furnished', 'Möbliert', 'Furnished'],
  ['fireplace', 'Kamin', 'Fireplace'],
  ['floorHeating', 'Fußbodenheizung', 'Underfloor heating'],
  ['airConditioning', 'Klimaanlage', 'Air conditioning'],
  ['solar', 'Photovoltaik / Solar', 'Solar / PV'],
  ['heatPump', 'Wärmepumpe', 'Heat pump'],
  ['monumentProtected', 'Denkmalschutz', 'Listed building'],
  ['petsAllowed', 'Haustiere erlaubt', 'Pets allowed'],
  ['sharedFlatSuitable', 'WG-geeignet', 'Suitable for flat share'],
  ['fibre', 'Glasfaser', 'Fibre internet'],
])


export const ENERGY_SOURCES = opts([
  ['gas', 'Gas', 'Gas'],
  ['oil', 'Öl', 'Oil'],
  ['district', 'Fernwärme', 'District heating'],
  ['electricity', 'Strom', 'Electricity'],
  ['heatPump', 'Wärmepumpe (Strom)', 'Heat pump (electricity)'],
  ['pellets', 'Holzpellets', 'Wood pellets'],
  ['wood', 'Holz', 'Wood'],
  ['solar', 'Solar', 'Solar'],
  ['geothermal', 'Erdwärme', 'Geothermal'],
  ['coal', 'Kohle', 'Coal'],
  ['liquidGas', 'Flüssiggas', 'Liquid gas'],
  ['other', 'Sonstiges', 'Other'],
])

export const CONDITIONS = opts([
  ['firstOccupancy', 'Erstbezug', 'First occupancy'],
  ['new', 'Neuwertig', 'As new'],
  ['renovated', 'Saniert / renoviert', 'Renovated'],
  ['modernised', 'Modernisiert', 'Modernised'],
  ['wellKept', 'Gepflegt', 'Well kept'],
  ['needsRenovation', 'Renovierungsbedürftig', 'Needs renovation'],
  ['byArrangement', 'Nach Vereinbarung', 'By arrangement'],
])
