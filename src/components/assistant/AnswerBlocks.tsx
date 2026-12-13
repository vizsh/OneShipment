/**
 * Draws an engine answer: stat tiles, tables, the 16 lamps, the baton relay, a Gantt of
 * the legs, bar charts, timelines, the X-Ray comparison, callouts and definitions. Every
 * block is plain data from the rule engine, so what is drawn is what the record says.
 */
import type { ReactNode } from 'react';
import clsx from 'clsx';
import { AlertTriangle, ArrowRight, BookOpen, Check, CircleDot, Info, Lock, ShieldCheck, X } from 'lucide-react';

import type { Block, Cell, Tone } from '@/assistant/blocks';
import { Markdown } from './Markdown';

const TONE_TEXT: Record<Tone, string> = { ok: 'text-emerald', warn: 'text-amber', risk: 'text-crimson', info: 'text-cobalt', muted: 'text-subtle', locked: 'text-violet' };
const TONE_CHIP: Record<Tone, string> = {
  ok: 'bg-emerald-soft text-emerald',
  warn: 'bg-amber-soft text-amber',
  risk: 'bg-crimson-soft text-crimson',
  info: 'bg-cobalt-soft text-cobalt',
  muted: 'bg-slate-900/[0.05] text-subtle',
  locked: 'bg-violet/10 text-violet',
};
const TONE_BAR: Record<Tone, string> = { ok: 'bg-emerald', warn: 'bg-amber', risk: 'bg-crimson', info: 'bg-cobalt', muted: 'bg-slate-400/70', locked: 'bg-violet' };
const TONE_ICON: Record<Tone, typeof Info> = { ok: ShieldCheck, warn: AlertTriangle, risk: AlertTriangle, info: Info, muted: CircleDot, locked: Lock };

const card = 'rounded-xl bg-paper shadow-[inset_0_0_0_1px_var(--color-hairline)]';

export function AnswerBlocks({ blocks, skipLead }: { blocks: Block[]; skipLead?: boolean }) {
  return (
    <div className="space-y-2.5">
      {blocks.map((b, i) => (skipLead && b.kind === 'lead' ? null : <BlockView key={i} b={b} />))}
    </div>
  );
}

function BlockView({ b }: { b: Block }) {
  switch (b.kind) {
    case 'lead':
      return <Markdown text={b.text} className="text-[13.5px]" />;
    case 'section':
      return <div className="eyebrow pt-1.5 text-[10px] text-subtle">{b.title}</div>;
    case 'text':
      return <p className="text-[12px] leading-relaxed text-muted">{b.text}</p>;
    case 'stats':
      return (
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${b.items.length > 4 ? 104 : 118}px, 1fr))` }}>
          {b.items.map((s, i) => (
            <div key={i} className={clsx(card, 'min-w-0 px-2.5 py-2')}>
              <div className="truncate text-[10px] font-medium tracking-wide text-subtle uppercase">{s.label}</div>
              <div className={clsx('num mt-0.5 truncate text-[13px] font-semibold', s.tone ? TONE_TEXT[s.tone] : 'text-ink')} title={s.value}>
                {s.value}
              </div>
              {s.hint && <div className="mt-0.5 truncate text-[10.5px] text-subtle" title={s.hint}>{s.hint}</div>}
            </div>
          ))}
        </div>
      );
    case 'table':
      return (
        <figure className="min-w-0">
          {b.title && <figcaption className="mb-1 text-[11px] font-semibold text-ink">{b.title}</figcaption>}
          <div className={clsx(card, 'overflow-x-auto')}>
            <table className="w-full border-collapse text-[11.5px]">
              <thead>
                <tr className="bg-slate-900/[0.035]">
                  {b.columns.map((c, i) => (
                    <th key={i} className={clsx('px-2.5 py-1.5 text-[10px] font-semibold tracking-wide whitespace-nowrap text-subtle uppercase', b.numeric?.includes(i) ? 'text-right' : 'text-left')}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, ri) => (
                  <tr key={ri} className="border-t border-hairline">
                    {r.map((c, ci) => (
                      <td key={ci} className={clsx('px-2.5 py-1.5 align-top', b.numeric?.includes(ci) && 'num text-right whitespace-nowrap')}>
                        <CellView c={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {b.note && <figcaption className="mt-1 text-[10.5px] text-subtle">{b.note}</figcaption>}
        </figure>
      );
    case 'lamps':
      return <Lamps b={b} />;
    case 'relay':
      return (
        <figure>
          {b.title && <figcaption className="mb-1.5 text-[11px] font-semibold text-ink">{b.title}</figcaption>}
          <ol className="flex flex-wrap items-stretch gap-1">
            {b.items.map((s, i) => (
              <li key={i} className="flex items-center gap-1">
                <div
                  className={clsx(
                    'rounded-lg px-2 py-1.5 text-[11px] leading-tight',
                    s.state === 'done' && 'bg-emerald-soft/70 text-emerald',
                    s.state === 'now' && 'bg-gold text-gold-ink shadow-[0_6px_16px_-8px_rgb(232_181_74/0.9)]',
                    s.state === 'pending' && 'bg-slate-900/[0.04] text-subtle',
                    s.state === 'blocked' && 'bg-crimson-soft text-crimson',
                    s.you && 'ring-1 ring-cobalt/50',
                  )}
                  title={s.task}
                >
                  <div className="font-semibold">
                    {s.who}
                    {s.you && <span className="ml-1 font-normal opacity-80">· you</span>}
                  </div>
                  <div className="max-w-[150px] truncate opacity-85">{s.task}</div>
                </div>
                {i < b.items.length - 1 && <ArrowRight size={11} className="shrink-0 text-subtle/60" />}
              </li>
            ))}
          </ol>
        </figure>
      );
    case 'gantt':
      return (
        <figure className={clsx(card, 'px-3 py-2.5')}>
          {b.title && <figcaption className="mb-2 text-[11px] font-semibold text-ink">{b.title}</figcaption>}
          <div className="relative space-y-1.5">
            {b.items.map((g, i) => (
              <div key={i} className="grid grid-cols-[minmax(92px,34%)_1fr] items-center gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[11px] text-ink" title={g.label}>{g.label}</div>
                  {g.detail && <div className="num truncate text-[10px] text-subtle">{g.detail}</div>}
                </div>
                <div className="relative h-3.5 rounded-full bg-slate-900/[0.05]">
                  <div className="absolute inset-y-0 rounded-full bg-cobalt/25" style={{ left: `${g.from}%`, width: `${Math.max(1.5, g.to - g.from)}%` }}>
                    <div className="h-full rounded-full bg-cobalt" style={{ width: `${g.done}%` }} />
                  </div>
                </div>
              </div>
            ))}
            <div className="pointer-events-none absolute inset-y-0 right-0 left-[calc(34%+8px)] max-[420px]:left-[100px]">
              <div className="absolute inset-y-[-4px] w-px bg-gold" style={{ left: `${b.nowPct}%` }}>
                <span className="absolute -top-3.5 -translate-x-1/2 rounded bg-gold px-1 text-[8.5px] font-bold text-gold-ink">NOW</span>
              </div>
            </div>
          </div>
          <div className="num mt-2 flex justify-between text-[10px] text-subtle">
            <span>{b.startLabel}</span>
            <span>{b.endLabel}</span>
          </div>
        </figure>
      );
    case 'bars': {
      const max = Math.max(...b.items.map((x) => x.value), 1);
      return (
        <figure className={clsx(card, 'px-3 py-2.5')}>
          {b.title && <figcaption className="mb-2 text-[11px] font-semibold text-ink">{b.title}</figcaption>}
          <div className="space-y-1.5">
            {b.items.map((x, i) => (
              <div key={i} className="grid grid-cols-[minmax(80px,32%)_1fr_auto] items-center gap-2">
                <div className="truncate text-[11px] text-ink" title={x.label}>{x.label}</div>
                <div className="h-2.5 rounded-full bg-slate-900/[0.05]">
                  <div className={clsx('h-full rounded-full transition-[width] duration-700', TONE_BAR[x.tone ?? 'info'])} style={{ width: `${Math.max(2, (x.value / max) * 100)}%` }} />
                </div>
                <div className="num flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap text-ink">
                  {x.display}
                  {x.mark && <span className={clsx('rounded px-1 py-px text-[9px] font-semibold uppercase', TONE_CHIP[x.tone ?? 'info'])}>{x.mark}</span>}
                </div>
              </div>
            ))}
          </div>
        </figure>
      );
    }
    case 'timeline':
      return (
        <figure>
          {b.title && <figcaption className="mb-1.5 text-[11px] font-semibold text-ink">{b.title}</figcaption>}
          <ol className="relative ml-1.5 space-y-2 border-l border-hairline pl-3.5">
            {b.items.map((t, i) => (
              <li key={i} className="relative">
                <span className={clsx('absolute top-1 -left-[19.5px] h-2.5 w-2.5 rounded-full ring-2 ring-paper', TONE_BAR[t.tone ?? 'muted'])} />
                <div className="num text-[10px] text-subtle">{t.at}</div>
                <div className="text-[12px] leading-snug text-ink">{t.title}</div>
                {t.detail && <div className="text-[10.5px] text-subtle">{t.detail}</div>}
                {t.proof && (
                  <div className="num mt-0.5 inline-flex items-center gap-1 rounded bg-emerald-soft/60 px-1.5 py-px text-[10px] text-emerald">
                    <ShieldCheck size={10} /> {t.proof}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </figure>
      );
    case 'compare':
      return (
        <figure className={clsx(card, 'px-3 py-2.5')}>
          <figcaption className="mb-2 flex items-center justify-between text-[11px] font-semibold text-ink">
            <span>{b.title ?? 'Comparison'}</span>
            <span className="font-normal text-subtle">{b.field}</span>
          </figcaption>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${b.items.length}, minmax(0, 1fr))` }}>
            {b.items.map((x, i) => (
              <div key={i} className={clsx('rounded-lg px-2 py-2 text-center', x.odd ? 'bg-crimson-soft' : 'bg-slate-900/[0.035]')}>
                <div className="truncate text-[10px] text-subtle" title={x.doc}>{x.doc}</div>
                <div className={clsx('num mt-0.5 text-[13px] font-semibold', x.odd ? 'text-crimson' : 'text-ink')}>{x.value}</div>
                <div className="mt-0.5 flex justify-center">{x.odd ? <X size={11} className="text-crimson" /> : <Check size={11} className="text-emerald" />}</div>
              </div>
            ))}
          </div>
          <div className={clsx('mt-2 text-[11px]', TONE_TEXT[b.tone])}>{b.verdict}</div>
        </figure>
      );
    case 'callout': {
      const Icon = TONE_ICON[b.tone];
      return (
        <div className={clsx('flex gap-2 rounded-xl px-3 py-2', TONE_CHIP[b.tone])}>
          <Icon size={14} className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="text-[12px] font-semibold">{b.title}</div>
            {b.text && <div className="mt-0.5 text-[11.5px] leading-snug text-ink/80">{b.text}</div>}
          </div>
        </div>
      );
    }
    case 'list': {
      const L = b.ordered ? 'ol' : 'ul';
      return (
        <L className={clsx('space-y-1 pl-4 text-[12px] text-ink marker:text-subtle', b.ordered ? 'list-decimal' : 'list-disc')}>
          {b.items.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </L>
      );
    }
    case 'definition':
      return (
        <div className={clsx(card, 'px-3 py-2.5')}>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cobalt">
            <BookOpen size={12} /> Glossary
          </div>
          <div className="mt-1 text-[14px] font-semibold text-ink">
            {b.term}
            {b.full && <span className="ml-1.5 text-[12px] font-normal text-subtle">{b.full}</span>}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink">{b.meaning}</p>
          {b.here && <div className="mt-2 rounded-lg bg-gold/15 px-2 py-1.5 text-[11.5px] text-ink">{b.here}</div>}
          {b.inApp && <div className="mt-1.5 text-[10.5px] text-subtle">In the app: {b.inApp}</div>}
          {!!b.see?.length && <div className="mt-1 text-[10.5px] text-subtle">See also: {b.see.join(', ')}</div>}
        </div>
      );
    case 'sources':
      return <div className="text-[10.5px] text-subtle">Sources: {b.items.join(' · ')}</div>;
  }
}

function CellView({ c }: { c: Cell }): ReactNode {
  if (typeof c === 'string') return <span className="text-ink">{c}</span>;
  if (c.tone) return <span className={clsx('inline-block rounded-md px-1.5 py-px text-[10.5px] font-semibold whitespace-nowrap', TONE_CHIP[c.tone], c.strong && 'ring-1 ring-current/30')}>{c.text}</span>;
  return <span className={clsx('text-ink', c.strong && 'font-semibold')}>{c.text}</span>;
}

const LAMP_STYLE: Record<string, string> = {
  done: 'bg-emerald',
  now: 'bg-gold ring-4 ring-gold/25 animate-pulse',
  next: 'bg-cobalt/70',
  blocked: 'bg-crimson ring-4 ring-crimson/20',
  risk: 'bg-amber',
  pending: 'bg-slate-300 dark:bg-slate-600',
};

/** The 16 lamps as a track: each dot a milestone, the label row shows the current one. */
function Lamps({ b }: { b: Extract<Block, { kind: 'lamps' }> }) {
  const current = b.items.findIndex((x) => x.state === 'now' || x.state === 'blocked');
  const focus = current >= 0 ? current : b.items.findIndex((x) => x.state !== 'done');
  return (
    <figure className={clsx(card, 'px-3 py-2.5')}>
      {b.title && <figcaption className="mb-2 flex items-center justify-between text-[11px] font-semibold text-ink"><span>{b.title}</span><span className="num font-normal text-subtle">{b.items.filter((x) => x.state === 'done').length}/{b.items.length} lit</span></figcaption>}
      <div className="relative flex items-center justify-between">
        <div className="absolute inset-x-1 top-1/2 h-px -translate-y-1/2 bg-hairline" />
        {b.items.map((x, i) => (
          <span key={i} title={`${x.label} · ${x.owner} · ${x.at}`} className={clsx('relative h-2.5 w-2.5 rounded-full', LAMP_STYLE[x.state], i === focus && 'scale-125')} />
        ))}
      </div>
      <ul className="mt-2.5 space-y-1">
        {b.items
          .map((x, i) => ({ x, i }))
          .filter(({ i }) => b.items.length <= 4 || (i >= Math.max(0, focus - 1) && i <= focus + 2))
          .map(({ x, i }) => (
            <li key={i} className={clsx('flex items-center gap-2 text-[11.5px]', i === focus ? 'text-ink' : 'text-subtle')}>
              <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', LAMP_STYLE[x.state].split(' ')[0])} />
              <span className={clsx('min-w-0 flex-1 truncate', i === focus && 'font-semibold')}>{x.label}</span>
              <span className="shrink-0 text-[10.5px]">{x.owner}</span>
              <span className="num w-[92px] shrink-0 text-right text-[10.5px]">{x.at}</span>
            </li>
          ))}
      </ul>
    </figure>
  );
}
