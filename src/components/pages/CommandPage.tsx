import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ProgrammeOutcomes } from '@/components/desk/FirstExport';
import clsx from 'clsx';
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react';
import { ArrowRight, Crosshair, X } from 'lucide-react';

import { DashPage } from '@/components/dash/kit';
import { LampDot } from '@/components/panel/RoutePanel';
import { Plate } from '@/components/panel/kit';
import { Feed } from '@/components/hud/WorkspacePanel';
import { MoneySankey, ParallelCoords, passes, RiskKey, Scorecard, type Brushes, type Flow } from '@/components/command/Charts';
import { cellValue, HORIZON_DAYS, HorizonClock, RiskHorizon, type HorizonMetric } from '@/components/command/RiskHorizon';
import { moneyToUsd } from '@/data/finance';
import { PROVIDERS } from '@/data/providers';
import { ESCROW, SHIPMENT, SHIPMENT_IDS, type ShipmentId } from '@/data/shipment';
import { BOARD, DIMENSIONS, riskHex } from '@/lib/command';
import { formatCompact, parseMoney, showUsd, showUsdCompact, usdIn } from '@/lib/money';
import { escrowStatus, milestoneStatuses } from '@/lib/schedule';
import { useSchedule, useShipment } from '@/store/shipment';

function Count({ value, fmt }: { value: number; fmt: (v: number) => string }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, fmt);
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1] });
    return () => c.stop();
  }, [mv, value]);
  return <motion.span className="num">{text}</motion.span>;
}

/** The dark instrument face every chart on this page is set in. */
function Face({ title, note, action, children, className }: { title?: string; note?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('min-w-0 overflow-hidden rounded-[10px] bg-[#101513] text-white shadow-[0_18px_44px_-26px_rgb(28_35_33/0.9),inset_0_1px_0_rgb(255_255_255/0.07)]', className)}>
      {title && (
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 pt-4">
          <div className="min-w-0">
            <h2 className="text-[15.5px] leading-tight font-semibold">{title}</h2>
            {note && <p className="mt-1 max-w-[68ch] text-[12.5px] leading-snug text-[#9aa69f]">{note}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

function Toggle<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-[6px] bg-white/[0.08] p-0.5">
      {options.map(([v, l]) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={clsx('h-8 rounded-[5px] px-3 text-[12px] font-semibold transition-colors', value === v ? 'bg-[#f3f4ee] text-[#1c2321]' : 'text-[#c5cdc8] hover:text-white')}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export default function CommandPage() {
  const [selected, setSelected] = useState<string | null>(null);
  const [brushes, setBrushes] = useState<Brushes>({});
  const [metric, setMetric] = useState<HorizonMetric>('risk');
  const [day, setDay] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Play walks the cursor through the fortnight, a day every 0.7 s, and stops at the end.
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setDay((d) => (d >= HORIZON_DAYS - 1 ? (setPlaying(false), d) : d + 1)), 700);
    return () => clearInterval(t);
  }, [playing]);
  const visible = useMemo(() => new Set(BOARD.filter((r) => passes(r, brushes)).map((r) => r.id)), [brushes]);
  const rows = BOARD.filter((r) => visible.has(r.id));
  const sel = BOARD.find((r) => r.id === selected) ?? null;
  const nowH = useShipment((s) => s.nowH);
  const goTo = useShipment((s) => s.setView);
  const pick = useShipment((s) => s.selectShipment);
  const schedule = useSchedule();
  const st = milestoneStatuses(schedule, nowH, nowH);
  const brushed = Object.values(brushes).filter(Boolean).length;
  const risky = rows.filter((r) => (r.outlook[day] ?? r.risk) >= 66).length;

  const kpis = [
    {
      label: 'Cargo value in view',
      value: usdIn(rows.reduce((a, r) => a + r.valueUsd, 0)),
      fmt: (v: number) => formatCompact(v),
    },
    {
      label: day === 0 ? 'At high risk' : `At high risk on day +${day}`,
      value: risky,
      fmt: (v: number) => `${Math.round(v)} of ${rows.length}`,
    },
    {
      label: 'Demurrage exposure per day',
      value: usdIn(rows.reduce((a, r) => a + r.exposureUsd, 0)),
      fmt: (v: number) => formatCompact(v),
    },
    {
      label: 'CO₂e in transit',
      value: rows.reduce((a, r) => a + r.co2T, 0),
      fmt: (v: number) => `${v.toFixed(1)} t`,
    },
  ];

  const released = ESCROW.map((e) => escrowStatus(st[e.trigger])).join();
  const flows = useMemo<Flow[]>(
    () =>
      ESCROW.map((e, i) => {
        const s = released.split(',')[i];
        return {
          label: e.party,
          ...parseMoney(e.amount),
          usd: moneyToUsd(e.amount),
          proof: PROOF[e.id],
          state: s === 'released' ? 'released' : s === 'blocked' ? 'blocked' : 'locked',
        };
      }),
    [released],
  );

  const fw = PROVIDERS.filter((p) => p.category === 'forwarder').slice(0, 3);

  return (
    <DashPage view="command" subtitle="Every shipment on one board: where delay is building over the next 14 days, what it would cost, and which payments are waiting on proof.">
      <Face>
        <dl className="grid grid-cols-4 gap-px bg-white/[0.08] max-lg:grid-cols-2">
          {kpis.map((k) => (
            <div key={k.label} className="bg-[#101513] px-5 py-3.5">
              <dt className="text-[12px] text-[#9aa69f]">{k.label}</dt>
              <dd className="mt-0.5 text-[22px] leading-tight font-semibold">
                <Count value={k.value} fmt={k.fmt} />
              </dd>
            </div>
          ))}
        </dl>
        <div className="grid grid-cols-[minmax(0,1fr)_330px] border-t border-white/[0.08] max-xl:grid-cols-1">
          <div className="relative min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
              <div>
                <h2 className="text-[15.5px] leading-tight font-semibold">Next 14 days</h2>
                <p className="mt-1 max-w-[52ch] text-[12.5px] text-[#9aa69f]">
                  {metric === 'risk' ? 'Each cell is the chance a lane misses its promised date that day.' : 'Each cell is demurrage per day, weighted by the chance of delay.'} Drag the day, or press
                  play.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <HorizonClock
                  day={day}
                  onDay={(d) => {
                    setPlaying(false);
                    setDay(d);
                  }}
                  nowH={nowH}
                  playing={playing}
                  onPlay={setPlaying}
                />
                <Toggle
                  label="Measure"
                  value={metric}
                  onChange={setMetric}
                  options={[
                    ['risk', 'Delay risk'],
                    ['cost', 'Likely cost'],
                  ]}
                />
              </div>
            </div>
            <div className="scroll-quiet overflow-x-auto">
              <div className="min-w-[560px]">
                <RiskHorizon
                  rows={rows}
                  metric={metric}
                  day={day}
                  onDay={(d) => {
                    setPlaying(false);
                    setDay(d);
                  }}
                  selected={selected}
                  onSelect={setSelected}
                  nowH={nowH}
                />
              </div>
            </div>
            <div className="px-5 pt-1 pb-4 text-[11.5px] text-[#b4beb8]">
              <RiskKey />
            </div>
          </div>

          <aside className="flex min-h-0 flex-col border-l border-white/[0.08] max-xl:border-t max-xl:border-l-0" aria-label="Board">
            <AnimatePresence mode="wait" initial={false}>
              {sel ? (
                <motion.div key={sel.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[16px] leading-tight font-semibold">{sel.lane}</h3>
                      <div className="num mt-1 text-[12px] text-[#9aa69f]">{sel.id}</div>
                    </div>
                    <button
                      onClick={() => setSelected(null)}
                      aria-label="Back to the full board"
                      className="grid h-8 w-8 place-items-center rounded-[5px] text-[#9aa69f] hover:bg-white/10 hover:text-white"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <dl className="mt-4">
                    {DIMENSIONS.map((d) => (
                      <div key={d.key} className="flex items-baseline justify-between border-b border-white/[0.08] py-2 text-[13px]">
                        <dt className="text-[#9aa69f]">{d.label}</dt>
                        <dd className="num font-semibold">{d.fmt(sel[d.key])}</dd>
                      </div>
                    ))}
                  </dl>
                  <Outlook values={sel.outlook} rate={sel.exposureUsd} />
                  <button
                    onClick={() => {
                      if (SHIPMENT_IDS.includes(sel.id as ShipmentId)) pick(sel.id as ShipmentId);
                      goTo('shipments');
                    }}
                    className="mt-auto flex h-10 items-center justify-center gap-2 rounded-[5px] bg-[#f3f4ee] text-[13px] font-semibold text-[#1c2321] hover:bg-white"
                  >
                    Open in shipments <ArrowRight size={15} />
                  </button>
                </motion.div>
              ) : (
                <motion.ol
                  key="list"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="scroll-quiet max-h-[640px] flex-1 overflow-y-auto py-1.5"
                >
                  <li className="flex items-baseline justify-between px-5 pt-2.5 pb-1.5 text-[11.5px] text-[#9aa69f]">
                    <span>Ranked for {day === 0 ? 'today' : `day +${day}`}</span>
                    <span>{metric === 'risk' ? 'risk' : 'cost / day'}</span>
                  </li>
                  {[...rows]
                    .sort((a, b) => cellValue(b, day, metric) - cellValue(a, day, metric))
                    .map((r) => (
                      <li key={r.id}>
                        <button onClick={() => setSelected(r.id)} className="grid w-full grid-cols-[minmax(0,1fr)_44px] items-center gap-x-3 px-5 py-[7px] text-left hover:bg-white/[0.06]">
                          <span className="truncate text-[13px] font-medium">{r.lane}</span>
                          <span className="num text-right text-[13px] font-semibold">{metric === 'risk' ? `${r.outlook[day] ?? r.risk}%` : showUsdCompact(cellValue(r, day, 'cost'))}</span>
                          <span className="col-span-2 mt-1 h-[3px] overflow-hidden rounded-full bg-white/[0.09]">
                            <motion.span
                              className="block h-full rounded-full"
                              style={{
                                background: riskHex(r.outlook[day] ?? r.risk),
                              }}
                              initial={{ width: 0 }}
                              animate={{
                                width: `${r.outlook[day] ?? r.risk}%`,
                              }}
                              transition={{
                                duration: 0.7,
                                ease: [0.16, 1, 0.3, 1],
                              }}
                            />
                          </span>
                        </button>
                      </li>
                    ))}
                  {rows.length === 0 && <li className="px-5 py-10 text-center text-[13px] text-[#9aa69f]">No shipment fits every range. Clear a range below to see more.</li>}
                </motion.ol>
              )}
            </AnimatePresence>
          </aside>
        </div>
      </Face>

      <Face
        className="mt-5"
        title="What the risky ones have in common"
        note="Drag along any axis to keep a range. The board above and the curves here follow."
        action={
          brushed > 0 && (
            <button onClick={() => setBrushes({})} className="flex h-9 items-center gap-2 rounded-[5px] bg-[#f3f4ee] px-3 text-[12.5px] font-semibold text-[#1c2321] hover:bg-white">
              <Crosshair size={14} /> Clear {brushed} range
              {brushed === 1 ? '' : 's'}, {rows.length} shown
            </button>
          )
        }
      >
        <div className="scroll-quiet overflow-x-auto px-5 pt-3 pb-4">
          <div className="min-w-[780px]">
            <ParallelCoords brushes={brushes} onBrush={setBrushes} selected={selected} onSelect={setSelected} />
          </div>
        </div>
      </Face>

      <div className="mt-5 grid grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-5 max-xl:grid-cols-1">
        <Face title="Money waiting on proof" note={`Payouts on ${SHIPMENT.id}. Band width follows value on a log scale.`}>
          <div className="px-5 pt-2 pb-4">
            <MoneySankey flows={flows} />
          </div>
        </Face>
        <Face title="Three forwarders, measure by measure" note="Right is always better. Point at a name to read its figures. Demo network.">
          <div className="px-5 pt-4 pb-6">
            <Scorecard
              names={fw.map((p) => p.name)}
              measures={[
                {
                  label: 'On time',
                  better: 'last 90 days',
                  min: 80,
                  max: 100,
                  fmt: (v) => `${v}%`,
                  values: fw.map((p) => p.onTimePct),
                },
                {
                  label: 'Rating',
                  better: 'out of 5',
                  min: 3.5,
                  max: 5,
                  fmt: (v) => v.toFixed(1),
                  values: fw.map((p) => p.rating),
                },
                {
                  label: 'First reply',
                  better: 'sooner is better',
                  min: 1,
                  max: 8,
                  lowIsGood: true,
                  fmt: (v) => `${v} h`,
                  values: fw.map((p) => p.responseHrs),
                },
                {
                  label: 'Price from',
                  better: 'per container',
                  min: Math.min(...fw.map((p) => p.price.low)) * 0.85,
                  max: Math.max(...fw.map((p) => p.price.low)) * 1.1,
                  lowIsGood: true,
                  fmt: (v) => showUsd(v, 'USD'),
                  values: fw.map((p) => p.price.low),
                },
                {
                  label: 'Transit',
                  better: 'days, port to port',
                  min: 18,
                  max: 34,
                  lowIsGood: true,
                  fmt: (v) => `${v} d`,
                  values: fw.map((p) => p.transitDays ?? 28),
                },
              ]}
            />
          </div>
        </Face>
      </div>

      <Plate className="mt-5" title="Live log" meta="Every connector and party, newest first.">
        <div className="[&_h3]:hidden [&_ol]:!rounded-[6px] [&_ol]:!bg-[var(--hud-raised)]">
          <Feed />
        </div>
      </Plate>
      <div className="mt-5">
        <ProgrammeOutcomes />
      </div>
      <p className="mt-4 flex items-center gap-2 text-[12px] text-subtle">
        <LampDot state="off" /> Every figure on this page is synthetic demo data.
      </p>
    </DashPage>
  );
}

const PROOF: Record<string, string> = {
  transporter: 'Gate-in photo',
  broker: 'Let Export Order',
  forwarder: 'Shipped on board',
  exporter: 'e-BL presented',
};

/** One shipment's fortnight: the risk line with a crosshair that reads risk and cost. */
function Outlook({ values, rate }: { values: number[]; rate: number }) {
  const [at, setAt] = useState<number | null>(null);
  const W = 290;
  const H = 104;
  const x = (i: number) => 6 + (i / (values.length - 1)) * (W - 12);
  const y = (v: number) => 8 + (1 - v / 100) * (H - 16);
  const d = values.map((v, i) => (i ? `C${x(i - 0.5)},${y(values[i - 1])} ${x(i - 0.5)},${y(v)} ${x(i)},${y(v)}` : `M${x(0)},${y(v)}`)).join('');
  const i = at ?? values.indexOf(Math.max(...values));
  return (
    <div className="mt-4 mb-5">
      <div className="flex justify-between text-[12px]">
        <span className="text-[#9aa69f]">
          {at === null ? 'Peak' : ''} {i === 0 ? 'Today' : `Day ${i}`}
        </span>
        <span className="num font-semibold">
          {values[i]}% <span className="font-normal text-[#9aa69f]">{showUsd((values[i] / 100) * rate)}/day</span>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1.5 block w-full touch-none"
        role="img"
        aria-label={`Risk over 14 days, from ${values[0]}% today to ${values[values.length - 1]}%`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt(Math.max(0, Math.min(values.length - 1, Math.round((((e.clientX - r.left) / r.width) * W - 6) / ((W - 12) / (values.length - 1))))));
        }}
        onPointerLeave={() => setAt(null)}
      >
        <defs>
          <linearGradient id="ol" x1="0" x2="0" y1={y(100)} y2={y(0)} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#D63A2F" />
            <stop offset="0.34" stopColor="#D63A2F" />
            <stop offset="0.36" stopColor="#E7A51C" />
            <stop offset="0.6" stopColor="#E7A51C" />
            <stop offset="0.62" stopColor="#2FA866" />
            <stop offset="1" stopColor="#2FA866" />
          </linearGradient>
        </defs>
        {[40, 66].map((v) => (
          <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="rgb(255 255 255 / 0.12)" />
        ))}
        <path d={`${d}L${x(13)},${H - 8}L${x(0)},${H - 8}Z`} fill="url(#ol)" opacity={0.12} />
        <path d={d} fill="none" stroke="url(#ol)" strokeWidth={2.5} strokeLinecap="round" />
        <line x1={x(i)} x2={x(i)} y1={6} y2={H - 8} stroke="rgb(255 255 255 / 0.35)" />
        <circle cx={x(i)} cy={y(values[i])} r={5} fill={riskHex(values[i])} stroke="#101513" strokeWidth={2} />
      </svg>
    </div>
  );
}
