/**
 * The shared record in the browser: the hash-chained event log (lib/record.ts) behind
 * a small store, so any module can write a fact and any view can read the history.
 *
 * In the prototype the log lives in this tab, like the shipment simulation it records,
 * and starts each session from the shipment's seeded history. In production the same
 * envelopes go to a server-side append-only store (Postgres) and fan out to every seat.
 */
import { create } from 'zustand';

import { ESCROW, FLAGSHIP, MILESTONES, ROLES, SEED_ACTUALS, SHIPMENT } from '@/data/shipment';
import { hourToDate } from '@/lib/format';
import { append, digest, fromDrafts, type EventDraft, type EventType, type RecordEvent } from '@/lib/record';

export interface RecordState {
  events: RecordEvent[];
  /** Duplicates refused by the idempotency key, newest first (for the audit view). */
  refused: { key: string; at: number }[];
  emit: (draft: EventDraft) => RecordEvent | null;
  /** Add history that happened before this session (oldest first), keeping the chain. */
  backfill: (drafts: EventDraft[]) => void;
  resetRecord: () => void;
}

const ms = (h: number) => hourToDate(h).getTime();
/** History from before this session was recorded as it happened (a few seconds later). */
const promptly = (d: EventDraft): EventDraft => ({ ...d, recordedAt: d.recordedAt ?? d.occurredAt + 9_000 });

/** The event each seeded milestone writes, with the proof that lit its lamp (doc §5.6). */
export const MILESTONE_EVENT: Record<string, { type: EventType; proof: string; system: string }> = {
  invoice: { type: 'invoice.issued', proof: 'Tally sales invoice', system: 'tally' },
  booking: { type: 'booking.confirmed', proof: 'line booking confirmation', system: 'carrier' },
  stuffing: { type: 'container.stuffed', proof: 'seal number + photo', system: 'seat' },
  ewaybill: { type: 'ewb.generated', proof: 'EWB number (GSTN)', system: 'ulip.ewaybill' },
  shippingBill: { type: 'sb.filed', proof: 'ICEGATE SB number', system: 'ulip.icegate' },
  departFactory: { type: 'trip.dispatched', proof: 'geofence exit + FASTag read', system: 'ulip.fastag' },
  gateIn: { type: 'gate.in', proof: 'driver photo, geofence, EIR', system: 'driver-link' },
  leo: { type: 'customs.leo_granted', proof: 'ICEGATE LEO status', system: 'ulip.icegate' },
  vgm: { type: 'vgm.filed', proof: 'weighbridge WB-03, eVGM', system: 'odex' },
  loaded: { type: 'vessel.loaded', proof: 'DCSA LOAD event', system: 'dcsa' },
  atd: { type: 'vessel.departed', proof: 'DCSA DEPA event', system: 'dcsa' },
  ebl: { type: 'bl.issued', proof: 'e-BL hash, platform ref', system: 'ebl-platform' },
  lc: { type: 'lc.presented', proof: 'bank confirmation', system: 'bank' },
  transit: { type: 'vessel.transit', proof: 'AIS position', system: 'ais' },
  ata: { type: 'vessel.arrived', proof: 'DCSA ARRI event', system: 'dcsa' },
  delivered: { type: 'cargo.delivered', proof: 'POD photo, consignee', system: 'seat' },
};

const ORG: Record<string, string> = Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v.org]));

/** Draft for a milestone proven on the flagship. */
export function milestoneDraft(id: string, atMs: number, extra: Partial<EventDraft> = {}): EventDraft {
  const m = MILESTONES.find((x) => x.id === id)!;
  const ev = MILESTONE_EVENT[id];
  return {
    shipmentId: FLAGSHIP,
    type: ev.type,
    occurredAt: atMs,
    actor: { org: ORG[m.owner] ?? m.owner, seat: m.owner },
    source: { system: ev.system, ref: `${SHIPMENT.container.replace(/\s/g, '')}:${id}` },
    evidence: [{ kind: ev.proof, sha256: digest(`${FLAGSHIP}|${id}|${ev.proof}`), label: ev.proof }],
    summary: `${m.label}. Proof: ${ev.proof}.`,
    ...extra,
  };
}

/** Escrow release written by the Finance agent's rule when the proof event lands. */
export function releaseDraft(trigger: string, atMs: number, payee: string): EventDraft | null {
  const line = ESCROW.find((e) => e.trigger === trigger);
  if (!line) return null;
  return {
    shipmentId: FLAGSHIP,
    type: 'escrow.released',
    occurredAt: atMs,
    actor: { org: 'One Shipment', seat: 'platform', agent: 'finance' },
    source: { system: 'escrow-rule', ref: `${FLAGSHIP}:${line.id}` },
    payload: { amount: line.amount, payee, rule: `release ${line.triggerLabel}` },
    summary: `${line.amount} released to ${payee}: the rule "${line.triggerLabel}" fired on its proof event.`,
  };
}

function seed(): RecordEvent[] {
  const drafts: EventDraft[] = [];
  const order = Object.entries(SEED_ACTUALS).sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0));
  for (const [id, h] of order) {
    drafts.push(milestoneDraft(id, ms(h ?? 0)));
    if (id === 'booking')
      for (const e of ESCROW)
        drafts.push({
          shipmentId: FLAGSHIP,
          type: 'escrow.held',
          occurredAt: ms(h ?? 0) + 60_000,
          actor: { org: 'One Shipment', seat: 'platform', agent: 'finance' },
          source: { system: 'escrow-rule', ref: `${FLAGSHIP}:${e.id}:hold` },
          payload: { amount: e.amount, payee: e.party, releaseOn: e.triggerLabel },
          summary: `${e.amount} held for ${e.party}, to be released ${e.trigger === 'lc' ? 'when the e-BL is presented under the LC' : e.triggerLabel}.`,
        });
    if (id === 'stuffing')
      drafts.push({
        shipmentId: FLAGSHIP,
        type: 'docs.mismatch',
        occurredAt: ms(h ?? 0) + 20 * 60_000,
        actor: { org: 'One Shipment', seat: 'platform', agent: 'document' },
        source: { system: 'xray', ref: `${FLAGSHIP}:gross-weight` },
        payload: { field: 'gross weight', invoice: '12,400 kg', packingList: '12,850 kg', gap: '3.6%' },
        evidence: [{ kind: 'X-Ray reconciliation', sha256: digest('xray|invoice|12400|packing|12850'), label: 'X-Ray, 97% confidence' }],
        summary: 'X-Ray: invoice gross weight 12,400 kg disagrees with the packing list 12,850 kg (3.6%). Filing held until it is fixed.',
      });
  }
  drafts.sort((a, b) => a.occurredAt - b.occurredAt);
  return fromDrafts(drafts.map(promptly), Date.now());
}

export const useRecord = create<RecordState>()((set, get) => ({
  events: seed(),
  refused: [],
  emit: (draft) => {
    const r = append(get().events, draft, Date.now());
    if (r.duplicate) {
      set((s) => ({ refused: [{ key: `${draft.source.system}|${draft.source.ref}|${draft.type}`, at: Date.now() }, ...s.refused].slice(0, 20) }));
      return null;
    }
    set({ events: r.log });
    return r.event;
  },
  backfill: (drafts) => {
    // History that predates the session is merged in time order and the chain rebuilt:
    // this only ever runs at start-up, before anyone could have exported a hash.
    const have = new Set(get().events.map((e) => `${e.source.system}|${e.source.ref}|${e.type}`));
    const fresh = drafts.filter((d) => !have.has(`${d.source.system}|${d.source.ref}|${d.type}`));
    if (!fresh.length) return;
    const all: EventDraft[] = [...get().events.map(({ seq: _s, id: _i, prevHash: _p, hash: _h, ...d }) => d), ...fresh.map(promptly)];
    all.sort((a, b) => a.occurredAt - b.occurredAt);
    set({ events: fromDrafts(all, Date.now()) });
  },
  resetRecord: () => set({ events: seed(), refused: [] }),
}));

/** Write a fact from anywhere (stores, connectors, agents). Returns null on a duplicate. */
export const emit = (draft: EventDraft) => useRecord.getState().emit(draft);
