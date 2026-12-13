/**
 * Ask: the assistant's chat, for every seat. Each question is answered twice over, from
 * the same scoped facts: the rule engine draws the verified figures, tables and diagrams
 * at once; the local model (Ollama on this computer), when running, writes the prose on
 * top, streamed. Both see only what this seat may see, and the model's words pass through
 * the same redaction before they are shown.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ArrowUp, Cpu, Eye, Lock, Maximize2, Minimize2, RotateCcw, ShieldCheck, Sparkles, Square } from 'lucide-react';

import { answer, suggestionsFor } from '@/assistant/engine';
import { buildKnowledge, factsText, withheldText } from '@/assistant/knowledge';
import { knownFigures, strikeUnknownFigures } from '@/assistant/guard';
import { checkModel, streamAnswer, warmModel } from '@/assistant/llm';
import { redact, scopeFor } from '@/assistant/scope';
import { takeSnapshot } from '@/assistant/snapshot';
import { useAssistant, type Turn } from '@/assistant/store';
import type { SeatId } from '@/lib/routes';
import { useCollab } from '@/store/collab';
import { useShipment } from '@/store/shipment';
import { AnswerBlocks } from './AnswerBlocks';
import { Markdown } from './Markdown';

const EMPTY: Turn[] = [];
const stops = new Map<string, () => void>();

export function AskPanel() {
  const seat = useCollab((s) => s.persona) as SeatId | null;
  const turns = useAssistant((s) => (seat ? (s.threads[seat] ?? EMPTY) : EMPTY));
  const health = useAssistant((s) => s.health);
  const useModel = useAssistant((s) => s.useModel);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scope = useMemo(() => (seat ? scopeFor(seat) : null), [seat]);

  // Find the local model once, and load it into memory so the first answer is quick.
  useEffect(() => {
    let live = true;
    void checkModel().then((h) => {
      if (!live) return;
      useAssistant.getState().setHealth(h);
      if (h.ok) warmModel();
    });
    return () => {
      live = false;
    };
  }, []);

  const last = turns[turns.length - 1];
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns.length, last?.llm.text.length]);

  if (!seat || !scope) {
    return <div className="px-4 py-6 text-[13px] text-muted">Take a seat first. The assistant answers from that seat’s view of the shipment.</div>;
  }

  const ask = (text: string) => {
    const q = text.trim();
    if (!q) return;
    setDraft('');
    const k = buildKnowledge(scope, takeSnapshot());
    const prev = turns[turns.length - 1]?.reading ?? null;
    const { reading, answer: a } = answer(q, k, prev);
    const id = `t${Date.now().toString(36)}`;
    const modelOn = useModel && !!health?.ok && reading.intents[0] !== 'greet' && reading.intents[0] !== 'thanks';
    useAssistant.getState().push(seat, { id, q, at: Date.now(), answer: a, reading, llm: { state: modelOn ? 'waiting' : 'off', text: '' } });
    if (!modelOn) return;
    const history = turns.slice(-3).map((t) => ({ q: t.q, a: (t.llm.state === 'done' && t.llm.text) || t.answer.draft }));
    const st = useAssistant.getState();
    let raw = '';
    const facts = factsText(k);
    const known = knownFigures(`${facts}\n${a.draft}`);
    const stop = streamAnswer(
      { question: q, seat: `${scope.seatLabel} (${scope.person}, ${scope.org})`, facts, withheld: withheldText(k), draft: a.draft, history },
      {
        onStart: (model) => st.patchLlm(seat, id, { model }),
        onToken: (t) => {
          raw += t;
          // Redact the whole text each time, so a secret split across tokens is still caught.
          const checked = strikeUnknownFigures(redact(raw, k.secrets), known);
          st.patchLlm(seat, id, { state: 'streaming', text: checked.text, struck: checked.struck });
        },
        onDone: (info) => {
          stops.delete(id);
          st.patchLlm(seat, id, { state: 'done', ms: info.ms, tps: info.tps });
        },
        onError: (why) => {
          stops.delete(id);
          st.patchLlm(seat, id, { state: raw ? 'done' : 'error', error: why });
        },
      },
    );
    stops.set(id, stop);
  };

  const busy = last && (last.llm.state === 'waiting' || last.llm.state === 'streaming');

  return (
    <div className="flex min-h-full flex-col">
      <ScopeBar seat={seat} />
      <div className="flex-1 space-y-5 px-4 py-4" aria-live="polite">
        {!turns.length ? <Welcome seat={seat} onPick={ask} /> : turns.map((t) => <TurnView key={t.id} t={t} seat={seat} onAsk={ask} />)}
        <div ref={endRef} />
      </div>
      <form
        className="sticky bottom-0 border-t border-hairline bg-paper/75 p-3 backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
      >
        <label className="sr-only" htmlFor="ask-input">
          Ask about the shipment
        </label>
        <div className="flex items-end gap-2 rounded-2xl bg-paper p-1.5 shadow-[inset_0_0_0_1px_var(--hud-ring)] focus-within:shadow-[inset_0_0_0_1.5px_var(--color-cobalt)]">
          <textarea
            id="ask-input"
            ref={inputRef}
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                ask(draft);
              }
            }}
            placeholder={turns.length ? 'Ask a follow-up: “and the broker?”, “why?”…' : 'Ask anything about this shipment…'}
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] text-ink outline-none placeholder:text-subtle"
            data-testid="ask-input"
          />
          {busy ? (
            <button
              type="button"
              aria-label="Stop writing"
              onClick={() => {
                stops.get(last.id)?.();
                stops.delete(last.id);
                useAssistant.getState().patchLlm(seat, last.id, { state: last.llm.text ? 'done' : 'off' });
              }}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink text-paper"
            >
              <Square size={12} fill="currentColor" />
            </button>
          ) : (
            <button type="submit" aria-label="Ask" disabled={!draft.trim()} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold text-gold-ink disabled:opacity-40" data-testid="ask-send">
              <ArrowUp size={16} />
            </button>
          )}
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 px-1 text-[10.5px] text-subtle">
          <Lock size={10} /> Answers use only what the {scope.seatLabel.toLowerCase()} seat can see. Nothing leaves this computer.
        </div>
      </form>
    </div>
  );
}

/* --- Top strip: who is asking, what they can see, which model writes -------------------- */

function ScopeBar({ seat }: { seat: SeatId }) {
  const scope = scopeFor(seat);
  const health = useAssistant((s) => s.health);
  const useModel = useAssistant((s) => s.useModel);
  const wide = useAssistant((s) => s.wide);
  const hasTurns = useAssistant((s) => !!s.threads[seat]?.length);
  const [open, setOpen] = useState(false);
  return (
    <div className="sticky top-0 z-10 border-b border-hairline bg-paper/80 px-4 py-2 backdrop-blur">
      <div className="flex items-center gap-1.5">
        <button onClick={() => setOpen((o) => !o)} className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 text-[11.5px] text-ink hover:bg-slate-900/5" aria-expanded={open} data-testid="ask-scope">
          <Eye size={12} className="text-cobalt" />
          <span className="truncate">
            As <b>{scope.seatLabel}</b>
            <span className="text-subtle max-[420px]:hidden"> · {scope.withheld.length} hidden</span>
          </span>
        </button>
        <span className="flex-1" />
        <ModelPill />
        {health?.ok && (
          <button
            onClick={() => useAssistant.getState().setUseModel(!useModel)}
            aria-pressed={useModel}
            className={clsx('rounded-lg px-1.5 py-1 text-[10.5px] font-semibold whitespace-nowrap', useModel ? 'text-cobalt hover:bg-cobalt-soft' : 'text-subtle hover:bg-slate-900/5')}
            title={useModel ? 'Answer with the rule engine only' : 'Let the local model write the answers'}
          >
            {useModel ? 'AI on' : 'AI off'}
          </button>
        )}
        <button onClick={() => useAssistant.getState().setWide(!wide)} className="hidden h-7 w-7 place-items-center rounded-lg text-muted hover:bg-slate-900/5 hover:text-ink min-[1100px]:grid" aria-label={wide ? 'Narrow panel' : 'Widen panel'} title={wide ? 'Narrow panel' : 'Widen panel'}>
          {wide ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
        {hasTurns && (
          <button onClick={() => useAssistant.getState().clear(seat)} className="grid h-7 w-7 place-items-center rounded-lg text-muted hover:bg-slate-900/5 hover:text-ink" aria-label="New conversation" title="New conversation">
            <RotateCcw size={13} />
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 rounded-xl bg-violet/[0.06] px-3 py-2 text-[11.5px] text-ink">
          <div className="mb-1 font-semibold">Kept from the {scope.seatLabel.toLowerCase()} seat</div>
          <ul className="list-disc space-y-0.5 pl-4 text-muted">
            {scope.withheld.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <div className="mt-1.5 text-[10.5px] text-subtle">These facts are left out before the question is answered, so neither the rules nor the model can repeat them.</div>
        </div>
      )}
    </div>
  );
}

function ModelPill() {
  const h = useAssistant((s) => s.health);
  const on = useAssistant((s) => s.useModel);
  if (!h) return <span className="text-[10.5px] text-subtle">Looking for a local model…</span>;
  if (!h.ok)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/[0.05] px-2 py-0.5 text-[10.5px] text-subtle" title={h.message} data-testid="model-pill">
        <ShieldCheck size={10} /> Rule engine
      </span>
    );
  return (
    <span className={clsx('inline-flex max-w-[150px] min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium', on ? 'bg-emerald-soft text-emerald' : 'bg-slate-900/[0.05] text-subtle')} title={`${h.model} on this computer, through Ollama${h.trained ? ' (trained for One Shipment)' : ''}`} data-testid="model-pill">
      <Cpu size={10} />
      <span className="truncate">{h.model?.replace(/:latest$/, '')}</span>
    </span>
  );
}

/* --- One question and its answer --------------------------------------------------------- */

function TurnView({ t, seat, onAsk }: { t: Turn; seat: SeatId; onAsk: (q: string) => void }) {
  const a = t.answer;
  const llm = t.llm;
  const prose = (llm.state === 'streaming' || llm.state === 'done') && llm.text.trim();
  const masked = /▇▇▇▇/.test(llm.text) && !llm.struck;
  return (
    <article className="space-y-2.5" data-testid="ask-turn">
      <div className="ml-8 w-fit max-w-full self-end justify-self-end rounded-2xl rounded-br-md bg-cobalt-soft px-3 py-2 text-[12.5px] text-ink" style={{ marginLeft: 'auto' }}>
        {t.q}
      </div>
      <div className="rounded-2xl bg-paper/60 px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        {a.restricted && (
          <div className="mb-2 inline-flex items-center gap-1 rounded-full bg-violet/10 px-2 py-0.5 text-[10.5px] font-semibold text-violet" data-testid="ask-restricted">
            <Lock size={10} /> Outside your seat’s view: {a.restricted}
          </div>
        )}
        {prose ? (
          <div data-testid="ask-prose">
            <Markdown text={llm.text} />
            {llm.state === 'streaming' && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-cobalt align-middle" />}
          </div>
        ) : (
          <AnswerBlocks blocks={a.blocks.filter((b) => b.kind === 'lead')} />
        )}
        {llm.state === 'waiting' && (
          <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-subtle">
            <Sparkles size={11} className="animate-pulse text-cobalt" /> The local model is writing{t.llm.model ? ` (${t.llm.model.replace(/:latest$/, '')})` : ''}…
          </div>
        )}
        {a.blocks.some((b) => b.kind !== 'lead') && (
          <div className="mt-3">
            <AnswerBlocks blocks={a.blocks} skipLead />
          </div>
        )}
        <footer className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-hairline pt-2 text-[10.5px] text-subtle">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck size={10} className="text-emerald" /> Figures from the shared record
          </span>
          {prose && llm.model && (
            <span className="inline-flex items-center gap-1">
              · <Cpu size={10} /> Words by {llm.model.replace(/:latest$/, '')}, on this computer{llm.ms ? ` · ${(llm.ms / 1000).toFixed(1)} s` : ''}
            </span>
          )}
          {llm.state === 'error' && <span>· The local model didn’t answer; this is the rule engine’s answer.</span>}
          {masked && <span className="text-violet">· A figure your seat can’t see was masked.</span>}
          {!!llm.struck && <span className="text-amber">· The model wrote {llm.struck === 1 ? 'a figure' : `${llm.struck} figures`} not on your record; struck out. The figures below are the checked ones.</span>}
          {a.confidence < 0.3 && <span className="text-amber">· Not sure I understood; try rephrasing.</span>}
        </footer>
      </div>
      {(a.followUps.length > 0 || a.actions.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {a.actions.map((x) => (
            <button key={x.view} onClick={() => useShipment.getState().setView(x.view)} className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-paper hover:opacity-90">
              {x.label} →
            </button>
          ))}
          {a.followUps.map((f) => (
            <button key={f} onClick={() => onAsk(f)} className="rounded-full px-2.5 py-1 text-[11px] text-ink shadow-[inset_0_0_0_1px_var(--hud-ring)] hover:bg-slate-900/[0.04]" data-seat={seat}>
              {f}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function Welcome({ seat, onPick }: { seat: SeatId; onPick: (q: string) => void }) {
  const scope = scopeFor(seat);
  return (
    <div className="text-[13px] text-muted">
      <p className="text-[14px] font-semibold text-ink">Ask about SHP-2611-0482, {scope.person.split(' ')[0]}.</p>
      <p className="mt-1 leading-relaxed">
        Where it is, who’s holding it up, when you get paid, whether the papers agree, what a term means. Answers come from the shared record, as the <b className="text-ink">{scope.seatLabel.toLowerCase()}</b> sees it, with the numbers and diagrams behind them. Follow-ups work: “and the broker?”, “why?”.
      </p>
      <div className="mt-4 space-y-1.5">
        <div className="eyebrow text-[10px] text-subtle">Try</div>
        {suggestionsFor(seat).map((q) => (
          <button key={q} onClick={() => onPick(q)} className="block w-full rounded-xl px-3 py-2 text-left text-[12.5px] text-ink shadow-[inset_0_0_0_1px_var(--hud-ring)] transition-colors hover:bg-slate-900/[0.04]" data-testid="ask-suggestion">
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}
