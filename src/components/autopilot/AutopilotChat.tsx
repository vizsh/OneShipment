/**
 * The autopilot's chat: describe a shipment, answer up to four follow-ups, check the
 * brief, start. Enter sends, Shift+Enter adds a line.
 */
import { useState } from 'react';
import { ArrowUp, Loader2, Play } from 'lucide-react';

import { diagnose } from '@/autopilot/advisor';
import { isStatusQuery } from '@/autopilot/status';
import { EXAMPLES } from '@/autopilot/golden';
import { applyAnswers, inferAnswers } from '@/autopilot/localParser';
import { parseRequirement } from '@/autopilot/parseRequirement';
import { useAutopilot } from '@/autopilot/store';
import { bootDemo } from './boot';
import { BriefCard } from './BriefCard';
import { DiagnosisCard, ExpertRead, ScenarioCards, StatusCard } from './Expertise';

export function AutopilotChat() {
  const brief = useAutopilot((s) => s.brief);
  const setBrief = useAutopilot((s) => s.setBrief);
  const [draft, setDraft] = useState('');

  const submit = async (text: string) => {
    const t = text.trim();
    if (!t || brief.parsing) return;
    setDraft('');
    // "Where is my container?" is answered from the record, live.
    if (isStatusQuery(t)) {
      setBrief({ text: t, base: null, intent: null, answers: {}, source: 'offline', reason: 'Answered from the shared record', parsing: false, error: null, scenario: null, diagnosis: null, status: true });
      return;
    }
    // A problem ("the truck broke down", "customs query on our shipping bill") gets a diagnosis, not a shipment plan.
    const dx = diagnose(t);
    if (dx) {
      setBrief({ text: t, base: dx.intent, intent: dx.intent, answers: {}, source: 'offline', reason: 'Problems are read by the built-in advisor', parsing: false, error: null, scenario: null, diagnosis: dx, status: false });
      return;
    }
    setBrief({ text: t, base: null, intent: null, answers: {}, source: null, reason: null, parsing: true, error: null, scenario: null, diagnosis: null, status: false });
    const out = await parseRequirement(t);
    // Ignore a reply for a brief the user has since replaced.
    if (useAutopilot.getState().brief.text !== t) return;
    // What the brief already says ("CIF", "in containers", "ready by 20 Jan") answers its own follow-ups.
    const answers = inferAnswers(t);
    setBrief({ base: out.intent, intent: applyAnswers(out.intent, answers), answers, source: out.source, reason: out.reason ?? null, parsing: false });
  };

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 space-y-3 px-4 py-4">
        {!brief.text ? (
          <EmptyState onPick={(t) => void submit(t)} />
        ) : (
          <>
            <div className="ml-6 rounded-2xl rounded-br-md bg-cobalt-soft px-3 py-2 text-[12.5px] text-ink">{brief.text}</div>
            {brief.parsing ? (
              <div className="flex items-center gap-2 text-[12px] text-subtle" role="status">
                <Loader2 size={13} className="animate-spin" /> Reading your request…
              </div>
            ) : brief.status ? (
              <StatusCard />
            ) : brief.diagnosis ? (
              <DiagnosisCard dx={brief.diagnosis} />
            ) : (
              brief.intent && (
                <>
                  <BriefCard />
                  <ExpertRead />
                </>
              )
            )}
          </>
        )}
      </div>
      <form
        className="sticky bottom-0 border-t border-hairline bg-paper/70 p-3 backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(draft);
        }}
      >
        <label className="sr-only" htmlFor="ap-input">
          Describe a shipment
        </label>
        <div className="flex items-end gap-2 rounded-2xl bg-paper p-1.5 shadow-[inset_0_0_0_1px_var(--hud-ring)] focus-within:shadow-[inset_0_0_0_1.5px_var(--color-cobalt)]">
          <textarea
            id="ap-input"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit(draft);
              }
            }}
            placeholder={brief.text ? 'Describe another shipment, or a problem…' : 'A shipment, or a problem: "our truck broke down near Panvel…"'}
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] text-ink outline-none placeholder:text-subtle"
          />
          <button type="submit" aria-label="Send" disabled={!draft.trim() || brief.parsing} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold text-gold-ink disabled:opacity-40">
            <ArrowUp size={16} />
          </button>
        </div>
      </form>
    </div>
  );
}

function EmptyState({ onPick }: { onPick: (t: string) => void }) {
  return (
    <div className="text-[13px] text-muted">
      <p className="text-ink">Describe a shipment, or a problem, in plain English.</p>
      <p className="mt-1">The autopilot works out the route, the partners, the paperwork and what can go wrong, then does it in the real screens and tells you why as it goes. Nothing is sent to anyone until you approve it.</p>
      <div className="mt-4">
        <ScenarioCards />
      </div>
      <div className="mt-4 space-y-1.5">
        <div className="eyebrow text-[10px] text-subtle">Or try a brief</div>
        {EXAMPLES.map((t) => (
          <button key={t} onClick={() => onPick(t)} className="block w-full rounded-xl px-3 py-2 text-left text-[12px] leading-snug text-ink shadow-[inset_0_0_0_1px_var(--hud-ring)] transition-colors hover:bg-slate-900/[0.04]">
            <span className="line-clamp-2">{t}</span>
          </button>
        ))}
      </div>
      <button className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-semibold text-cobalt hover:underline" onClick={() => bootDemo()}>
        <Play size={12} /> Or watch the demo mission
      </button>
    </div>
  );
}
