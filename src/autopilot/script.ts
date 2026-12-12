/**
 * The storyboard: a plan turned into the exact steps the ghost cursor plays.
 *
 * Pure. Given the same brief it always produces the same steps, which is what makes a
 * run replayable and testable. Every `send` is preceded by an `approve` for the same
 * gate; the engine enforces that again at run time.
 */
import { CAPABILITY_LABEL, PROVIDER_BY_ID, type Capability } from '@/data/providers';
import type { ViewId } from '@/lib/routes';
import { DEMO_EXPORTER } from './compliance/rules';
import { evaluate, LICENCE_FLAG, type Rag } from './compliance/engine';
import { HS_HINT } from './localParser';
import { coverCapacity, match, type MatchQuery } from './matching';
import { describeUnits, plan as makePlan } from './planner';
import { regionOf } from './gazetteer';
import { featuredRecipient, PORTAL_GATES, type PortalKind } from './portals';
import type { ConnectorId } from './store';
import { T } from './targets';
import type { Answers, GateId, Plan, ProviderCategory, ShipmentIntent, StageId } from './types';

export interface Recipient {
  id: string;
  name: string;
  category: ProviderCategory;
  /** Trucks allocated, for a transporter. */
  units?: number;
}

export interface GateRequest {
  gate: GateId;
  stage: StageId;
  title: string;
  recipients: Recipient[];
  /** Exactly what leaves the platform. */
  shared: { label: string; value: string }[];
  /** What this party type does not get (data minimisation). */
  withheld: string[];
  rag: Rag;
  licenceFlag: boolean;
  costRange: { low: number; high: number; basis: string };
}

export type Step =
  | { kind: 'chapter'; stage: StageId; title: string }
  | { kind: 'navigate'; view: ViewId; target: string }
  | { kind: 'ensure'; target: string; value: string; label: string }
  | { kind: 'move'; target: string }
  | { kind: 'click'; target: string; label: string }
  | { kind: 'type'; target: string; text: string; label: string }
  | { kind: 'select'; target: string; value: string; label: string }
  | { kind: 'scroll'; target: string }
  | { kind: 'narrate'; text: string }
  | { kind: 'wait'; ms: number }
  | { kind: 'internal'; target: string; label: string }
  | { kind: 'approve'; gate: GateId; request: GateRequest }
  | { kind: 'send'; gate: GateId; request: GateRequest }
  /** Cut to the partner's own system as the request lands there (no-op if nothing was sent). */
  | { kind: 'portal'; gate: GateId; providerId: string; portal: PortalKind }
  /** Fetch the carrier's sailings for the lane (live, or labelled samples) and show them. */
  | { kind: 'sailings'; from: string; to: string }
  /** A connector at work after a gate's replies: checks before the trucks roll, or reading a partner's email. No-op if nothing came back. */
  | { kind: 'connector'; id: ConnectorId; gate: GateId };

export interface Script {
  /** The brief the script was built from, with the answers applied. */
  intent: ShipmentIntent;
  plan: Plan;
  steps: Step[];
  requests: Partial<Record<GateId, GateRequest>>;
}

const CATEGORY_NAME: Record<ShipmentIntent['cargoCategory'], string> = {
  general: 'general cargo',
  defence_military: 'defence / military (controlled)',
  explosives: 'explosives',
  hazardous: 'hazardous',
  perishable: 'perishable',
  pharma: 'pharma',
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function placeLine(p: { name: string; locode: string | null } | null) {
  return p ? `${p.name}${p.locode ? ` (${p.locode})` : ''}` : 'To be confirmed';
}

/** A scenario's own telling of each chapter, in place of the generated line. */
export interface StoryOptions {
  story?: Partial<Record<StageId, string>>;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The story the autopilot tells at the start of each chapter: what it is about to do and
 * why, in plain words. Built from the plan, so any brief gets one; a scenario can replace
 * any chapter's line with its own.
 */
export function chapterStory(intent: ShipmentIntent, plan: Plan, answers: Answers, report: ReturnType<typeof evaluate>): Partial<Record<StageId, string>> {
  const units = plan.units;
  const trucks = units.kind === 'container20' ? units.count : 0;
  const pol = intent.exportPort?.name ?? 'the export port';
  const pod = intent.importPort?.name ?? 'the destination port';
  const dest = intent.destination?.name ?? pod;
  const from = intent.origin?.name ?? 'the origin';
  const cold = intent.cargoCategory === 'pharma' || intent.cargoCategory === 'perishable';
  const stages = plan.stages.filter((x) => x.id !== 'understand' && x.id !== 'wrap_up');
  const legs = list(stages.slice(2).map((x) => x.title.toLowerCase()));
  const tonnes = `${plan.tonnes.toLocaleString('en-IN')} t`;
  const form = units.kind === 'container20' ? plural(units.count, 'twenty-foot container') : 'out-of-gauge cargo that needs break-bulk or RoRo space';
  return {
    understand: `Here is what I understood: ${tonnes} of ${intent.commodity || 'cargo'} from ${from} to ${dest}${intent.importPort && dest !== pod ? `, through ${pod}` : ''}. That works out to ${form}. I will plan ${legs || 'each leg'}. ${
      plan.controlled ? 'This is controlled cargo, so I can ask for quotes now, but nothing can be booked until the licences are in. ' : ''
    }I do the clicking; you make every decision.`,
    consignment: `First, one record for the whole shipment. I create the consignment, so the transporter, the broker and the carrier all work from the same facts instead of their own copies.`,
    compliance: `Now the paperwork. I fill in the exporter's registrations, pull the invoice straight from Tally instead of retyping it, and draft the packing list. Then I check which rules apply to ${intent.commodity || 'this cargo'}${report.canBook ? '.' : ', and what is still blocking.'}`,
    first_mile: units.kind === 'container20'
      ? `Next, the road leg from ${from} to ${pol}. ${plural(trucks, 'container')} means ${plural(trucks, 'truck')}, so I look for transporters with the right trailers${plan.controlled ? ', secure escorts and GPS seals' : ''}, and split the load between the best of them.`
      : `Next, the road leg from ${from} to ${pol}. Out-of-gauge cargo needs specialised trailers, a route survey and state permits, so I only ask transporters who handle that.`,
    export_customs: `Export clearance at ${pol}. That needs a licensed customs broker${plan.controlled ? ' who files SCOMET cases' : ''}. I shortlist the two strongest and share only what they need: the invoice value waits until one is appointed.`,
    ocean: `Now the sea leg, ${pol} to ${pod}. I check the carrier's published sailings first, then ask the best forwarders and a shipping line directly, so you can compare price, transit time and reliability side by side${answers.incoterm ? ` on ${answers.incoterm} terms` : ''}.`,
    destination: `At ${pod}, the cargo has to clear import customs${intent.services.includes('on_carriage') && plan.onCarriage ? `, then move on to ${dest} by ${plan.onCarriage === 'inland_waterway_seine' ? 'barge on the Seine, the lowest-carbon option' : plan.onCarriage}` : ''}. I find a local broker${intent.services.includes('on_carriage') ? ' and the onward carrier' : ''} on the network.`,
    warehousing: `Last, storage near ${intent.warehousing?.nearFactory ? 'the consignee’s factory' : dest}: ${cold ? 'temperature-controlled, ' : ''}${plan.controlled ? 'secure and ' : ''}bonded space for ${tonnes}${intent.warehousing?.durationDays ? ` for ${intent.warehousing.durationDays} days` : ''}.`,
    wrap_up: report.canBook
      ? `That is the whole plan. Every request is out to the right partners, and nothing blocks booking, so you can book as soon as the replies you want are in.`
      : `That is the whole plan. Requests are out, but booking and dispatch stay locked until ${plural(report.blocking.length, 'blocking item')} clear${report.blocking.length === 1 ? 's' : ''}. The summary shows who owes what.`,
  };
}

export function buildScript(intent: ShipmentIntent, answers: Answers = {}, opts: StoryOptions = {}): Script {
  const plan = makePlan(intent, answers);
  const report = evaluate(intent, answers, { profile: DEMO_EXPORTER, drafted: new Set(['invoice', 'packing']) });
  const steps: Step[] = [];
  const requests: Script['requests'] = {};
  const units = plan.units;
  const trucks = units.kind === 'container20' ? units.count : 0;
  const unitLine = describeUnits(units);
  const weightLine = `${plan.tonnes.toLocaleString('en-IN')} t gross`;
  const ready = answers.readyDate ?? 'To be confirmed';
  const controlled = plan.controlled;
  const cargoForTrucks = controlled ? 'Controlled cargo, secure handling (details with the CHA)' : intent.commodity;
  const explosives = report.items.some((i) => i.rule.appliesWhen === 'explosives');
  const oog = units.kind === 'breakbulk';
  const hs = answers.equipmentType ? `${HS_HINT[answers.equipmentType]} (suggested, confirm with your CHA)` : 'To be confirmed with the CHA';
  const flag = (r: GateRequest['shared']) => (report.licenceFlag ? [...r, { label: 'Status', value: LICENCE_FLAG }] : r);

  const story = { ...chapterStory(intent, plan, answers, report), ...opts.story };
  const go = (view: ViewId) => steps.push({ kind: 'navigate', view, target: T.nav(view) });
  const chapter = (stage: StageId) => {
    const s = plan.stages.find((x) => x.id === stage);
    if (s) {
      steps.push({ kind: 'chapter', stage, title: s.title });
      if (story[stage] && stage !== 'wrap_up') steps.push({ kind: 'narrate', text: story[stage] });
    }
    return !!s;
  };
  const gate = (request: GateRequest) => {
    // No partner on the network covers it: say so rather than show an empty request.
    if (!request.recipients.length) {
      steps.push({ kind: 'narrate', text: `No partner on the demo network covers this yet: ${request.title}. In a live deployment I would ask your forwarder's agent there, or invite a partner you already use.` });
      return;
    }
    requests[request.gate] = request;
    steps.push({ kind: 'click', target: T.partners.review, label: 'Review request' });
    steps.push({ kind: 'approve', gate: request.gate, request });
    steps.push({ kind: 'send', gate: request.gate, request });
    const portal = PORTAL_GATES[request.gate];
    const featured = featuredRecipient(request);
    if (portal && featured) steps.push({ kind: 'portal', gate: request.gate, providerId: featured.id, portal: portal.kind });
  };
  const pick = (ids: string[]) => ids.forEach((id) => steps.push({ kind: 'click', target: T.partners.select(id), label: PROVIDER_BY_ID[id].name }));
  const tab = (category: ProviderCategory, label: string) => steps.push({ kind: 'ensure', target: T.partners.tab, value: category, label });
  const need = (caps: Capability[]) => caps.forEach((c) => steps.push({ kind: 'select', target: T.partners.need, value: c, label: CAPABILITY_LABEL[c] }));
  const range = (ids: { id: string; n: number }[], basis: string) => ({
    low: sum(ids.map(({ id, n }) => PROVIDER_BY_ID[id].price.low * n)),
    high: sum(ids.map(({ id, n }) => PROVIDER_BY_ID[id].price.high * n)),
    basis,
  });

  /* 0 · Understand ------------------------------------------------------------------- */
  chapter('understand');

  /* 1 · Consignment ------------------------------------------------------------------ */
  chapter('consignment');
  go('shipments');
  steps.push({ kind: 'click', target: T.shipments.newConsignment, label: 'New consignment' });
  steps.push({ kind: 'type', target: T.consignment.commodity, text: intent.commodity, label: 'Commodity' });
  steps.push({ kind: 'select', target: T.consignment.category, value: intent.cargoCategory, label: `category: ${CATEGORY_NAME[intent.cargoCategory]}` });
  steps.push({ kind: 'type', target: T.consignment.tonnes, text: String(plan.tonnes), label: 'Tonnes' });
  steps.push({ kind: 'select', target: T.consignment.units, value: units.kind, label: unitLine });
  steps.push({ kind: 'type', target: T.consignment.origin, text: `${intent.origin?.name ?? ''} ${intent.origin?.kind ?? ''}`.trim(), label: 'Origin' });
  steps.push({ kind: 'type', target: T.consignment.destination, text: `${intent.destination?.name ?? ''}${intent.importPort ? ` via ${intent.importPort.name}` : ''}`, label: 'Destination' });
  steps.push({ kind: 'click', target: T.consignment.create, label: 'Create consignment' });
  steps.push({ kind: 'narrate', text: 'Consignment created. It is on the shipments board and on the globe, and every step from here updates it.' });

  /* 2 · Compliance ------------------------------------------------------------------- */
  chapter('compliance');
  go('documents');
  steps.push({ kind: 'ensure', target: T.documents.tab, value: 'compliance', label: 'Compliance' });
  steps.push({ kind: 'type', target: T.compliance.iec, text: DEMO_EXPORTER.iec, label: 'IEC' });
  steps.push({ kind: 'type', target: T.compliance.gstin, text: DEMO_EXPORTER.gstin, label: 'GSTIN' });
  steps.push({ kind: 'type', target: T.compliance.adCode, text: DEMO_EXPORTER.adCode, label: 'AD code' });
  steps.push({ kind: 'type', target: T.compliance.lut, text: DEMO_EXPORTER.lut, label: 'LUT' });
  steps.push({ kind: 'click', target: T.compliance.tally, label: 'Import invoice from Tally' });
  steps.push({ kind: 'narrate', text: 'The invoice came in from Tally: items, quantities and value, entered once and never retyped. The value only goes to partners who need it.' });
  steps.push({ kind: 'click', target: T.compliance.drafts, label: 'Generate invoice & packing list drafts' });
  steps.push({ kind: 'scroll', target: T.compliance.summary });
  steps.push({
    kind: 'narrate',
    text: report.canBook
      ? `Compliance is clear: ${plural(report.items.length, 'rule')} apply and nothing blocks dispatch. This is guidance, so your licensed customs broker confirms it.`
      : `Compliance is ${report.rag}: ${plural(report.blocking.length, 'item')} block dispatch, ${list(report.blocking.map((b) => b.rule.title))}. Quote requests can still go out, marked "${LICENCE_FLAG}".`,
  });

  /* 3 · First mile ------------------------------------------------------------------- */
  const pol = intent.exportPort;
  const pod = intent.importPort;
  const originRegion = intent.origin?.region ?? '';
  if (chapter('first_mile')) {
    go('partners');
    tab('transporter', 'Transporters');
    steps.push({ kind: 'type', target: T.partners.from, text: `${intent.origin?.name ?? ''}, ${originRegion}`, label: 'From' });
    steps.push({ kind: 'type', target: T.partners.to, text: placeLine(pol), label: 'To' });
    const caps: Capability[] = [oog ? 'odc_trailer' : 'container_20ft', ...(explosives ? (['imdg_class1'] as Capability[]) : [])];
    need(caps);
    steps.push({ kind: 'type', target: T.partners.quantity, text: oog ? '1' : String(trucks), label: oog ? 'Consignment' : 'Trucks' });
    const q: MatchQuery = { categories: ['transporter'], covers: [regionOf(intent.origin) ?? 'IN-GJ', regionOf(pol) ?? 'IN-MH'], needs: caps, prefers: controlled ? ['secure_escort', 'gps_sealed'] : [] };
    const cover = coverCapacity(match(q), oog ? 8 : trucks);
    pick(cover.allocations.map((a) => a.provider.id));
    if (cover.allocations.length) {
      // Spoken, so in words: who carries how many, and whether that covers the load.
      const who = cover.allocations.map((a) => `${a.provider.name} with ${a.units}`);
      const covered = cover.covered >= cover.needed ? `All ${cover.needed} truck${cover.needed === 1 ? '' : 's'} covered` : `${cover.covered} of ${cover.needed} trucks covered so far`;
      steps.push({ kind: 'narrate', text: `${covered}: ${who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who.at(-1)}` : who[0]}.` });
    }
    gate({
      gate: 'first_mile',
      stage: 'first_mile',
      title: `First-mile transport: ${intent.origin?.name} → ${pol?.name}`,
      recipients: cover.allocations.map((a) => ({ id: a.provider.id, name: a.provider.name, category: 'transporter', units: a.units })),
      shared: flag([
        { label: 'Pickup', value: `${intent.origin?.name} ${intent.origin?.kind ?? ''}, ${originRegion}`.trim() },
        { label: 'Drop', value: placeLine(pol) },
        { label: 'Units', value: oog ? 'Out-of-gauge, specialised trailers' : `${trucks} × 20ft container trailer` },
        { label: 'Weight', value: oog ? weightLine : `${units.perUnitT ?? 20} t per unit` },
        { label: 'Cargo', value: cargoForTrucks },
        { label: 'Ready', value: ready },
      ]),
      withheld: ['Invoice value', 'Buyer and end user', 'HS code and licence details'],
      rag: report.rag,
      licenceFlag: report.licenceFlag,
      costRange: range(cover.allocations.map((a) => ({ id: a.provider.id, n: a.units })), 'per truck, indicative demo range'),
    });
    steps.push({ kind: 'connector', id: 'road_checks', gate: 'first_mile' });
  }

  /* 4 · Export customs --------------------------------------------------------------- */
  if (chapter('export_customs')) {
    tab('customs_broker', 'Customs brokers');
    steps.push({ kind: 'type', target: T.partners.from, text: placeLine(pol), label: 'Port' });
    const caps: Capability[] = ['export_clearance', ...(controlled ? (['defence_scomet'] as Capability[]) : []), 'aeo'];
    need(caps);
    const top = match({ categories: ['customs_broker'], covers: [pol?.locode ?? 'INNSA'], needs: caps }).slice(0, 2);
    pick(top.map((m) => m.provider.id));
    gate({
      gate: 'export_customs',
      stage: 'export_customs',
      title: `Export clearance at ${pol?.name}`,
      recipients: top.map((m) => ({ id: m.provider.id, name: m.provider.name, category: 'customs_broker' })),
      shared: flag([
        { label: 'Exporter', value: `${DEMO_EXPORTER.name} · IEC ${DEMO_EXPORTER.iec}` },
        { label: 'Commodity', value: intent.commodity },
        { label: 'HS code', value: hs },
        { label: 'Quantity', value: `${weightLine} · ${unitLine}` },
        { label: 'Port of export', value: placeLine(pol) },
        { label: 'Licences', value: report.blocking.length ? `${report.blocking.length} pending (listed in the request)` : 'None outstanding' },
      ]),
      withheld: ['Invoice value (shared once appointed)'],
      rag: report.rag,
      licenceFlag: report.licenceFlag,
      costRange: range(top.map((m) => ({ id: m.provider.id, n: 1 })), 'per shipment, both brokers, indicative demo range'),
    });
  }

  /* 5 · Ocean ------------------------------------------------------------------------ */
  if (chapter('ocean')) {
    const lane = `${pol?.locode ?? 'INNSA'}-${pod?.locode ?? 'FRLEH'}`;
    const caps: Capability[] = ['restricted_cargo', ...(explosives ? (['imdg_class1'] as Capability[]) : []), ...(oog ? (['breakbulk_roro'] as Capability[]) : [])];
    const ranked = match({ categories: ['forwarder', 'shipping_line'], covers: [lane], needs: controlled ? caps : caps.filter((c) => c !== 'restricted_cargo') });
    // Ask a carrier directly as well as forwarders: if no line made the top three, the best line takes the third place.
    const bestLine = ranked.find((m) => m.provider.category === 'shipping_line');
    const top3 = ranked.slice(0, 3);
    const top = bestLine && !top3.includes(bestLine) ? [...top3.slice(0, 2), bestLine] : top3;
    for (const category of ['forwarder', 'shipping_line'] as const) {
      const here = top.filter((m) => m.provider.category === category);
      if (!here.length) continue;
      tab(category, category === 'forwarder' ? 'Freight forwarders' : 'Shipping lines');
      steps.push({ kind: 'type', target: T.partners.from, text: placeLine(pol), label: 'Port of loading' });
      steps.push({ kind: 'type', target: T.partners.to, text: placeLine(pod), label: 'Port of discharge' });
      need(controlled ? caps : caps.filter((c) => c !== 'restricted_cargo'));
      pick(here.map((m) => m.provider.id));
    }
    if (pol?.locode && pod?.locode) steps.push({ kind: 'sailings', from: pol.locode, to: pod.locode });
    const lines = top.filter((m) => m.provider.category === 'shipping_line').length;
    const asked = lines === 1 && top.length > 1 ? `The ${top.length - lines} best forwarder${top.length - lines === 1 ? '' : 's'} and the best shipping line` : `Top ${top.length} by score`;
    steps.push({ kind: 'narrate', text: `${asked} for ${lane}. Replies will be ranked on cost, speed, carbon and reliability.` });
    gate({
      gate: 'ocean',
      stage: 'ocean',
      title: `Ocean freight RFQ: ${placeLine(pol)} → ${placeLine(pod)}`,
      recipients: top.map((m) => ({ id: m.provider.id, name: m.provider.name, category: m.provider.category })),
      shared: flag([
        { label: 'Lane', value: `${placeLine(pol)} → ${placeLine(pod)}` },
        { label: 'Equipment', value: unitLine },
        { label: 'Weight', value: weightLine },
        { label: 'Cargo class', value: controlled ? 'Restricted (export licence required)' : intent.commodity },
        { label: 'Ready', value: ready },
        { label: 'Incoterm', value: answers.incoterm ?? 'To be confirmed' },
      ]),
      withheld: ['Invoice value', 'End user'],
      rag: report.rag,
      licenceFlag: report.licenceFlag,
      costRange: range(top.map((m) => ({ id: m.provider.id, n: Math.max(1, trucks) })), `${oog ? 'shipment' : 'per container'}, across the three, indicative demo range`),
    });
    if (lines) steps.push({ kind: 'connector', id: 'email', gate: 'ocean' });
  }

  /* 6 · Destination ------------------------------------------------------------------ */
  if (chapter('destination')) {
    if (intent.services.includes('import_customs')) {
      tab('customs_broker', 'Customs brokers');
      steps.push({ kind: 'type', target: T.partners.from, text: placeLine(pod), label: 'Port' });
      const caps: Capability[] = ['import_clearance', ...(controlled ? (['defence_import'] as Capability[]) : [])];
      need(caps);
      const top = match({ categories: ['customs_broker'], covers: [pod?.locode ?? 'FRLEH'], needs: caps }).slice(0, 2);
      pick(top.map((m) => m.provider.id));
      gate({
        gate: 'import_customs',
        stage: 'destination',
        title: `Import clearance at ${pod?.name}`,
        recipients: top.map((m) => ({ id: m.provider.id, name: m.provider.name, category: 'customs_broker' })),
        shared: flag([
          { label: 'Commodity', value: intent.commodity },
          { label: 'HS code', value: hs },
          { label: 'Quantity', value: `${weightLine} · ${unitLine}` },
          { label: 'Port of discharge', value: placeLine(pod) },
          { label: 'Import authorisation', value: controlled ? 'Upload pending (held by the importer)' : 'Not required' },
        ]),
        withheld: ['Invoice value (shared once appointed)'],
        rag: report.rag,
        licenceFlag: report.licenceFlag,
        costRange: range(top.map((m) => ({ id: m.provider.id, n: 1 })), 'per shipment, both brokers, indicative demo range'),
      });
    }
    if (intent.services.includes('on_carriage') && plan.onCarriage) {
      const barge = plan.onCarriage === 'inland_waterway_seine';
      steps.push({ kind: 'select', target: T.partners.onCarriageMode, value: plan.onCarriage, label: barge ? 'Barge (Seine)' : 'Road' });
      if (!answers.onCarriage && !intent.onCarriage?.chosen) steps.push({ kind: 'narrate', text: `You did not choose how to reach ${intent.destination?.name}; showing ${barge ? 'barge on the Seine' : 'road'}. Switch with the toggle any time.` });
      tab(barge ? 'barge' : 'transporter', barge ? 'Barge operators' : 'Transporters');
      steps.push({ kind: 'type', target: T.partners.from, text: placeLine(pod), label: 'From' });
      steps.push({ kind: 'type', target: T.partners.to, text: `${intent.destination?.name}, ${intent.destination?.region ?? ''}`, label: 'To' });
      const caps: Capability[] = barge ? ['barge'] : [oog ? 'odc_trailer' : 'container_20ft'];
      need(caps);
      const found = match({ categories: [barge ? 'barge' : 'transporter'], covers: [regionOf(pod) ?? 'FR-NOR', regionOf(intent.destination) ?? 'FR-IDF'], needs: caps, prefers: controlled ? ['secure', 'secure_escort'] : [] });
      const chosen = barge ? found.slice(0, 1).map((m) => ({ id: m.provider.id, n: 1 })) : coverCapacity(found, trucks || 8).allocations.map((a) => ({ id: a.provider.id, n: a.units }));
      pick(chosen.map((c) => c.id));
      gate({
        gate: 'on_carriage',
        stage: 'destination',
        title: `On-carriage ${pod?.name} → ${intent.destination?.name} by ${barge ? 'barge (Seine)' : 'road'}`,
        recipients: chosen.map((c) => ({ id: c.id, name: PROVIDER_BY_ID[c.id].name, category: PROVIDER_BY_ID[c.id].category, units: barge ? undefined : c.n })),
        shared: flag([
          { label: 'From', value: placeLine(pod) },
          { label: 'To', value: intent.warehousing ? `${intent.warehousing.region}, secure warehouse` : `${intent.destination?.name}` },
          { label: 'Units', value: unitLine },
          { label: 'Weight', value: weightLine },
          { label: 'Cargo', value: cargoForTrucks },
        ]),
        withheld: ['Invoice value', 'Buyer and end user', 'HS code and licence details'],
        rag: report.rag,
        licenceFlag: report.licenceFlag,
        costRange: range(chosen, barge ? 'per barge, indicative demo range' : 'per truck, indicative demo range'),
      });
    }
  }

  /* 7 · Warehousing ------------------------------------------------------------------ */
  if (chapter('warehousing')) {
    tab('warehouse', 'Warehouses');
    steps.push({ kind: 'type', target: T.partners.to, text: intent.warehousing?.region ?? 'Destination region', label: 'Region' });
    const cold = intent.cargoCategory === 'pharma' || intent.cargoCategory === 'perishable';
    const caps: Capability[] = [...(controlled ? (['secure'] as Capability[]) : []), 'bonded', ...(cold ? (['climate'] as Capability[]) : [])];
    need(caps);
    steps.push({ kind: 'type', target: T.partners.quantity, text: String(plan.tonnes), label: 'Tonnes' });
    const top = match({ categories: ['warehouse'], covers: [regionOf(intent.destination) ?? regionOf(pod) ?? 'FR-IDF'], needs: caps, minCapacity: plan.tonnes }).slice(0, 2);
    pick(top.map((m) => m.provider.id));
    const months = Math.max(1, Math.ceil((intent.warehousing?.durationDays ?? answers.warehouseDays ?? 30) / 30));
    gate({
      gate: 'warehousing',
      stage: 'warehousing',
      title: `Secure storage, ${intent.warehousing?.region ?? 'destination'}`,
      recipients: top.map((m) => ({ id: m.provider.id, name: m.provider.name, category: 'warehouse' })),
      shared: flag([
        { label: 'Space', value: `${weightLine} · ${unitLine}` },
        { label: 'Requirements', value: caps.map((c) => (c === 'secure' ? 'Secure' : c === 'climate' ? 'Temperature-controlled' : 'Bonded')).join(' + ') },
        { label: 'Duration', value: intent.warehousing?.durationDays ? `${intent.warehousing.durationDays} days` : 'To be confirmed (priced per month)' },
        { label: 'Near', value: intent.warehousing?.nearFactory ? 'The consignee’s factory' : intent.warehousing?.region ?? '' },
      ]),
      withheld: ['Invoice value', 'Buyer and end user'],
      rag: report.rag,
      licenceFlag: report.licenceFlag,
      costRange: range(top.slice(0, 1).map((m) => ({ id: m.provider.id, n: plan.tonnes * months })), `per tonne-month × ${months} month${months === 1 ? '' : 's'}, indicative demo range`),
    });
  }

  /* 8 · Wrap-up ---------------------------------------------------------------------- */
  chapter('wrap_up');
  go('tower');
  steps.push({ kind: 'internal', target: T.tower.track, label: 'Fly the route' });
  steps.push({ kind: 'narrate', text: story.wrap_up ?? '' });
  steps.push({ kind: 'internal', target: T.summary.open, label: 'Mission summary' });

  return { intent, plan, steps, requests };
}

/** Every send must follow an approve with the same gate. Returns the offending index, or -1. */
export function firstUngatedSend(steps: Step[]): number {
  const approved = new Set<GateId>();
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.kind === 'approve') approved.add(s.gate);
    if (s.kind === 'send' && !approved.has(s.gate)) return i;
  }
  return -1;
}
