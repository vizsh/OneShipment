import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowRight, Route } from 'lucide-react';

import { Logo } from '@/components/hud/TopBar';
import { GlossaryButton } from '@/components/shell/Glossary';
import { ROLES, SHIPMENT } from '@/data/shipment';
import { formatStamp, lowerFirst } from '@/lib/format';
import { batonAt } from '@/lib/schedule';
import { PERSONAS, useCollab, type PersonaId } from '@/store/collab';
import { useSchedule, useShipment } from '@/store/shipment';
import { SeatBadge } from './kit';
import { LampDot, RoutePanel } from './RoutePanel';

/**
 * Sign-in: pick a seat on the shipment. Every seat sees the same record; each has its
 * own levers. The route panel above the seats is live, not a picture of one.
 */
export function SignIn({ onBack }: { onBack?: () => void }) {
  const signIn = useCollab((s) => s.signIn);
  const setTour = useCollab((s) => s.setTour);
  const schedule = useSchedule();
  const nowH = useShipment((s) => s.nowH);
  const baton = batonAt(schedule, nowH, nowH);

  const take = (id: PersonaId, tour = false) => {
    signIn(id);
    if (tour) setTour(0);
    const s = useShipment.getState();
    s.setView('desk');
  };
  const holder = PERSONAS.find((p) => p.role === baton.role && p.id !== 'driver') ?? PERSONAS[0];
  const seats = useRef<HTMLHeadingElement>(null);

  // 1 to 5 take a seat straight from the keyboard.
  const takeRef = useRef(take);
  takeRef.current = take;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable="true"]')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= PERSONAS.length) takeRef.current(PERSONAS[n - 1].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <motion.div
      className="scroll-quiet fixed inset-0 z-[90] overflow-y-auto bg-[var(--enamel)]"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
      style={{
        backgroundImage:
          'radial-gradient(120% 70% at 50% -10%, #f1f2ec 0%, transparent 60%), repeating-linear-gradient(90deg, rgb(28 35 33 / 0.025) 0 1px, transparent 1px 96px), repeating-linear-gradient(0deg, rgb(28 35 33 / 0.02) 0 1px, transparent 1px 96px)',
      }}
    >
      <div className="mx-auto flex min-h-full max-w-[1320px] flex-col px-8 py-8 max-md:px-4">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo />
            <div className="leading-tight">
              <div className="plate-title text-[18px] text-ink">One Shipment</div>
              <div className="text-[12px] text-muted">One digital platform for every party on an export</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <GlossaryButton />
            {onBack && (
              <button onClick={onBack} className="key-btn !h-9 !text-[12.5px]">
                Back to overview
              </button>
            )}
            <span className="stamp max-sm:hidden" data-tone="ink">
              Demo workspace · synthetic data
            </span>
          </div>
        </header>

        <section className="mt-10 grid grid-cols-[1.1fr_1fr] items-center gap-12 max-lg:grid-cols-1 max-lg:gap-8">
          <div>
            <h1 className="plate-title text-[clamp(40px,5vw,72px)] text-ink">
              One export. Every party.
              <br />
              <span className="text-[var(--lever)]">One record.</span>
            </h1>
            <p className="mt-5 max-w-[520px] text-[15.5px] leading-relaxed text-[var(--color-ink-2)]">
              The exporter, forwarder, customs broker, transporter and driver work the same shipment from their own seat. Requests, documents, milestones and payments live on
              one record, so nobody re-types, chases, or waits for a courier.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button onClick={() => take('exporter', true)} className="lever-btn">
                Start the guided path <ArrowRight size={16} />
              </button>
              <button onClick={() => seats.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="key-btn !h-10 !text-[13px]">
                Pick a seat <ArrowDown size={14} />
              </button>
            </div>
            <p className="mt-3 text-[12.5px] text-muted">The guided path takes one shipment through every seat in about six minutes.</p>
          </div>

          {/* The record as it stands, the same facts every seat opens to. */}
          <div className="glass rounded-[10px] p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                <LampDot state="green" blink /> On the record now
              </span>
              <span className="num text-[12px] text-muted">{SHIPMENT.id}</span>
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-[8px] bg-[var(--enamel-deep)] p-3">
              <SeatBadge id={holder.id} size={40} />
              <div className="min-w-0 leading-tight">
                <div className="text-[12px] text-muted">Baton with the {ROLES[baton.role].label.toLowerCase()}</div>
                <div className="truncate text-[14.5px] font-semibold text-ink">{holder.person}</div>
                <div className="truncate text-[12.5px] text-[var(--color-ink-2)]">{baton.task}</div>
              </div>
              <LampDot state="lever" blink />
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 text-[12px]">
              <div>
                <dt className="text-muted">Cargo</dt>
                <dd className="mt-0.5 truncate text-[13px] font-medium text-ink" title={SHIPMENT.cargo}>
                  {SHIPMENT.cargo}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Invoice value</dt>
                <dd className="num mt-0.5 text-[13px] font-semibold text-ink">${SHIPMENT.invoiceValueUsd.toLocaleString('en-US')}</dd>
              </div>
              <div>
                <dt className="text-muted">Box and seal</dt>
                <dd className="num mt-0.5 text-[13px] font-medium text-ink">
                  {SHIPMENT.container} · {SHIPMENT.seal}
                </dd>
              </div>
              <div>
                <dt className="text-muted">ETA {SHIPMENT.consigneeCity.split(',')[0]}</dt>
                <dd className="num mt-0.5 text-[13px] font-semibold text-ink">{formatStamp(schedule.deliveredH, 'Europe/Berlin').slice(0, 10)}</dd>
              </div>
            </dl>
            <p className="mt-4 border-t border-[var(--color-hairline)] pt-3 text-[12px] text-muted">
              {SHIPMENT.shipper.replace(' Pvt Ltd', '')} to {SHIPMENT.consignee.replace(' GmbH', '')}. Every seat opens to these same facts and acts on its own part.
            </p>
          </div>
        </section>

        {/* The live line: the same route every seat will see. */}
        <div className="glass relative mt-8 overflow-hidden rounded-[8px] px-6 pt-4 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="engraved flex items-center gap-2 !text-[11px] !text-[var(--color-ink-2)]">
              <Route size={14} /> {SHIPMENT.id} · Chakan → Duisburg · live now
            </div>
            <div className="flex items-center gap-2 text-[12.5px] text-muted">
              <LampDot state="lever" blink /> Baton with the <strong className="font-semibold text-ink">{ROLES[baton.role].label}</strong>: {lowerFirst(baton.task)}
            </div>
          </div>
          <RoutePanel role={baton.role} compact />
        </div>

        <div className="mt-10 flex flex-wrap items-baseline justify-between gap-3">
          <h2 ref={seats} className="engraved scroll-mt-6 !text-[12px] !text-[var(--color-ink-2)]">
            Take a seat
          </h2>
          <span className="text-[12px] text-muted">
            Press <kbd className="num rounded-[3px] bg-[var(--enamel-deep)] px-1.5 py-0.5 text-[11px] text-[var(--color-ink-2)]">1</kbd> to{' '}
            <kbd className="num rounded-[3px] bg-[var(--enamel-deep)] px-1.5 py-0.5 text-[11px] text-[var(--color-ink-2)]">5</kbd> to take a seat
          </span>
        </div>
        <ol className="mt-3 grid grid-cols-5 gap-3 max-xl:grid-cols-3 max-md:grid-cols-1">
          {PERSONAS.map((p, i) => {
            const holds = p.role === baton.role && p.id !== 'driver';
            return (
              <motion.li
                key={p.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 * i, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              >
                <button
                  onClick={() => take(p.id)}
                  className={`glass group relative flex h-full w-full flex-col rounded-[8px] p-4 text-left transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--hud-glass-lift)] ${holds ? 'shadow-[inset_0_0_0_1.5px_var(--lever)]' : ''}`}
                >
                  <div className="flex items-start justify-between">
                    <SeatBadge id={p.id} size={40} />
                    <span className="flex items-center gap-2">
                      <kbd className="num rounded-[3px] bg-[var(--enamel-deep)] px-1.5 py-0.5 text-[11px] text-muted">{i + 1}</kbd>
                      <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 + 0.12 * i, duration: 0.05 }}>
                        <LampDot state={holds ? 'lever' : 'green'} blink={holds} />
                      </motion.span>
                    </span>
                  </div>
                  <div className="mt-4 text-[15px] font-semibold text-ink">{p.person}</div>
                  <div className="text-[12px] text-muted">{p.title}</div>
                  <div className="engraved mt-3 !text-[10px]">{p.id === 'driver' ? 'Driver · magic link' : ROLES[p.role].label}</div>
                  <div className="mt-0.5 text-[12.5px] font-medium text-[var(--color-ink-2)]">{p.org}</div>
                  <p className="mt-3 flex-1 text-[12.5px] leading-snug text-muted">{p.seat}</p>
                  <ul className="mt-3 flex flex-wrap gap-1">
                    {p.levers.map((l) => (
                      <li key={l} className="rounded-[3px] bg-[var(--enamel-deep)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
                        {l}
                      </li>
                    ))}
                  </ul>
                  <span className="mt-4 flex items-center justify-between border-t border-[var(--color-hairline)] pt-3 text-[13px] font-semibold text-[var(--lever)]">
                    {holds ? 'Holds the baton now' : 'Take this seat'}
                    <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>
              </motion.li>
            );
          })}
        </ol>

        <p className="mt-6 border-t border-[var(--color-hairline)] pt-5 pb-2 text-[12.5px] text-muted">
          Companies, people and figures here are fictional demo data. Nothing is sent to a real carrier, bank or government system.
        </p>
      </div>
    </motion.div>
  );
}
