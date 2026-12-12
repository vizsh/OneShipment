/**
 * The autopilot's expertise on screen: the prepared scenarios to watch, the expert read of
 * a brief (route and days, likely cost, what to watch, paperwork, tips), and the diagnosis
 * of a problem with its options and recovery plan.
 */
import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Ban, Check, ChevronDown, Circle, Clock3, Lightbulb, Play, Siren, Volume2 } from 'lucide-react';
import clsx from 'clsx';

import { advise, daysText, type Diagnosis } from '@/autopilot/advisor';
import { startRun } from '@/autopilot/controller';
import { unlock, useNarration } from '@/autopilot/narrator';
import { SCENARIOS } from '@/autopilot/scenarios';
import { useAutopilot } from '@/autopilot/store';
import { formatMoney, showUsdCompact } from '@/lib/money';
import { useShipment } from '@/store/shipment';
import { bootScenario } from './boot';
import { primaryBtn } from './fields';

/* --- Scenarios ------------------------------------------------------------------------- */

export function ScenarioCards() {
  return (
    <div className="space-y-2" data-testid="scenarios">
      <div className="flex items-baseline justify-between">
        <div className="eyebrow text-[10px] text-subtle">Watch a scenario</div>
        <div className="flex items-center gap-1 text-[10.5px] text-subtle">
          <Volume2 size={11} /> narrated
        </div>
      </div>
      {SCENARIOS.map((sc, i) => (
        <button
          key={sc.id}
          data-scenario={sc.id}
          onClick={() => bootScenario(sc.id, { voice: true })}
          className="group block w-full rounded-xl px-3 py-2.5 text-left shadow-[inset_0_0_0_1px_var(--hud-ring)] transition-colors hover:bg-slate-900/[0.04]"
        >
          <span className="flex items-start gap-2.5">
            <span className={clsx('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] font-bold', sc.kind === 'incident' ? 'bg-crimson/10 text-crimson' : 'bg-cobalt-soft text-cobalt')}>
              {sc.kind === 'incident' ? <Siren size={12} /> : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                {sc.title}
                <Play size={11} className="text-subtle opacity-0 transition-opacity group-hover:opacity-100" />
              </span>
              <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">{sc.tagline}</span>
              <span className="mt-1.5 flex flex-wrap gap-1">
                {sc.connectors.map((c) => (
                  <span key={c} className="rounded bg-slate-900/[0.05] px-1.5 py-px text-[10px] font-medium text-muted">
                    {c}
                  </span>
                ))}
              </span>
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

/* --- Expert read of a brief ------------------------------------------------------------- */

function Section({ title, icon, children, open: initial = true, count }: { title: string; icon: React.ReactNode; children: React.ReactNode; open?: boolean; count?: string }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="border-t border-hairline">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 py-2 text-left text-[11.5px] font-semibold text-ink">
        <span className="text-subtle">{icon}</span>
        <span className="flex-1">{title}</span>
        {count && <span className="num text-[10.5px] font-medium text-subtle">{count}</span>}
        <ChevronDown size={13} className={clsx('text-subtle transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="pb-2.5">{children}</div>}
    </div>
  );
}

export function ExpertRead() {
  const intent = useAutopilot((s) => s.brief.intent);
  const answers = useAutopilot((s) => s.brief.answers);
  const read = useMemo(() => (intent && intent.quantity && intent.origin ? advise(intent, answers) : null), [intent, answers]);
  if (!read) return null;
  const total = Math.max(1, read.days[1]);
  const blocks = read.checks.filter((c) => c.state === 'block').length;
  const todo = read.checks.filter((c) => c.state === 'todo').length;

  return (
    <div className="rounded-2xl bg-paper/80 px-3.5 pt-3 pb-1 shadow-[inset_0_0_0_1px_var(--hud-ring)]" data-testid="expert-read">
      <div className="eyebrow mb-1 text-[10px] text-subtle">Expert read</div>
      <p className="mb-2.5 text-[12.5px] leading-snug text-ink">{read.headline}</p>

      <Section title="Route and days" icon={<Clock3 size={13} />} count={daysText(read.days)}>
        <ol className="space-y-1.5">
          {read.legs.map((l) => (
            <li key={l.leg} className="text-[11.5px]">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium text-ink">{l.leg}</span>
                <span className="num shrink-0 text-subtle">{daysText(l.days)}</span>
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="h-1 rounded-full bg-cobalt/70" style={{ width: `${Math.max(4, (l.days[1] / total) * 100)}%` }} aria-hidden />
                <span className="truncate text-[10.5px] text-subtle">{l.detail}</span>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      {read.cost && (
        <Section title="Likely cost" icon={<span className="text-[12px] font-bold">$</span>} count={`${formatMoney(read.cost.low, 'USD')}–${formatMoney(read.cost.high, 'USD')}`} open={false}>
          <ul className="space-y-1 text-[11.5px]">
            {read.cost.lines.map((c) => (
              <li key={c.label} className="flex justify-between gap-2">
                <span className="text-muted">{c.label}</span>
                <span className="num text-ink">
                  {formatMoney(c.low, 'USD')}–{formatMoney(c.high, 'USD')}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[10.5px] text-subtle">
            About {showUsdCompact(read.cost.low)}–{showUsdCompact(read.cost.high)}. Indicative demo price bands, one award per stage; real quotes replace them.
          </p>
        </Section>
      )}

      {read.risks.length > 0 && (
        <Section title="What to watch" icon={<AlertTriangle size={13} />} count={String(read.risks.length)}>
          <ul className="space-y-2">
            {read.risks.map((r) => (
              <li key={r.title} className="text-[11.5px] leading-snug">
                <div className="font-semibold text-ink">{r.title}</div>
                <div className="text-muted">{r.detail}</div>
                <div className="mt-0.5 text-ink">
                  <span className="font-semibold text-cobalt">Do: </span>
                  {r.action}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Paperwork" icon={<Check size={13} />} count={blocks ? `${blocks} blocking` : `${todo} to do`} open={blocks > 0}>
        <ul className="space-y-1">
          {read.checks.map((c) => (
            <li key={c.label} className="flex items-start gap-1.5 text-[11.5px]">
              {c.state === 'ok' ? <Check size={12} className="mt-0.5 shrink-0 text-[var(--lamp-green,#2FA866)]" /> : c.state === 'block' ? <Ban size={12} className="mt-0.5 shrink-0 text-crimson" /> : <Circle size={11} className="mt-0.5 shrink-0 text-subtle" />}
              <span className={clsx('flex-1', c.state === 'block' ? 'text-ink' : 'text-muted')}>{c.label}</span>
              <span className="shrink-0 text-[10.5px] text-subtle">{c.who}</span>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-[10.5px] text-subtle">Guidance only: confirm with your licensed customs broker.</p>
      </Section>

      {read.tips.length > 0 && (
        <Section title="Good to know" icon={<Lightbulb size={13} />} count={String(read.tips.length)} open={false}>
          <ul className="space-y-1 text-[11.5px] leading-snug text-muted">
            {read.tips.map((t) => (
              <li key={t}>· {t}</li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

/* --- A problem ---------------------------------------------------------------------------- */

const URGENCY_TONE: Record<Diagnosis['urgency'], string> = { 'Act now': 'bg-crimson/10 text-crimson', Today: 'bg-amber-soft text-ink', 'This week': 'bg-slate-900/[0.06] text-muted' };

export function DiagnosisCard({ dx }: { dx: Diagnosis }) {
  const setView = useShipment((s) => s.setView);
  const voiceOn = useNarration((s) => s.voiceOn);
  return (
    <div className="rounded-2xl bg-paper/80 p-3.5 shadow-[inset_0_0_0_1px_var(--hud-ring)]" data-testid="diagnosis-card" data-kind={dx.kind}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="eyebrow text-[10px] text-subtle">Problem understood</span>
        <span className={clsx('rounded-full px-2 py-0.5 text-[10.5px] font-semibold', URGENCY_TONE[dx.urgency])}>{dx.urgency}</span>
      </div>
      <h3 className="text-[14px] font-semibold text-ink">{dx.title}</h3>
      <p className="mt-1 text-[12px] leading-snug text-ink">{dx.situation}</p>
      <p className="mt-1 text-[11.5px] leading-snug text-muted">{dx.stakes}</p>

      <div className="mt-3 space-y-1.5">
        <div className="eyebrow text-[10px] text-subtle">Options</div>
        {dx.options.map((o) => (
          <div key={o.title} className={clsx('rounded-lg px-2.5 py-2 text-[11.5px] leading-snug', o.recommended ? 'bg-cobalt-soft' : 'shadow-[inset_0_0_0_1px_var(--hud-ring)]')}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-ink">{o.title}</span>
              {o.recommended && <span className="shrink-0 text-[10px] font-bold tracking-wide text-cobalt uppercase">Recommended</span>}
            </div>
            <div className="mt-0.5 text-muted">{o.detail}</div>
            <div className="mt-0.5 text-[10.5px] text-subtle">{o.tradeoff}</div>
          </div>
        ))}
      </div>

      <div className="mt-3">
        <div className="eyebrow mb-1 text-[10px] text-subtle">Plan</div>
        <ol className="list-decimal space-y-0.5 pl-4 text-[11.5px] leading-snug text-ink">
          {dx.plan.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
      </div>

      <div className="mt-3 border-t border-hairline pt-3">
        {dx.runnable ? (
          <>
            <button
              className={clsx(primaryBtn, 'w-full')}
              onClick={() => {
                if (voiceOn) unlock();
                startRun();
              }}
              data-action="start"
            >
              <Play size={14} /> Run the recovery plan
            </button>
            <p className="mt-1.5 text-[10.5px] text-subtle">The autopilot does it in the screens; every message to a partner waits for your approval.</p>
          </>
        ) : (
          dx.openView && (
            <button className={clsx(primaryBtn, 'w-full')} onClick={() => setView(dx.openView!.view)}>
              {dx.openView.label} <ArrowRight size={14} />
            </button>
          )
        )}
      </div>
    </div>
  );
}
