/**
 * The collaboration layer: who is signed in, what they asked each other for, what they
 * were assigned, what they shared, and what they have not read yet.
 *
 * This is the part of PS1 the shipment engine does not cover: service requests and
 * quotes between an exporter and providers, tasks a party acknowledges and closes,
 * documents shared with named parties and an access log, reminders and exception
 * notifications, and orders imported from an ERP or a spreadsheet.
 *
 * It persists to localStorage, so a reload (or a second tab signed in as another seat)
 * keeps the same record. `CollabTransport` below is the seam for a real API.
 */
import { initialSeat, rememberSeat } from '@/lib/session';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { PROVIDERS, providerCurrency } from '@/data/providers';
import { ROLES, type Role } from '@/data/shipment';
import { formatMoney, usdIn, type Currency } from '@/lib/money';
import { emit, useRecord } from '@/store/record';
import type { EventDraft } from '@/lib/record';

/* --- Personas ------------------------------------------------------------------------ */

export type PersonaId = Role | 'driver';

export interface Persona {
  id: PersonaId;
  /** The shipment role this seat acts as. */
  role: Role;
  person: string;
  org: string;
  title: string;
  initials: string;
  /** One line: what this seat is for. */
  seat: string;
  /** What only this seat can do. */
  levers: string[];
}

export const PERSONAS: Persona[] = [
  {
    id: 'exporter',
    role: 'exporter',
    person: ROLES.exporter.person,
    org: ROLES.exporter.org,
    title: ROLES.exporter.title,
    initials: ROLES.exporter.initials,
    seat: 'Owns the shipment record. Requests services, awards partners, approves documents.',
    levers: ['Request quotes', 'Award partners', 'Fix documents', 'Present the LC'],
  },
  {
    id: 'forwarder',
    role: 'forwarder',
    person: ROLES.forwarder.person,
    org: ROLES.forwarder.org,
    title: ROLES.forwarder.title,
    initials: ROLES.forwarder.initials,
    seat: 'Books the ocean leg. Quotes freight, files VGM, issues the e-BL.',
    levers: ['Quote freight', 'Submit VGM', 'Issue e-BL'],
  },
  {
    id: 'broker',
    role: 'broker',
    person: ROLES.broker.person,
    org: ROLES.broker.org,
    title: ROLES.broker.title,
    initials: ROLES.broker.initials,
    seat: 'Clears export customs at JNPT. Files the shipping bill and secures LEO.',
    levers: ['Quote clearance', 'File shipping bill', 'Secure LEO'],
  },
  {
    id: 'transporter',
    role: 'transporter',
    person: 'Sunil Jadhav',
    org: ROLES.transporter.org,
    title: 'Fleet Dispatcher · Chakan',
    initials: 'SJ',
    seat: 'Runs the first mile. Quotes trucks, dispatches, proves gate-in.',
    levers: ['Quote trucks', 'Dispatch', 'Prove gate-in'],
  },
  {
    id: 'driver',
    role: 'transporter',
    person: ROLES.transporter.person,
    org: ROLES.transporter.org,
    title: ROLES.transporter.title,
    initials: ROLES.transporter.initials,
    seat: 'On the road with the box. No app to install: one magic link.',
    levers: ['Confirm pickup', 'Report a hazard', 'Confirm gate-in'],
  },
];

export const PERSONA_BY_ID = Object.fromEntries(PERSONAS.map((p) => [p.id, p])) as Record<PersonaId, Persona>;

/* --- Service requests ---------------------------------------------------------------- */

export type ServiceKind = 'ocean_freight' | 'air_freight' | 'customs_clearance' | 'transport' | 'warehousing';

export const SERVICE_META: Record<ServiceKind, { label: string; role: Role | null; provider: string[]; unit: string }> = {
  ocean_freight: { label: 'Ocean freight', role: 'forwarder', provider: ['forwarder', 'shipping_line'], unit: 'per container' },
  air_freight: { label: 'Air freight', role: 'forwarder', provider: ['forwarder'], unit: 'per shipment' },
  customs_clearance: { label: 'Export customs clearance', role: 'broker', provider: ['customs_broker'], unit: 'per shipment' },
  transport: { label: 'Road transport', role: 'transporter', provider: ['transporter'], unit: 'per truck' },
  warehousing: { label: 'Warehousing', role: null, provider: ['warehouse'], unit: 'per tonne-month' },
};

/** The currency a service is bought in on this desk. */
export const SERVICE_CURRENCY: Record<ServiceKind, Currency> = { ocean_freight: 'USD', air_freight: 'USD', customs_clearance: 'INR', transport: 'INR', warehousing: 'EUR' };

export type ResponseKind = 'quote' | 'decline' | 'query';

export interface RequestResponse {
  id: string;
  /** A provider id from data/providers, or the org of a signed-in seat. */
  from: string;
  fromName: string;
  /** Set when a signed-in seat answered (not the simulated network). */
  seat?: PersonaId;
  kind: ResponseKind;
  amount?: number;
  currency?: Currency;
  transitDays?: number;
  note: string;
  at: number;
  simulated: boolean;
  /** How long the quote holds, in hours (default 48). */
  validHours?: number;
}

export interface ServiceRequest {
  id: string;
  ref: string;
  shipmentRef: string;
  service: ServiceKind;
  from: string;
  to: string;
  cargo: string;
  weightT: number;
  readyDate: string;
  notes: string;
  createdAt: number;
  /** Providers invited from the directory. */
  invited: string[];
  /** Which signed-in seats can answer it. */
  seats: PersonaId[];
  status: 'open' | 'awarded' | 'cancelled';
  awardedTo?: string;
  responses: RequestResponse[];
  /** Hours the request stays open for answers (default 72). */
  openHours?: number;
  /** The exporter's contracted rate on this lane, for the delta column. */
  contract?: { amount: number; currency: Currency };
}

/* --- Tasks --------------------------------------------------------------------------- */

export type TaskStatus = 'assigned' | 'acknowledged' | 'in_progress' | 'done' | 'query';

export interface TaskNote {
  by: PersonaId;
  text: string;
  at: number;
}

export interface Task {
  id: string;
  shipmentRef: string;
  title: string;
  detail: string;
  assignee: Role;
  createdBy: PersonaId;
  createdAt: number;
  dueAt: number;
  status: TaskStatus;
  notes: TaskNote[];
  /** The request whose award opened this task. */
  requestId?: string;
}

/* --- Shared documents ---------------------------------------------------------------- */

export type DocKind = 'Commercial invoice' | 'Packing list' | 'Shipping instructions' | 'Shipping bill' | 'Transport document' | 'Certificate of origin' | 'Other';
export const DOC_KINDS: DocKind[] = ['Commercial invoice', 'Packing list', 'Shipping instructions', 'Shipping bill', 'Transport document', 'Certificate of origin', 'Other'];

export interface AccessEntry {
  by: PersonaId;
  action: 'uploaded' | 'viewed' | 'downloaded' | 'shared' | 'revoked';
  at: number;
  detail?: string;
}

export interface SharedDoc {
  id: string;
  name: string;
  kind: DocKind;
  sizeBytes: number;
  mime: string;
  shipmentRef: string;
  uploadedBy: PersonaId;
  sharedWith: Role[];
  at: number;
  sha256: string;
  /** Kept only for small files, so localStorage does not overflow. */
  dataUrl?: string;
  log: AccessEntry[];
}

/* --- Notifications ------------------------------------------------------------------- */

export type NoteKind = 'exception' | 'reminder' | 'request' | 'update';

export interface Notice {
  id: string;
  at: number;
  kind: NoteKind;
  title: string;
  body: string;
  /** Seats that should see it; empty means everyone. */
  to: Role[];
  link?: string;
  readBy: PersonaId[];
}

/* --- ERP and spreadsheet imports ----------------------------------------------------- */

export interface ImportedOrder {
  id: string;
  po: string;
  buyer: string;
  product: string;
  hs: string;
  qty: number;
  weightKg: number;
  value: number;
  currency: string;
  destination: string;
  readyDate: string;
  container?: string;
  source: string;
  at: number;
  requested?: boolean;
}

export interface Connector {
  id: string;
  name: string;
  kind: 'ERP' | 'Accounting' | 'TMS' | 'Carrier' | 'Spreadsheet';
  method: string;
  /** `proposed`: designed but not built; shown with a link to its design, never "connected". */
  status: 'connected' | 'available' | 'syncing' | 'proposed';
  doc?: string;
  lastSync?: number;
  records?: number;
}

const CONNECTORS: Connector[] = [
  { id: 'tally', name: 'Tally Prime', kind: 'Accounting', method: 'XML over ODBC bridge', status: 'connected', lastSync: Date.now() - 42 * 60_000, records: 128 },
  { id: 'sapb1', name: 'SAP Business One', kind: 'ERP', method: 'Service Layer REST', status: 'available' },
  { id: 'zoho', name: 'Zoho Books', kind: 'Accounting', method: 'OAuth 2.0 REST', status: 'available' },
  { id: 'odoo', name: 'Odoo', kind: 'ERP', method: 'JSON-RPC', status: 'available' },
  { id: 'dcsa', name: 'Carrier track & trace', kind: 'Carrier', method: 'DCSA T&T 2.2 webhooks', status: 'connected', lastSync: Date.now() - 6 * 60_000, records: 31 },
  { id: 'csv', name: 'Excel / CSV upload', kind: 'Spreadsheet', method: 'Assisted import with column mapping', status: 'available' },
  // Proposed, not built: see docs/strategy/INTEGRATION-BLUEPRINT.md. API scope is to be confirmed with Softlink.
  { id: 'logisys', name: 'Logi-Sys (Softlink Global)', kind: 'TMS', method: 'Shared jobs by file exchange, then API', status: 'proposed', doc: 'https://github.com/vizsh/OneShipment/blob/main/docs/strategy/SOFTLINK-GLOBAL.md' },
];

/* --- Store --------------------------------------------------------------------------- */

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
const H = 3_600_000;

function seedRequests(now: number): ServiceRequest[] {
  return [
    {
      id: 'req_seed_ocean',
      ref: 'RFQ-0482-OF',
      shipmentRef: 'SHP-2611-0482',
      service: 'ocean_freight',
      from: 'Nhava Sheva (INNSA)',
      to: 'Rotterdam (NLRTM)',
      cargo: 'Transmission shafts, 36 pallets, 1 × 40′ HC',
      weightT: 12.85,
      readyDate: '2026-12-14',
      notes: 'Cutoff for MV Konkan Meridian 047W. CIF Rotterdam.',
      createdAt: now - 30 * H,
      invited: ['fw-arabian', 'fw-coastline', 'fw-meridian'],
      seats: ['forwarder'],
      status: 'awarded',
      awardedTo: 'Arabian Gateway Logistics',
      contract: { amount: 2300, currency: 'USD' },
      responses: [
        { id: 'rs1', from: 'Arabian Gateway Logistics', fromName: 'Arabian Gateway Logistics', seat: 'forwarder', kind: 'quote', amount: 2140, currency: 'USD', transitDays: 24, note: 'Space confirmed on 047W, free time 7 days at POD.', at: now - 27 * H, simulated: false, validHours: 48 },
        { id: 'rs2', from: 'fw-coastline', fromName: 'Coastline Cargo Movers', kind: 'quote', amount: 2390, currency: 'USD', transitDays: 26, note: 'Simulated partner response · via Colombo transhipment.', at: now - 26 * H, simulated: true, validHours: 36 },
      ],
    },
    {
      id: 'req_seed_wh',
      ref: 'RFQ-0482-WH',
      shipmentRef: 'SHP-2611-0482',
      service: 'warehousing',
      from: 'Duisburg (DEDUI)',
      to: 'Duisburg (DEDUI)',
      cargo: '36 pallets, racked, 30 days',
      weightT: 12.85,
      readyDate: '2027-01-02',
      notes: 'Bonded not required. Cross-dock to consignee DC.',
      createdAt: now - 4 * H,
      invited: [],
      seats: [],
      status: 'open',
      responses: [],
    },
  ];
}

function seedTasks(now: number): Task[] {
  return [
    { id: 'tsk_book', requestId: 'req_seed_ocean', shipmentRef: 'SHP-2611-0482', title: 'Confirm booking for RFQ-0482-OF', detail: 'Ocean freight, Nhava Sheva (INNSA) → Rotterdam (NLRTM). MV Konkan Meridian 047W.', assignee: 'forwarder', createdBy: 'exporter', createdAt: now - 25 * H, dueAt: now - 1 * H, status: 'done', notes: [{ by: 'forwarder', text: 'Booking 047W confirmed by the line.', at: now - 24 * H }] },
    { id: 'tsk_vgm', shipmentRef: 'SHP-2611-0482', title: 'Submit VGM before the vessel cutoff', detail: 'Weighbridge WB-03 read 12,846 kg. Method 1 certificate attached to the e-BL draft.', assignee: 'forwarder', createdBy: 'exporter', createdAt: now - 20 * H, dueAt: now + 30 * H, status: 'acknowledged', notes: [{ by: 'forwarder', text: 'Acknowledged. Will file once the box gates in.', at: now - 19 * H }] },
    { id: 'tsk_sb', shipmentRef: 'SHP-2611-0482', title: 'File the shipping bill on ICEGATE', detail: 'Use the reconciled invoice (12,850 kg). HS 8708.40, CIF Rotterdam.', assignee: 'broker', createdBy: 'exporter', createdAt: now - 18 * H, dueAt: now + 6 * H, status: 'assigned', notes: [] },
    { id: 'tsk_eway', shipmentRef: 'SHP-2611-0482', title: 'Generate the e-Way bill for MH12 TX 4471', detail: 'Invoice value above ₹50,000. Part B with the vehicle number.', assignee: 'transporter', createdBy: 'exporter', createdAt: now - 26 * H, dueAt: now - 22 * H, status: 'done', notes: [{ by: 'transporter', text: 'EWB generated, valid 3 days.', at: now - 23 * H }] },
    { id: 'tsk_coo', shipmentRef: 'SHP-2611-0482', title: 'Upload the certificate of origin', detail: 'Non-preferential, from the export promotion council.', assignee: 'exporter', createdBy: 'broker', createdAt: now - 8 * H, dueAt: now + 18 * H, status: 'assigned', notes: [] },
  ];
}

function seedNotices(now: number): Notice[] {
  return [
    { id: 'n1', at: now - 2 * H, kind: 'exception', title: 'Gross weight mismatch on SHP-2611-0482', body: 'Invoice 12,400 kg against packing list 12,850 kg. Customs filing is blocked until it is reconciled.', to: ['exporter', 'broker'], link: '/documents', readBy: [] },
    { id: 'n2', at: now - 1 * H, kind: 'reminder', title: 'Shipping bill due in 6 hours', body: 'Nhava Sheva Clearing House has not acknowledged the filing task yet.', to: ['broker', 'exporter'], link: '/requests', readBy: [] },
    { id: 'n3', at: now - 3.5 * H, kind: 'request', title: 'New request: warehousing at Duisburg', body: 'Deccan Precision is asking for 30 days of racked space for 36 pallets.', to: ['exporter'], link: '/requests', readBy: [] },
    { id: 'n4', at: now - 5 * H, kind: 'update', title: 'Truck departed Chakan', body: 'MH12 TX 4471 left the factory at 06:10 IST. FASTag read at Talegaon toll.', to: [], link: '/', readBy: [] },
  ];
}

export interface CollabState {
  persona: PersonaId | null;
  tourStep: number | null;
  requests: ServiceRequest[];
  tasks: Task[];
  docs: SharedDoc[];
  notices: Notice[];
  orders: ImportedOrder[];
  connectors: Connector[];

  signIn: (p: PersonaId) => void;
  signOut: () => void;
  setTour: (step: number | null) => void;

  createRequest: (r: Omit<ServiceRequest, 'id' | 'ref' | 'createdAt' | 'status' | 'responses'>) => string;
  respond: (requestId: string, r: Omit<RequestResponse, 'id' | 'at'>) => void;
  award: (requestId: string, from: string) => void;
  cancelRequest: (requestId: string) => void;

  createTask: (t: Omit<Task, 'id' | 'createdAt' | 'status' | 'notes'>) => void;
  setTaskStatus: (id: string, status: TaskStatus, note?: string) => void;
  noteTask: (id: string, text: string) => void;

  addDoc: (d: Omit<SharedDoc, 'id' | 'at' | 'log'>) => void;
  shareDoc: (id: string, roles: Role[]) => void;
  logAccess: (id: string, action: AccessEntry['action']) => void;
  removeDoc: (id: string) => void;

  notify: (n: Omit<Notice, 'id' | 'at' | 'readBy'>) => void;
  markRead: (ids?: string[]) => void;

  importOrders: (rows: Omit<ImportedOrder, 'id' | 'at'>[]) => number;
  markOrderRequested: (id: string) => void;
  setConnector: (id: string, patch: Partial<Connector>) => void;
  resetCollab: () => void;
}

function fresh() {
  const now = Date.now();
  return {
    requests: seedRequests(now),
    tasks: seedTasks(now),
    docs: [] as SharedDoc[],
    notices: seedNotices(now),
    orders: [] as ImportedOrder[],
    connectors: CONNECTORS,
  };
}

/** Pick a plausible simulated quote from a provider's own (demo) price band. */
function simulatedQuote(providerId: string, service: ServiceKind): RequestResponse | null {
  const p = PROVIDERS.find((x) => x.id === providerId);
  if (!p) return null;
  const roll = (p.id.charCodeAt(p.id.length - 1) % 7) / 7;
  const declined = roll > 0.82;
  return {
    id: uid('rs'),
    from: p.id,
    fromName: p.name,
    kind: declined ? 'decline' : 'quote',
    amount: declined ? undefined : Math.round(usdIn(p.price.low + (p.price.high - p.price.low) * roll, providerCurrency(p))),
    currency: providerCurrency(p),
    transitDays: declined ? undefined : p.transitDays,
    note: declined ? 'Simulated partner response · no capacity for this date.' : `Simulated partner response · ${SERVICE_META[service].unit}, indicative.`,
    at: Date.now(),
    simulated: true,
    validHours: declined ? undefined : 24 + Math.round(roll * 48),
  };
}

/* --- Record events ------------------------------------------------------------------ */

const orgOf = (p: PersonaId | null | undefined) => (p ? PERSONA_BY_ID[p].org : ROLES.exporter.org);

function reqDraft(shipmentId: string, type: EventDraft['type'], ref: string, summary: string, by: PersonaId | null, payload: EventDraft['payload'] = {}, at = Date.now()): EventDraft {
  return { shipmentId, type, occurredAt: at, actor: { org: orgOf(by), seat: by ?? 'exporter' }, source: { system: 'requests', ref }, payload, summary };
}

function answerDraft(shipmentId: string, ref: string, r: RequestResponse): EventDraft {
  const what = r.kind === 'quote' ? `quoted ${r.amount !== undefined ? formatMoney(r.amount, r.currency ?? 'INR') : ''}${r.transitDays ? `, ${r.transitDays} days` : ''}` : r.kind === 'decline' ? 'declined' : 'asked a question';
  return {
    shipmentId,
    type: r.kind === 'quote' ? 'request.quoted' : r.kind === 'decline' ? 'request.declined' : 'request.queried',
    occurredAt: r.at,
    actor: { org: r.fromName, seat: r.seat ?? 'external' },
    source: { system: r.simulated ? 'simulated-transport' : 'seat', ref: `${ref}:${r.from}:${r.id}` },
    payload: { kind: r.kind, ...(r.amount !== undefined ? { amount: r.amount, currency: r.currency ?? 'INR' } : {}), ...(r.validHours ? { validHours: r.validHours } : {}) },
    summary: `${r.fromName} ${what} on ${ref}.${r.simulated ? ' Simulated reply.' : ''}`,
  };
}

function taskDraft(shipmentId: string, ref: string, type: EventDraft['type'], summary: string, by: PersonaId, payload: EventDraft['payload'] = {}, at = Date.now()): EventDraft {
  return { shipmentId, type, occurredAt: at, actor: { org: orgOf(by), seat: by }, source: { system: 'tasks', ref }, payload, summary };
}

/** History saved before this session (requests, answers, tasks) goes onto the record in time order. */
function backfillRecord(s: Pick<CollabState, 'requests' | 'tasks'>) {
  const drafts: EventDraft[] = [];
  for (const r of s.requests) {
    drafts.push(reqDraft(r.shipmentRef, 'request.created', r.ref, `${r.ref} raised: ${SERVICE_META[r.service].label}, ${r.from} → ${r.to}.`, 'exporter', { service: r.service }, r.createdAt));
    for (const x of r.responses) drafts.push(answerDraft(r.shipmentRef, r.ref, x));
    const win = r.responses.find((x) => x.fromName === r.awardedTo);
    if (r.status === 'awarded') drafts.push(reqDraft(r.shipmentRef, 'request.awarded', r.ref, `${r.ref} awarded to ${r.awardedTo}.`, 'exporter', { awardedTo: r.awardedTo ?? '' }, (win?.at ?? r.createdAt) + 30 * 60_000));
  }
  for (const t of s.tasks) {
    drafts.push(taskDraft(t.shipmentRef, t.id, 'task.assigned', `Task for ${ROLES[t.assignee].label}: ${t.title}.`, t.createdBy, { assignee: t.assignee }, t.createdAt));
    t.notes.forEach((n, i) => drafts.push(taskDraft(t.shipmentRef, `${t.id}:note:${i}`, 'task.updated', `${PERSONA_BY_ID[n.by].org}: ${n.text}`, n.by, {}, n.at)));
  }
  useRecord.getState().backfill(drafts);
}

export const useCollab = create<CollabState>()(
  persist(
    (set, get) => ({
      persona: initialSeat(),
      tourStep: null,
      ...fresh(),

      signIn: (p) => set({ persona: p }),
      signOut: () => set({ persona: null, tourStep: null }),
      setTour: (step) => set({ tourStep: step }),

      createRequest: (r) => {
        const id = uid('req');
        const n = get().requests.length + 1;
        const ref = `RFQ-${String(1000 + n).slice(-4)}-${r.service === 'customs_clearance' ? 'CH' : r.service === 'transport' ? 'TR' : r.service === 'warehousing' ? 'WH' : r.service === 'air_freight' ? 'AF' : 'OF'}`;
        set((s) => ({
          requests: [{ ...r, id, ref, createdAt: Date.now(), status: 'open', responses: [] }, ...s.requests],
        }));
        const role = SERVICE_META[r.service].role;
        emit(reqDraft(r.shipmentRef, 'request.created', ref, `${ref} raised: ${SERVICE_META[r.service].label}, ${r.from} → ${r.to}, ${r.cargo}. Sent to ${r.invited.length + (role ? 1 : 0)} provider(s).`, get().persona, { service: r.service, invited: r.invited.length }));
        get().notify({ kind: 'request', title: `New request ${ref}: ${SERVICE_META[r.service].label}`, body: `${r.from} → ${r.to} · ${r.cargo}`, to: role ? [role] : [], link: '/requests' });
        // The simulated network answers over the next few seconds, one invitee at a time.
        r.invited.forEach((pid, i) => {
          setTimeout(() => {
            const q = simulatedQuote(pid, r.service);
            if (q && get().requests.find((x) => x.id === id)?.status === 'open') {
              set((s) => ({ requests: s.requests.map((x) => (x.id === id ? { ...x, responses: [...x.responses, q] } : x)) }));
              emit(answerDraft(r.shipmentRef, ref, q));
            }
          }, 2200 + i * 1700);
        });
        return id;
      },

      respond: (requestId, r) => {
        const req = get().requests.find((x) => x.id === requestId);
        set((s) => ({
          requests: s.requests.map((x) => (x.id === requestId ? { ...x, responses: [...x.responses.filter((y) => !(r.seat && y.seat === r.seat)), { ...r, id: uid('rs'), at: Date.now() }] } : x)),
        }));
        if (req) emit(answerDraft(req.shipmentRef, req.ref, { ...r, id: `${r.seat ?? r.from}:${Date.now()}`, at: Date.now() }));
        if (req) get().notify({ kind: 'request', title: `${r.fromName} ${r.kind === 'quote' ? 'quoted' : r.kind === 'decline' ? 'declined' : 'asked a question on'} ${req.ref}`, body: r.kind === 'quote' && r.amount ? `${r.currency} ${r.amount.toLocaleString('en-IN')}${r.transitDays ? ` · ${r.transitDays} days` : ''}. ${r.note}` : r.note, to: ['exporter'], link: '/requests' });
      },

      award: (requestId, from) => {
        const req = get().requests.find((x) => x.id === requestId);
        if (!req || req.status !== 'open') return;
        set((s) => ({ requests: s.requests.map((x) => (x.id === requestId ? { ...x, status: 'awarded', awardedTo: from } : x)) }));
        const win = req.responses.find((x) => x.kind === 'quote' && x.fromName === from);
        const losers = req.responses.filter((x) => x.kind === 'quote' && x.fromName !== from);
        const fee = win?.amount ? formatMoney(win.amount, win.currency ?? 'INR') : 'the agreed fee';
        const role = SERVICE_META[req.service].role;
        // What an award triggers (doc §5.3): the fee held, a task for the winner, the others told.
        emit(reqDraft(req.shipmentRef, 'request.awarded', req.ref, `${req.ref} awarded to ${from} at ${fee}. ${losers.length} other provider(s) told it closed.`, get().persona, { awardedTo: from, fee, losers: losers.length }));
        emit({ ...reqDraft(req.shipmentRef, 'escrow.held', req.ref, `${fee} held in escrow for ${from}, released when the work is proven.`, null, { amount: fee, payee: from }), actor: { org: 'One Shipment', seat: 'platform', agent: 'finance' }, source: { system: 'escrow-rule', ref: `${req.ref}:hold` } });
        get().notify({ kind: 'update', title: `${req.ref} awarded to ${from}`, body: `${SERVICE_META[req.service].label} for ${req.shipmentRef} at ${fee}. The fee is held in escrow and a task was opened for ${from}.`, to: [], link: '/requests' });
        const lostSeats = losers.filter((x) => x.seat).map((x) => PERSONA_BY_ID[x.seat!].role);
        if (losers.length) get().notify({ kind: 'update', title: `${req.ref} closed`, body: `Thank you for quoting. The exporter awarded this request to another provider.${losers.some((x) => x.simulated) ? ' Simulated providers were told the same.' : ''}`, to: lostSeats.length ? lostSeats : ['exporter'], link: '/requests' });
        if (role) get().createTask({ requestId, shipmentRef: req.shipmentRef, title: `Confirm booking for ${req.ref}`, detail: `${SERVICE_META[req.service].label}, ${req.from} → ${req.to}. Ready ${req.readyDate}. Fee ${fee} held in escrow.`, assignee: role, createdBy: 'exporter', dueAt: Date.now() + 24 * H });
      },

      cancelRequest: (requestId) => {
        const req = get().requests.find((x) => x.id === requestId);
        set((s) => ({ requests: s.requests.map((x) => (x.id === requestId ? { ...x, status: 'cancelled' } : x)) }));
        if (req) emit(reqDraft(req.shipmentRef, 'request.cancelled', req.ref, `${req.ref} withdrawn by the exporter; invited providers were told.`, get().persona));
      },

      createTask: (t) => {
        const id = uid('tsk');
        set((s) => ({ tasks: [{ ...t, id, createdAt: Date.now(), status: 'assigned', notes: [] }, ...s.tasks] }));
        emit(taskDraft(t.shipmentRef, id, 'task.assigned', `Task for ${ROLES[t.assignee].label}: ${t.title}.`, t.createdBy, { assignee: t.assignee, dueAt: new Date(t.dueAt).toISOString() }));
        get().notify({ kind: 'reminder', title: `Task for ${ROLES[t.assignee].label}: ${t.title}`, body: t.detail, to: [t.assignee], link: '/requests' });
      },
      setTaskStatus: (id, status, note) => {
        const persona = get().persona ?? 'exporter';
        const task = get().tasks.find((t) => t.id === id);
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, status, notes: note ? [...t.notes, { by: persona, text: note, at: Date.now() }] : t.notes } : t)),
        }));
        if (task) emit(taskDraft(task.shipmentRef, `${id}:${status}:${task.notes.length}`, 'task.updated', `${PERSONA_BY_ID[persona].org} marked "${task.title}" ${status.replace('_', ' ')}${note ? `: ${note}` : '.'}`, persona, { status }));
        if (task && (status === 'query' || status === 'done'))
          get().notify({ kind: status === 'query' ? 'exception' : 'update', title: `${status === 'query' ? 'Query raised' : 'Done'}: ${task.title}`, body: note ?? `${PERSONA_BY_ID[persona].org} marked it ${status}.`, to: [task.createdBy === 'driver' ? 'transporter' : task.createdBy], link: '/requests' });
      },
      noteTask: (id, text) => {
        const persona = get().persona ?? 'exporter';
        set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, notes: [...t.notes, { by: persona, text, at: Date.now() }] } : t)) }));
      },

      addDoc: (d) => {
        const by = get().persona ?? 'exporter';
        set((s) => ({ docs: [{ ...d, id: uid('doc'), at: Date.now(), log: [{ by, action: 'uploaded', at: Date.now() }] }, ...s.docs] }));
        emit({ shipmentId: d.shipmentRef, type: 'doc.shared', occurredAt: Date.now(), actor: { org: PERSONA_BY_ID[by].org, seat: by }, source: { system: 'vault', ref: d.sha256 }, payload: { kind: d.kind, name: d.name, sharedWith: d.sharedWith.join(',') || 'nobody' }, evidence: [{ kind: 'file', sha256: d.sha256, label: d.name }], summary: `${d.kind} "${d.name}" uploaded by ${PERSONA_BY_ID[by].org}, visible to ${d.sharedWith.map((r) => ROLES[r].label).join(', ') || 'its owner only'}.` });
        get().notify({ kind: 'update', title: `${d.kind} shared on ${d.shipmentRef}`, body: `${d.name} from ${PERSONA_BY_ID[by].org}. Shared with ${d.sharedWith.map((r) => ROLES[r].label).join(', ') || 'nobody yet'}.`, to: d.sharedWith, link: '/documents' });
      },
      shareDoc: (id, roles) => {
        const by = get().persona ?? 'exporter';
        set((s) => ({
          docs: s.docs.map((d) =>
            d.id === id ? { ...d, sharedWith: roles, log: [...d.log, { by, action: 'shared', at: Date.now(), detail: roles.map((r) => ROLES[r].short).join(', ') || 'nobody' }] } : d,
          ),
        }));
      },
      logAccess: (id, action) => {
        const by = get().persona ?? 'exporter';
        set((s) => ({ docs: s.docs.map((d) => (d.id === id ? { ...d, log: [...d.log, { by, action, at: Date.now() }] } : d)) }));
      },
      removeDoc: (id) => set((s) => ({ docs: s.docs.filter((d) => d.id !== id) })),

      notify: (n) => set((s) => ({ notices: [{ ...n, id: uid('n'), at: Date.now(), readBy: [] }, ...s.notices].slice(0, 80) })),
      markRead: (ids) => {
        const p = get().persona;
        if (!p) return;
        set((s) => ({ notices: s.notices.map((n) => ((!ids || ids.includes(n.id)) && !n.readBy.includes(p) ? { ...n, readBy: [...n.readBy, p] } : n)) }));
      },

      importOrders: (rows) => {
        // Idempotent on the order number: a row already imported updates it in place.
        const at = Date.now();
        const have = new Map(get().orders.map((o) => [o.po, o]));
        const added = rows.filter((r) => !have.has(r.po));
        const updated = rows.filter((r) => have.has(r.po));
        set((s) => ({
          orders: [...added.map((r) => ({ ...r, id: uid('po'), at })), ...s.orders.map((o) => {
            const u = updated.find((r) => r.po === o.po);
            return u ? { ...o, ...u, at } : o;
          })],
        }));
        if (!rows.length) return 0;
        const source = rows[0].source;
        emit({ shipmentId: 'orders', type: 'orders.imported', occurredAt: at, actor: { org: orgOf(get().persona), seat: get().persona ?? 'exporter' }, source: { system: 'csv-import', ref: `${source}:${rows.map((r) => `${r.po}=${r.value}${r.currency}${r.readyDate}`).join('|')}` }, payload: { file: source, added: added.length, updated: updated.length }, summary: `${added.length} order(s) added and ${updated.length} updated from ${source}, after validation.` });
        get().notify({ kind: 'update', title: `${added.length} added, ${updated.length} updated`, body: `From ${source}. Each order can become a service request in one click.`, to: ['exporter'], link: '/integrations' });
        return rows.length;
      },
      markOrderRequested: (id) => set((s) => ({ orders: s.orders.map((o) => (o.id === id ? { ...o, requested: true } : o)) })),
      setConnector: (id, patch) => set((s) => ({ connectors: s.connectors.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
      resetCollab: () => set({ ...fresh(), tourStep: null }),
    }),
    {
      name: 'one-shipment.collab.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ requests: s.requests, tasks: s.tasks, docs: s.docs, notices: s.notices, orders: s.orders, connectors: s.connectors }),
      // Connectors added after a browser first saved its state still appear.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<typeof current>;
        const saved = p.connectors ?? current.connectors;
        const proposed = CONNECTORS.filter((c) => c.status === 'proposed');
        const kept = saved.map((c) => proposed.find((x) => x.id === c.id) ?? c);
        // The seat belongs to the tab (lib/session.ts), never to saved work.
        return { ...current, ...p, persona: current.persona, connectors: [...kept, ...CONNECTORS.filter((c) => !kept.some((x) => x.id === c.id))] };
      },
    },
  ),
);

useCollab.subscribe((s, prev) => {
  if (s.persona !== prev.persona) rememberSeat(s.persona);
});

backfillRecord(useCollab.getState());

// Two tabs signed in as different seats see each other's changes: when another tab
// saves the shared work, this tab reloads it (the seat stays this tab's own).
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === 'one-shipment.collab.v1') void useCollab.persist.rehydrate();
  });

/** The seat that is signed in, or null on the sign-in screen. */
export function usePersona(): Persona | null {
  const id = useCollab((s) => s.persona);
  return id ? PERSONA_BY_ID[id] : null;
}

/** Notices addressed to a role (or to everyone), newest first. */
export function noticesFor(notices: Notice[], role: Role): Notice[] {
  return notices.filter((n) => n.to.length === 0 || n.to.includes(role));
}

export function unreadFor(notices: Notice[], role: Role, persona: PersonaId): number {
  return noticesFor(notices, role).filter((n) => !n.readBy.includes(persona)).length;
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The seam for a real backend: swap persistence for these calls. */
export interface CollabTransport {
  pull(): Promise<Partial<CollabState>>;
  push(patch: Partial<CollabState>): Promise<void>;
}
