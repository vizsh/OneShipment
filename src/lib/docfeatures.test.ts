import { describe, expect, it } from 'vitest';

import { AGENTS, workOf } from '@/autopilot/agents';
import { classifyProblem, diagnose } from '@/autopilot/advisor';
import { answerStatus, isStatusQuery } from '@/autopilot/status';
import { FLAGSHIP } from '@/data/shipment';
import { batonDue, GRACE_MS, tasksDue, unsent, type AlertTask } from './alerts';
import { geofence, GATE4, linkLeft, say } from './driver';
import { aggregate, band, funnel, MIN_CELL, syntheticCohort } from './outcomes';
import { DEMO_PROFILE, fyOf, readiness, readinessScore } from './readiness';
import { append, exportLog, fromDrafts, GENESIS, idempotencyKey, verifyChain, type EventDraft } from './record';
import { closesAt, normalise, requestStage, validityText } from './requests';
import { buildSchedule } from './schedule';
import { checkGstin, checkHs, checkLocode, gstinCheckChar, judgeRow, type OrderRow } from './validate';
import { DEFAULT_INPUTS } from './schedule';
import { useRecord } from '@/store/record';

const H = 3_600_000;
const draft = (ref: string, type: EventDraft['type'] = 'gate.in', at = 1_000): EventDraft => ({
  shipmentId: 'SHP-1',
  type,
  occurredAt: at,
  actor: { org: 'Org', seat: 'transporter' },
  source: { system: 'driver-link', ref },
  summary: `event ${ref}`,
});

describe('shared record: append-only, idempotent, hash-chained', () => {
  it('chains each event to the one before', () => {
    const log = fromDrafts([draft('a'), draft('b', 'customs.leo_granted'), draft('c', 'vgm.filed')], 5_000);
    expect(log.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(log[0].prevHash).toBe(GENESIS);
    expect(log[1].prevHash).toBe(log[0].hash);
    expect(log[0].hash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyChain(log)).toMatchObject({ ok: true, count: 3, head: log[2].hash });
  });

  it('refuses a retry with the same source, reference and type', () => {
    const one = append([], draft('x'), 1).log;
    const again = append(one, { ...draft('x'), summary: 'retried' }, 2);
    expect(again.duplicate).toBe(true);
    expect(again.log).toHaveLength(1);
    expect(idempotencyKey(again.event)).toBe('driver-link|x|gate.in');
    // Same reference, different event type: a different fact.
    expect(append(one, draft('x', 'escrow.released'), 2).duplicate).toBe(false);
  });

  it('finds the first edited, removed or reordered event', () => {
    const log = fromDrafts([draft('a'), draft('b', 'vgm.filed'), draft('c', 'bl.issued')], 1);
    const edited = log.map((e, i) => (i === 1 ? { ...e, summary: 'edited' } : e));
    expect(verifyChain(edited)).toMatchObject({ ok: false, brokenAt: 2 });
    const removed = [log[0], log[2]];
    expect(verifyChain(removed)).toMatchObject({ ok: false, brokenAt: 3 });
    const relinked = log.map((e, i) => (i === 2 ? { ...e, prevHash: GENESIS } : e));
    expect(verifyChain(relinked).ok).toBe(false);
  });

  it('exports with instructions and the chain status', () => {
    const log = fromDrafts([draft('a'), draft('b', 'vgm.filed')], 1);
    const out = JSON.parse(exportLog(log, 'SHP-1'));
    expect(out.chain).toMatchObject({ intact: true, events: 2 });
    expect(out.howToVerify).toMatch(/SHA-256/);
    expect(out.events).toHaveLength(2);
  });

  it('starts the browser record from the shipment history, with holds and the mismatch', () => {
    const ev = useRecord.getState().events;
    expect(verifyChain(ev).ok).toBe(true);
    const types = ev.map((e) => e.type);
    expect(types).toContain('invoice.issued');
    expect(types).toContain('docs.mismatch');
    expect(types.filter((t) => t === 'escrow.held').length).toBeGreaterThanOrEqual(4);
    expect(workOf(ev, 'finance').length).toBeGreaterThan(0);
  });
});

describe('validators', () => {
  it('checks the GSTIN check character', () => {
    expect(gstinCheckChar('27AAACR5055K1Z')).toBe('7');
    expect(checkGstin('27AAACR5055K1Z7').ok).toBe(true);
    const bad = checkGstin('27AAACR5055K1Z8');
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.why).toMatch(/should be 7/);
    expect(checkGstin('99AAACR5055K1Z7').ok).toBe(false);
    expect(checkGstin(DEMO_PROFILE.gstin).ok).toBe(true);
  });

  it('checks HS codes and UN/LOCODEs', () => {
    expect(checkHs('8708.40').ok).toBe(true);
    expect(checkHs('87O8.30').ok).toBe(false);
    expect(checkHs('7701').ok).toBe(false);
    expect(checkLocode('Rotterdam (NLRTM)')).toMatchObject({ ok: true, code: 'NLRTM', known: true });
    expect(checkLocode('Rotterdam').ok).toBe(false);
  });

  it('decides add, update, unchanged or reject for each imported row', () => {
    const row: OrderRow = { po: 'SO-1', buyer: 'B', product: 'Housing', hs: '8708.40', qty: 1, weightKg: 100, value: 1000, currency: 'USD', destination: 'Rotterdam (NLRTM)', readyDate: '2027-01-10' };
    const today = '2026-12-13';
    expect(judgeRow(row, new Map(), today).action).toBe('add');
    expect(judgeRow(row, new Map([['SO-1', row]]), today).action).toBe('unchanged');
    expect(judgeRow({ ...row, value: 2000 }, new Map([['SO-1', row]]), today).action).toBe('update');
    const rejected = judgeRow({ ...row, hs: '87O8.30', container: 'OSPU 482190 3' }, new Map(), today);
    expect(rejected.action).toBe('reject');
    expect(rejected.issues.map((i) => i.field)).toEqual(expect.arrayContaining(['hs', 'container']));
    expect(judgeRow({ ...row, container: 'OSPU 482190 8' }, new Map(), today).action).toBe('add');
    expect(judgeRow({ ...row, readyDate: '2026-01-01' }, new Map(), today).issues[0].level).toBe('warn');
  });
});

describe('reminders and escalations', () => {
  const now = 100 * H;
  const t = (p: Partial<AlertTask>): AlertTask => ({ id: 't', shipmentRef: 'S', title: 'File SB', assignee: 'broker', createdBy: 'exporter', createdAt: now - 10 * H, dueAt: now + 10 * H, status: 'assigned', ...p });

  it('reminds at half-time, only if not acknowledged', () => {
    expect(tasksDue([t({})], now).map((a) => a.rule)).toEqual(['half-time']);
    expect(tasksDue([t({ status: 'acknowledged' })], now)).toEqual([]);
    expect(tasksDue([t({ createdAt: now - 2 * H })], now)).toEqual([]);
  });

  it('tells the holder when overdue, then the exporter after the grace period', () => {
    expect(tasksDue([t({ dueAt: now - H })], now).map((a) => a.rule)).toEqual(['overdue']);
    const late = tasksDue([t({ dueAt: now - GRACE_MS - H })], now);
    expect(late.map((a) => a.rule)).toEqual(['overdue', 'escalation']);
    expect(late[1].to).toContain('exporter');
    expect(tasksDue([t({ dueAt: now - 5 * H, status: 'done' })], now)).toEqual([]);
  });

  it('never sends the same alert twice', () => {
    const due = tasksDue([t({ dueAt: now - H })], now);
    expect(unsent(due, new Set(due.map((a) => a.key)))).toEqual([]);
  });

  it('flags an overdue baton', () => {
    const b = { shipmentRef: 'S', role: 'broker' as const, task: 'Secure LEO', plannedAt: now - 3 * H, milestoneId: 'leo' };
    expect(batonDue(b, now).map((a) => a.rule)).toEqual(['baton', 'escalation']);
    expect(batonDue({ ...b, plannedAt: now + H }, now)).toEqual([]);
  });
});

describe('request lifecycle', () => {
  const now = 1_000 * H;
  const base = { id: 'r1', ref: 'RFQ-1', status: 'open' as const, createdAt: now - H, responses: [] as { kind: 'quote' | 'decline' | 'query'; at: number; validHours?: number; amount?: number; currency?: 'USD' | 'INR' }[] };

  it('moves open → quoted → awarded → in progress → done', () => {
    expect(requestStage(base, [], now)).toBe('open');
    const quoted = { ...base, responses: [{ kind: 'quote' as const, at: now - H, amount: 2000, currency: 'USD' as const }] };
    expect(requestStage(quoted, [], now)).toBe('quoted');
    const awarded = { ...quoted, status: 'awarded' as const };
    expect(requestStage(awarded, [{ requestId: 'r1', title: 'x', status: 'assigned' }], now)).toBe('awarded');
    expect(requestStage(awarded, [{ requestId: 'r1', title: 'x', status: 'acknowledged' }], now)).toBe('in_progress');
    expect(requestStage(awarded, [{ requestId: 'r1', title: 'x', status: 'done' }], now)).toBe('done');
    expect(requestStage({ ...base, status: 'cancelled' }, [], now)).toBe('cancelled');
  });

  it('expires when the window closes with no live quote', () => {
    const old = { ...base, createdAt: now - 100 * H };
    expect(closesAt(old)).toBeLessThan(now);
    expect(requestStage(old, [], now)).toBe('expired');
    const lapsed = { ...old, responses: [{ kind: 'quote' as const, at: now - 90 * H, validHours: 48 }] };
    expect(requestStage(lapsed, [], now)).toBe('expired');
  });

  it('normalises quotes to USD with the delta to contract and validity', () => {
    const n = normalise({ at: now - 10 * H, validHours: 48, amount: 176_000, currency: 'INR' }, now, { amount: 2300, currency: 'USD' });
    expect(Math.round(n.usd)).toBe(2000);
    expect(Math.round(n.deltaUsd!)).toBe(-300);
    expect(Math.round(n.validFor)).toBe(38);
    expect(validityText(n.validFor)).toBe('valid 38 h');
    expect(validityText(0)).toBe('lapsed');
  });
});

describe('driver link', () => {
  it('accepts the gate-in photo only inside the gate geofence', () => {
    expect(geofence(GATE4).inside).toBe(true);
    expect(geofence([18.9530, 72.9511]).inside).toBe(true);
    const lonavala = geofence([18.75, 73.41]);
    expect(lonavala.inside).toBe(false);
    expect(lonavala.km).toBeGreaterThan(40);
  });
  it('expires after 72 hours and speaks the driver’s language', () => {
    expect(linkLeft(0, 71 * H).valid).toBe(true);
    expect(linkLeft(0, 73 * H).valid).toBe(false);
    expect(say('stuck', 'hi')).toBe('मैं फँस गया हूँ');
    expect(say('atGate', 'mr')).toBe('मी गेट 4 वर आहे');
  });
});

describe('first-export desk', () => {
  it('flags an expired RCMC and a last-year LUT, and knows the financial year', () => {
    expect(fyOf('2026-12-13')).toBe('2026-27');
    expect(fyOf('2027-03-31')).toBe('2026-27');
    expect(fyOf('2027-04-01')).toBe('2027-28');
    const items = readiness(DEMO_PROFILE, '2026-12-13');
    expect(items.find((i) => i.id === 'rcmc')!.state).toBe('invalid');
    expect(items.find((i) => i.id === 'gstin')!.state).toBe('ok');
    expect(readinessScore(items).ready).toBe(true);
    const nextYear = readiness(DEMO_PROFILE, '2027-05-01');
    expect(nextYear.find((i) => i.id === 'lut')!.state).toBe('invalid');
    expect(readinessScore(readiness({ ...DEMO_PROFILE, iec: '' }, '2026-12-13')).ready).toBe(false);
  });

  it('suppresses small cells and shows values in bands', () => {
    const rows = syntheticCohort();
    const { cells } = aggregate(rows, 'district');
    for (const c of cells) {
      if (c.n < MIN_CELL) expect(c.suppressed && c.counts === null && c.valueBand === null).toBe(true);
      else expect(c.counts!.meeting).toBe(c.n);
    }
    expect(cells.some((c) => c.suppressed)).toBe(true);
    const f = funnel(rows);
    expect(f.meeting).toBeGreaterThanOrEqual(f.order);
    expect(f.order).toBeGreaterThanOrEqual(f.shipment);
    expect(f.shipment).toBeGreaterThanOrEqual(f.realised);
    expect(band(250)).toBe('₹1–5 crore');
  });
});

describe('autopilot: status and disruption questions', () => {
  it('answers "where is my container?" from the record', () => {
    expect(isStatusQuery('Where is my container?')).toBe(true);
    expect(isStatusQuery('when will it reach Rotterdam')).toBe(true);
    expect(isStatusQuery('Ship 18 tonnes of crankshafts to Hamburg')).toBe(false);
    const schedule = buildSchedule({ ...DEFAULT_INPUTS, nowH: 0, actuals: { invoice: -46, booking: -40, stuffing: -8, ewaybill: -7, shippingBill: -6, departFactory: -1 } });
    const a = answerStatus(schedule, 0, useRecord.getState().events);
    expect(a.shipmentId).toBe(FLAGSHIP);
    expect(a.lamp.done).toBeGreaterThanOrEqual(6);
    expect(a.lamp.total).toBe(16);
    expect(a.baton.party).toBeTruthy();
    expect(a.lastProof).not.toBeNull();
    expect(a.watch.join(' ')).toMatch(/weights still disagree/);
  });

  it('prices the Red Sea options and opens the live Co-Pilot', () => {
    expect(classifyProblem('The Red Sea is closed, what now?')).toBe('lane_disruption');
    const dx = diagnose('The Red Sea is closed, what now?')!;
    expect(dx.copilot).toBe('red_sea');
    expect(dx.options).toHaveLength(3);
    expect(dx.options.find((o) => o.recommended)!.tradeoff).toMatch(/\+11 days · \$1,850 · 94%/);
    expect(dx.options[2].tradeoff).toMatch(/\$6,400 · 79%/);
  });

  it('has eight agents with contracts', () => {
    expect(AGENTS).toHaveLength(8);
    expect(AGENTS.every((a) => a.trigger && a.tools && a.guardrail)).toBe(true);
    expect(AGENTS.find((a) => a.id === 'comms')!.adjustable).toBe(true);
  });
});
