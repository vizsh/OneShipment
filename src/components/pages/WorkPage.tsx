import { useState, type ReactNode } from 'react';
import { ReadinessDesk } from '@/components/desk/FirstExport';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Fuel, Landmark, MessageSquareReply, ShieldAlert, Ship, Truck as TruckIcon, Upload } from 'lucide-react';

import { NoticeBell, PanelClock, Plate, SeatMenu } from '@/components/panel/kit';
import { GlossaryButton } from '@/components/shell/Glossary';
import { LampDot, type LampState } from '@/components/panel/RoutePanel';
import { BOOKING_STAGES, FILING_STAGES, SAILINGS, TRIP_STAGES, FLAGSHIP_REF, type Booking, type Filing, type LetterOfCredit, type Sailing, type Trip, type Truck } from '@/data/books';
import { usePersona } from '@/store/collab';
import { useShipment } from '@/store/shipment';
import { truckIssue, useBookingStage, useFilingStage, useHoursLeft, useTripStage, useWork, type Gate } from '@/store/work';

/**
 * The seat's own workbench: the work this company does for every client, not only for
 * the shared shipment. The shared shipment is one row here, flagged, and acting on it
 * moves the same milestones every other seat sees.
 */

export default function WorkPage() {
  const persona = usePersona();
  if (!persona) return null;
  const body =
    persona.id === 'forwarder' ? <ForwarderWork /> : persona.id === 'broker' ? <BrokerWork /> : persona.id === 'transporter' ? <TransporterWork /> : persona.id === 'exporter' ? <ExporterWork /> : null;
  return (
    <div className="scroll-quiet absolute inset-0 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1480px] px-7 pt-6 pb-14 max-md:px-4">{body}</div>
    </div>
  );
}

/* --- Shared pieces ------------------------------------------------------------------- */

function Head({ title, body }: { title: string; body: string }) {
  const persona = usePersona()!;
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[12.5px] text-muted">
          {persona.org} · {persona.person}
        </div>
        <h1 className="plate-title mt-1.5 text-[clamp(30px,3.4vw,46px)] text-ink">{title}</h1>
        <p className="mt-2 max-w-[700px] text-[13.5px] leading-relaxed text-muted">{body}</p>
      </div>
      <div className="flex items-center gap-2">
        <PanelClock />
        <GlossaryButton />
            <NoticeBell />
        <SeatMenu />
      </div>
    </header>
  );
}

function Figures({ items }: { items: { label: string; value: ReactNode; note?: ReactNode; tone?: 'red' | 'amber' | 'green' }[] }) {
  return (
    <div className="mt-6 grid grid-cols-4 gap-px overflow-hidden rounded-[8px] bg-[var(--color-hairline)] shadow-[0_0_0_1px_var(--color-hairline)] max-lg:grid-cols-2">
      {items.map((it) => (
        <div key={it.label} className="bg-[var(--plate)] px-5 py-4">
          <div className="text-[12px] text-muted">{it.label}</div>
          <div className={clsx('num mt-1 text-[28px] leading-none font-semibold', it.tone === 'red' ? 'text-[var(--color-crimson)]' : it.tone === 'amber' ? 'text-[var(--color-amber)]' : 'text-ink')}>{it.value}</div>
          {it.note && <div className="mt-1.5 text-[12px] text-muted">{it.note}</div>}
        </div>
      ))}
    </div>
  );
}

/** One lamp per stage: green behind, blue for "your move", red when held. */
function StageTrack({ stages, current, held, mine = true }: { stages: { id: string; label: string }[]; current: string; held?: boolean; mine?: boolean }) {
  const idx = stages.findIndex((s) => s.id === current);
  const last = idx === stages.length - 1;
  return (
    <div className="flex items-center gap-1" aria-label={`Stage: ${stages[idx]?.label}`}>
      {stages.map((s, i) => {
        const state: LampState = i < idx || (last && i === idx) ? 'green' : i === idx ? (held ? 'red' : mine ? 'lever' : 'white') : 'off';
        return (
          <span key={s.id} className="flex items-center gap-1" title={s.label}>
            <LampDot state={state} blink={i === idx && !last} />
            {i < stages.length - 1 && <span className={clsx('h-px w-3', i < idx ? 'bg-[var(--color-emerald)]' : 'bg-[var(--color-hairline)]')} />}
          </span>
        );
      })}
      <span className={clsx('ml-2 text-[12px] font-semibold', held ? 'text-[var(--color-crimson)]' : 'text-ink')}>{stages[idx]?.label}</span>
    </div>
  );
}

/** Runs a store action and shows why it was refused, under the row. */
function useGate() {
  const [msg, setMsg] = useState<Record<string, string>>({});
  const run = (key: string, fn: () => Gate) => {
    const r = fn();
    setMsg((m) => {
      const n = { ...m };
      if (r) n[key] = r;
      else delete n[key];
      return n;
    });
  };
  return { msg, run };
}

function GateNote({ text }: { text?: string }) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
          <div className="mt-2 flex items-start gap-2 rounded-[5px] bg-[var(--color-amber-soft,rgb(231_165_28/0.12))] px-3 py-2 text-[12.5px] text-[var(--color-ink-2)]">
            <ShieldAlert size={14} className="mt-0.5 flex-none text-[var(--color-amber)]" /> {text}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SharedFlag() {
  return <span className="ml-2 rounded-[3px] bg-[var(--lever)] px-1.5 py-0.5 align-middle text-[10px] font-bold text-white">Shared record</span>;
}

function Countdown({ relH, label }: { relH: number; label: string }) {
  const h = useHoursLeft(relH);
  const tone = h < 0 ? 'text-subtle line-through' : h < 8 ? 'text-[var(--color-crimson)]' : h < 24 ? 'text-[var(--color-amber)]' : 'text-ink';
  const mins = Math.max(0, Math.floor(h * 60));
  const txt = h < 0 ? 'passed' : h < 48 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} m` : `${Math.round(h / 24)} days`;
  return (
    <div>
      <div className="text-[11px] text-muted">{label}</div>
      <div className={clsx('num text-[13.5px] font-semibold', tone)}>{txt}</div>
    </div>
  );
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

/* --- Forwarder: sailings and bookings ------------------------------------------------ */

function ForwarderWork() {
  const bookings = useWork((s) => s.bookings);
  const ebl = useShipment((s) => s.actuals.ebl);
  const open = bookings.filter((b) => b.stage !== 'bl_issued' || (b.linked && ebl === undefined));
  const revenue = bookings.reduce((a, b) => a + b.rateUsd, 0);
  const awaitingSi = bookings.filter((b) => b.stage === 'confirmed').length;
  const requested = bookings.filter((b) => b.stage === 'requested').length;
  return (
    <>
      <Head title="Bookings" body="Space you hold on each sailing, every client booking against it, and the cut-offs that decide whether a box sails. Confirm space, chase shipping instructions, file VGM and release the B/L." />
      <Figures
        items={[
          { label: 'Open bookings', value: open.length, note: `${bookings.length} this fortnight` },
          { label: 'Awaiting confirmation', value: requested, tone: requested ? 'amber' : undefined, note: 'space requests from clients' },
          { label: 'Shipping instructions due', value: awaitingSi, tone: awaitingSi ? 'amber' : undefined, note: 'confirmed, no SI yet' },
          { label: 'Freight booked', value: usd(revenue), note: 'ocean freight, all clients' },
        ]}
      />
      <div className="mt-6 grid grid-cols-3 gap-4 max-xl:grid-cols-1">
        {SAILINGS.map((s) => (
          <SailingPlate key={s.id} s={s} bookings={bookings.filter((b) => b.sailingId === s.id)} />
        ))}
      </div>
    </>
  );
}

function SailingPlate({ s, bookings }: { s: Sailing; bookings: Booking[] }) {
  const used = bookings.filter((b) => b.stage !== 'requested').reduce((a, b) => a + b.teu, 0);
  const asked = bookings.filter((b) => b.stage === 'requested').reduce((a, b) => a + b.teu, 0);
  return (
    <Plate
      title={
        <span className="flex items-center gap-2">
          <Ship size={15} /> {s.vessel} {s.voyage}
        </span>
      }
      meta={`${s.line} · INNSA → ${s.podCode}`}
    >
      <div className="grid grid-cols-3 gap-3">
        <Countdown relH={s.siCutoffH} label="SI cut-off" />
        <Countdown relH={s.cargoCutoffH} label="Cargo cut-off" />
        <Countdown relH={s.etdH} label="ETD" />
      </div>
      <div className="mt-4">
        <div className="flex justify-between text-[12px] text-muted">
          <span>Allocation</span>
          <span className="num">
            <b className="text-ink">{used}</b> / {s.allocationTeu} TEU{asked ? ` · ${asked} requested` : ''}
          </span>
        </div>
        <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-[var(--enamel-deep)]">
          <motion.div animate={{ width: `${(used / s.allocationTeu) * 100}%` }} className="h-full bg-[var(--color-emerald)]" />
          <motion.div animate={{ width: `${(Math.min(asked, s.allocationTeu - used) / s.allocationTeu) * 100}%` }} className="h-full bg-[repeating-linear-gradient(45deg,var(--color-amber)_0_4px,transparent_4px_8px)]" />
        </div>
      </div>
      <ul className="mt-4 space-y-2.5">
        {bookings.map((b) => (
          <BookingRow key={b.id} b={b} />
        ))}
        {bookings.length === 0 && <li className="text-[13px] text-muted">No bookings on this sailing yet.</li>}
      </ul>
    </Plate>
  );
}

function BookingRow({ b }: { b: Booking }) {
  const stage = useBookingStage(b);
  const w = useWork();
  const leo = useShipment((s) => s.actuals.leo);
  const { msg, run } = useGate();
  const next: { label: string; fn: () => Gate } | null =
    stage === 'requested'
      ? { label: 'Confirm space', fn: () => w.confirmBooking(b.id) }
      : stage === 'confirmed'
        ? { label: 'Mark SI received', fn: () => w.receiveSi(b.id) }
        : stage === 'si_received'
          ? { label: 'File VGM', fn: () => w.fileVgm(b.id) }
          : stage === 'vgm_filed'
            ? b.linked
              ? { label: leo === undefined ? 'Issue e-BL' : 'Issue e-BL', fn: () => w.issueBl(b.id) }
              : { label: 'Confirm on board', fn: () => w.loadOnBoard(b.id) }
            : stage === 'on_board'
              ? { label: b.linked ? 'Issue e-BL' : 'Issue B/L', fn: () => w.issueBl(b.id) }
              : null;
  return (
    <li className={clsx('rounded-[6px] px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--color-hairline)]', b.linked ? 'bg-[var(--plate-hi)]' : 'bg-[var(--plate)]')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold text-ink">
            {b.client}
            {b.linked && <SharedFlag />}
          </div>
          <div className="num mt-0.5 truncate text-[11.5px] text-muted">
            {b.id} · {b.equipment} · {usd(b.rateUsd)}
          </div>
        </div>
        {next && (
          <button onClick={() => run(b.id, next.fn)} className="lever-btn !h-8 flex-none !px-3 !text-[12px]">
            {next.label}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <StageTrack stages={BOOKING_STAGES} current={stage} />
        {stage === 'requested' && (
          <button onClick={() => run(b.id, () => w.rollBooking(b.id))} className="text-[12px] font-semibold text-[var(--lever)] hover:underline">
            Roll to next sailing
          </button>
        )}
      </div>
      <GateNote text={msg[b.id]} />
    </li>
  );
}

/* --- Customs broker: filings --------------------------------------------------------- */

function BrokerWork() {
  const filings = useWork((s) => s.filings);
  const leo = useShipment((s) => s.actuals.leo);
  const stageOf = (f: Filing) => (f.linked && leo !== undefined ? 'leo' : f.stage);
  const queries = filings.filter((f) => stageOf(f) === 'query').length;
  const leoCount = filings.filter((f) => stageOf(f) === 'leo').length;
  const incentives = filings.reduce((a, f) => a + f.rodtepInr + f.drawbackInr, 0);
  const [filter, setFilter] = useState<string>('all');
  const shown = filings.filter((f) => filter === 'all' || stageOf(f) === filter);
  return (
    <>
      <Head title="Filings" body="Every shipping bill you are clearing, client by client: drafting the checklist, filing on ICEGATE, answering queries, getting through examination and securing the Let Export Order." />
      <Figures
        items={[
          { label: 'Shipping bills in progress', value: filings.length - leoCount },
          { label: 'Open customs queries', value: queries, tone: queries ? 'red' : undefined, note: 'answer within 24 h' },
          { label: 'LEO granted', value: leoCount, tone: 'green' },
          { label: 'Incentives to claim', value: inr(incentives), note: 'RoDTEP + duty drawback' },
        ]}
      />
      <div className="mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by stage">
        {[{ id: 'all', label: 'All' }, ...FILING_STAGES].map((s) => {
          const n = s.id === 'all' ? filings.length : filings.filter((f) => stageOf(f) === s.id).length;
          return (
            <button key={s.id} role="tab" aria-selected={filter === s.id} onClick={() => setFilter(s.id)} className={clsx('h-9 rounded-[5px] px-3 text-[12.5px] font-semibold', filter === s.id ? 'bg-[var(--graphite)] text-white' : 'bg-[var(--plate)] text-[var(--color-ink-2)] shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:bg-[var(--plate-hi)]')}>
              {s.label} <span className="num ml-1 opacity-60">{n}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4 max-xl:grid-cols-1">
        {shown.map((f) => (
          <FilingCard key={f.id} f={f} />
        ))}
      </div>
    </>
  );
}

function FilingCard({ f }: { f: Filing }) {
  const stage = useFilingStage(f);
  const w = useWork();
  const docsVerified = useShipment((s) => s.docsVerified);
  const setView = useShipment((s) => s.setView);
  const { msg, run } = useGate();
  const [reply, setReply] = useState('');
  const blocked = f.linked && !docsVerified && (stage === 'checklist' || stage === 'docs_pending');
  return (
    <Plate
      title={
        <span>
          {f.sbNo ?? 'Draft'} · {f.client}
          {f.linked && <SharedFlag />}
        </span>
      }
      meta={`${f.shipmentRef} · ${f.port}`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4">
        <div className="min-w-0">
          <div className="text-[13.5px] text-ink">{f.description}</div>
          <div className="num mt-1 text-[12px] text-muted">
            HS {f.hs} · FOB {inr(f.fobInr)}
          </div>
        </div>
        <div className="text-right text-[12px] text-muted">
          <div>RoDTEP {inr(f.rodtepInr)}</div>
          <div>Drawback {inr(f.drawbackInr)}</div>
        </div>
      </div>
      <div className="mt-3">
        <StageTrack stages={FILING_STAGES.filter((s) => s.id !== 'query' || stage === 'query')} current={stage} held={stage === 'query' || blocked} />
      </div>
      {blocked && (
        <div className="mt-3 flex items-start gap-2 rounded-[5px] bg-[var(--color-crimson-soft)] px-3 py-2 text-[12.5px]">
          <ShieldAlert size={14} className="mt-0.5 flex-none text-[var(--color-crimson)]" />
          <span>
            Invoice and packing list disagree on gross weight (12,400 vs 12,850 kg). Filing now would draw a query.{' '}
            <button onClick={() => setView('documents')} className="font-semibold text-[var(--lever)] hover:underline">
              Open Document X-Ray
            </button>
          </span>
        </div>
      )}
      {stage === 'query' && f.query && (
        <div className="mt-3 rounded-[6px] bg-[var(--color-crimson-soft)] p-3">
          <div className="text-[12px] font-semibold text-[var(--color-crimson)]">Query from the appraising officer</div>
          <p className="mt-1 text-[13px] text-ink">{f.query}</p>
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} placeholder="Your reply, with what you are attaching" className="field mt-2 w-full resize-none text-[13px]" aria-label="Reply to the query" />
          <button disabled={!reply.trim()} onClick={() => run(f.id, () => w.replyQuery(f.id, reply.trim()))} className="lever-btn mt-2 !h-9 !text-[12.5px] disabled:opacity-40">
            <MessageSquareReply size={14} /> File reply
          </button>
        </div>
      )}
      <ol className="mt-3 space-y-1 border-t border-[var(--color-hairline)] pt-3">
        {f.msgs.slice(-3).map((m, i) => (
          <li key={i} className="flex items-center gap-2 text-[12px]">
            <LampDot state={m.tone === 'ok' ? 'green' : m.tone === 'warn' ? 'amber' : 'white'} />
            <span className="text-[var(--color-ink-2)]">{m.text}</span>
            <span className="num ml-auto text-subtle">ICEGATE</span>
          </li>
        ))}
        {f.msgs.length === 0 && <li className="text-[12px] text-muted">No ICEGATE messages yet.</li>}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        {stage === 'docs_pending' && (
          <button onClick={() => run(f.id, () => w.requestDocs(f.id))} className="lever-btn !h-9 !text-[12.5px]">
            Request documents from client
          </button>
        )}
        {stage === 'checklist' && (
          <button onClick={() => run(f.id, () => w.fileShippingBill(f.id))} className="lever-btn !h-9 !text-[12.5px]">
            Approve checklist and file <ArrowRight size={14} />
          </button>
        )}
        {stage === 'filed' && <span className="text-[12.5px] text-muted">Waiting on the risk management system…</span>}
        {stage === 'examination' && (
          <button onClick={() => run(f.id, () => w.clearExamination(f.id))} className="lever-btn !h-9 !text-[12.5px]">
            Upload examination report
          </button>
        )}
        {stage === 'assessed' && (
          <button onClick={() => run(f.id, () => w.grantLeo(f.id))} className="lever-btn !h-9 !text-[12.5px]">
            Secure Let Export Order
          </button>
        )}
        {stage === 'leo' && (
          <span className="stamp" data-tone="green">
            LEO · out of charge
          </span>
        )}
      </div>
      <GateNote text={msg[f.id]} />
    </Plate>
  );
}

/* --- Transporter: fleet and trips ---------------------------------------------------- */

function TransporterWork() {
  const trucks = useWork((s) => s.trucks);
  const trips = useWork((s) => s.trips);
  const available = trucks.filter((t) => !truckIssue(t)).length;
  const unassigned = trips.filter((t) => t.stage === 'unassigned').length;
  const expiring = trucks.filter((t) => Math.min(t.insuranceDays, t.pucDays, t.permitDays) < 15).length;
  const billed = trips.reduce((a, t) => a + t.rateInr, 0);
  return (
    <>
      <Head title="Fleet & trips" body="Your trucks and drivers, their documents and FASTag balances, and every container move you have been given: assign a truck, raise the e-Way bill, dispatch, and prove the gate-in that pays you." />
      <Figures
        items={[
          { label: 'Trucks ready to dispatch', value: `${available} / ${trucks.length}` },
          { label: 'Trips without a truck', value: unassigned, tone: unassigned ? 'amber' : undefined },
          { label: 'Documents expiring < 15 days', value: expiring, tone: expiring ? 'red' : undefined, note: 'insurance, PUC, permit' },
          { label: 'Trips on the books', value: inr(billed) },
        ]}
      />
      <h2 className="plate-title mt-8 text-[22px] text-ink">Fleet</h2>
      <div className="mt-3 grid grid-cols-5 gap-3 max-2xl:grid-cols-3 max-md:grid-cols-1">
        {trucks.map((t) => (
          <TruckCard key={t.id} t={t} />
        ))}
      </div>
      <h2 className="plate-title mt-8 text-[22px] text-ink">Trips</h2>
      <div className="mt-3 space-y-3">
        {trips.map((t) => (
          <TripRow key={t.id} t={t} trucks={trucks} />
        ))}
      </div>
    </>
  );
}

function DocChip({ label, days }: { label: string; days: number }) {
  const tone = days < 0 ? 'red' : days < 15 ? 'amber' : 'green';
  return (
    <span className="flex items-center gap-1.5 text-[11.5px]">
      <LampDot state={tone} /> <span className="text-muted">{label}</span>
      <span className={clsx('num ml-auto font-semibold', tone === 'green' ? 'text-ink' : tone === 'amber' ? 'text-[var(--color-amber)]' : 'text-[var(--color-crimson)]')}>{days < 0 ? 'lapsed' : `${days} d`}</span>
    </span>
  );
}

function TruckCard({ t }: { t: Truck }) {
  const top = useWork((s) => s.topUpFastag);
  const issue = truckIssue(t);
  const st = t.status === 'on_trip' ? { l: 'On trip', lamp: 'lever' as LampState } : t.status === 'maintenance' ? { l: 'Workshop', lamp: 'red' as LampState } : issue ? { l: 'Blocked', lamp: 'amber' as LampState } : { l: 'Ready', lamp: 'green' as LampState };
  return (
    <div className="glass rounded-[8px] p-4">
      <div className="flex items-center justify-between">
        <span className="num text-[14px] font-semibold text-ink">{t.id}</span>
        <span className="flex items-center gap-1.5 text-[12px] font-semibold">
          <LampDot state={st.lamp} blink={t.status === 'on_trip'} /> {st.l}
        </span>
      </div>
      <div className="mt-1 text-[12px] text-muted">
        {t.type} · {t.driver}
      </div>
      <div className="mt-0.5 text-[12px] text-muted">{t.location}</div>
      <div className="mt-3 space-y-1.5">
        <DocChip label="Insurance" days={t.insuranceDays} />
        <DocChip label="PUC" days={t.pucDays} />
        <DocChip label="National permit" days={t.permitDays} />
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-[var(--color-hairline)] pt-3">
        <Fuel size={13} className="text-muted" />
        <span className={clsx('num text-[13px] font-semibold', t.fastagInr < 1000 ? 'text-[var(--color-amber)]' : 'text-ink')}>{inr(t.fastagInr)}</span>
        <span className="text-[11px] text-muted">FASTag</span>
        <button onClick={() => top(t.id, 2000)} className="ml-auto text-[12px] font-semibold text-[var(--lever)] hover:underline">
          Top up ₹2,000
        </button>
      </div>
    </div>
  );
}

function TripRow({ t, trucks }: { t: Trip; trucks: Truck[] }) {
  const stage = useTripStage(t);
  const w = useWork();
  const setView = useShipment((s) => s.setView);
  const { msg, run } = useGate();
  const [pick, setPick] = useState('');
  const slotLeft = useHoursLeft(t.slotH);
  return (
    <div className={clsx('glass rounded-[8px] p-4', t.linked && 'shadow-[inset_0_0_0_1.5px_var(--lever)]')}>
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-4 max-lg:grid-cols-1">
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold text-ink">
            {t.client}
            {t.linked && <SharedFlag />}
          </div>
          <div className="num mt-0.5 text-[11.5px] text-muted">
            {t.id} · {t.shipmentRef} · {t.container}
          </div>
        </div>
        <div className="text-[12.5px]">
          <div className="text-ink">
            {t.from} → {t.to}
          </div>
          <div className="num text-muted">
            {t.km} km · {inr(t.rateInr)} · gate slot {slotLeft < 0 ? 'passed' : `in ${Math.round(slotLeft)} h`}
          </div>
        </div>
        <div>
          <StageTrack stages={TRIP_STAGES} current={stage} />
          <div className="num mt-1 text-[11.5px] text-muted">
            {t.truckId ?? 'No truck'} {t.ewb && `· ${t.ewb.no}`}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {stage === 'unassigned' && (
            <>
              <select value={pick} onChange={(e) => setPick(e.target.value)} className="field !h-9 !text-[12.5px]" aria-label={`Truck for ${t.id}`}>
                <option value="">Choose a truck</option>
                {trucks.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.id} {truckIssue(k) ? '· not available' : `· ${k.driver}`}
                  </option>
                ))}
              </select>
              <button disabled={!pick} onClick={() => run(t.id, () => w.assignTruck(t.id, pick))} className="lever-btn !h-9 !text-[12.5px] disabled:opacity-40">
                <TruckIcon size={14} /> Assign
              </button>
            </>
          )}
          {stage === 'assigned' && (
            <button onClick={() => run(t.id, () => w.generateEwb(t.id))} className="lever-btn !h-9 !text-[12.5px]">
              Generate e-Way bill
            </button>
          )}
          {stage === 'ewb' && (
            <button onClick={() => run(t.id, () => w.dispatchTrip(t.id))} className="lever-btn !h-9 !text-[12.5px]">
              Dispatch
            </button>
          )}
          {stage === 'in_transit' &&
            (t.linked ? (
              <>
                <button onClick={() => setView('desk')} className="key-btn !h-9 !text-[12.5px]">
                  Driver's link
                </button>
                <button onClick={() => run(t.id, () => w.confirmTripGateIn(t.id))} className="lever-btn !h-9 !text-[12.5px]">
                  Confirm gate-in
                </button>
              </>
            ) : (
              <button onClick={() => run(t.id, () => w.confirmTripGateIn(t.id))} className="lever-btn !h-9 !text-[12.5px]">
                Confirm gate-in
              </button>
            ))}
          {stage === 'gated_in' && !t.linked && (
            <button onClick={() => run(t.id, () => w.deliverTrip(t.id))} className="key-btn !h-9 !text-[12.5px]">
              Close trip
            </button>
          )}
          {(stage === 'pod' || (stage === 'gated_in' && t.linked)) && (
            <span className="stamp" data-tone="green">
              {t.linked ? 'Gate-in · ₹18,500 released' : 'Closed'}
            </span>
          )}
        </div>
      </div>
      <GateNote text={msg[t.id]} />
    </div>
  );
}

/* --- Exporter: letters of credit and partners on every shipment ---------------------- */

function ExporterWork() {
  const lcs = useWork((s) => s.lcs);
  const bookings = useWork((s) => s.bookings);
  const filings = useWork((s) => s.filings);
  const trips = useWork((s) => s.trips);
  const mine = (ref: string) => ({ b: bookings.find((x) => x.shipmentRef === ref), f: filings.find((x) => x.shipmentRef === ref), t: trips.find((x) => x.shipmentRef === ref) });
  const refs = [...new Set([...bookings, ...trips].filter((x) => x.client.startsWith('Deccan')).map((x) => x.shipmentRef))];
  const open = lcs.filter((l) => l.status === 'open');
  return (
    <>
      <Head title="Orders & LCs" body="Your letters of credit and the documents each one calls for, and every shipment of yours with the partner doing each part of it. What partners do in their own seats shows up here as it happens." />
      <Figures
        items={[
          { label: 'Open letters of credit', value: open.length, note: usd(open.reduce((a, l) => a + l.amountUsd, 0)) },
          { label: 'Shipments in progress', value: refs.length },
          { label: 'Paid this quarter', value: usd(lcs.filter((l) => l.status === 'paid').reduce((a, l) => a + l.amountUsd, 0)), tone: 'green' },
          { label: 'Partners at work', value: 3, note: 'forwarder, broker, transporter' },
        ]}
      />
      <div className="mt-8">
        <ReadinessDesk />
      </div>
      <h2 className="plate-title mt-8 text-[22px] text-ink">Letters of credit</h2>
      <div className="mt-3 grid grid-cols-3 gap-4 max-xl:grid-cols-1">
        {lcs.map((l) => (
          <LcCard key={l.id} l={l} />
        ))}
      </div>
      <h2 className="plate-title mt-8 text-[22px] text-ink">Your shipments, partner by partner</h2>
      <Plate className="mt-3" pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead>
              <tr className="text-left text-[11.5px] text-muted">
                <th className="px-5 py-3 font-semibold">Shipment</th>
                <th className="px-3 py-3 font-semibold">Forwarder · booking</th>
                <th className="px-3 py-3 font-semibold">Broker · shipping bill</th>
                <th className="px-3 py-3 font-semibold">Transporter · trip</th>
              </tr>
            </thead>
            <tbody>
              {refs.map((ref) => {
                const m = mine(ref);
                return (
                  <tr key={ref} className="border-t border-[var(--color-hairline)]">
                    <td className="num px-5 py-3 font-semibold text-ink">
                      {ref}
                      {ref === FLAGSHIP_REF && <SharedFlag />}
                    </td>
                    <td className="px-3 py-3">{m.b ? <BookingCell b={m.b} /> : <span className="text-muted">Not booked</span>}</td>
                    <td className="px-3 py-3">{m.f ? <FilingCell f={m.f} /> : <span className="text-muted">No broker yet</span>}</td>
                    <td className="px-3 py-3">{m.t ? <TripCell t={m.t} /> : <span className="text-muted">No truck yet</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Plate>
    </>
  );
}

function BookingCell({ b }: { b: Booking }) {
  const st = useBookingStage(b);
  return <StageTrack stages={BOOKING_STAGES} current={st} mine={false} />;
}
function FilingCell({ f }: { f: Filing }) {
  const st = useFilingStage(f);
  return <StageTrack stages={FILING_STAGES.filter((s) => s.id !== 'query' || st === 'query')} current={st} held={st === 'query'} mine={false} />;
}
function TripCell({ t }: { t: Trip }) {
  const st = useTripStage(t);
  return <StageTrack stages={TRIP_STAGES} current={st} mine={false} />;
}

function LcCard({ l }: { l: LetterOfCredit }) {
  const w = useWork();
  const ebl = useShipment((s) => s.actuals.ebl);
  const lc = useShipment((s) => s.actuals.lc);
  const { msg, run } = useGate();
  const docs = l.linked ? l.docs.map((d) => (d.name.includes('e-BL') ? { ...d, ok: ebl !== undefined } : d.name.includes('origin') ? { ...d, ok: w.cooUploaded } : d)) : l.docs;
  const status = l.linked && lc !== undefined ? 'paid' : l.status;
  const ready = docs.every((d) => d.ok);
  return (
    <Plate
      title={
        <span className="flex items-center gap-2">
          <Landmark size={15} /> {l.id}
        </span>
      }
      meta={`${l.shipmentRef} · ${l.bank}`}
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-[12.5px] text-muted">{l.buyer}</div>
          <div className="num mt-1 text-[26px] leading-none font-semibold text-ink">{usd(l.amountUsd)}</div>
        </div>
        <span className="stamp" data-tone={status === 'paid' ? 'green' : status === 'presented' ? 'lever' : 'ink'}>
          {status === 'paid' ? 'Paid' : status === 'presented' ? 'Presented' : 'Open'}
        </span>
      </div>
      {status !== 'paid' && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Countdown relH={l.lsdH} label="Latest shipment date" />
          <Countdown relH={l.expiryH} label="LC expiry" />
        </div>
      )}
      <ul className="mt-3 space-y-1.5 border-t border-[var(--color-hairline)] pt-3">
        {docs.map((d) => (
          <li key={d.name} className="flex items-center gap-2 text-[12.5px]">
            <LampDot state={d.ok ? 'green' : 'off'} />
            <span className={d.ok ? 'text-ink' : 'text-muted'}>{d.name}</span>
            {l.linked && d.name.includes('origin') && !d.ok && (
              <button onClick={() => w.uploadCoo()} className="ml-auto flex items-center gap-1 text-[12px] font-semibold text-[var(--lever)] hover:underline">
                <Upload size={12} /> Upload
              </button>
            )}
          </li>
        ))}
      </ul>
      {status === 'open' && (
        <button onClick={() => run(l.id, () => w.presentLc(l.id))} className={clsx('mt-4 !h-10 w-full !text-[13px]', ready ? 'lever-btn' : 'key-btn')}>
          Present documents to the bank
        </button>
      )}
      <GateNote text={msg[l.id]} />
    </Plate>
  );
}

