import { useState } from 'react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Award, Check, CircleHelp } from 'lucide-react';

import { PROVIDERS } from '@/data/providers';
import { formatAgo } from '@/lib/format';
import { formatUsd } from '@/lib/format';
import { formatMoney, toInr } from '@/lib/money';
import { normalise, requestStage, STAGE_FLOW, STAGE_LABEL, STAGE_MEANS, validityText, type RequestStage } from '@/lib/requests';
import { SERVICE_META, useCollab, type RequestResponse, type ServiceRequest } from '@/store/collab';

/** Every answer on one scale, ranked by what matters to the person choosing. */

type Priority = 'balanced' | 'cost' | 'speed' | 'reliable';
/** Weights for price, transit and on-time record. */
const WEIGHT: Record<Priority, [number, number, number]> = { balanced: [0.4, 0.25, 0.35], cost: [0.75, 0.1, 0.15], speed: [0.15, 0.7, 0.15], reliable: [0.15, 0.1, 0.75] };
const PRIORITY: [Priority, string][] = [
  ['balanced', 'Balanced'],
  ['cost', 'Cheapest'],
  ['speed', 'Fastest'],
  ['reliable', 'Most reliable'],
];

interface Bid {
  x: RequestResponse;
  inr: number;
  days: number;
  onTime: number | null;
  score: number;
}

function rank(quotes: RequestResponse[], p: Priority): Bid[] {
  const raw = quotes.map((x) => ({
    x,
    inr: toInr(x.amount ?? 0, x.currency ?? 'INR'),
    days: x.transitDays ?? 0,
    onTime: PROVIDERS.find((q) => q.id === x.from || q.name === x.fromName)?.onTimePct ?? null,
  }));
  const minC = Math.min(...raw.map((b) => b.inr));
  // A quote that gives no time earns half marks for speed, never the top ones.
  const known = raw.filter((b) => b.days > 0).map((b) => b.days);
  const minD = known.length ? Math.min(...known) : 1;
  const [c, d, o] = WEIGHT[p];
  return raw
    .map((b) => ({ ...b, score: Math.round(100 * (c * (minC / Math.max(1, b.inr)) ** 2 + d * (b.days > 0 ? (minD / b.days) ** 1.5 : 0.5) + o * (((b.onTime ?? 85) - 60) / 40))) }))
    .sort((a, b) => b.score - a.score);
}

export const laneOf = (r: ServiceRequest) => (r.from === r.to ? r.from : `${r.from} to ${r.to}`);

export function BidRoom({ r, now }: { r: ServiceRequest; now: number }) {
  const award = useCollab((s) => s.award);
  const tasks = useCollab((s) => s.tasks);
  const stage = requestStage(r, tasks, now);
  const cancel = useCollab((s) => s.cancelRequest);
  const [priority, setPriority] = useState<Priority>('balanced');
  const [confirm, setConfirm] = useState<string | null>(null);
  const others = r.responses.filter((x) => x.kind !== 'quote');
  const bids = rank(r.responses.filter((x) => x.kind === 'quote'), priority);
  const many = bids.length > 1;
  const maxC = Math.max(1, ...bids.map((b) => b.inr));
  const maxD = Math.max(1, ...bids.map((b) => b.days));
  const low = Math.min(...bids.map((b) => b.inr));
  const timed = bids.filter((b) => b.days > 0).map((b) => b.days);
  const fast = timed.length > 1 ? Math.min(...timed) : -1;
  const steady = Math.max(...bids.map((b) => b.onTime ?? 0));
  return (
    <section className="glass overflow-hidden rounded-[8px]" aria-label={`${SERVICE_META[r.service].label} ${r.ref}`}>
      <header className="flex flex-wrap items-start justify-between gap-4 px-6 pt-5 pb-5">
        <div className="min-w-0">
          <h2 className="plate-title text-[26px] leading-none text-ink">{SERVICE_META[r.service].label}</h2>
          <p className="mt-2 text-[13.5px] text-[var(--color-ink-2)]">{laneOf(r)}</p>
          <p className="mt-0.5 text-[12.5px] text-muted">{r.cargo}</p>
        </div>
        <dl className="flex flex-wrap gap-x-7 gap-y-2 text-[12.5px]">
          {[
            ['Reference', r.ref],
            ['Ready', r.readyDate],
            ['Weight', `${r.weightT} t`],
            ['Asked', ((a) => (a === 'now' ? 'just now' : `${a} ago`))(formatAgo((now - r.createdAt) / 3_600_000))],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-subtle">{k}</dt>
              <dd className="num mt-0.5 font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </header>

      <Lifecycle stage={stage} />

      {many && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-hairline)] px-6 py-3">
          <span className="text-[13px] text-muted">What matters most on this one?</span>
          <div className="well flex flex-wrap gap-0.5 p-0.5" role="radiogroup" aria-label="Rank by">
            {PRIORITY.map(([id, l]) => (
              <button key={id} role="radio" aria-checked={priority === id} onClick={() => setPriority(id)} className="relative h-8 rounded-[5px] px-3 text-[12.5px] font-semibold text-ink">
                {priority === id && <motion.span layoutId="bid-priority" className="absolute inset-0 rounded-[5px] bg-white shadow-[0_1px_2px_rgb(28_35_33/0.25)]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                <span className="relative">{l}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {r.responses.length === 0 && (
        <div className="border-t border-[var(--color-hairline)] px-6 py-10">
          <Sweep />
          <p className="mt-5 text-center text-[14px] font-semibold text-ink">Waiting for the first answer</p>
          <p className="mx-auto mt-1 max-w-[46ch] text-center text-[13px] text-muted">Invited providers have it in their inbox. Quotes land here as they arrive, already ranked.</p>
        </div>
      )}

      <ol>
        {bids.map((b, i) => {
          const won = r.awardedTo === b.x.fromName;
          const best = i === 0 && many && r.status === 'open';
          const money = formatMoney(b.x.amount ?? 0, b.x.currency ?? 'INR');
          const n = normalise(b.x, now, r.contract);
          return (
            <motion.li key={b.x.id} layout transition={{ type: 'spring', stiffness: 380, damping: 36 }} className={clsx('border-t border-[var(--color-hairline)] px-6 py-4', (best || won) && 'bg-white')}>
              <div className="grid grid-cols-[52px_minmax(150px,1.2fr)_minmax(100px,1fr)_minmax(80px,0.8fr)_minmax(80px,0.8fr)_108px] items-center gap-5 max-xl:grid-cols-[52px_1fr_auto]">
                <ScoreDial value={b.score} strong={best || won} />
                <div className="min-w-0">
                  <div className="text-[14.5px] leading-tight font-semibold text-ink">{b.x.fromName}</div>
                  <div className="mt-1 text-[12px] text-muted">{b.x.simulated ? 'Demo network, simulated reply' : 'Answered from its own seat'}</div>
                </div>
                <Measure label={many && b.inr === low ? 'Lowest price' : 'Price'} value={money} f={b.inr / maxC} best={many && b.inr === low} />
                <Measure label={many && b.days === fast ? 'Fastest' : 'Transit'} value={b.days ? `${b.days} d` : 'Not given'} f={b.days / maxD} best={many && b.days === fast} />
                <Measure label={many && b.onTime === steady ? 'Most on time' : 'On time'} value={b.onTime === null ? 'No record' : `${b.onTime}%`} f={((b.onTime ?? 60) - 60) / 40} best={many && b.onTime === steady} />
                <div className="justify-self-end max-xl:col-start-3 max-xl:row-start-1">
                  {won ? (
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--color-emerald)]">
                      <Check size={16} /> Awarded
                    </span>
                  ) : r.status === 'open' && n.lapsed ? (
                    <span className="text-[12.5px] font-semibold text-subtle">Quote lapsed</span>
                  ) : r.status === 'open' ? (
                    <button onClick={() => setConfirm(confirm === b.x.id ? null : b.x.id)} aria-expanded={confirm === b.x.id} className={best ? 'lever-btn !h-9' : 'key-btn !h-9'}>
                      <Award size={14} /> Award
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="num mt-2 pl-[72px] text-[12px] text-subtle" data-testid="quote-normalised">
                {b.x.currency !== 'USD' && <>≈ {formatUsd(n.usd)} at today’s rate · </>}
                {n.deltaUsd !== null && (
                  <span className={n.deltaUsd <= 0 ? 'text-[var(--color-emerald)]' : 'text-[var(--color-crimson)]'}>
                    {n.deltaUsd <= 0 ? '−' : '+'}
                    {formatUsd(Math.abs(n.deltaUsd))} vs your contract ·{' '}
                  </span>
                )}
                {r.status === 'open' ? <span className={n.validFor < 6 ? 'text-[var(--color-crimson)]' : ''}>{validityText(n.validFor)}</span> : <span>quoted {((x) => (x === 'now' ? 'just now' : `${x} ago`))(formatAgo((now - b.x.at) / 3_600_000))}</span>}
              </p>
              {b.x.note && <p className="mt-1 pl-[72px] text-[12.5px] text-muted">{b.x.note}</p>}
              <AnimatePresence>
                {confirm === b.x.id && r.status === 'open' && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[6px] bg-[var(--graphite)] px-4 py-3 text-[13px] text-white">
                      <span className="max-w-[58ch]">
                        Award <span className="font-semibold">{b.x.fromName}</span> at <span className="num font-semibold">{money}</span>? The work becomes their task and the other providers are told it closed.
                      </span>
                      <span className="flex gap-2">
                        <button onClick={() => setConfirm(null)} className="h-9 rounded-[5px] px-3 font-semibold text-white/80 hover:text-white">
                          Not yet
                        </button>
                        <button onClick={() => award(r.id, b.x.fromName)} className="flex h-9 items-center gap-1.5 rounded-[5px] bg-white px-3.5 font-semibold text-[var(--graphite)] hover:bg-white/90">
                          Confirm award <ArrowRight size={14} />
                        </button>
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.li>
          );
        })}
        {others.map((x) => (
          <li key={x.id} className="flex items-start gap-3 border-t border-[var(--color-hairline)] px-6 py-3.5 text-[13px]">
            <CircleHelp size={16} className="mt-0.5 shrink-0 text-subtle" />
            <span>
              <span className="font-semibold text-ink">{x.fromName}</span> <span className="text-muted">{x.kind === 'decline' ? 'declined' : 'asked'}: {x.note}</span>
            </span>
          </li>
        ))}
      </ol>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-hairline)] px-6 py-3 text-[12px] text-subtle">
        <span>The score weighs price, transit and on-time record. Prices are compared in rupees. Invoice value is never shared with providers.</span>
        {r.status === 'open' && (
          <button onClick={() => cancel(r.id)} className="font-semibold text-muted hover:text-[var(--color-crimson)]">
            Withdraw request
          </button>
        )}
      </footer>
    </section>
  );
}

/** Where the request is in its life (doc §5.3); every seat derives the same stage. */
function Lifecycle({ stage }: { stage: RequestStage }) {
  const off = stage === 'expired' || stage === 'cancelled';
  const at = off ? -1 : STAGE_FLOW.indexOf(stage);
  return (
    <div className="border-t border-[var(--color-hairline)] px-6 py-3" data-stage={stage}>
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[11.5px]" aria-label="Request lifecycle">
        {STAGE_FLOW.map((s, i) => (
          <li key={s} className="flex items-center gap-1" aria-current={i === at ? 'step' : undefined}>
            <span className={clsx('rounded-full px-2 py-0.5 font-semibold', i < at ? 'text-[var(--color-emerald)]' : i === at ? 'bg-ink text-white' : 'text-subtle')}>{STAGE_LABEL[s]}</span>
            {i < STAGE_FLOW.length - 1 && <span className="text-subtle">›</span>}
          </li>
        ))}
        {off && <li className="ml-2 rounded-full bg-[rgb(200_40_40/0.1)] px-2 py-0.5 font-semibold text-[var(--color-crimson)]">{STAGE_LABEL[stage]}</li>}
      </ol>
      <p className="mt-1 text-[12px] text-muted">{STAGE_MEANS[stage]}</p>
    </div>
  );
}

function ScoreDial({ value, strong }: { value: number; strong: boolean }) {
  const c = 2 * Math.PI * 21;
  return (
    <div className="relative h-[52px] w-[52px]" role="img" aria-label={`Score ${value} of 100`}>
      <svg viewBox="0 0 52 52" className="-rotate-90">
        <circle cx={26} cy={26} r={21} fill="none" stroke="rgb(28 35 33 / 0.12)" strokeWidth={4} />
        <motion.circle cx={26} cy={26} r={21} fill="none" stroke={strong ? '#1c2321' : '#7d8782'} strokeWidth={4} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value / 100) }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} />
      </svg>
      <span className="num absolute inset-0 grid place-items-center text-[15px] font-semibold text-ink">{value}</span>
    </div>
  );
}

function Measure({ label, value, f, best }: { label: string; value: string; f: number; best: boolean }) {
  return (
    <div className="min-w-0 max-xl:col-span-2 max-xl:col-start-2">
      <div className={clsx('text-[12px]', best ? 'font-semibold text-[var(--color-emerald)]' : 'text-subtle')}>{label}</div>
      <div className="num mt-0.5 text-[14px] font-semibold text-ink">{value}</div>
      <div className="mt-1.5 h-[4px] overflow-hidden rounded-full bg-[rgb(28_35_33/0.1)]">
        <motion.div className="h-full rounded-full" style={{ background: best ? 'var(--color-emerald)' : '#7d8782' }} initial={{ width: 0 }} animate={{ width: `${Math.max(4, Math.min(100, f * 100))}%` }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} />
      </div>
    </div>
  );
}

/** A quiet sweep while the network is thinking. */
function Sweep() {
  return (
    <svg viewBox="0 0 120 120" className="mx-auto block h-[112px] w-[112px]" aria-hidden>
      {[18, 36, 54].map((q) => (
        <circle key={q} cx={60} cy={60} r={q} fill="none" stroke="rgb(28 35 33 / 0.16)" />
      ))}
      <g className="origin-[60px_60px] animate-[spin_3.2s_linear_infinite] motion-reduce:animate-none">
        <path d="M60 60 L60 6 A54 54 0 0 1 98 21.8 Z" fill="rgb(28 35 33 / 0.1)" />
        <line x1={60} y1={60} x2={98} y2={21.8} stroke="#1c2321" strokeWidth={1.5} />
      </g>
      <circle cx={60} cy={60} r={4} fill="var(--lever)" />
    </svg>
  );
}
