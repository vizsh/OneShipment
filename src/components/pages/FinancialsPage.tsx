import { useState } from 'react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, FileCheck2, Loader2, Lock, ShieldCheck, Ship, Truck, TriangleAlert, type LucideIcon } from 'lucide-react';

import { DemurrageWhatIf } from '@/components/dash/DemurrageWhatIf';
import { InvoicePreview } from '@/components/dash/InvoicePreview';
import { DashPage, ShipmentPicker } from '@/components/dash/kit';
import type { LedgerRow, LedgerStatus } from '@/components/dash/ledger';
import { usePortfolio } from '@/components/dash/usePortfolio';
import { CashChart, cashEvents } from '@/components/money/CashChart';
import { CostBars } from '@/components/money/CostBars';
import { CostMap, CostWaterfall, sumCosts } from '@/components/money/CostCharts';
import { useLedger } from '@/components/money/useLedger';
import { LampDot, type LampState } from '@/components/panel/RoutePanel';
import { BOOKED_DEMURRAGE, COSTS, DEMURRAGE_BUDGET, INR_PER_USD, MUNDRA_HOLD_RATE, type CostCategory } from '@/data/finance';
import { FLEET } from '@/data/fleet';
import { QUOTES } from '@/data/partners';
import { DISRUPTIONS, FLAGSHIP, ROLES, type EscrowLine, type ShipmentId } from '@/data/shipment';
import { SURAT } from '@/lib/fleet';
import { formatDuration, formatStamp } from '@/lib/format';
import { formatCompact, formatMoney, parseMoney, showUsd, showUsdCompact, toInr } from '@/lib/money';
import { escrowStatus, milestoneStatuses, type EscrowStatus } from '@/lib/schedule';
import { demurrageUsd, payeeOf, useScheduleFor, useShipment, type ShipmentState } from '@/store/shipment';

/* --- Live money model -------------------------------------------------------------------- */

interface Exposure {
  label: string;
  usd: number;
  live: boolean;
}

/** Demurrage and detention across the book, accruing live where a box is stuck. */
function exposures(s: ShipmentState): Exposure[] {
  const out: Exposure[] = [];
  if (s.disruption) {
    const def = DISRUPTIONS[s.disruption.kind];
    out.push({
      label: `${def.short}, Chakan to Duisburg`,
      usd: demurrageUsd(def.ratePerDay, (performance.now() - s.disruption.startedMs) / 1000),
      live: true,
    });
  }
  for (const r of s.resolved)
    out.push({
      label: `${DISRUPTIONS[r.kind].short}, stopped`,
      usd: r.accruedUsd,
      live: false,
    });
  const held = s.hold0494 === 'active';
  const holdEnd = held ? s.nowH : (s.hold0494AtH ?? s.nowH);
  out.push({
    label: held ? 'Ground rent at Mundra' : 'Ground rent at Mundra, stopped',
    usd: (MUNDRA_HOLD_RATE / 24) * Math.max(0, holdEnd - SURAT.holdSinceH),
    live: held,
  });
  for (const usd of Object.values(BOOKED_DEMURRAGE)) out.push({ label: 'Missed connection at Colombo', usd, live: false });
  return out;
}

function costsFor(id: string, assignments: ShipmentState['assignments'], estimate?: Record<CostCategory, number>): Record<CostCategory, number> {
  // New bookings have no contracted cost sheet yet; they carry an estimate.
  const base = COSTS[id] ?? estimate!;
  const pid = (assignments as Record<string, string | undefined>)[id];
  if (!pid) return base;
  const quote = QUOTES[id as ShipmentId]?.find((q) => q.partner === pid);
  return quote ? { ...base, freight: quote.priceUsd } : base;
}

const inrOf = (text: string) => {
  const p = parseMoney(text);
  return toInr(p.amount, p.currency);
};

export default function FinancialsPage() {
  const state = useShipment();
  const portfolio = usePortfolio();
  const ledger = useLedger();
  const [preview, setPreview] = useState<LedgerRow | null>(null);
  const events = cashEvents(ledger);
  const exp = exposures(state);
  const lost = exp.reduce((a, e) => a + e.usd, 0);
  const due = events.filter((e) => e.into && e.row.status !== 'Settled');
  const toPay = events.filter((e) => !e.into && e.row.status !== 'Settled').reduce((a, e) => a + e.inr, 0);
  const coming = due.reduce((a, e) => a + e.inr, 0);
  const last = due[due.length - 1];

  return (
    <DashPage view="financials" subtitle="Every payment in the currency it is made in. Totals are in rupees." actions={<ShipmentPicker />}>
      <InvoicePreview row={preview} onClose={() => setPreview(null)} />
      <section className="overflow-hidden rounded-[8px] bg-[var(--graphite)] text-white" aria-label="Cash across the book">
        <div className="grid grid-cols-[minmax(0,1fr)_300px] max-xl:grid-cols-1">
          <div className="min-w-0 px-6 pt-5 pb-3">
            <h2 className="plate-title text-[28px] leading-none">
              {formatCompact(coming)} still to come in
              {last && <span className="text-white/65">, the last of it on {formatStamp(last.row.dueH).slice(4, 10)}</span>}
            </h2>
            <p className="mt-2 mb-4 text-[13px] text-white/75">Net cash by due date. Solid has moved, dashed is forecast. Select a payment to open its invoice.</p>
            <CashChart events={events} nowH={state.nowH} onOpen={setPreview} />
          </div>
          <div className="flex flex-col border-l border-white/10 px-6 py-5 max-xl:border-t max-xl:border-l-0">
            <h3 className="text-[14px] font-semibold">Lost to delays this month</h3>
            <div className="num mt-2 text-[30px] leading-none font-semibold">{showUsd(lost)}</div>
            <div className="mt-3 h-[6px] overflow-hidden rounded-full bg-white/14">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, (lost / DEMURRAGE_BUDGET) * 100)}%`,
                  background: lost / DEMURRAGE_BUDGET > 0.6 ? '#ff6a5c' : '#ffb31f',
                }}
              />
            </div>
            <p className="mt-2 text-[12.5px] text-white/70">
              <span className="num text-white">{((lost / DEMURRAGE_BUDGET) * 100).toFixed(1)}%</span> of the {showUsdCompact(DEMURRAGE_BUDGET)} set aside
            </p>
            <ul className="mt-3 space-y-2 text-[13px]">
              {exp.map((e) => (
                <li key={e.label} className="flex items-start gap-2.5">
                  <LampDot state={e.live ? 'red' : 'off'} blink={e.live} className="mt-1" />
                  <span className="min-w-0 flex-1 leading-snug text-white/85">{e.label}</span>
                  <span className="num">{showUsd(e.usd)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-5">
              <div className="flex items-baseline justify-between border-t border-white/10 pt-4 text-[13px]">
                <span className="text-white/75">Still to pay partners</span>
                <span className="num text-[16px] font-semibold">{formatCompact(toPay)}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <EscrowRun />
      <CostStory state={state} portfolio={portfolio} delayUsd={lost} />
      <DemurrageWhatIf />
      <div className="mt-5 grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.3fr)] items-start gap-5 max-[1180px]:grid-cols-1">
        <CostBars
          items={portfolio.map((row) => ({
            row,
            c: costsFor(row.id, state.assignments, row.costs),
          }))}
        />
        <Ledger rows={ledger} onOpen={setPreview} />
      </div>
      <p className="mt-3 text-[12px] text-subtle">Demo rates: ₹{INR_PER_USD} to the US dollar, ₹102 to the euro, ₹117 to the pound.</p>
    </DashPage>
  );
}

/* --- Cost build-up and cost map ---------------------------------------------------------- */

function CostStory({ state, portfolio, delayUsd }: { state: ShipmentState; portfolio: ReturnType<typeof usePortfolio>; delayUsd: number }) {
  const pick = useShipment((s) => s.selectShipment);
  const items = portfolio.map((row) => ({
    row,
    c: costsFor(row.id, state.assignments, row.costs),
  }));
  const sel = items.find((x) => x.row.id === state.selected) ?? items[0];
  const shares = items.map((x) => (sumCosts(x.c) / x.row.valueUsd) * 100).sort((a, b) => a - b);
  const median = shares[Math.floor(shares.length / 2)];
  // Delay charges: what is booked against this shipment, plus the live accrual on the flagship.
  const delay = (BOOKED_DEMURRAGE[sel.row.id] ?? 0) + (sel.row.id === FLAGSHIP && state.disruption ? delayUsd - Object.values(BOOKED_DEMURRAGE).reduce((a, b) => a + b, 0) : 0);
  return (
    <div className="mt-5 grid grid-cols-2 gap-5 max-[1180px]:grid-cols-1">
      <CostWaterfall title={`${sel.row.origin} to ${sel.row.destination}`} costs={sel.c} valueUsd={sel.row.valueUsd} delayUsd={Math.max(0, delay)} bookMedianShare={median} />
      <CostMap items={items} selected={sel.row.id} onPick={(id) => pick(id as ShipmentId)} />
    </div>
  );
}

/* --- Escrow ------------------------------------------------------------------------------- */

type StageState = 'locked' | 'verified' | 'released' | 'blocked' | 'scheduled';

const STAGE: Record<string, { title: string; proof: string; icon: LucideIcon }> = {
  gateIn: {
    title: 'Box enters the port',
    proof: 'Gate photo and camera read',
    icon: Truck,
  },
  leo: {
    title: 'Customs clears it',
    proof: 'Let Export Order from ICEGATE',
    icon: ShieldCheck,
  },
  loaded: {
    title: 'Loaded on the vessel',
    proof: 'Carrier’s on-board notice',
    icon: Ship,
  },
  lc: {
    title: 'Papers reach the bank',
    proof: 'e-Bill of lading under the LC',
    icon: FileCheck2,
  },
  ata: { title: 'Arrives', proof: 'Terminal arrival scan', icon: Ship },
  delivered: {
    title: 'Buyer signs',
    proof: 'Signed delivery note',
    icon: FileCheck2,
  },
};
const WORD: Record<StageState, string> = {
  locked: 'Held in escrow',
  scheduled: 'Will release on forecast',
  blocked: 'Blocked',
  verified: 'Proof accepted, paying',
  released: 'Paid',
};
const LAMP: Record<StageState, LampState> = {
  locked: 'off',
  scheduled: 'white',
  blocked: 'red',
  verified: 'lever',
  released: 'green',
};

/**
 * Milestone proof lands, the contract verifies it, then funds move. A payout reads
 * "Proof accepted" for the first couple of seconds, so the hand-off is visible live.
 */
const VERIFY_WINDOW_H = 2.2 / 3600;

function stageState(st: EscrowStatus, actualH: number | undefined, nowH: number): StageState {
  if (st === 'released' && actualH !== undefined && nowH - actualH < VERIFY_WINDOW_H) return 'verified';
  return st;
}

function EscrowRun() {
  const id = useShipment((s) => s.selected);
  const nowH = useShipment((s) => s.nowH);
  const assignments = useShipment((s) => s.assignments);
  const schedule = useScheduleFor(id);
  const ms = milestoneStatuses(schedule, nowH, nowH);
  const lines = FLEET[id].escrow;
  const states = lines.map((l) => stageState(escrowStatus(ms[l.trigger]), schedule.byId[l.trigger]?.actualH, nowH));
  const paid = (s: StageState) => s === 'released' || s === 'verified';
  // Proof can only be supplied for the next stage in line; later ones wait their turn.
  const next = states.findIndex((s) => !paid(s));
  const held = lines.reduce((a, l, i) => a + (paid(states[i]) ? 0 : inrOf(l.amount)), 0);
  return (
    <section className="glass mt-5 rounded-[8px] px-6 pt-5 pb-6" aria-label="Escrow">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[17px] font-semibold text-ink">
          Proof releases the money, {FLEET[id].origin} to {FLEET[id].destination}
        </h2>
        <span className="text-[13px] text-muted">
          <span className="num font-semibold text-ink">{formatCompact(held)}</span> held
        </span>
      </header>
      <ol className="mt-6 grid grid-cols-4 max-lg:grid-cols-1 max-lg:gap-6">
        {lines.map((l, i) => {
          const st = states[i];
          const ok = paid(st);
          const stage = STAGE[l.trigger] ?? {
            title: l.triggerLabel,
            proof: 'Milestone proof',
            icon: FileCheck2,
          };
          const plan = schedule.byId[l.trigger];
          const at = plan?.actualH ?? plan?.plannedH;
          const Icon = stage.icon;
          const into = l.id === 'exporter';
          return (
            <li key={l.id} className="relative pr-7 max-lg:pr-0">
              {i < lines.length - 1 && (
                <span className="absolute top-[22px] right-3 left-[56px] h-[4px] overflow-hidden rounded-full bg-[rgb(28_35_33/0.14)] max-lg:hidden">
                  <motion.span
                    className="block h-full rounded-full bg-[var(--graphite)]"
                    initial={false}
                    animate={{ width: ok ? '100%' : '0%' }}
                    transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                  />
                </span>
              )}
              <span
                className={clsx(
                  'relative grid h-12 w-12 place-items-center rounded-[9px] transition-colors duration-300',
                  ok
                    ? 'bg-[var(--graphite)] text-white'
                    : st === 'blocked'
                      ? 'bg-white text-[var(--color-crimson)] shadow-[inset_0_0_0_2px_var(--color-crimson)]'
                      : 'bg-white text-ink shadow-[inset_0_0_0_1px_rgb(28_35_33/0.28)]',
                )}
              >
                <Icon size={20} />
                <span
                  className={clsx(
                    'absolute -right-1.5 -bottom-1.5 grid h-5 w-5 place-items-center rounded-full ring-2 ring-[var(--plate)]',
                    ok ? 'bg-[#1c6b45] text-white' : 'bg-[#dfe2db] text-[#3b4440]',
                  )}
                >
                  {ok ? <Check size={11} strokeWidth={3} /> : st === 'blocked' ? <TriangleAlert size={10} /> : <Lock size={10} />}
                </span>
              </span>
              <div className="mt-4 text-[13.5px] font-semibold text-ink">{stage.title}</div>
              <div className="mt-0.5 text-[12.5px] text-muted">{stage.proof}</div>
              <div className="num mt-3 text-[23px] leading-none font-semibold tracking-[-0.02em] text-ink">{l.amount}</div>
              <div className="mt-1.5 text-[12.5px] text-muted">
                {into ? 'to' : 'paid to'} {payeeOf(assignments, id, l)}
              </div>
              <div className="mt-3 flex items-center gap-2 text-[12.5px] text-ink">
                <LampDot state={LAMP[st]} blink={st === 'verified' || st === 'blocked'} />
                <span>{WORD[st]}</span>
                {at !== undefined && <span className="num text-subtle">{formatStamp(at).slice(4, 10)}</span>}
              </div>
              {!ok && <div className="mt-3 min-h-9">{i === next ? <ProofButton id={id} line={l} /> : <span className="text-[12.5px] text-subtle">Waits for the step before</span>}</div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Why the next stage's proof cannot be supplied yet, if it cannot. */
function useProofGate(
  id: ShipmentId,
  trigger: string,
): {
  ok: boolean;
  busy?: string;
  reason?: string;
  fix?: { view: 'documents' | 'tower'; label: string };
} {
  const gateIn = useShipment((s) => s.actuals.gateIn !== undefined);
  const leo = useShipment((s) => s.actuals.leo !== undefined);
  const loaded = useShipment((s) => s.actuals.loaded !== undefined);
  const driving = useShipment((s) => s.driving);
  const docs = useShipment((s) => s.docsVerified);
  const customs = useShipment((s) => s.customs);
  const hold = useShipment((s) => s.hold0494 === 'active');
  if (id === 'SHP-2611-0494') return trigger === 'leo' && hold ? { ok: true } : { ok: false };
  if (id !== FLAGSHIP) return { ok: false };
  if (trigger === 'gateIn') return driving ? { ok: false, busy: 'Truck driving to Gate 4…' } : { ok: true };
  if (trigger === 'leo') {
    if (!gateIn) return { ok: false, reason: 'Needs the gate photo first' };
    if (!docs)
      return {
        ok: false,
        reason: 'The weights on the papers disagree',
        fix: { view: 'documents', label: 'Fix the papers' },
      };
    if (customs === 'active')
      return {
        ok: false,
        reason: 'Customs is holding the box',
        fix: { view: 'tower', label: 'Open the Co-Pilot' },
      };
    return { ok: true };
  }
  if (trigger === 'loaded') return leo ? { ok: true } : { ok: false, reason: 'Needs customs clearance first' };
  if (trigger === 'lc') return loaded ? { ok: true } : { ok: false, reason: 'Needs the box on board first' };
  return { ok: false };
}

/** Supplies the milestone's proof through the real workflow action, so every view moves with it. */
function ProofButton({ id, line }: { id: ShipmentId; line: EscrowLine }) {
  const prove = useShipment((s) => s.proveMilestone);
  const setView = useShipment((s) => s.setView);
  const gate = useProofGate(id, line.trigger);
  if (gate.busy)
    return (
      <span className="flex h-9 items-center gap-2 text-[12.5px] font-semibold text-ink">
        <Loader2 size={14} className="animate-spin" /> {gate.busy}
      </span>
    );
  if (!gate.ok && !gate.reason) return <span className="text-[12.5px] text-subtle">Pays itself {line.triggerLabel}</span>;
  if (!gate.ok)
    return gate.fix ? (
      <div>
        <p className="mb-2 text-[12.5px] text-[var(--color-crimson)]">{gate.reason}</p>
        <button onClick={() => setView(gate.fix!.view)} className="lever-btn !h-9">
          {gate.fix.label} <ArrowRight size={14} />
        </button>
      </div>
    ) : (
      <span className="text-[12.5px] text-subtle">{gate.reason}</span>
    );
  return (
    <button onClick={() => prove(line.trigger)} className="lever-btn !h-9" title="Simulates the proof arriving from its source">
      Send the proof <ArrowRight size={14} />
    </button>
  );
}

/* --- Ledger ------------------------------------------------------------------------------- */

const STATUS_LAMP: Record<LedgerStatus, LampState> = {
  'In escrow': 'white',
  Settled: 'green',
  'On hold': 'red',
  Pending: 'amber',
  Disputed: 'red',
};

function Ledger({ rows, onOpen }: { rows: LedgerRow[]; onOpen: (r: LedgerRow) => void }) {
  const nowH = useShipment((s) => s.nowH);
  const [status, setStatus] = useState<'all' | LedgerStatus>('all');
  const [ship, setShip] = useState('all');
  const shown = rows.filter((r) => (status === 'all' || r.status === status) && (ship === 'all' || r.shipment === ship));
  const total = shown.reduce((a, r) => a + inrOf(r.original), 0);
  const ships = [...new Set(rows.map((r) => r.shipment))];
  return (
    <section className="glass min-w-0 overflow-hidden rounded-[8px]" aria-label="Invoices">
      <header className="flex flex-wrap items-start justify-between gap-3 px-6 pt-5">
        <div>
          <h2 className="text-[17px] font-semibold text-ink">Invoices</h2>
          <p className="mt-1 text-[13px] text-muted">
            {shown.length} worth <span className="num text-ink">{formatCompact(total)}</span>
          </p>
        </div>
        <select value={ship} onChange={(e) => setShip(e.target.value)} aria-label="Shipment" className="field num !w-[170px]">
          <option value="all">All shipments</option>
          {ships.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </header>
      <div className="scroll-quiet flex gap-1 overflow-x-auto px-5 pt-3 pb-3" role="radiogroup" aria-label="Status">
        {(['all', 'In escrow', 'Pending', 'On hold', 'Disputed', 'Settled'] as const).map((v) => {
          const n = v === 'all' ? rows.length : rows.filter((r) => r.status === v).length;
          return (
            <button
              key={v}
              role="radio"
              aria-checked={status === v}
              onClick={() => setStatus(v)}
              className={clsx(
                'flex h-8 shrink-0 items-center gap-1.5 rounded-[5px] px-3 text-[12.5px] font-semibold transition-colors',
                status === v ? 'bg-[var(--graphite)] text-white' : 'text-muted hover:bg-black/5 hover:text-ink',
              )}
            >
              {v === 'all' ? 'All' : v} <span className="num font-normal opacity-75">{n}</span>
            </button>
          );
        })}
      </div>
      <div className="scroll-quiet max-h-[492px] overflow-auto border-t border-[var(--color-hairline)]">
        <table className="w-full min-w-[600px] border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-[var(--plate)] text-[12px] text-muted">
            <tr className="border-b border-[var(--color-hairline)]">
              <th className="py-2 pr-3 pl-6 font-medium">Paid to</th>
              <th className="px-3 font-medium">Due</th>
              <th className="px-3 font-medium">Status</th>
              <th className="py-2 pr-6 pl-3 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {shown.map((r) => {
                const p = parseMoney(r.original);
                return (
                  <motion.tr
                    key={r.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    onClick={() => onOpen(r)}
                    className="cursor-pointer border-b border-[var(--color-hairline)] text-[13px] transition-colors last:border-0 hover:bg-white"
                  >
                    <td className="py-2.5 pr-3 pl-6">
                      <button className="block max-w-[260px] text-left" aria-label={`Open invoice ${r.id}`}>
                        <span className="block truncate font-semibold text-ink">{r.payee}</span>
                        <span className="mt-0.5 block truncate text-[12px] text-subtle">
                          {r.role === 'exporter' ? 'Export proceeds' : r.category.replace(' & CHA', '').replace(' & THC', '')}
                          {r.role && r.role !== 'exporter' ? `, ${ROLES[r.role].label.toLowerCase()}` : ''}, <span className="num">{r.shipment.slice(-4)}</span>
                        </span>
                      </button>
                    </td>
                    <td className="px-3 whitespace-nowrap">
                      <span className="num text-ink">{formatStamp(r.dueH).slice(4, 10)}</span>
                      {r.status !== 'Settled' && <span className="num block text-[12px] text-subtle">{r.dueH > nowH ? `in ${formatDuration(r.dueH - nowH).split(' ')[0]}` : 'due'}</span>}
                    </td>
                    <td className="px-3 whitespace-nowrap">
                      <span className="flex items-center gap-2 text-ink">
                        <LampDot state={STATUS_LAMP[r.status]} blink={r.status === 'On hold'} /> {r.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-6 pl-3 text-right">
                      <span className="num block text-[14px] font-semibold text-ink">{r.original}</span>
                      {p.currency !== 'INR' && <span className="num block text-[12px] text-subtle">{formatMoney(toInr(p.amount, p.currency))}</span>}
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>
          </tbody>
        </table>
        {shown.length === 0 && <p className="px-6 py-12 text-center text-[13px] text-muted">No invoices match.</p>}
      </div>
    </section>
  );
}
