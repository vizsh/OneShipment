/**
 * The shared record: one append-only, hash-chained event log per shipment.
 *
 * Every fact that changes a shipment (a milestone proven, a quote received, a document
 * shared, a fee released) is written here once, in one envelope, by whoever caused it:
 * a person in a seat, a connector, or an agent. Views are derived from it; nothing is
 * edited, only appended.
 *
 * - Envelope: who (actor), from where (source), when it happened (occurredAt) and when
 *   the record learnt of it (recordedAt), what (type + payload) and the proof (evidence).
 * - Idempotency: `source.system + source.ref + type`. A connector that retries never
 *   writes the same milestone twice; the duplicate is reported, not appended.
 * - Hash chain: each event's hash covers its own content and the previous hash, so any
 *   edit to history breaks every hash after it. `verifyChain` finds the first break.
 *
 * Pure functions only: the store, the tests and (in production) the server compute the
 * same hashes. See docs/strategy/INTEGRATION-BLUEPRINT.md for the production design.
 */
import { sha256Js } from './hash';

export type SeatId = 'exporter' | 'forwarder' | 'broker' | 'transporter' | 'driver';

/** The agents of the agentic layer (see autopilot/agents.ts). */
export type AgentId = 'intake' | 'compliance' | 'sourcing' | 'document' | 'tracking' | 'recovery' | 'finance' | 'comms';

export type EventType =
  | 'invoice.issued'
  | 'booking.confirmed'
  | 'container.stuffed'
  | 'ewb.generated'
  | 'sb.filed'
  | 'trip.dispatched'
  | 'trip.stuck'
  | 'gate.in'
  | 'customs.leo_granted'
  | 'vgm.filed'
  | 'vessel.loaded'
  | 'vessel.departed'
  | 'bl.issued'
  | 'lc.presented'
  | 'vessel.transit'
  | 'vessel.arrived'
  | 'cargo.delivered'
  | 'docs.mismatch'
  | 'docs.reconciled'
  | 'doc.shared'
  | 'request.created'
  | 'request.quoted'
  | 'request.declined'
  | 'request.queried'
  | 'request.awarded'
  | 'request.cancelled'
  | 'request.expired'
  | 'escrow.held'
  | 'escrow.released'
  | 'task.assigned'
  | 'task.updated'
  | 'notice.reminder'
  | 'notice.escalated'
  | 'partner.assigned'
  | 'lane.disruption'
  | 'recovery.decided'
  | 'orders.imported'
  | 'rfq.sent'
  | 'readiness.checked';

export interface Actor {
  org: string;
  seat: SeatId | 'platform' | 'external';
  /** Set when an agent wrote it (a proposal executed under a rule or an approval). */
  agent?: AgentId;
}

export interface Evidence {
  kind: string;
  sha256: string;
  /** Short human description: "gate-in photo", "ICEGATE ack", "DCSA LOAD". */
  label?: string;
}

export type Payload = Record<string, string | number | boolean>;

export interface RecordEvent {
  /** Position in the log, from 1. */
  seq: number;
  id: string;
  shipmentId: string;
  type: EventType;
  /** When it happened in the world (ms). Late events keep their true time. */
  occurredAt: number;
  /** When the record learnt of it (ms). */
  recordedAt: number;
  actor: Actor;
  source: { system: string; ref: string };
  payload: Payload;
  evidence: Evidence[];
  /** One plain sentence for the audit view. */
  summary: string;
  prevHash: string;
  hash: string;
}

export type EventDraft = Omit<RecordEvent, 'seq' | 'id' | 'recordedAt' | 'prevHash' | 'hash' | 'evidence' | 'payload'> & {
  recordedAt?: number;
  evidence?: Evidence[];
  payload?: Payload;
};

export const GENESIS = '0'.repeat(64);

/** Stable JSON: object keys sorted, so the same event always hashes the same. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(',')}}`;
}

export const digest = (text: string) => sha256Js(new TextEncoder().encode(text));

export function hashEvent(e: Omit<RecordEvent, 'hash'>): string {
  return digest(canonical(e));
}

export const idempotencyKey = (d: Pick<RecordEvent, 'source' | 'type'>) => `${d.source.system}|${d.source.ref}|${d.type}`;

export interface AppendResult {
  log: RecordEvent[];
  event: RecordEvent;
  duplicate: boolean;
}

/** Append one event. A draft whose idempotency key is already on the log is not added. */
export function append(log: RecordEvent[], draft: EventDraft, now: number): AppendResult {
  const key = idempotencyKey(draft);
  const existing = log.find((e) => idempotencyKey(e) === key);
  if (existing) return { log, event: existing, duplicate: true };
  const prev = log[log.length - 1];
  const seq = (prev?.seq ?? 0) + 1;
  const body: Omit<RecordEvent, 'hash'> = {
    seq,
    id: `evt_${seq.toString(36).padStart(4, '0')}${digest(key).slice(0, 6)}`,
    shipmentId: draft.shipmentId,
    type: draft.type,
    occurredAt: Math.round(draft.occurredAt),
    recordedAt: Math.round(draft.recordedAt ?? now),
    actor: draft.actor,
    source: draft.source,
    payload: draft.payload ?? {},
    evidence: draft.evidence ?? [],
    summary: draft.summary,
    prevHash: prev?.hash ?? GENESIS,
  };
  const event = { ...body, hash: hashEvent(body) };
  return { log: [...log, event], event, duplicate: false };
}

/** Build a log from drafts in the order given (used to seed and to backfill history). */
export function fromDrafts(drafts: EventDraft[], now: number): RecordEvent[] {
  return drafts.reduce<RecordEvent[]>((log, d) => append(log, d, now).log, []);
}

export type ChainCheck = { ok: true; count: number; head: string } | { ok: false; count: number; brokenAt: number; reason: string };

/** Recompute every hash and link. Reports the first event where history was altered. */
export function verifyChain(log: RecordEvent[]): ChainCheck {
  let prev = GENESIS;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.seq !== i + 1) return { ok: false, count: log.length, brokenAt: e.seq, reason: `Event ${i + 1} is numbered ${e.seq}: an event was removed or reordered.` };
    if (e.prevHash !== prev) return { ok: false, count: log.length, brokenAt: e.seq, reason: `Event ${e.seq} does not point at the hash of event ${e.seq - 1}.` };
    const { hash, ...body } = e;
    if (hashEvent(body) !== hash) return { ok: false, count: log.length, brokenAt: e.seq, reason: `Event ${e.seq} was changed after it was recorded: its content no longer matches its hash.` };
    prev = hash;
  }
  return { ok: true, count: log.length, head: prev };
}

/** The export a party hands to a bank, insurer or arbitrator: the events plus how to check them. */
export function exportLog(log: RecordEvent[], shipmentId?: string): string {
  const events = shipmentId ? log.filter((e) => e.shipmentId === shipmentId) : log;
  const check = verifyChain(log);
  return JSON.stringify(
    {
      format: 'one-shipment.record/v1',
      exportedAt: new Date().toISOString(),
      shipmentId: shipmentId ?? 'all',
      chain: check.ok ? { intact: true, events: check.count, head: check.head } : { intact: false, brokenAt: check.brokenAt, reason: check.reason },
      howToVerify:
        'For each event in order: remove "hash", serialise the rest as JSON with keys sorted, SHA-256 it; it must equal "hash", and "prevHash" must equal the previous event\'s hash (64 zeros for the first). A filtered export keeps the original seq and prevHash, so it proves membership of the full chain via the head hash.',
      events,
    },
    null,
    2,
  );
}

/** Events for one shipment, newest first. */
export const eventsFor = (log: RecordEvent[], shipmentId: string) => log.filter((e) => e.shipmentId === shipmentId).reverse();

/** The proof behind a milestone, if the record holds it. */
export const proofOf = (log: RecordEvent[], shipmentId: string, type: EventType) => log.find((e) => e.shipmentId === shipmentId && e.type === type);
