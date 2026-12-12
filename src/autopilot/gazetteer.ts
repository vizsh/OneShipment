/**
 * A small gazetteer: the places the autopilot can resolve without a network.
 *
 * Region codes are ISO 3166-2 and are what the provider directory's coverage uses.
 * UN/LOCODEs are written without the space (INNSA, not IN NSA).
 */
import type { OnCarriageMode, Place, Port } from './types';

export interface GazPlace {
  key: string;
  name: string;
  aliases: string[];
  region: string;
  regionCode: string;
  country: string;
  kind: Place['kind'];
  locode: string | null;
  /** For an inland city: the seaport it is usually reached through. */
  gateway?: string;
  /** For a city that names more than one port: the one assumed, and the others. */
  ports?: { assumed: string; alternatives: string[]; note: string };
  /** How cargo usually moves on from this port to inland cities. */
  onward?: OnCarriageMode[];
}

export const PLACES: GazPlace[] = [
  { key: 'rajkot', name: 'Rajkot', aliases: ['rajkot'], region: 'Gujarat', regionCode: 'IN-GJ', country: 'IN', kind: 'city', locode: 'INRAJ' },
  { key: 'ahmedabad', name: 'Ahmedabad', aliases: ['ahmedabad'], region: 'Gujarat', regionCode: 'IN-GJ', country: 'IN', kind: 'city', locode: 'INAMD' },
  { key: 'pune', name: 'Pune', aliases: ['pune'], region: 'Maharashtra', regionCode: 'IN-MH', country: 'IN', kind: 'city', locode: 'INPNQ' },
  { key: 'delhi', name: 'New Delhi', aliases: ['new delhi', 'delhi'], region: 'Delhi', regionCode: 'IN-DL', country: 'IN', kind: 'city', locode: 'INDEL', gateway: 'INNSA' },
  {
    key: 'mumbai',
    name: 'Mumbai',
    aliases: ['mumbai', 'bombay'],
    region: 'Maharashtra',
    regionCode: 'IN-MH',
    country: 'IN',
    kind: 'city',
    locode: 'INBOM',
    ports: {
      assumed: 'INNSA',
      alternatives: ['INBOM', 'INMUN', 'INPAV'],
      note: '"Mumbai port" could be Nhava Sheva (JNPT, INNSA) or Mumbai Port (INBOM). Assumed Nhava Sheva, which handles most containers. Mundra or Pipavav are closer to Rajkot.',
    },
  },
  { key: 'nhava sheva', name: 'Nhava Sheva (JNPT)', aliases: ['nhava sheva', 'jnpt', 'jawaharlal nehru port'], region: 'Maharashtra', regionCode: 'IN-MH', country: 'IN', kind: 'port', locode: 'INNSA' },
  { key: 'mundra', name: 'Mundra', aliases: ['mundra'], region: 'Gujarat', regionCode: 'IN-GJ', country: 'IN', kind: 'port', locode: 'INMUN' },
  { key: 'pipavav', name: 'Pipavav', aliases: ['pipavav'], region: 'Gujarat', regionCode: 'IN-GJ', country: 'IN', kind: 'port', locode: 'INPAV' },
  { key: 'chennai', name: 'Chennai', aliases: ['chennai', 'madras'], region: 'Tamil Nadu', regionCode: 'IN-TN', country: 'IN', kind: 'port', locode: 'INMAA' },
  { key: 'paris', name: 'Paris', aliases: ['paris'], region: 'Île-de-France', regionCode: 'FR-IDF', country: 'FR', kind: 'city', locode: 'FRPAR', gateway: 'FRLEH' },
  { key: 'le havre', name: 'Le Havre', aliases: ['le havre', 'havre'], region: 'Normandy', regionCode: 'FR-NOR', country: 'FR', kind: 'port', locode: 'FRLEH', onward: ['inland_waterway_seine', 'road'] },
  { key: 'marseille', name: 'Marseille-Fos', aliases: ['marseille', 'fos'], region: "Provence-Alpes-Côte d'Azur", regionCode: 'FR-PAC', country: 'FR', kind: 'port', locode: 'FRFOS', onward: ['road', 'rail'] },
  { key: 'hamburg', name: 'Hamburg', aliases: ['hamburg'], region: 'Hamburg', regionCode: 'DE-HH', country: 'DE', kind: 'port', locode: 'DEHAM', onward: ['road', 'rail'] },
  { key: 'rotterdam', name: 'Rotterdam', aliases: ['rotterdam'], region: 'South Holland', regionCode: 'NL-ZH', country: 'NL', kind: 'port', locode: 'NLRTM', onward: ['road', 'rail'] },
  { key: 'berlin', name: 'Berlin', aliases: ['berlin'], region: 'Berlin', regionCode: 'DE-BE', country: 'DE', kind: 'city', locode: 'DEBER', gateway: 'DEHAM' },

  // More Indian origins. City UN/LOCODEs are left out where they are not needed: coverage uses the region code.
  { key: 'vadodara', name: 'Vadodara', aliases: ['vadodara', 'baroda'], region: 'Gujarat', regionCode: 'IN-GJ', country: 'IN', kind: 'city', locode: null },
  { key: 'surat', name: 'Surat', aliases: ['surat'], region: 'Gujarat', regionCode: 'IN-GJ', country: 'IN', kind: 'city', locode: null },
  { key: 'morbi', name: 'Morbi', aliases: ['morbi', 'morvi'], region: 'Gujarat', regionCode: 'IN-GJ', country: 'IN', kind: 'city', locode: null },
  { key: 'nashik', name: 'Nashik', aliases: ['nashik', 'nasik'], region: 'Maharashtra', regionCode: 'IN-MH', country: 'IN', kind: 'city', locode: null },
  { key: 'kolhapur', name: 'Kolhapur', aliases: ['kolhapur'], region: 'Maharashtra', regionCode: 'IN-MH', country: 'IN', kind: 'city', locode: null },
  { key: 'aurangabad', name: 'Chhatrapati Sambhajinagar', aliases: ['aurangabad', 'sambhajinagar', 'chhatrapati sambhajinagar'], region: 'Maharashtra', regionCode: 'IN-MH', country: 'IN', kind: 'city', locode: null },
  { key: 'chakan', name: 'Chakan', aliases: ['chakan'], region: 'Maharashtra', regionCode: 'IN-MH', country: 'IN', kind: 'city', locode: null },
  { key: 'lonavala', name: 'Lonavala', aliases: ['lonavala', 'lonavla', 'khandala'], region: 'Maharashtra', regionCode: 'IN-MH', country: 'IN', kind: 'city', locode: null },
  { key: 'panvel', name: 'Panvel', aliases: ['panvel'], region: 'Maharashtra', regionCode: 'IN-MH', country: 'IN', kind: 'city', locode: null },
  { key: 'ludhiana', name: 'Ludhiana', aliases: ['ludhiana'], region: 'Punjab', regionCode: 'IN-PB', country: 'IN', kind: 'city', locode: null },
  { key: 'jaipur', name: 'Jaipur', aliases: ['jaipur'], region: 'Rajasthan', regionCode: 'IN-RJ', country: 'IN', kind: 'city', locode: null },
  { key: 'moradabad', name: 'Moradabad', aliases: ['moradabad'], region: 'Uttar Pradesh', regionCode: 'IN-UP', country: 'IN', kind: 'city', locode: null },
  { key: 'kanpur', name: 'Kanpur', aliases: ['kanpur'], region: 'Uttar Pradesh', regionCode: 'IN-UP', country: 'IN', kind: 'city', locode: null },
  { key: 'tiruppur', name: 'Tiruppur', aliases: ['tiruppur', 'tirupur'], region: 'Tamil Nadu', regionCode: 'IN-TN', country: 'IN', kind: 'city', locode: null },
  { key: 'coimbatore', name: 'Coimbatore', aliases: ['coimbatore'], region: 'Tamil Nadu', regionCode: 'IN-TN', country: 'IN', kind: 'city', locode: null },
  { key: 'bengaluru', name: 'Bengaluru', aliases: ['bengaluru', 'bangalore'], region: 'Karnataka', regionCode: 'IN-KA', country: 'IN', kind: 'city', locode: null },
  { key: 'hyderabad', name: 'Hyderabad', aliases: ['hyderabad'], region: 'Telangana', regionCode: 'IN-TG', country: 'IN', kind: 'city', locode: null },
  { key: 'kolkata', name: 'Kolkata', aliases: ['kolkata', 'calcutta'], region: 'West Bengal', regionCode: 'IN-WB', country: 'IN', kind: 'port', locode: 'INCCU' },
  { key: 'visakhapatnam', name: 'Visakhapatnam', aliases: ['visakhapatnam', 'vizag'], region: 'Andhra Pradesh', regionCode: 'IN-AP', country: 'IN', kind: 'port', locode: 'INVTZ' },
  { key: 'kochi', name: 'Kochi', aliases: ['kochi', 'cochin'], region: 'Kerala', regionCode: 'IN-KL', country: 'IN', kind: 'port', locode: 'INCOK' },

  // More destinations.
  { key: 'antwerp', name: 'Antwerp', aliases: ['antwerp', 'antwerpen'], region: 'Flanders', regionCode: 'BE-VLG', country: 'BE', kind: 'port', locode: 'BEANR', onward: ['road', 'rail'] },
  { key: 'felixstowe', name: 'Felixstowe', aliases: ['felixstowe'], region: 'England', regionCode: 'GB-ENG', country: 'GB', kind: 'port', locode: 'GBFXT', onward: ['road', 'rail'] },
  { key: 'london', name: 'London', aliases: ['london'], region: 'England', regionCode: 'GB-ENG', country: 'GB', kind: 'city', locode: 'GBLON', gateway: 'GBFXT' },
  { key: 'jebel ali', name: 'Jebel Ali', aliases: ['jebel ali'], region: 'Dubai', regionCode: 'AE-DU', country: 'AE', kind: 'port', locode: 'AEJEA', onward: ['road'] },
  { key: 'dubai', name: 'Dubai', aliases: ['dubai'], region: 'Dubai', regionCode: 'AE-DU', country: 'AE', kind: 'city', locode: 'AEDXB', gateway: 'AEJEA' },
  { key: 'singapore', name: 'Singapore', aliases: ['singapore'], region: 'Singapore', regionCode: 'SG', country: 'SG', kind: 'port', locode: 'SGSIN', onward: ['road'] },
  { key: 'new york', name: 'New York', aliases: ['new york', 'newark'], region: 'New York', regionCode: 'US-NY', country: 'US', kind: 'port', locode: 'USNYC', onward: ['road', 'rail'] },
  { key: 'los angeles', name: 'Los Angeles', aliases: ['los angeles', 'long beach'], region: 'California', regionCode: 'US-CA', country: 'US', kind: 'port', locode: 'USLAX', onward: ['road', 'rail'] },
  { key: 'munich', name: 'Munich', aliases: ['munich', 'münchen'], region: 'Bavaria', regionCode: 'DE-BY', country: 'DE', kind: 'city', locode: 'DEMUC', gateway: 'DEHAM' },
  { key: 'frankfurt', name: 'Frankfurt', aliases: ['frankfurt'], region: 'Hesse', regionCode: 'DE-HE', country: 'DE', kind: 'city', locode: 'DEFRA', gateway: 'DEHAM' },
  { key: 'amsterdam', name: 'Amsterdam', aliases: ['amsterdam'], region: 'North Holland', regionCode: 'NL-NH', country: 'NL', kind: 'city', locode: 'NLAMS', gateway: 'NLRTM' },
];

/** The seaport an Indian origin region usually exports through, and why. */
export const EXPORT_GATEWAY: Record<string, { locode: string; why: string }> = {
  'IN-GJ': { locode: 'INMUN', why: 'Mundra is the usual container port for Gujarat' },
  'IN-MH': { locode: 'INNSA', why: 'Nhava Sheva (JNPT) handles most of Maharashtra’s containers' },
  'IN-PB': { locode: 'INMUN', why: 'north Indian cargo usually reaches Mundra by rail from an inland container depot' },
  'IN-RJ': { locode: 'INMUN', why: 'Mundra is the nearest large container port to Rajasthan' },
  'IN-UP': { locode: 'INMUN', why: 'north Indian cargo usually reaches Mundra by rail from an inland container depot' },
  'IN-DL': { locode: 'INMUN', why: 'Delhi cargo usually reaches Mundra by rail from an inland container depot' },
  'IN-TN': { locode: 'INMAA', why: 'Chennai is the main container port for Tamil Nadu' },
  'IN-KA': { locode: 'INMAA', why: 'Bengaluru cargo usually moves through Chennai' },
  'IN-TG': { locode: 'INNSA', why: 'Hyderabad cargo usually moves through Nhava Sheva or Chennai' },
};

/** Country names the parser recognises, to tell "paris france" from a street called Paris. */
export const COUNTRIES: Record<string, string> = {
  india: 'IN',
  france: 'FR',
  germany: 'DE',
  netherlands: 'NL',
  holland: 'NL',
  belgium: 'BE',
  'united kingdom': 'GB',
  uk: 'GB',
  england: 'GB',
  uae: 'AE',
  'united arab emirates': 'AE',
  singapore: 'SG',
  usa: 'US',
  'united states': 'US',
  america: 'US',
};

export const BY_LOCODE: Record<string, GazPlace> = Object.fromEntries(PLACES.filter((p) => p.locode).map((p) => [p.locode as string, p]));
export const BY_KEY: Record<string, GazPlace> = Object.fromEntries(PLACES.map((p) => [p.key, p]));

/** Region code of a resolved place, for provider coverage. */
export function regionOf(p: { locode: string | null; name: string } | null): string | null {
  if (!p) return null;
  if (p.locode && BY_LOCODE[p.locode]) return BY_LOCODE[p.locode].regionCode;
  return PLACES.find((g) => g.name === p.name)?.regionCode ?? null;
}

/** Every place mentioned in the text, in order of first mention. */
export function findPlaces(text: string): { place: GazPlace; index: number; alias: string }[] {
  const t = text.toLowerCase();
  const hits: { place: GazPlace; index: number; alias: string }[] = [];
  for (const place of PLACES) {
    let best = -1;
    let bestAlias = '';
    for (const alias of place.aliases) {
      const m = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).exec(t);
      if (m && (best < 0 || m.index < best)) {
        best = m.index;
        bestAlias = alias;
      }
    }
    if (best >= 0) hits.push({ place, index: best, alias: bestAlias });
  }
  // A port matched inside a longer alias ("le havre" vs "havre") must not count twice.
  return hits.sort((a, b) => a.index - b.index).filter((h, i, all) => !all.some((o, j) => j !== i && o.place.key !== h.place.key && o.index <= h.index && o.index + o.alias.length >= h.index + h.alias.length && o.alias.length > h.alias.length));
}

export function toPlace(g: GazPlace, kind: Place['kind'] = g.kind, assumed = false): Place {
  return { name: g.name, region: g.region, country: g.country, kind, locode: g.locode, assumed };
}

export function toPort(g: GazPlace, assumed: boolean, alternatives: string[] = []): Port {
  return { ...toPlace(g, 'port', assumed), alternatives };
}
