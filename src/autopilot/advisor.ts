/**
 * The autopilot's expertise, written down: what a seasoned export manager would tell you
 * about a shipment before you start (route and days, likely cost, what can go wrong and
 * what to do about it), and how they would handle a problem you describe in plain words.
 *
 * Rules and tables, not a model, so every statement can be traced and tested. Figures are
 * indicative planning ranges, not quotes; regulatory points are guidance to confirm with
 * a licensed customs broker. Pure: no browser, no network.
 */
import { PROVIDER_BY_ID } from '@/data/providers';
import { DISRUPTIONS } from '@/data/shipment';
import type { ViewId } from '@/lib/routes';
import { evaluate } from './compliance/engine';
import { DEMO_EXPORTER } from './compliance/rules';
import { BY_LOCODE, findPlaces, toPlace, toPort, type GazPlace } from './gazetteer';
import { parseContainers } from './localParser';
import { plan as makePlan } from './planner';
import { roadDistance, roadKmBetween } from './distance';
import { buildScript } from './script';
import type { Answers, GateId, Place, ShipmentIntent } from './types';

/* --- Sea legs ------------------------------------------------------------------------ */

const WEST_INDIA = new Set(['INNSA', 'INMUN', 'INPAV', 'INBOM']);
const NORTH_EUROPE = new Set(['DEHAM', 'NLRTM', 'BEANR', 'GBFXT', 'FRLEH']);

/** Port-to-port transit, days, as a planning range. */
export function oceanDays(pol: string | null | undefined, pod: string | null | undefined): [number, number] {
  const west = WEST_INDIA.has(pol ?? '');
  if (NORTH_EUROPE.has(pod ?? '')) return west ? [22, 30] : [26, 35];
  if (pod === 'FRFOS') return west ? [18, 25] : [22, 30];
  if (pod === 'AEJEA') return west ? [3, 6] : [7, 10];
  if (pod === 'SGSIN') return west ? [9, 13] : [5, 8];
  if (pod === 'USNYC') return west ? [28, 38] : [32, 40];
  if (pod === 'USLAX') return west ? [30, 40] : [25, 35];
  return [20, 35];
}

const viaSuez = (pod: string | null | undefined) => NORTH_EUROPE.has(pod ?? '') || pod === 'FRFOS' || pod === 'USNYC';

/* --- The expert read of a brief -------------------------------------------------------- */

export interface Leg {
  leg: string;
  detail: string;
  days: [number, number];
}
export interface Risk {
  title: string;
  detail: string;
  action: string;
}
export interface CostLine {
  label: string;
  low: number;
  high: number;
}
export interface ExpertRead {
  headline: string;
  legs: Leg[];
  days: [number, number];
  /** USD, indicative demo bands, one award per stage. */
  cost: { low: number; high: number; lines: CostLine[] } | null;
  checks: { label: string; state: 'ok' | 'todo' | 'block'; who: string }[];
  risks: Risk[];
  tips: string[];
}

const GATE_LABEL: Record<GateId, string> = {
  first_mile: 'Road to the port',
  export_customs: 'Export customs broker',
  ocean: 'Ocean freight',
  import_customs: 'Import customs broker',
  on_carriage: 'On-carriage',
  warehousing: 'Storage',
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const span = (d: [number, number]) => (d[0] === d[1] ? `${d[0]} day${d[0] === 1 ? '' : 's'}` : `${d[0]}–${d[1]} days`);
export const daysText = span;
export { roadDistance, roadKmBetween };

export function advise(intent: ShipmentIntent, answers: Answers = {}): ExpertRead {
  const p = makePlan(intent, answers);
  const report = evaluate(intent, answers, { profile: DEMO_EXPORTER, drafted: new Set(['invoice', 'packing']) });
  const script = buildScript(intent, answers);
  const has = (s: ShipmentIntent['services'][number]) => intent.services.includes(s);
  const pol = intent.exportPort;
  const pod = intent.importPort;
  const units = p.units;
  const boxes = units.kind === 'container20' ? units.count : 0;
  const cold = intent.cargoCategory === 'pharma' || intent.cargoCategory === 'perishable';

  /* Legs and days */
  const legs: Leg[] = [];
  if (has('first_mile_transport')) {
    const km = roadDistance(intent.origin, pol);
    const d = km ? Math.max(1, Math.ceil(km / 400)) : 2;
    legs.push({ leg: `${intent.origin?.name ?? 'Origin'} → ${pol?.name ?? 'port'}`, detail: `Road${km ? `, about ${km} km` : ''}${boxes ? `, ${boxes} truck${boxes === 1 ? '' : 's'}` : ', specialised trailers'}`, days: [d, d + 1] });
  }
  if (has('export_customs')) legs.push({ leg: 'Export customs', detail: `Shipping bill, assessment and Let Export Order at ${pol?.name ?? 'the port'}`, days: p.controlled ? [2, 4] : [1, 2] });
  if (has('ocean_freight')) {
    const od = oceanDays(pol?.locode, pod?.locode);
    legs.push({ leg: 'Wait for the sailing', detail: 'Gate in before the cut-off; most services sail weekly', days: [2, 7] });
    legs.push({ leg: `${pol?.name ?? 'Port'} → ${pod?.name ?? 'destination port'}`, detail: units.kind === 'container20' ? `Sea, ${boxes} × 20ft` : 'Sea, break-bulk or RoRo', days: od });
  }
  if (has('air_freight')) legs.push({ leg: 'Air freight', detail: 'Airport to airport', days: [2, 5] });
  if (has('import_customs')) legs.push({ leg: 'Import customs', detail: `Declaration and duties at ${pod?.name ?? 'destination'}`, days: [1, 3] });
  if (has('on_carriage') && p.onCarriage) legs.push({ leg: `${pod?.name ?? 'Port'} → ${intent.destination?.name ?? 'destination'}`, detail: p.onCarriage === 'inland_waterway_seine' ? 'Barge on the Seine' : p.onCarriage === 'rail' ? 'Rail' : 'Road', days: p.onCarriage === 'inland_waterway_seine' ? [2, 3] : [1, 2] });
  const days: [number, number] = [sum(legs.map((l) => l.days[0])), sum(legs.map((l) => l.days[1]))];

  /* Cost: one award per stage, from the partners the plan would ask */
  const lines: CostLine[] = [];
  for (const [gate, req] of Object.entries(script.requests) as [GateId, NonNullable<(typeof script.requests)[GateId]>][]) {
    const ps = req.recipients.map((r) => ({ r, p: PROVIDER_BY_ID[r.id] })).filter((x) => x.p);
    if (!ps.length) continue;
    if (gate === 'first_mile' || (gate === 'on_carriage' && ps.every((x) => x.p.category === 'transporter'))) {
      // Several transporters each carry part of the load.
      lines.push({ label: GATE_LABEL[gate], low: sum(ps.map((x) => x.p.price.low * (x.r.units ?? 1))), high: sum(ps.map((x) => x.p.price.high * (x.r.units ?? 1))) });
    } else if (gate === 'warehousing') {
      const months = Math.max(1, Math.ceil((intent.warehousing?.durationDays ?? answers.warehouseDays ?? 30) / 30));
      lines.push({ label: `${GATE_LABEL[gate]} (${months} month${months === 1 ? '' : 's'})`, low: Math.min(...ps.map((x) => x.p.price.low)) * p.tonnes * months, high: Math.max(...ps.map((x) => x.p.price.high)) * p.tonnes * months });
    } else {
      const n = gate === 'ocean' && boxes ? boxes : 1;
      lines.push({ label: GATE_LABEL[gate], low: Math.min(...ps.map((x) => x.p.price.low)) * n, high: Math.max(...ps.map((x) => x.p.price.high)) * n });
    }
  }
  const cost = lines.length ? { low: sum(lines.map((l) => l.low)), high: sum(lines.map((l) => l.high)), lines } : null;

  /* Compliance, as a checklist */
  const checks = report.items.map((i) => ({
    label: i.rule.title,
    state: i.blocksDispatch ? ('block' as const) : i.status === 'pending' || i.status === 'with_partner' ? ('todo' as const) : ('ok' as const),
    who: i.rule.whoProvides === 'cha' ? 'Customs broker' : i.rule.whoProvides.charAt(0).toUpperCase() + i.rule.whoProvides.slice(1),
  }));

  /* Risks, most consequential first */
  const risks: Risk[] = [];
  if (p.controlled)
    risks.push({
      title: 'Licences decide the date, not the ship',
      detail: `${report.blocking.length} item${report.blocking.length === 1 ? '' : 's'} must be in hand before booking: ${report.blocking.map((b) => b.rule.title).join('; ')}. Authorisations can take weeks.`,
      action: 'Apply now, and quote the carriers "subject to licence" so space can be held without a commitment.',
    });
  if (intent.cargoCategory === 'explosives' || answers.containsExplosives)
    risks.push({ title: 'Few carriers take Class 1', detail: 'Explosives need a Class 1 approved line, a dangerous-goods declaration, a PESO licence for the road leg and port permission for direct loading.', action: 'Ask Class 1 carriers first and confirm the port’s permitted handling window.' });
  if (cold)
    risks.push({
      title: 'One warm hour can write off the cargo',
      detail: 'Temperature-sensitive cargo needs a stated range on every request, reefer or insulated containers, a data logger in each box and storage that holds the range.',
      action: 'Name the range (for example 2–8 °C or 15–25 °C) in the booking, and buy insurance that covers temperature excursions by name.',
    });
  if (report.items.some((i) => i.rule.id === 'api-wc'))
    risks.push({ title: 'EU release of APIs', detail: 'Active substances entering the EU need a written confirmation from the exporting country’s regulator (CDSCO in India), unless the country is on the EU’s list.', action: 'Ask CDSCO for the written confirmation now; the EU importer needs it to release the goods.' });
  if (units.kind === 'breakbulk')
    risks.push({ title: 'Out-of-gauge cargo moves slowly and on few sailings', detail: 'It needs a route survey, state ODC permits, hydraulic trailers and break-bulk or RoRo space, which sails less often than containers.', action: 'Book the route survey first; it decides the trailer, the permits and the road timing.' });
  if (boxes >= 20)
    risks.push({ title: `${boxes} containers rarely fit one vessel’s allocation`, detail: 'Large volumes are often split across two or three sailings, which changes cut-offs, documents and the letter of credit.', action: 'Ask carriers for a split plan, and check the LC allows partial shipments.' });
  if (has('ocean_freight') && viaSuez(pod?.locode))
    risks.push({ title: 'Suez or the Cape', detail: 'Transit depends on whether the service goes through the Suez Canal or around the Cape of Good Hope, which adds roughly 10 to 14 days.', action: 'Ask each carrier for its routing and compare transit times, not just price.' });
  if (intent.origin && pol && roadDistance(intent.origin, pol) && (roadDistance(intent.origin, pol) ?? 0) > 600)
    risks.push({ title: 'A long road leg to the port', detail: `${intent.origin.name} to ${pol.name} is about ${roadDistance(intent.origin, pol)} km, so a breakdown or a closed ghat can cost the cut-off.`, action: 'Dispatch a day early, or use a nearer port if a forwarder can offer the same sailing.' });
  if (!answers.incoterm && intent.missing.includes('incoterm'))
    risks.push({ title: 'No Incoterm yet', detail: 'The Incoterm decides who books and pays each leg, who insures and where the risk passes.', action: 'Agree it with the buyer before booking anything; FOB or FCA keeps a first export simple, CIF or DAP gives you control of the freight.' });

  /* Tips */
  const tips: string[] = [];
  if (has('first_mile_transport')) tips.push('An e-way bill is needed for each truck carrying goods worth over ₹50,000; validity is one day per 200 km, so plan the departure, not just the distance.');
  if (has('ocean_freight')) tips.push('The verified gross mass (VGM) of each container must reach the carrier before its cut-off, or the box will not be loaded.');
  if (answers.incoterm === 'CIF') tips.push('On CIF you insure the cargo: at least 110% of the invoice value is the usual minimum cover.');
  if (has('export_customs')) tips.push('Ship under LUT to avoid paying IGST upfront, and check your RoDTEP rate for the HS code before you price.');
  if (p.controlled) tips.push('Share the end use and end user only with the broker and the authorities, never on a freight quote request. The plan already withholds it.');
  if (intent.notes.some((n) => /assumed/i.test(n))) tips.push('Assumptions are underlined in the brief. Check the export port: the nearest port is not always the one with the best sailing.');

  const from = intent.origin?.name ?? 'origin';
  const to = intent.destination?.name ?? pod?.name ?? 'destination';
  const headline = `${p.tonnes ? `${p.tonnes.toLocaleString('en-IN')} t of ` : ''}${intent.commodity || 'cargo'}, ${from} → ${to}: about ${span(days)} door to ${has('ocean_freight') ? (has('on_carriage') ? 'door' : 'port') : 'destination'}${p.controlled ? ', once licences clear' : ''}.`;
  return { headline, legs, days, cost, checks, risks, tips };
}

/* --- Problems --------------------------------------------------------------------------- */

export type ProblemKind = 'lane_disruption' | 'truck_cutoff' | 'missed_sailing' | 'customs_hold' | 'demurrage' | 'eway_expired' | 'doc_mismatch' | 'lc_discrepancy' | 'payment_delay';

export interface Option {
  title: string;
  detail: string;
  /** What it costs or risks, in a few words. */
  tradeoff: string;
  recommended?: boolean;
}

export interface Diagnosis {
  kind: ProblemKind;
  title: string;
  /** The situation as understood, in one or two sentences. */
  situation: string;
  stakes: string;
  urgency: 'Act now' | 'Today' | 'This week';
  options: Option[];
  plan: string[];
  /** The autopilot can carry the plan out in the screens (with your approvals). */
  runnable: boolean;
  /** Where to act when it cannot. */
  openView?: { view: ViewId; label: string };
  /** Open the live Co-Pilot on the tracked shipment with this disruption. */
  copilot?: 'red_sea';
  /** The shipment the incident is about, for a run. */
  intent: ShipmentIntent;
  facts: { place: Place | null; port: GazPlace; containers: number; deadline: string | null; commodity: string };
}

const PROBLEMS: [ProblemKind, RegExp][] = [
  ['lane_disruption', /\b(red sea|suez|bab[- ]el[- ]mandeb|houthi\w*|canal (is )?(closed|blocked)|war[- ]risk|shipping lane (is )?(closed|blocked)|route (is )?(closed|blocked))\b/],
  ['truck_cutoff', /\b(broke ?down|break ?down|breakdown|accident|puncture|tyre burst|overturn\w*|engine (failure|trouble)|stranded|stuck on the (road|highway|expressway)|truck (is )?(stuck|stopped|late|delayed))\b/],
  ['missed_sailing', /\b(rolled|roll ?over|missed (the )?(vessel|ship|sailing|cut-?off|boat)|shut ?out|overbook\w*|vessel (left|sailed) without)\b/],
  ['customs_hold', /\b(customs\b.{0,30}\b(query|queries|hold|held|stopped|examination|exam)\b|held (by|at) customs|let export order|leo (is )?(pending|not)|shipping bill (query|stuck|held)|out of charge pending)\b/],
  ['eway_expired', /\b(e-?way ?bill|ewb)\b.{0,40}\b(expir\w*|validity|invalid|lapsed)\b|\b(expir\w*|lapsed)\b.{0,30}\b(e-?way ?bill|ewb)\b/],
  ['demurrage', /\b(demurrage|detention|free days|storage charges|port charges (are )?piling)\b/],
  ['doc_mismatch', /\b(weight|quantity|hs code|invoice|packing list|consignee)\b.{0,40}\b(mismatch|does not match|doesn'?t match|differ\w*|wrong)\b|\bmismatch\b/],
  ['lc_discrepancy', /\b(lc|l\/c|letter of credit)\b.{0,50}\b(discrepanc\w*|reject\w*|refus\w*|not honou?red)\b|\bbank (rejected|refused) (the )?(documents|docs)\b/],
  ['payment_delay', /\b(not (been )?paid|hasn'?t paid|haven'?t (been )?paid|payment (is )?(delayed|pending|overdue|stuck)|buyer (is )?not paying|no payment)\b/],
];

/** A brief that describes a problem rather than a new shipment. Null when it does not. */
export function classifyProblem(text: string): ProblemKind | null {
  const t = text.toLowerCase();
  return PROBLEMS.find(([, re]) => re.test(t))?.[0] ?? null;
}

function deadlineOf(t: string): string | null {
  const m = /\b(cut-?off|deadline|gate closes?|closes?)\b[^.]{0,40}?\b((?:today|tonight|tomorrow)?\s*(?:at|by)?\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2}|tonight|today|tomorrow)/i.exec(t) ?? /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i.exec(t);
  const raw = (m?.[2] ?? m?.[1])?.trim();
  if (!raw) return null;
  const when = /tomorrow/i.test(t) ? 'tomorrow' : /tonight|today/i.test(t) ? 'today' : '';
  const time = raw.replace(/\b(today|tonight|tomorrow|at|by)\b/gi, '').trim();
  return [when, time].filter(Boolean).join(' at ') || raw;
}

/**
 * Understand a problem described in plain words: what happened, where, how urgent, the
 * options with their trade-offs, the recommended plan, and whether the autopilot can run it.
 */
export function diagnose(text: string): Diagnosis | null {
  const kind = classifyProblem(text);
  if (!kind) return null;
  const t = text.toLowerCase();
  const hits = findPlaces(t);
  const portHit = hits.find((h) => h.place.kind === 'port' && h.place.country === 'IN')?.place;
  const port = portHit ?? BY_LOCODE.INNSA;
  const placeHit = hits.find((h) => h.place.country === 'IN' && h.place.kind !== 'port')?.place;
  const place = placeHit ? toPlace(placeHit) : null;
  const n = parseContainers(text)?.tonnes ? Math.max(1, Math.round((parseContainers(text)?.tonnes ?? 20) / 20)) : 1;
  const commodity = /\b(?:of|carrying)\s+(?:\d+\s+containers?\s+of\s+)?([a-z][a-z ]{2,30}?)\s+(?:broke|is|was|got|to|from|for|near|on|at|has)\b/.exec(t)?.[1]?.trim() ?? 'export cargo';
  const deadline = deadlineOf(text);
  const pod = BY_LOCODE.NLRTM;
  const origin = place ?? toPlace(BY_LOCODE.INPNQ);
  const intent: ShipmentIntent = {
    commodity,
    cargoCategory: 'general',
    quantity: { value: n * 20, unit: 't' },
    origin,
    exportPort: toPort(port, !portHit),
    mainMode: 'sea',
    destination: toPlace(pod),
    importPort: toPort(pod, true),
    onCarriage: null,
    services: kind === 'truck_cutoff' ? ['first_mile_transport', 'ocean_freight'] : ['ocean_freight'],
    warehousing: null,
    missing: [],
    notes: [],
  };
  const facts = { place, port, containers: n, deadline, commodity };
  const boxes = `${n} container${n === 1 ? '' : 's'}`;
  const km = roadDistance(place, port);
  const at = place ? ` near ${place.name}` : '';
  const by = deadline ? ` The cut-off is ${deadline}.` : '';

  switch (kind) {
    case 'lane_disruption': {
      const rs = DISRUPTIONS.red_sea;
      const [cape, air] = rs.options;
      return {
        kind,
        title: 'Red Sea route disrupted',
        situation: `The sea leg to Europe runs through Bab-el-Mandeb and Suez. With the route ${/closed|blocked/.test(t) ? 'closed' : 'under an advisory'}, the carrier will divert or the box waits.`,
        stakes: `Holding course risks the box sitting off the canal at about $${rs.ratePerDay.toLocaleString('en-US')} a day in demurrage and war-risk premium. Payouts tied to on-board and the e-BL do not move while the box stays on its vessel; the LC’s latest shipment and expiry dates may need extending if arrival slips.`,
        urgency: 'Today',
        options: [
          { title: 'Hold course via Suez', detail: 'Wait for the advisory to lift and keep the plan.', tradeoff: `0 days if it clears; $${rs.ratePerDay.toLocaleString('en-US')}/day at risk while it does not` },
          { title: cape.title, detail: cape.summary, tradeoff: `About +11 days · $${cape.costUsd.toLocaleString('en-US')} · ${Math.round(cape.confidence * 100)}% confidence`, recommended: true },
          { title: air.title, detail: air.summary, tradeoff: `About −13 days against the Cape · $${air.costUsd.toLocaleString('en-US')} · ${Math.round(air.confidence * 100)}% confidence` },
        ],
        plan: ['Open the Co-Pilot on the tracked shipment: it re-prices each option against the live schedule.', 'Choose one; the new ETA goes to every seat and the decision is logged on the record.', 'If arrival slips past the LC dates, ask the buyer to extend them now.'],
        runnable: false,
        copilot: 'red_sea',
        intent,
        facts,
      };
    }
    case 'truck_cutoff':
      return {
        kind,
        title: 'Truck down before the port cut-off',
        situation: `A truck carrying ${boxes} of ${commodity} has stopped${at}, on the way to ${port.name}${km ? `, about ${km} km out` : ''}.${by}`,
        stakes: 'Miss the cut-off and the containers roll to the next sailing: usually a week later, with extra storage, a late shipment against the buyer’s date and possibly the letter of credit.',
        urgency: 'Act now',
        options: [
          { title: 'Send a recovery truck and swap the container', detail: 'A nearby fleet sends a tractor to take the trailer, or a crane-equipped truck to lift the box across, then runs straight to the gate.', tradeoff: 'Fastest; one extra truck fare', recommended: true },
          { title: 'Ask the line for a late gate-in', detail: 'Carriers often allow a few extra hours if asked early, with the reason and a firm arrival time.', tradeoff: 'Free or a small fee; not guaranteed' },
          { title: 'Roll to the next sailing', detail: 'Accept the delay, rebook, and tell the buyer and the bank now.', tradeoff: 'About a week late; storage and detention charges' },
        ],
        plan: [
          'Book the nearest available recovery truck with the right trailer, and share only pickup, drop and deadline.',
          'Check the new truck on VAHAN, and update Part B of the e-way bill with its number before it moves.',
          `Ask the carrier for a late gate-in at ${port.name}, and hold space on the next sailing as a fallback.`,
          'Tell the buyer what happened and the new arrival, before they hear it elsewhere.',
        ],
        runnable: true,
        intent,
        facts,
      };
    case 'missed_sailing':
      return {
        kind,
        title: 'Container rolled or the sailing missed',
        situation: `${boxes.charAt(0).toUpperCase() + boxes.slice(1)} did not make the planned vessel at ${port.name}.${by}`,
        stakes: 'Every day at the terminal adds storage; every day after the free days adds detention on the line’s container. A late shipment can breach the letter of credit’s latest shipment date.',
        urgency: 'Today',
        options: [
          { title: 'Rebook on the next sailing with the same line', detail: 'Usually the cheapest; ask them to waive the rebooking fee if they rolled you.', tradeoff: 'Same rate; next weekly sailing', recommended: true },
          { title: 'Ask other carriers for an earlier sailing', detail: 'Another service may leave sooner from the same port.', tradeoff: 'New rate; new documents' },
          { title: 'Amend the letter of credit if needed', detail: 'If the new on-board date passes the LC’s latest shipment date, ask the buyer to amend it now, before the documents go to the bank.', tradeoff: 'Bank amendment fee' },
        ],
        plan: ['Compare the next sailings on the lane.', 'Ask the best carriers for space on the earliest one, and read their replies into the plan.', 'Check the LC dates and free days, and tell the buyer the new ETA.'],
        runnable: true,
        intent,
        facts,
      };
    case 'customs_hold':
      return {
        kind,
        title: 'Shipping bill held by customs',
        situation: `Customs has raised a query or ordered an examination on the shipping bill at ${port.name}, so the Let Export Order is not yet given.`,
        stakes: 'No LEO, no loading: the box cannot be loaded and may miss its cut-off.',
        urgency: 'Today',
        options: [
          { title: 'Answer the query through the broker today', detail: 'Most queries are about classification, value or a missing document; the broker replies on ICEGATE with the evidence.', tradeoff: 'Fastest if the answer is on file', recommended: true },
          { title: 'Prepare for examination', detail: 'Make sure the packing list matches what is in the box, and that someone can attend.', tradeoff: 'Half a day to a day' },
          { title: 'Tell the line the LEO is pending', detail: 'Ask for the cut-off to be held, or for space on the next sailing.', tradeoff: 'Protects the booking' },
        ],
        plan: ['Open the shipment’s documents and find the field customs is asking about.', 'Send the broker the evidence, and track the reply on the filing.', 'Warn the line if the LEO will be late.'],
        runnable: false,
        openView: { view: 'documents', label: 'Open documents' },
        intent,
        facts,
      };
    case 'demurrage':
      return {
        kind,
        title: 'Demurrage or detention is building up',
        situation: 'The container is past its free days, at the terminal (demurrage) or outside it with the line’s equipment (detention).',
        stakes: 'Charges are per container per day and usually rise after the first week.',
        urgency: 'Today',
        options: [
          { title: 'Clear the blocker, then move the box', detail: 'Usually a document, a payment or a delivery slot.', tradeoff: 'Stops the meter', recommended: true },
          { title: 'Ask the line for extra free days', detail: 'Lines often grant them to regular shippers, especially if their vessel caused the delay.', tradeoff: 'Free if granted' },
          { title: 'Agree who pays under the Incoterm', detail: 'Charges after delivery are usually the buyer’s.', tradeoff: 'Avoids paying the buyer’s share' },
        ],
        plan: ['Open the money view and find the containers past free days.', 'Ask the line for a waiver or extension, with the reason.', 'Fix what holds the box, and agree who pays.'],
        runnable: false,
        openView: { view: 'financials', label: 'Open money' },
        intent,
        facts,
      };
    case 'eway_expired':
      return {
        kind,
        title: 'E-way bill expired on the road',
        situation: 'The e-way bill’s validity ran out before the truck reached the port.',
        stakes: 'Goods moving on an expired e-way bill can be detained, with a penalty.',
        urgency: 'Act now',
        options: [
          { title: 'Extend it before moving further', detail: 'The transporter or the generator can extend validity within eight hours either side of expiry, giving the reason and the current place.', tradeoff: 'Minutes, if within the window', recommended: true },
          { title: 'Generate a new one', detail: 'If the window has passed, a new e-way bill is needed for the rest of the journey.', tradeoff: 'Needs the invoice details again' },
        ],
        plan: ['Open the transporter’s trip and its e-way bill.', 'Extend it with the reason and the truck’s current place.', 'Plan the rest of the route against the new validity.'],
        runnable: false,
        openView: { view: 'work', label: 'Open trips' },
        intent,
        facts,
      };
    case 'doc_mismatch':
      return {
        kind,
        title: 'Documents disagree',
        situation: 'A figure differs between the invoice, the packing list and the shipping or carrier documents.',
        stakes: 'Customs can stop the shipping bill, and a bank will refuse documents that disagree under a letter of credit.',
        urgency: 'Today',
        options: [
          { title: 'Find the true figure and correct the wrong document', detail: 'Usually the weighbridge or the packing list is the truth; correct the others before filing.', tradeoff: 'Cheapest before filing', recommended: true },
          { title: 'Amend after filing', detail: 'If the shipping bill is filed, the broker requests an amendment.', tradeoff: 'Slower; officer’s approval' },
        ],
        plan: ['Run the document check to see which fields differ.', 'Correct the source document and share it with the broker and forwarder.', 'Re-check before anything is filed.'],
        runnable: false,
        openView: { view: 'documents', label: 'Open Document X-Ray' },
        intent,
        facts,
      };
    case 'lc_discrepancy':
      return {
        kind,
        title: 'The bank found discrepancies under the LC',
        situation: 'The documents presented under the letter of credit do not match its terms.',
        stakes: 'The bank may refuse payment until the discrepancies are fixed or the buyer accepts them.',
        urgency: 'Today',
        options: [
          { title: 'Correct and re-present within the validity', detail: 'If time allows, fix the documents and present again.', tradeoff: 'Paid on time if quick', recommended: true },
          { title: 'Ask the buyer to waive', detail: 'The buyer can accept the discrepancies through their bank.', tradeoff: 'A fee, and the buyer’s goodwill' },
        ],
        plan: ['List each discrepancy against the LC clause.', 'Fix what can be fixed, ask the buyer to waive the rest.', 'Re-present before the LC expires.'],
        runnable: false,
        openView: { view: 'work', label: 'Open orders and LCs' },
        intent,
        facts,
      };
    case 'payment_delay':
      return {
        kind,
        title: 'Payment has not arrived',
        situation: 'The buyer’s payment for a shipped export is late.',
        stakes: 'Export proceeds must be realised within the period set by RBI; until then the shipping bill stays open with your bank.',
        urgency: 'This week',
        options: [
          { title: 'Check what the buyer is waiting for', detail: 'Often a document, a delivery proof or a quality report.', tradeoff: 'Fastest route to payment', recommended: true },
          { title: 'Talk to your bank', detail: 'If it will run past the realisation period, ask your AD bank about an extension in time.', tradeoff: 'Paperwork' },
        ],
        plan: ['Open the money view and the payment’s proof trail.', 'Send the buyer what they need.', 'Tell your bank if realisation will be late.'],
        runnable: false,
        openView: { view: 'financials', label: 'Open money' },
        intent,
        facts,
      };
  }
}
