/**
 * "Where is my container?" answered from the record, not from a phone call (doc §7.4):
 * the lamp it is on, whose move it is, the ETA and the last proof with its time.
 * Pure: the same schedule and record always give the same answer.
 */
import { ESCROW, FLAGSHIP, MILESTONES, ROLES, SHIPMENT, type Role } from '@/data/shipment';
import { lowerFirst } from '@/lib/format';
import type { RecordEvent } from '@/lib/record';
import { batonAt, cargoAt, isDoneAt, type Schedule } from '@/lib/schedule';

const STATUS_RE = /\b(where(?:'s| is| are)\b.{0,30}\b(container|box|shipment|cargo|truck|goods|consignment)|status (of|on)\b|track(ing)?\b.{0,20}\b(container|shipment|box)|\beta\b|when (will|does|is) (it|my|the)\b.{0,30}\b(arrive|reach|deliver|land|get there))/i;

export const isStatusQuery = (text: string) => STATUS_RE.test(text) && !/\bexport\s+\d|\bship\s+\d/i.test(text);

export interface StatusAnswer {
  shipmentId: string;
  headline: string;
  lamp: { done: number; total: number; current: string; next: string | null };
  position: string;
  baton: { role: Role; party: string; task: string };
  etaH: number;
  lastProof: { summary: string; at: number; proof: string | null; hash: string | null } | null;
  payouts: { amount: string; party: string; released: boolean; on: string }[];
  /** Disruptions or holds on the record that the exporter should know about. */
  watch: string[];
}

export function answerStatus(schedule: Schedule, nowH: number, events: RecordEvent[], opts: { redSea?: string; customs?: string; highway?: string } = {}): StatusAnswer {
  const done = schedule.milestones.filter((m) => isDoneAt(m, nowH, nowH));
  const pending = schedule.milestones.filter((m) => !isDoneAt(m, nowH, nowH));
  const last = done[done.length - 1];
  const baton = batonAt(schedule, nowH, nowH);
  const c = cargoAt(schedule, nowH);
  const position = c.moving ? `moving on the ${c.leg.mode === 'sea' ? 'sea leg' : c.leg.mode === 'road' ? 'road to JNPT' : `${c.leg.mode} leg`}, ${Math.round(c.f * 100)}% of the way` : `at ${last ? MILESTONES.find((m) => m.id === last.id)?.label.split(' · ')[0] ?? 'its last stop' : 'the factory'}`;
  const proofs = events.filter((e) => e.shipmentId === FLAGSHIP && e.evidence.length && !e.type.startsWith('request') && !e.type.startsWith('notice'));
  const lp = proofs[proofs.length - 1];
  const watch: string[] = [];
  if (opts.redSea === 'active') watch.push('Red Sea advisory is active on the sea leg; the Co-Pilot has priced options.');
  if (opts.customs === 'active') watch.push('Customs examination order on the shipping bill.');
  if (opts.highway === 'active') watch.push('Standstill on the expressway before the port.');
  if (events.some((e) => e.type === 'docs.mismatch') && !events.some((e) => e.type === 'docs.reconciled')) watch.push('Invoice and packing list weights still disagree; filing is held until the invoice is amended.');
  const doneIds = new Set(done.map((m) => m.id));
  return {
    shipmentId: FLAGSHIP,
    headline: `${SHIPMENT.container} is ${position}. ${ROLES[baton.role].label} holds the baton: ${lowerFirst(baton.task)}.`,
    lamp: { done: done.length, total: schedule.milestones.length, current: last?.label ?? 'Not started', next: pending[0]?.label ?? null },
    position,
    baton: { role: baton.role, party: ROLES[baton.role].org, task: baton.task },
    etaH: schedule.deliveredH,
    lastProof: lp ? { summary: lp.summary, at: lp.occurredAt, proof: lp.evidence[0]?.label ?? lp.evidence[0]?.kind ?? null, hash: lp.evidence[0]?.sha256 ?? null } : null,
    payouts: ESCROW.map((e) => ({ amount: e.amount, party: e.party, released: doneIds.has(e.trigger), on: e.triggerLabel })),
    watch,
  };
}
