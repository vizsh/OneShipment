/**
 * The offline parser: plain-English shipment description in, ShipmentIntent out.
 *
 * Rules, not a model. It handles the phrasing a shipper typically uses (quantities in
 * t/tons/tonnes/MT/kg, "by water", "from my X warehouse to Y port", "store at the
 * factory") and the places in the gazetteer. It only records what was said, marks what
 * it inferred as assumed, and lists what is still missing. The Claude route produces
 * the same shape; this is what runs when that route is unavailable.
 */
import { BY_LOCODE, COUNTRIES, EXPORT_GATEWAY, findPlaces, regionOf, toPlace, toPort, type GazPlace } from './gazetteer';
import { INCOTERMS, MISSING_FIELDS, SERVICES, type Answers, type CargoCategory, type MissingField, type Place, type Port, type Service, type ShipmentIntent } from './types';

const UNIT_TO_T: Record<string, number> = { t: 1, ton: 1, tons: 1, tonne: 1, tonnes: 1, mt: 1, kg: 0.001, kgs: 0.001, kilo: 0.001, kilos: 0.001, kilogram: 0.001, kilograms: 0.001 };

export function parseQuantity(text: string): number | null {
  const m = /(\d[\d,]*(?:\.\d+)?)\s*(tonnes?|tons?|mt|t|kgs?|kilos?|kilograms?)\b/i.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  const f = UNIT_TO_T[m[2].toLowerCase()];
  if (!Number.isFinite(n) || f == null) return null;
  return Math.round(n * f * 1000) / 1000;
}

export function parseMode(text: string): ShipmentIntent['mainMode'] {
  const t = text.toLowerCase();
  if (/\bby (water|sea|ship|vessel|ocean)\b|\b(sea|ocean) ?freight\b|\bshipping line\b/.test(t)) return 'sea';
  if (/\bby (air|plane|flight)\b|\bair ?freight\b|\bair cargo\b/.test(t)) return 'air';
  if (/\bby (rail|train)\b/.test(t)) return 'rail';
  if (/\bby (road|truck|lorry)\b/.test(t)) return 'road';
  return null;
}

const CATEGORY_RULES: [RegExp, CargoCategory][] = [
  [/\b(defen[cs]e|military|arms|armament|ammunition|munitions?|weapons?)\b/, 'defence_military'],
  [/\b(explosives?|fireworks|detonators?)\b/, 'explosives'],
  [/\b(pharma\w*|vaccines?|medicines?|drugs)\b/, 'pharma'],
  [/\b(fresh|frozen|chilled|perishables?|fruits?|vegetables|seafood)\b/, 'perishable'],
  [/\b(chemicals?|dangerous goods|hazardous|hazmat|flammable)\b/, 'hazardous'],
];

export function parseCategory(text: string): CargoCategory {
  const t = text.toLowerCase();
  return CATEGORY_RULES.find(([re]) => re.test(t))?.[1] ?? 'general';
}

function singular(phrase: string): string {
  const words = phrase.trim().split(/\s+/);
  const last = words[words.length - 1];
  if (/ments$|ings$|parts$|goods$/.test(last) && !/goods$/.test(last)) words[words.length - 1] = last.replace(/s$/, '');
  return words.join(' ');
}

export function parseCommodity(text: string): string | null {
  const flat = text.replace(/\s+/g, ' ');
  const t = flat.toLowerCase();
  const m =
    /\b(?:export|ship|send|move|import|transport|dispatch)\s+(?:(?:about|around|approx\.?|roughly)\s+)?(?:an?\s+)?(?:\d+\s*x\s*\d+\s*(?:ft|foot|')\s+(?:containers?\s+)?(?:of\s+)?|[\d.,]+\s*-?\s*[a-z]+\s+(?:containers?\s+)?(?:of\s+)?)?(?:my\s+|our\s+|the\s+)?([a-z][a-z -]*?)\s+(?:to|from|by|via|for|into|out)\b/.exec(t);
  if (!m) return null;
  const phrase = m[1].trim();
  if (!phrase || /^(goods|materials|cargo|it|them|stuff)$/.test(phrase)) return null;
  // Keep the writer's capitals ("pharma APIs", "PVC pipes") unless the whole brief is shouted.
  const at = m.index + m[0].indexOf(m[1]);
  const original = flat.slice(at, at + phrase.length);
  const keep = original !== original.toUpperCase() ? original : phrase;
  return singular(keep.replace(/^[A-Z][a-z]/, (w) => w.toLowerCase()));
}

/** "6 containers", "2 x 40ft": a weight to plan with when none is given, as twenty-foot equivalents of 20 t. */
export function parseContainers(text: string): { tonnes: number; note: string } | null {
  const m = /(\d+)\s*(?:x\s*)?(?:(20|40)\s*(?:ft|foot|feet|')\s*)?(?:containers?|boxes|fcls?)\b/i.exec(text) ?? /(\d+)\s*x\s*(20|40)\s*(?:ft|foot|')/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  if (!n) return null;
  const teu = m[2] === '40' ? 2 * n : n;
  return { tonnes: teu * 20, note: `No weight given: planned as ${teu} twenty-foot equivalent${teu === 1 ? '' : 's'} at 20 t each. Tell me the real gross weight.` };
}

export function parseIncoterm(text: string): string | null {
  return /\b(fob|cif|dap|exw|fca|cfr|cpt|cip|dpu|ddp)\b/i.exec(text)?.[1].toUpperCase() ?? null;
}

/**
 * Answers the brief already gives, so the follow-up chips only ask what is really missing.
 * Shared by both parser paths.
 */
export function inferAnswers(text: string): Answers {
  const t = text.toLowerCase();
  const a: Answers = {};
  if (/\bout[- ]of[- ]gauge\b|\bodc\b|\bover[- ]?dimension\w*|\bbreak ?bulk\b|\bro-?ro\b/.test(t)) a.cargoForm = 'out_of_gauge';
  else if (/\bcontaineri[sz]ed\b|\bcontainers?\b|\bfcls?\b|\b(20|40)\s*(ft|foot|')/.test(t)) a.cargoForm = 'container';
  const inc = parseIncoterm(text);
  if (inc && (INCOTERMS as readonly string[]).includes(inc)) a.incoterm = inc as Answers['incoterm'];
  if (/\bno (explosives|ammunition|ammo)\b|\bnon[- ]explosive\b/.test(t)) a.containsExplosives = false;
  const ready = /\bready (?:by|on|from)\s+(\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*)/.exec(t);
  if (ready) a.readyDate = ready[1].replace(/\b\w/g, (c) => c.toUpperCase());
  return a;
}

/** Incoterms where the buyer books the main sea or air leg. */
const BUYER_BOOKS_MAIN = new Set(['EXW', 'FCA', 'FOB']);
/** Incoterms where the seller clears import customs: only DDP. */
const SELLER_CLEARS_IMPORT = new Set(['DDP']);

function followedBy(text: string, from: number, words: RegExp): boolean {
  return words.test(text.slice(from, from + 24));
}
function precededBy(text: string, at: number, words: RegExp): boolean {
  return words.test(text.slice(Math.max(0, at - 14), at));
}

interface Located {
  origin: Place | null;
  destination: Place | null;
  exportPort: Port | null;
  importPort: Port | null;
  notes: string[];
}

function resolvePort(g: GazPlace, notes: string[]): Port {
  if (g.kind === 'port') return toPort(g, false);
  if (g.ports) {
    notes.push(g.ports.note);
    return toPort(BY_LOCODE[g.ports.assumed], true, g.ports.alternatives);
  }
  const via = g.gateway ? BY_LOCODE[g.gateway] : null;
  return via ? toPort(via, true) : toPort(g, true);
}

export function locate(text: string): Located {
  const t = text.toLowerCase();
  const hits = findPlaces(t);
  const notes: string[] = [];
  let origin: Place | null = null;
  let destination: Place | null = null;
  let exportPort: Port | null = null;
  let importPort: Port | null = null;
  const destCountryNamed = (g: GazPlace, end: number) => Object.entries(COUNTRIES).some(([n, c]) => c === g.country && t.slice(end, end + 14).includes(n));

  for (const { place: g, index, alias } of hits) {
    const end = index + alias.length;
    const kind: Place['kind'] = followedBy(t, end, /^\s*(warehouse|godown|depot|store)/) ? 'warehouse' : followedBy(t, end, /^\s*(factory|plant|works)/) ? 'factory' : g.kind;
    const isPort = g.kind === 'port' || followedBy(t, end, /^\s*(sea)?port\b/);
    if (precededBy(t, index, /\bfrom\s+(my\s+|our\s+|the\s+)?$/) && !origin) {
      origin = toPlace(g, kind === 'city' ? g.kind : kind);
      continue;
    }
    if (isPort) {
      const port = resolvePort(g, notes);
      if (g.country === (origin?.country ?? 'IN') && !exportPort) exportPort = port;
      else if (!importPort) importPort = port;
      continue;
    }
    if (precededBy(t, index, /\b(to|into|in|at)\s+$/) && !destination && (g.country !== 'IN' || destCountryNamed(g, end) || !origin)) {
      destination = toPlace(g, kind);
      continue;
    }
    if (!origin && g.country === 'IN') origin = toPlace(g, kind);
    else if (!destination) destination = toPlace(g, kind);
  }

  // "to Hamburg": a port named as the destination is the destination.
  if (!destination && importPort) destination = { name: importPort.name, region: importPort.region, country: importPort.country, kind: 'port', locode: importPort.locode, assumed: false };
  // An Indian origin with no port named: assume the region's usual export port, and say so.
  if (origin && origin.country === 'IN' && origin.kind !== 'port' && !exportPort && destination && destination.country !== 'IN') {
    const gw = EXPORT_GATEWAY[regionOf(origin) ?? ''] ?? { locode: 'INNSA', why: 'Nhava Sheva is India’s largest container port' };
    const port = BY_LOCODE[gw.locode];
    if (port) {
      exportPort = toPort(port, true);
      notes.push(`No export port given: assumed ${port.name} (${port.locode}), because ${gw.why}. Change it if your forwarder prefers another.`);
    }
  }
  if (origin && origin.kind === 'port' && !exportPort && origin.country === 'IN' && BY_LOCODE[origin.locode ?? '']) exportPort = toPort(BY_LOCODE[origin.locode ?? ''], false);

  // A foreign inland destination is reached through its gateway port.
  if (destination && !importPort && destination.kind !== 'port' && destination.country !== (origin?.country ?? 'IN')) {
    const g = hits.find((h) => h.place.name === destination!.name)?.place;
    const via = g?.gateway ? BY_LOCODE[g.gateway] : null;
    if (via) {
      importPort = toPort(via, true);
      notes.push(`${destination.name} is inland: assumed ${via.name} (${via.locode}) as the port of discharge.`);
    }
  }
  return { origin, destination, exportPort, importPort, notes };
}

const ORDER = (xs: Service[]) => SERVICES.filter((s) => xs.includes(s));
const MISSING_ORDER = (xs: MissingField[]) => MISSING_FIELDS.filter((s) => xs.includes(s));

export function localParse(text: string, answers: Answers = {}): ShipmentIntent {
  const t = text.toLowerCase();
  const containers = parseContainers(text);
  const tonnes = parseQuantity(text) ?? containers?.tonnes ?? null;
  const cargoCategory = parseCategory(text);
  const commodity = parseCommodity(text) ?? '';
  const { origin, destination, exportPort, importPort, notes } = locate(text);
  if (parseQuantity(text) == null && containers) notes.push(containers.note);
  let mainMode = parseMode(text);
  const international = !!destination && destination.country !== (origin?.country ?? 'IN');
  if (!mainMode && international && importPort && BY_LOCODE[importPort.locode ?? '']?.kind === 'port') {
    mainMode = 'sea';
    notes.push(`No mode given: assumed sea freight to ${importPort.name}. Say "by air" if it is urgent or light.`);
  }
  const exporting = /\bexport/.test(t) || international;
  const incoterm = parseIncoterm(text);

  const services: Service[] = [];
  if (origin && origin.kind !== 'port' && (exportPort || /\b(transport|truck|haul|trucking|pick ?up|carry)\w*/.test(t))) services.push('first_mile_transport');
  if (exporting) services.push('export_customs');
  const buyerBooksMain = !!incoterm && BUYER_BOOKS_MAIN.has(incoterm) && !/\b(book|arrange|need)\w*\s+(the\s+)?(ship|vessel|sea|ocean|freight)/.test(t);
  if (buyerBooksMain) notes.push(`On ${incoterm}, your buyer books and pays the main ${mainMode === 'air' ? 'air' : 'sea'} freight. I plan your side up to the port, and you still need the vessel's cut-offs from them.`);
  else if (mainMode === 'sea') services.push('ocean_freight');
  else if (mainMode === 'air') services.push('air_freight');
  // Import clearance is the importer's job on every Incoterm except DDP.
  if (international && (!incoterm || SELLER_CLEARS_IMPORT.has(incoterm))) services.push('import_customs');
  else if (international && incoterm) notes.push(`On ${incoterm}, the buyer clears import customs at ${importPort?.name ?? 'destination'}; it is left out of the plan.`);
  let onCarriage: ShipmentIntent['onCarriage'] = null;
  const sellerDelivers = !incoterm || ['DAP', 'DPU', 'DDP'].includes(incoterm);
  if (destination && importPort && destination.kind !== 'port' && sellerDelivers) {
    services.push('on_carriage');
    onCarriage = { options: BY_LOCODE[importPort.locode ?? '']?.onward ?? ['road'], chosen: null };
  }
  let warehousing: ShipmentIntent['warehousing'] = null;
  if (/\b(store|storage|warehous\w*|stock)\b/.test(t.replace(/\bmy \w+ warehouse\b/, ''))) {
    services.push('destination_warehousing');
    const days = /\bfor\s+(\d+)\s*(days?|weeks?|months?)\b/.exec(t);
    const mult = days ? (days[2].startsWith('week') ? 7 : days[2].startsWith('month') ? 30 : 1) : 0;
    warehousing = {
      region: destination ? `${destination.name} region${destination.region ? ` (${destination.region})` : ''}` : 'Destination region',
      nearFactory: /\bfactory|plant\b/.test(t),
      durationDays: days ? Number(days[1]) * mult : null,
    };
  }

  const missing: MissingField[] = [];
  if (!commodity) missing.push('commodity');
  if (tonnes == null) missing.push('quantity');
  if (!origin) missing.push('origin');
  if (!destination) missing.push('destination');
  if (!mainMode && international) missing.push('mainMode');
  if (!/\bhs\s*(code)?\s*\d{4}/.test(t)) missing.push('equipmentType_or_HS');
  if (!/\bcontaineri[sz]\w*|\bcontainers?\b|\bfcls?\b|\b(20|40)\s*(ft|foot|')|\bbreak ?bulk\b|\bout[- ]of[- ]gauge\b|\bodc\b|\bover[- ]?dimension\w*|\bro-?ro\b/.test(t)) missing.push('containerisable');
  if (cargoCategory === 'defence_military' && !/\bammunition|explosive|munition/.test(t)) missing.push('containsExplosives');
  if (!/\b(by|on|before|from)\s+(\d{1,2}(st|nd|rd|th)?\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*|\b\d{4}-\d{2}-\d{2}\b|\bnext (week|month)\b/.test(t)) missing.push('readyDate');
  if (!incoterm) missing.push('incoterm');
  if (exporting && !/\b(buyer|consignee|end[- ]user)\b/.test(t)) missing.push('buyerAndEndUser');
  if (warehousing && warehousing.durationDays == null) missing.push('warehouseDuration');

  const intent: ShipmentIntent = {
    commodity,
    cargoCategory,
    quantity: tonnes == null ? null : { value: tonnes, unit: 't' },
    origin,
    exportPort,
    mainMode,
    destination,
    importPort,
    onCarriage,
    services: ORDER(services),
    warehousing,
    missing: MISSING_ORDER(missing),
    notes,
  };
  return applyAnswers(intent, answers);
}

export const HS_HINT: Record<string, string> = {
  vehicles: 'HS 87 (8710 covers armoured fighting vehicles)',
  electronics: 'HS 85 or 90 (radar, radio, optics)',
  spares: 'HS 93.05 for parts of arms, or the chapter of the part itself',
  ammunition: 'HS 93.06',
};

/** Fold follow-up answers into an intent. Shared by both parser paths, so they agree. */
export function applyAnswers(intent: ShipmentIntent, a: Answers): ShipmentIntent {
  const drop = new Set<MissingField>();
  const notes = [...intent.notes];
  if (a.equipmentType) {
    drop.add('equipmentType_or_HS');
    notes.push(`Suggested ${HS_HINT[a.equipmentType]}: suggested, confirm with your CHA.`);
    if (a.equipmentType === 'ammunition') drop.add('containsExplosives');
  }
  if (a.cargoForm) drop.add('containerisable');
  if (a.containsExplosives != null) drop.add('containsExplosives');
  if (a.readyDate) drop.add('readyDate');
  if (a.incoterm) drop.add('incoterm');
  const warehousing = intent.warehousing && a.warehouseDays != null ? { ...intent.warehousing, durationDays: a.warehouseDays } : intent.warehousing;
  if (a.warehouseDays != null) drop.add('warehouseDuration');
  const onCarriage = intent.onCarriage && a.onCarriage && intent.onCarriage.options.includes(a.onCarriage) ? { ...intent.onCarriage, chosen: a.onCarriage } : intent.onCarriage;
  return { ...intent, warehousing, onCarriage, missing: intent.missing.filter((m) => !drop.has(m)), notes };
}

/** True when the cargo includes explosives, from an answer or the text. */
export function hasExplosives(intent: ShipmentIntent, a: Answers): boolean {
  return a.containsExplosives === true || a.equipmentType === 'ammunition' || intent.cargoCategory === 'explosives' || (intent.cargoCategory === 'defence_military' && !intent.missing.includes('containsExplosives') && /ammunition|munition|explosive/.test(intent.commodity));
}

/** Drop the free-text parts that differ between parser paths; what is left must match. */
export function comparable(i: ShipmentIntent) {
  return { ...i, notes: [], warehousing: i.warehousing && { nearFactory: i.warehousing.nearFactory, durationDays: i.warehousing.durationDays } };
}
