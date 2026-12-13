/**
 * The scoped knowledge pack: everything one seat may be told about the shipment, in
 * one plain object. Pure: the same snapshot and scope always give the same pack, so the
 * scoping rules are tested without a browser. The rule engine answers from it, and its
 * text form (`factsText`) is the only thing the local model ever sees.
 */
import { DOCUMENTS, ESCROW, FLAGSHIP, MILESTONES, ROLES, SHIPMENT, XRAY_FIELDS, XRAY_VALUES, type Role } from '@/data/shipment';
import { formatDuration, formatStamp } from '@/lib/format';
import { formatMoney, toUsd, type Currency } from '@/lib/money';
import type { RecordEvent } from '@/lib/record';
import { normalise, requestStage, STAGE_LABEL, type RequestStage } from '@/lib/requests';
import { batonAt, cargoAt, escrowStatus, isDoneAt, milestoneStatuses, timeAtFraction, type EscrowStatus, type MilestoneStatus, type Schedule } from '@/lib/schedule';
import type { Notice, PersonaId, ServiceRequest, Task } from '@/store/collab';
import { SERVICE_META } from '@/store/collab';
import { ROLE_LABEL, secretsFor, type Scope } from './scope';

const H = 3_600_000;

/** What the stores hold right now. Built by `takeSnapshot()`; built by hand in tests. */
export interface Snapshot {
  nowH: number;
  /** Wall-clock ms at nowH. */
  nowMs: number;
  schedule: Schedule;
  /** The plan with no disruptions, for "against plan". */
  plan: Schedule;
  docsVerified: boolean;
  redSea: string;
  customs: string;
  highway: string;
  requests: ServiceRequest[];
  tasks: Task[];
  notices: Notice[];
  events: RecordEvent[];
  portfolio: PortfolioRow[];
  /** The whole record's hash chain, checked when the snapshot was taken. */
  chain: { ok: boolean; count: number; brokenAt?: number };
}

export interface PortfolioRow {
  id: string;
  route: string;
  cargo: string;
  modes: string;
  deliveredH: number;
  done: number;
  total: number;
  holder: Role;
  rolled: boolean;
  flagship: boolean;
}

export type Lamp = 'done' | 'now' | 'next' | 'blocked' | 'risk' | 'pending';

export interface KMilestone {
  id: string;
  label: string;
  owner: Role;
  ownerLabel: string;
  lamp: Lamp;
  h: number;
  at: string;
  actual: boolean;
  note?: string;
}

export interface KDoc {
  id: string;
  name: string;
  ref: string;
  issuer: string;
  access: string;
  state: string;
}

export interface KPayout {
  role: Role;
  party: string;
  amount: string;
  inr: number;
  when: string;
  status: EscrowStatus;
  mine: boolean;
}

export interface KQuote {
  from: string;
  amount: string;
  usd: number;
  vsContract: number | null;
  transitDays?: number;
  valid: string;
  simulated: boolean;
  mine: boolean;
  won: boolean;
}

export interface KRequest {
  id: string;
  ref: string;
  service: string;
  route: string;
  stage: RequestStage;
  stageLabel: string;
  quotes: KQuote[];
  declined: number;
  awardedTo?: string;
  contract?: string;
  /** For a provider: whether its own quote won, lost or is still open. */
  myOutcome?: 'won' | 'lost' | 'open' | 'not quoted';
}

export interface KTask {
  id: string;
  title: string;
  assignee: Role | 'driver';
  assigneeLabel: string;
  status: string;
  dueH: number;
  due: string;
  overdue: boolean;
  mine: boolean;
}

export interface KEvent {
  seq: number;
  type: string;
  at: string;
  agoH: number;
  summary: string;
  by: string;
  proof: string | null;
  hash: string;
}

export interface KRisk {
  level: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  owner?: Role;
}

export interface Knowledge {
  scope: Scope;
  nowH: number;
  asOf: string;
  shipment: { id: string; container: string; seal: string; equipment: string; cargo: string; hs: string; packages: string; grossKg: number; incoterm: string; vessel: string; truck: string; driver: string; booking: string; consignee: string; route: string; invoiceValue?: string; ewayBill?: string; shippingBill?: string };
  position: { text: string; phase: string; mode: string; pct: number; lat: number; lon: number };
  progress: { done: number; total: number; current: string; next: string | null };
  milestones: KMilestone[];
  baton: { role: Role; label: string; party: string; task: string; mine: boolean };
  chain: { role: Role; task: string; milestone: string; lamp: Lamp }[];
  times: { gateInH: number; cutoffH: number | null; ataH: number; deliveredH: number; slipH: number; rolled: boolean };
  legs: { label: string; mode: string; startH: number; endH: number; km: number; co2Kg: number; pct: number }[];
  co2Kg: number;
  risks: KRisk[];
  docs: KDoc[];
  hiddenDocs: number;
  mismatch: { open: boolean; field: string; values: { doc: string; value: string }[]; fix: string } | null;
  payouts: KPayout[];
  requests: KRequest[];
  tasks: KTask[];
  notices: { title: string; body: string; kind: string; agoH: number }[];
  events: KEvent[];
  parties: { role: Role; label: string; org: string; person: string; part: string }[];
  portfolio: PortfolioRow[];
  chainCheck: Snapshot['chain'];
  /** Never shown to this seat, whatever writes the text. */
  secrets: string[];
}

const LAMP_OF: Record<MilestoneStatus, Lamp> = { done: 'done', active: 'now', forecast: 'next', blocked: 'blocked', risk: 'risk', pending: 'pending' };

const PART: Record<Role, string> = {
  exporter: 'Owns the shipment; makes the goods, raises the invoice, presents the LC.',
  forwarder: 'Books the ship, files the VGM, issues the e-BL.',
  broker: 'Files the shipping bill on ICEGATE and secures the LEO.',
  transporter: 'Trucks the box from Chakan to JNPT Gate 4 and proves gate-in.',
};

const parseAmount = (s: string): { n: number; c: Currency } => {
  const c: Currency = s.startsWith('$') ? 'USD' : s.startsWith('€') ? 'EUR' : s.startsWith('£') ? 'GBP' : 'INR';
  return { n: Number(s.replace(/[^\d.]/g, '')), c };
};

export function buildKnowledge(scope: Scope, snap: Snapshot): Knowledge {
  const { schedule: sc, nowH } = snap;
  const status = milestoneStatuses(sc, nowH, nowH);
  const done = sc.milestones.filter((m) => isDoneAt(m, nowH, nowH));
  const pending = sc.milestones.filter((m) => !isDoneAt(m, nowH, nowH));
  const cargo = cargoAt(sc, nowH);
  const baton = batonAt(sc, nowH, nowH);
  const trip = scope.record === 'trip';
  const mine = (r: Role) => r === scope.role;

  /* Shipment card: commercial fields only where the seat may see them. */
  const shipment: Knowledge['shipment'] = {
    id: SHIPMENT.id,
    container: SHIPMENT.container,
    seal: SHIPMENT.seal,
    equipment: SHIPMENT.equipment,
    cargo: SHIPMENT.cargo,
    hs: SHIPMENT.hsCode,
    packages: SHIPMENT.packages,
    grossKg: SHIPMENT.grossKg,
    incoterm: SHIPMENT.incoterm,
    vessel: `${SHIPMENT.vessel} ${SHIPMENT.voyage}`,
    truck: SHIPMENT.truck,
    driver: SHIPMENT.driver,
    booking: SHIPMENT.bookingRef,
    consignee: `${SHIPMENT.consignee}, ${SHIPMENT.consigneeCity}`,
    route: 'Chakan (factory) → JNPT Gate 4 → MV Konkan Meridian → Rotterdam → rail to Duisburg',
  };
  if (scope.invoiceValue) shipment.invoiceValue = formatMoney(SHIPMENT.invoiceValueUsd, 'USD');
  if (scope.docs.ewb !== 'none') shipment.ewayBill = SHIPMENT.ewayBill;
  if (scope.docs.sb !== 'none') shipment.shippingBill = SHIPMENT.shippingBill;

  const modeWord = cargo.leg.mode === 'sea' ? 'at sea' : cargo.leg.mode === 'road' ? (cargo.leg.group === 'origin' ? 'on the road to JNPT' : 'on the road') : cargo.leg.mode === 'rail' ? 'on the train to Duisburg' : `on the ${cargo.leg.mode} leg`;
  const last = done[done.length - 1];
  const position = {
    text: cargo.moving ? `${modeWord}, ${Math.round(cargo.f * 100)}% of that leg done` : `at ${last ? last.label.split(' · ')[0].toLowerCase() : 'the factory'}`,
    phase: cargo.phase,
    mode: cargo.leg.mode,
    pct: Math.round(cargo.f * 100),
    lat: cargo.lat,
    lon: cargo.lon,
  };

  const milestones: KMilestone[] = sc.milestones.map((m) => {
    const isDone = isDoneAt(m, nowH, nowH);
    const h = m.actualH ?? m.plannedH;
    return {
      id: m.id,
      label: m.label,
      owner: m.meta.owner,
      ownerLabel: ROLE_LABEL[m.meta.owner],
      lamp: LAMP_OF[status[m.id] ?? 'pending'],
      h,
      at: formatStamp(h),
      actual: isDone,
      note: m.blocked ?? m.atRisk,
    };
  });

  const chain = sc.baton.map((b) => ({ role: b.role, task: b.task, milestone: sc.byId[b.m]?.label ?? b.m, lamp: LAMP_OF[status[b.m] ?? 'pending'] }));

  const slipH = sc.deliveredH - snap.plan.deliveredH;
  const times = { gateInH: sc.gateInH, cutoffH: sc.cutoffH, ataH: sc.ataH, deliveredH: sc.deliveredH, slipH, rolled: sc.rolled };

  const legs = sc.legs.map((l) => {
    const span = Math.max(1e-6, l.endH - l.startH);
    return { label: legLabel(l.routeId, l.mode, l.group), mode: l.mode, startH: l.startH, endH: l.endH, km: Math.round(l.km), co2Kg: Math.round(l.co2Kg), pct: Math.round(Math.min(1, Math.max(0, (nowH - l.startH) / span)) * 100) };
  });

  /* Risks: computed from the schedule and the record, not typed by anyone. */
  const risks: KRisk[] = [];
  if (!snap.docsVerified) risks.push({ level: 'high', title: 'Invoice and packing list disagree on gross weight', detail: '12,400 kg on the invoice against 12,850 kg on the packing list (3.6%). The shipping bill cannot be filed cleanly until the invoice is amended.', owner: 'exporter' });
  if (sc.cutoffH != null) {
    const leo = sc.byId.leo;
    const ready = Math.max(sc.gateInH, leo?.actualH ?? leo?.plannedH ?? sc.gateInH);
    const slack = sc.cutoffH - ready;
    if (sc.rolled) risks.push({ level: 'high', title: 'The box has rolled to the next sailing', detail: 'Gate-in or customs clearance landed after the vessel cut-off.', owner: 'forwarder' });
    else if (slack < 4) risks.push({ level: slack < 2 ? 'high' : 'medium', title: `Only ${formatDuration(Math.max(0, slack))} of slack before the vessel cut-off`, detail: `Gate-in and LEO must land before ${formatStamp(sc.cutoffH)}.`, owner: 'broker' });
    else if (!isDoneAt(sc.byId.leo, nowH, nowH)) risks.push({ level: 'low', title: `${formatDuration(slack)} of slack before the vessel cut-off`, detail: `Cut-off ${formatStamp(sc.cutoffH)}; gate-in and LEO are planned before it.` });
  }
  if (snap.redSea === 'active') risks.push({ level: 'high', title: 'Red Sea advisory on the sea leg', detail: 'Suez routing is in question; the Co-Pilot has priced holding, the Cape and sea-air.', owner: 'forwarder' });
  if (snap.customs === 'active') risks.push({ level: 'high', title: 'Customs examination ordered', detail: 'The shipping bill was picked for examination; LEO waits on it.', owner: 'broker' });
  if (snap.highway === 'active') risks.push({ level: 'high', title: 'Standstill on the expressway', detail: 'The truck is held before the port; gate-in may slip.', owner: 'transporter' });
  // Known hazard zones on the route: the schedule stores them as fractions of a leg.
  for (const r of sc.risks) {
    const leg = sc.legs.find((l) => l.id === r.legId);
    if (!leg || risks.some((x) => x.title === r.label)) continue;
    const from = timeAtFraction(leg.segs, Math.max(0, r.from));
    const to = timeAtFraction(leg.segs, Math.min(1, r.to));
    if (to < nowH) continue;
    const word = leg.mode === 'sea' ? 'the sea leg' : leg.mode === 'road' ? 'the road to JNPT' : `the ${leg.mode} leg`;
    risks.push({ level: 'low', title: `${r.label} ahead on ${word}`, detail: `A known slow or risky stretch; the box passes it between ${formatStamp(from)} and ${formatStamp(to)}.` });
  }
  if (slipH > 0.5) risks.push({ level: slipH > 24 ? 'high' : 'medium', title: `Delivery ${formatDuration(slipH)} later than plan`, detail: `Now ${formatStamp(sc.deliveredH)}, against ${formatStamp(snap.plan.deliveredH)} planned.` });

  /* Documents, by this seat's access. */
  const docState: Record<string, string> = {
    ci: snap.docsVerified ? 'Issued, amended to 12,850 kg' : 'Issued (weight disagrees with packing list)',
    pl: 'Issued',
    ebl: isDoneAt(sc.byId.ebl, nowH, nowH) ? 'Issued' : 'Draft until shipped on board',
    sb: isDoneAt(sc.byId.shippingBill, nowH, nowH) ? 'Filed on ICEGATE' : 'Not filed',
    ewb: isDoneAt(sc.byId.ewaybill, nowH, nowH) ? 'Valid' : 'Not generated',
    vgm: isDoneAt(sc.byId.vgm, nowH, nowH) ? 'Submitted' : 'Due before cut-off',
    eir: isDoneAt(sc.byId.gateIn, nowH, nowH) ? 'Issued at Gate 4' : 'Issued at gate-in',
    coo: snap.tasks.find((t) => t.id === 'tsk_coo')?.status === 'done' ? 'Uploaded' : 'Upload pending',
  };
  const ACCESS_WORD: Record<string, string> = { full: 'Full', redacted: 'Prices hidden', view: 'Read only', none: 'Hidden' };
  const docs = DOCUMENTS.filter((d) => scope.docs[d.id] !== 'none').map((d) => ({
    id: d.id,
    name: d.name,
    ref: d.ref,
    issuer: d.issuer === 'customs' ? 'Customs (ICEGATE)' : d.issuer === 'gst' ? 'GSTN' : ROLES[d.issuer].org,
    access: ACCESS_WORD[scope.docs[d.id]],
    state: docState[d.id] ?? '',
  }));

  const seeDocs = (['ci', 'pl', 'ebl'] as const).filter((d) => scope.docs[d] !== 'none');
  const mismatch = seeDocs.length
    ? {
        open: !snap.docsVerified,
        field: 'Gross weight',
        values: seeDocs.map((d) => ({ doc: DOCUMENTS.find((x) => x.id === d)!.name, value: snap.docsVerified && d === 'ci' ? '12,850 kg' : XRAY_VALUES[d].gross })),
        fix: snap.docsVerified ? 'Reconciled: the invoice was amended to 12,850 kg and the shipping bill and e-BL re-synced.' : 'Amend the invoice to 12,850 kg (packing list and the JNPT weighbridge read 12,846 kg agree). Only the exporter can amend it, in Document X-Ray.',
      }
    : null;
  void XRAY_FIELDS;

  /* Money: own line only for partners; nothing for the driver. */
  const payouts: KPayout[] = scope.money === 'none'
    ? []
    : ESCROW.filter((e) => scope.money === 'all' || e.id === scope.role).map((e) => {
        const a = parseAmount(e.amount);
        return { role: e.id, party: e.party, amount: e.amount, inr: a.c === 'INR' ? a.n : Math.round(toUsd(a.n, a.c) * 88), when: e.triggerLabel, status: escrowStatus(status[e.trigger] ?? 'pending'), mine: e.id === scope.role };
      });
  // The exporter's LC line is the invoice value, which the broker may see.
  const otherAmounts = scope.money === 'all' ? [] : ESCROW.filter((e) => e.id !== scope.role && !(e.id === 'exporter' && scope.invoiceValue)).map((e) => e.amount);

  /* Requests: all for the exporter; the ones a provider was invited to, with only its quote. */
  const requests: KRequest[] = [];
  const otherQuotes: string[] = [];
  if (scope.bids !== 'none') {
    for (const r of snap.requests) {
      const invited = scope.bids === 'all' || r.seats.includes(scope.seat as PersonaId);
      if (!invited) continue;
      const stage = requestStage(r, snap.tasks, snap.nowMs);
      const quotes: KQuote[] = [];
      let declined = 0;
      let myOutcome: KRequest['myOutcome'] = scope.bids === 'own' ? 'not quoted' : undefined;
      for (const x of r.responses) {
        if (x.kind === 'decline') declined++;
        if (x.kind !== 'quote' || x.amount == null || !x.currency) continue;
        const own = x.seat === scope.seat || x.fromName === scope.org;
        const amount = formatMoney(x.amount, x.currency);
        if (scope.bids === 'own' && !own) {
          otherQuotes.push(amount);
          continue;
        }
        const n = normalise({ at: x.at, validHours: x.validHours, amount: x.amount, currency: x.currency }, snap.nowMs, r.contract);
        const won = r.status === 'awarded' && r.awardedTo === x.fromName;
        if (own) myOutcome = won ? 'won' : r.status === 'awarded' ? 'lost' : 'open';
        quotes.push({ from: x.fromName, amount, usd: Math.round(n.usd), vsContract: n.deltaUsd == null ? null : Math.round(n.deltaUsd), transitDays: x.transitDays, valid: r.status === 'open' ? (n.lapsed ? 'lapsed' : `${Math.round(n.validFor)} h left`) : '—', simulated: x.simulated, mine: own, won });
      }
      requests.push({
        id: r.id,
        ref: r.ref,
        service: SERVICE_META[r.service].label,
        route: `${r.from} → ${r.to}`,
        stage,
        stageLabel: STAGE_LABEL[stage],
        quotes: quotes.sort((a, b) => a.usd - b.usd),
        declined: scope.bids === 'all' ? declined : 0,
        awardedTo: scope.bids === 'all' || myOutcome === 'won' ? r.awardedTo : r.status === 'awarded' ? 'another provider' : undefined,
        contract: scope.bids === 'all' && r.contract ? formatMoney(r.contract.amount, r.contract.currency) : undefined,
        myOutcome,
      });
    }
  }

  /* Tasks: the exporter sees every task on its shipment; a partner its own; the driver its trip. */
  const tasks: KTask[] = [];
  if (scope.seat === 'driver') {
    const gate = sc.byId.gateIn;
    if (!isDoneAt(gate, nowH, nowH)) tasks.push({ id: 'drv_gate', title: 'Drive to JNPT Gate 4 and tap “I’m at Gate 4” with a photo of the seal', assignee: 'driver', assigneeLabel: 'Driver', status: 'in_progress', dueH: gate.plannedH, due: formatStamp(gate.plannedH), overdue: nowH > gate.plannedH, mine: true });
  } else {
    for (const t of snap.tasks) {
      if (scope.role !== 'exporter' && t.assignee !== scope.role) continue;
      const dueH = (t.dueAt - snap.nowMs) / H + nowH;
      tasks.push({ id: t.id, title: t.title, assignee: t.assignee, assigneeLabel: ROLE_LABEL[t.assignee], status: t.status.replace('_', ' '), dueH, due: formatStamp(dueH), overdue: t.status !== 'done' && t.dueAt < snap.nowMs, mine: mine(t.assignee) });
    }
  }

  const notices = snap.notices
    .filter((n) => (scope.seat === 'driver' ? false : n.to.length === 0 || n.to.includes(scope.role)))
    .map((n) => ({ title: n.title, body: n.body, kind: n.kind, agoH: Math.max(0, (snap.nowMs - n.at) / H) }))
    .sort((a, b) => a.agoH - b.agoH);

  /* The record, scoped. */
  const TRIP = new Set(['trip.dispatched', 'trip.stuck', 'gate.in', 'ewb.generated', 'container.stuffed']);
  const events: KEvent[] = snap.events
    .filter((e) => {
      if (scope.record === 'all') return true;
      if (e.shipmentId !== FLAGSHIP) return false;
      if (trip) return TRIP.has(e.type);
      if (e.type.startsWith('escrow.')) return e.actor.seat === scope.seat || e.summary.includes(scope.org);
      if (e.type.startsWith('request.')) {
        if (!requests.some((r) => e.summary.includes(r.ref))) return false;
        // A provider sees the request being raised or withdrawn, and only its own answers and wins.
        if (e.type === 'request.created' || e.type === 'request.cancelled' || e.type === 'request.expired') return true;
        return e.summary.includes(scope.org) || e.actor.org === scope.org;
      }
      if (e.type === 'orders.imported' || e.type === 'readiness.checked') return false;
      if (e.type.startsWith('task.')) return e.summary.includes(ROLE_LABEL[scope.role]) || e.actor.seat === scope.seat;
      return true;
    })
    .map((e) => ({
      seq: e.seq,
      type: e.type,
      at: formatStamp(nowH + (e.occurredAt - snap.nowMs) / H),
      agoH: (snap.nowMs - e.occurredAt) / H,
      summary: e.summary,
      by: e.actor.agent ? `${e.actor.org} · ${e.actor.agent} agent` : e.actor.org,
      proof: e.evidence[0] ? `${e.evidence[0].label ?? e.evidence[0].kind} · sha256 ${e.evidence[0].sha256.slice(0, 10)}` : null,
      hash: e.hash,
    }));

  const parties = (['exporter', 'forwarder', 'broker', 'transporter'] as Role[]).map((r) => ({ role: r, label: ROLE_LABEL[r], org: ROLES[r].org, person: r === 'transporter' ? 'Sunil Jadhav (dispatch) · Ramesh Patil (driver)' : ROLES[r].person, part: PART[r] }));

  const secrets = secretsFor(scope, [...otherAmounts, ...otherQuotes]);

  return {
    scope,
    nowH,
    asOf: formatStamp(nowH),
    shipment,
    position,
    progress: { done: done.length, total: sc.milestones.length, current: last?.label ?? 'Not started', next: pending[0]?.label ?? null },
    milestones,
    baton: { role: baton.role, label: ROLE_LABEL[baton.role], party: ROLES[baton.role].org, task: baton.task, mine: mine(baton.role) },
    chain,
    times,
    legs,
    co2Kg: Math.round(sc.co2Kg),
    risks: risks.sort((a, b) => rank(a.level) - rank(b.level)),
    docs,
    hiddenDocs: DOCUMENTS.length - docs.length,
    mismatch,
    payouts,
    requests,
    tasks: tasks.sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.dueH - b.dueH),
    notices,
    events,
    parties,
    portfolio: scope.portfolio ? snap.portfolio : [],
    chainCheck: snap.chain,
    secrets,
  };
}

const rank = (l: KRisk['level']) => (l === 'high' ? 0 : l === 'medium' ? 1 : 2);

function legLabel(routeId: string, mode: string, group: string): string {
  if (mode === 'road' && group === 'origin') return 'Truck · Chakan → JNPT';
  if (mode === 'sea') return routeId.includes('cape') ? 'Sea · JNPT → Rotterdam via the Cape' : 'Sea · JNPT → Rotterdam';
  if (mode === 'rail') return 'Rail · Rotterdam → Duisburg';
  if (mode === 'air') return 'Air leg';
  return `${mode[0].toUpperCase()}${mode.slice(1)} · ${group}`;
}

/* --- The model's view ---------------------------------------------------------------- */

/**
 * The pack as compact text, for the local model. Built only from the scoped pack, so a
 * field the seat cannot see is not in it at all, not merely hidden.
 */
export function factsText(k: Knowledge): string {
  const L: string[] = [];
  const s = k.shipment;
  L.push(`AS OF: ${k.asOf} IST`);
  L.push(`SHIPMENT ${s.id}: container ${s.container} (${s.equipment}), seal ${s.seal}; ${s.cargo}; HS ${s.hs}; ${s.packages}; gross ${s.grossKg.toLocaleString('en-IN')} kg; ${s.incoterm}; vessel ${s.vessel}; truck ${s.truck}, driver ${s.driver}; consignee ${s.consignee}.`);
  if (s.invoiceValue) L.push(`INVOICE VALUE: ${s.invoiceValue}`);
  if (s.shippingBill) L.push(`SHIPPING BILL: ${s.shippingBill}`);
  if (s.ewayBill) L.push(`E-WAY BILL: ${s.ewayBill}`);
  L.push(`ROUTE: ${s.route}`);
  L.push(`POSITION: ${k.position.text}. Lamps ${k.progress.done}/${k.progress.total}; last done: ${k.progress.current}; next: ${k.progress.next ?? 'none'}.`);
  L.push(`BATON: ${k.baton.label} (${k.baton.party}) — ${k.baton.task}.${k.baton.mine ? ' That is the asking seat.' : ''}`);
  const t = k.times;
  L.push(`TIMES: gate-in JNPT ${formatStamp(t.gateInH)}; vessel cut-off ${t.cutoffH != null ? formatStamp(t.cutoffH) : 'n/a'}; arrive Rotterdam ${formatStamp(t.ataH)}; deliver Duisburg ${formatStamp(t.deliveredH)} (${t.slipH > 0.5 ? `${formatDuration(t.slipH)} late against plan` : 'on plan'}).${t.rolled ? ' ROLLED to next sailing.' : ''}`);
  L.push('MILESTONES (label | owner | state | time):');
  for (const m of k.milestones) L.push(`- ${m.label} | ${m.ownerLabel} | ${m.lamp}${m.actual ? ' (done)' : ''} | ${m.at}${m.note ? ` | ${m.note}` : ''}`);
  if (k.risks.length) {
    L.push('RISKS:');
    for (const r of k.risks) L.push(`- [${r.level}] ${r.title}: ${r.detail}`);
  }
  L.push('DOCUMENTS this seat can open (name | ref | access | state):');
  for (const d of k.docs) L.push(`- ${d.name} | ${d.ref} | ${d.access} | ${d.state}`);
  if (k.mismatch) L.push(`DOCUMENT CHECK: gross weight ${k.mismatch.values.map((v) => `${v.doc} ${v.value}`).join(', ')}. ${k.mismatch.open ? 'OPEN mismatch.' : 'Reconciled.'} ${k.mismatch.fix}`);
  if (k.payouts.length) {
    L.push('PAYOUTS held in escrow (party | amount | released when | status):');
    for (const p of k.payouts) L.push(`- ${p.party}${p.mine ? ' (asking seat)' : ''} | ${p.amount} | ${p.when} | ${p.status}`);
  }
  if (k.requests.length) {
    L.push('SERVICE REQUESTS:');
    for (const r of k.requests) {
      L.push(`- ${r.ref} ${r.service} ${r.route} | stage ${r.stageLabel}${r.awardedTo ? ` | awarded to ${r.awardedTo}` : ''}${r.contract ? ` | contract ${r.contract}` : ''}${r.myOutcome ? ` | asking seat's quote: ${r.myOutcome}` : ''}`);
      for (const q of r.quotes) L.push(`  · ${q.from}: ${q.amount} (≈$${q.usd.toLocaleString('en-US')}${q.vsContract != null ? `, ${q.vsContract >= 0 ? '+' : ''}$${q.vsContract} vs contract` : ''}${q.transitDays ? `, ${q.transitDays} d transit` : ''}, ${q.valid}${q.won ? ', WON' : ''}${q.simulated ? ', simulated reply' : ''})`);
    }
  }
  if (k.tasks.length) {
    L.push('TASKS (title | assignee | status | due):');
    for (const x of k.tasks) L.push(`- ${x.title} | ${x.assigneeLabel} | ${x.status}${x.overdue ? ' OVERDUE' : ''} | ${x.due}`);
  }
  if (k.notices.length) {
    L.push('NOTICES:');
    for (const n of k.notices.slice(0, 5)) L.push(`- (${n.kind}, ${Math.round(n.agoH)} h ago) ${n.title}: ${n.body}`);
  }
  L.push('RECENT RECORD EVENTS (newest first):');
  for (const e of k.events.slice(-10).reverse()) L.push(`- #${e.seq} ${e.at}: ${e.summary}${e.proof ? ` [proof: ${e.proof}]` : ''}`);
  L.push('PARTIES:');
  for (const p of k.parties) L.push(`- ${p.label}: ${p.org}, ${p.person}. ${p.part}`);
  if (k.portfolio.length) {
    L.push('OTHER SHIPMENTS:');
    for (const p of k.portfolio) L.push(`- ${p.id} ${p.route} (${p.cargo}) | lamps ${p.done}/${p.total} | baton ${ROLE_LABEL[p.holder]} | delivery ${formatStamp(p.deliveredH)}${p.rolled ? ' | ROLLED' : ''}`);
  }
  L.push(`CO2e: ${(k.co2Kg / 1000).toFixed(2)} t for the whole journey.`);
  return L.join('\n');
}

export function withheldText(k: Knowledge): string {
  return k.scope.withheld.map((w) => `- ${w}`).join('\n');
}

export const milestoneById = (id: string) => MILESTONES.find((m) => m.id === id);
