import clsx from 'clsx';
import { Bot, Check, Send, X } from 'lucide-react';

import { Plate } from '@/components/panel/kit';
import { AGENTS, AUTONOMY, workOf, type AgentContract } from '@/autopilot/agents';
import { ROUTING_RULES } from '@/lib/alerts';
import { useAgents } from '@/store/agents';
import { usePersona } from '@/store/collab';
import { useRecord } from '@/store/record';
import { sendAlert } from './useAgentLoop';

const STATUS_TONE: Record<AgentContract['status'], string> = { built: 'green', simulated: 'lever', designed: 'ink' };

/**
 * The eight agents, each with its contract and the work it has actually written to the
 * record. The Comms agent's outbox is here: drafts wait for a person unless the
 * organisation has opted in to policy sends (level 3).
 */
export function AgentRoster() {
  const events = useRecord((s) => s.events);
  const level = useAgents((s) => s.commsLevel);
  const setLevel = useAgents((s) => s.setCommsLevel);
  const drafts = useAgents((s) => s.drafts);
  const discard = useAgents((s) => s.discard);
  const persona = usePersona();
  const approver = persona?.person ?? 'the exporter';

  return (
    <Plate
      title="Agents at work"
      meta="Eight narrow agents around one orchestrator. Language models read and draft; deterministic code decides anything that moves money or files with an authority. Each card shows what that agent has written to the record."
    >
      <ul className="grid grid-cols-4 gap-3 max-2xl:grid-cols-2 max-md:grid-cols-1">
        {AGENTS.map((a) => {
          const work = workOf(events, a.id);
          const lvl = a.adjustable ? level : a.autonomy;
          return (
            <li key={a.id} className="well flex flex-col p-3.5" data-agent={a.id}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                  <Bot size={15} /> {a.name}
                </span>
                <span className="stamp" data-tone={STATUS_TONE[a.status]}>
                  {a.status}
                </span>
              </div>
              <p className="mt-1 text-[12.5px] text-[var(--color-ink-2)]">{a.job}.</p>
              <dl className="mt-2 space-y-1 text-[11.5px]">
                <div>
                  <dt className="inline text-subtle">Trigger </dt>
                  <dd className="inline text-[var(--color-ink-2)]">{a.trigger}</dd>
                </div>
                <div>
                  <dt className="inline text-subtle">Tools </dt>
                  <dd className="inline text-[var(--color-ink-2)]">{a.tools}</dd>
                </div>
                <div>
                  <dt className="inline text-subtle">Guardrail </dt>
                  <dd className="inline text-[var(--color-ink-2)]">{a.guardrail}</dd>
                </div>
              </dl>
              <div className="mt-2.5 text-[11.5px]">
                <span className="font-semibold text-ink">
                  Level {lvl} · {AUTONOMY[lvl].name}
                </span>
                {a.adjustable && (
                  <div className="well mt-1.5 inline-flex gap-0.5 p-0.5" role="radiogroup" aria-label="Comms agent autonomy">
                    {([2, 3] as const).map((l) => (
                      <button key={l} role="radio" aria-checked={level === l} onClick={() => setLevel(l)} className={clsx('h-7 rounded-[4px] px-2.5 text-[11.5px] font-semibold', level === l ? 'bg-white text-ink shadow-[0_1px_2px_rgb(28_35_33/0.2)]' : 'text-muted hover:text-ink')}>
                        {l === 2 ? 'Draft, I approve' : 'Send within policy'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-auto border-t border-[var(--color-hairline)] pt-2 text-[11.5px] text-muted">
                {work.length ? (
                  <>
                    <span className="font-semibold text-ink">{work.length}</span> on the record · latest: {work[0].summary}
                  </>
                ) : (
                  'Nothing on the record yet in this session.'
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-5 max-xl:grid-cols-1">
        <section aria-label="Comms agent outbox">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[13.5px] font-semibold text-ink">Comms outbox · {drafts.length} waiting for approval</h3>
            {drafts.length > 0 && (
              <button onClick={() => drafts.forEach((d) => sendAlert(d, approver))} className="lever-btn !h-8 !text-[12px]" data-testid="send-all-alerts">
                <Send size={13} /> Approve and send all
              </button>
            )}
          </div>
          {drafts.length === 0 ? (
            <p className="well px-4 py-4 text-[12.5px] text-muted">{level === 3 ? 'Policy sends are on: reminders and escalations go out as soon as they fall due, and each one is logged.' : 'No drafts. Reminders appear here at half the time to a task’s due time; overdue tasks and batons escalate.'}</p>
          ) : (
            <ul className="well divide-y divide-[var(--color-hairline)] overflow-hidden">
              {drafts.map((d) => (
                <li key={d.key} className="flex items-start gap-3 px-3.5 py-2.5 text-[12.5px]">
                  <span className={clsx('stamp mt-0.5 shrink-0', d.kind === 'exception' ? '' : '')} data-tone={d.kind === 'exception' ? 'red' : 'amber'}>
                    {d.rule}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{d.title}</span>
                    <span className="block text-muted">{d.body}</span>
                    <span className="block text-[11.5px] text-subtle">To: {d.to.join(', ')}</span>
                  </span>
                  <button onClick={() => sendAlert(d, approver)} className="key-btn !h-8 shrink-0 !text-[12px]" aria-label={`Send: ${d.title}`}>
                    <Check size={13} /> Send
                  </button>
                  <button onClick={() => discard([d.key])} className="grid h-8 w-8 shrink-0 place-items-center text-muted hover:text-ink" aria-label={`Discard: ${d.title}`}>
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-label="Notification routing">
          <h3 className="mb-2 text-[13.5px] font-semibold text-ink">Who hears about what</h3>
          <table className="well w-full overflow-hidden text-[12px]">
            <tbody>
              {ROUTING_RULES.map((r) => (
                <tr key={r.event} className="border-b border-[var(--color-hairline)] align-top last:border-0">
                  <td className="px-3 py-2 font-semibold text-ink">{r.event}</td>
                  <td className="px-3 py-2 text-[var(--color-ink-2)]">{r.to}</td>
                  <td className="px-3 py-2 text-muted">{r.channel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </Plate>
  );
}
