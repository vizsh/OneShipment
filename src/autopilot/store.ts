/**
 * useAutopilot: everything about the Shipment Autopilot, kept out of the main store.
 *
 * Three parts: the brief (what the user asked for), the run (what the engine is doing),
 * and the workspace (the state of the controls the autopilot drives: the provider
 * directory, the compliance tab, the consignment form). The workspace lives here, not
 * in component state, so a page can unmount mid-run and come back as it was.
 */
import { create } from 'zustand';

import type { Capability } from '@/data/providers';
import type { Diagnosis } from './advisor';
import type { Email } from './integrations/booking';
import type { ExtractOutcome } from './integrations/clients';
import type { SailingsResult } from './integrations/sailings';
import type { ImportedInvoice } from './integrations/tally';
import type { PortalKind } from './portals';
import type { GateRequest } from './script';
import type { Answers, GateId, OnCarriageMode, ProviderCategory, ShipmentIntent, StageId } from './types';

export type RunStatus = 'idle' | 'running' | 'paused' | 'awaitingApproval' | 'done' | 'stopped' | 'error';
export type Speed = 0.5 | 1 | 2 | 4 | 8;
export type PauseReason = { kind: 'user' } | { kind: 'outside' } | { kind: 'target'; target: string; label: string } | { kind: 'error'; message: string };

export type LogKind = 'stage' | 'action' | 'narrate' | 'gate' | 'send' | 'reply' | 'connector' | 'warn' | 'done';
export interface LogEntry {
  id: number;
  at: number;
  kind: LogKind;
  stage: StageId | null;
  text: string;
}

export type ReplyStatus = 'sent' | 'accepted' | 'quoted' | 'declined';
export interface OutboundRequest {
  id: string;
  gate: GateId;
  providerId: string;
  providerName: string;
  category: ProviderCategory;
  units?: number;
  sentAt: number;
  status: ReplyStatus;
  reply?: { priceUsd?: number; transitDays?: number; note: string; at: number };
  /** Every reply on the demo network is simulated, and says so. */
  simulated: boolean;
}

/**
 * A partner portal on screen: the partner's own system receiving one of our requests.
 * The engine moves `phase` along during a replay; `manual` is one opened from the summary.
 */
export type PortalPhase = 'inbox' | 'detail' | 'reply';
export interface PortalView {
  kind: PortalKind;
  requestId: string;
  gate: GateId;
  phase: PortalPhase;
  manual: boolean;
}

/**
 * A connector at work, on the platform's side: the checks run once a transporter accepts
 * (road_checks), or a partner's email being read (email). The engine moves the phase on.
 */
export type ConnectorId = 'road_checks' | 'email';
export type ConnectorPhase = 'working' | 'done';
export interface ConnectorView {
  id: ConnectorId;
  requestId: string;
  phase: ConnectorPhase;
  /** The request went out subject to an export licence: hold what waits on it. */
  licenceHeld: boolean;
  manual: boolean;
}

export type DirTab = 'marketplace' | ProviderCategory;
export type DocsTab = 'vault' | 'compliance';

export interface Workspace {
  dirTab: DirTab;
  from: string;
  to: string;
  needs: Capability[];
  quantity: string;
  picks: string[];
  onCarriage: OnCarriageMode;
  reviewOpen: boolean;
  docsTab: DocsTab;
  profile: { iec: string; gstin: string; adCode: string; lut: string };
  drafted: string[];
  uploaded: Record<string, string>;
  consignmentOpen: boolean;
  consignment: { commodity: string; category: string; tonnes: string; units: string; origin: string; destination: string };
  consignmentId: string | null;
  /** The invoice imported from Tally, and the last import error. */
  invoice: ImportedInvoice | null;
  invoiceError: string | null;
  /** Sailings for the ocean lane: live from Maersk, or labelled samples. */
  sailings: SailingsResult | null;
  sailingsLoading: boolean;
  /** The partner email being read, and what was extracted from it. */
  inbox: { requestId: string; email: Email; outcome: ExtractOutcome | null } | null;
}

export const EMPTY_WORKSPACE: Workspace = {
  dirTab: 'marketplace',
  from: '',
  to: '',
  needs: [],
  quantity: '',
  picks: [],
  onCarriage: 'inland_waterway_seine',
  reviewOpen: false,
  docsTab: 'vault',
  profile: { iec: '', gstin: '', adCode: '', lut: '' },
  drafted: [],
  uploaded: {},
  consignmentOpen: false,
  consignment: { commodity: '', category: 'general', tonnes: '', units: 'container20', origin: '', destination: '' },
  consignmentId: null,
  invoice: null,
  invoiceError: null,
  sailings: null,
  sailingsLoading: false,
  inbox: null,
};

export interface Brief {
  text: string;
  /** As parsed (or as edited in the brief card), before the follow-up answers. */
  base: ShipmentIntent | null;
  /** base with the answers applied: what the planner uses. */
  intent: ShipmentIntent | null;
  answers: Answers;
  source: 'claude' | 'offline' | null;
  /** Why the offline parser was used. */
  reason: string | null;
  parsing: boolean;
  error: string | null;
  /** A prepared scenario being played, by id. */
  scenario?: string | null;
  /** The brief describes a problem: what the advisor made of it. */
  diagnosis?: Diagnosis | null;
  /** The brief asks where a shipment is: answered live from the record. */
  status?: boolean;
}

export interface CursorState {
  x: number;
  y: number;
  visible: boolean;
  label: string;
  /** Increments on each click, for the ripple. */
  clicks: number;
  target: string | null;
  /** How long the current move takes, in ms (already divided by speed). */
  moveMs: number;
}

export interface AutopilotState {
  chatOpen: boolean;
  summaryOpen: boolean;
  brief: Brief;
  status: RunStatus;
  speed: Speed;
  demo: boolean;
  stage: StageId | null;
  stepIndex: number;
  stepCount: number;
  pause: PauseReason | null;
  gate: GateRequest | null;
  approved: GateId[];
  skippedGates: GateId[];
  log: LogEntry[];
  outbound: OutboundRequest[];
  cursor: CursorState;
  ws: Workspace;
  portal: PortalView | null;
  connector: ConnectorView | null;

  setChatOpen: (open: boolean) => void;
  setSummaryOpen: (open: boolean) => void;
  setBrief: (b: Partial<Brief>) => void;
  setSpeed: (s: Speed) => void;
  patch: (p: Partial<AutopilotState>) => void;
  setWs: (p: Partial<Workspace> | ((w: Workspace) => Partial<Workspace>)) => void;
  log_: (kind: LogKind, text: string) => void;
  addOutbound: (r: OutboundRequest[]) => void;
  updateOutbound: (id: string, p: Partial<OutboundRequest>) => void;
  setCursor: (p: Partial<CursorState>) => void;
  setPortal: (p: PortalView | null) => void;
  setConnector: (c: ConnectorView | null) => void;
  resetRun: () => void;
}

let logId = 0;

export const useAutopilot = create<AutopilotState>()((set, get) => ({
  chatOpen: false,
  summaryOpen: false,
  brief: { text: '', base: null, intent: null, answers: {}, source: null, reason: null, parsing: false, error: null },
  status: 'idle',
  speed: 1,
  demo: false,
  stage: null,
  stepIndex: 0,
  stepCount: 0,
  pause: null,
  gate: null,
  approved: [],
  skippedGates: [],
  log: [],
  outbound: [],
  cursor: { x: -100, y: -100, visible: false, label: '', clicks: 0, target: null, moveMs: 0 },
  ws: EMPTY_WORKSPACE,
  portal: null,
  connector: null,

  setChatOpen: (chatOpen) => set({ chatOpen }),
  setSummaryOpen: (summaryOpen) => set({ summaryOpen }),
  setBrief: (b) => set((s) => ({ brief: { ...s.brief, ...b } })),
  setSpeed: (speed) => set({ speed }),
  patch: (p) => set(p),
  setWs: (p) => set((s) => ({ ws: { ...s.ws, ...(typeof p === 'function' ? p(s.ws) : p) } })),
  log_: (kind, text) => set((s) => ({ log: [...s.log, { id: ++logId, at: Date.now(), kind, stage: s.stage, text }] })),
  addOutbound: (r) => set((s) => ({ outbound: [...s.outbound, ...r] })),
  updateOutbound: (id, p) => set((s) => ({ outbound: s.outbound.map((o) => (o.id === id ? { ...o, ...p } : o)) })),
  setCursor: (p) => set((s) => ({ cursor: { ...s.cursor, ...p } })),
  setPortal: (portal) => set({ portal }),
  setConnector: (connector) => set({ connector }),
  resetRun: () =>
    set({
      status: 'idle',
      stage: null,
      stepIndex: 0,
      stepCount: 0,
      pause: null,
      gate: null,
      approved: [],
      skippedGates: [],
      log: [],
      outbound: [],
      summaryOpen: false,
      cursor: { ...get().cursor, visible: false, target: null },
      ws: { ...EMPTY_WORKSPACE },
      portal: null,
      connector: null,
    }),
}));

export const isActive = (s: RunStatus) => s === 'running' || s === 'paused' || s === 'awaitingApproval';
