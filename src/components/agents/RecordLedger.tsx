import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Download, Fingerprint, ShieldAlert, ShieldCheck } from 'lucide-react';

import { Plate } from '@/components/panel/kit';
import { AGENT_BY_ID } from '@/autopilot/agents';
import { FLAGSHIP } from '@/data/shipment';
import { exportLog, verifyChain, type ChainCheck, type RecordEvent } from '@/lib/record';
import { useRecord } from '@/store/record';

const TYPE_TONE: Record<string, string> = {
  escrow: 'text-[var(--color-emerald)]',
  docs: 'text-[var(--color-crimson)]',
  lane: 'text-[var(--color-crimson)]',
  notice: 'text-[var(--color-amber)]',
  request: 'text-[var(--lever)]',
};

const stamp = (ms: number) => new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });

/**
 * The shared record as an auditor sees it: every fact in order, who wrote it, from
 * which system, with what proof, chained by hash. Any party can verify the chain and
 * export it as evidence.
 */
export function RecordLedger() {
  const events = useRecord((s) => s.events);
  const refused = useRecord((s) => s.refused);
  const [scope, setScope] = useState<'flagship' | 'all'>('flagship');
  const [check, setCheck] = useState<ChainCheck | null>(null);
  const [tamper, setTamper] = useState<ChainCheck | null>(null);
  const [limit, setLimit] = useState(14);

  const shown = useMemo(() => (scope === 'all' ? events : events.filter((e) => e.shipmentId === FLAGSHIP)).slice().reverse(), [events, scope]);

  const verify = () => {
    setCheck(verifyChain(events));
    setTamper(null);
  };
  // Proves the check works: edit one old event in a copy and verify the copy.
  const tamperTest = () => {
    const i = Math.max(0, Math.floor(events.length / 3));
    const copy: RecordEvent[] = events.map((e, k) => (k === i ? { ...e, summary: `${e.summary} (edited)` } : e));
    setTamper(verifyChain(copy));
  };
  const download = () => {
    const blob = new Blob([exportLog(events, scope === 'all' ? undefined : FLAGSHIP)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${scope === 'all' ? 'one-shipment' : FLAGSHIP}-record.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <Plate
      title="The shared record"
      meta="Every fact in the order it happened: who wrote it, from which system, with what proof. Append-only and chained by SHA-256, so nobody can quietly edit history."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <div className="well flex gap-0.5 p-0.5" role="radiogroup" aria-label="Which events">
            {(['flagship', 'all'] as const).map((k) => (
              <button key={k} role="radio" aria-checked={scope === k} onClick={() => setScope(k)} className={clsx('h-8 rounded-[5px] px-3 text-[12px] font-semibold', scope === k ? 'bg-white text-ink shadow-[0_1px_2px_rgb(28_35_33/0.2)]' : 'text-muted hover:text-ink')}>
                {k === 'flagship' ? FLAGSHIP : 'All shipments'}
              </button>
            ))}
          </div>
          <button onClick={verify} className="key-btn !h-8 !text-[12px]" data-testid="verify-chain">
            <ShieldCheck size={13} /> Verify chain
          </button>
          <button onClick={download} className="key-btn !h-8 !text-[12px]">
            <Download size={13} /> Export as evidence
          </button>
        </div>
      }
    >
      {check && (
        <div role="status" className={clsx('mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[6px] px-4 py-2.5 text-[12.5px]', check.ok ? 'bg-[rgb(16_150_100/0.08)] text-ink' : 'bg-[rgb(200_40_40/0.08)] text-ink')}>
          {check.ok ? (
            <span className="flex items-center gap-1.5 font-semibold text-[var(--color-emerald)]">
              <ShieldCheck size={15} /> Chain intact: {check.count} events, every hash recomputed and every link checked.
            </span>
          ) : (
            <span className="flex items-center gap-1.5 font-semibold text-[var(--color-crimson)]">
              <ShieldAlert size={15} /> Broken at event {check.brokenAt}. {check.reason}
            </span>
          )}
          {check.ok && <span className="num text-muted">head {check.head.slice(0, 16)}…</span>}
          {check.ok && (
            <button onClick={tamperTest} className="font-semibold text-[var(--lever)] hover:underline">
              Try editing one event
            </button>
          )}
          {tamper && !tamper.ok && (
            <span className="w-full text-[var(--color-crimson)]">
              Edited copy: broken at event {tamper.brokenAt}. {tamper.reason} The real record is untouched.
            </span>
          )}
        </div>
      )}
      <ol className="well divide-y divide-[var(--color-hairline)] overflow-hidden" aria-label="Events, newest first">
        {shown.slice(0, limit).map((e) => (
          <li key={e.id} className="grid grid-cols-[44px_112px_minmax(0,1fr)_auto] items-start gap-3 px-3.5 py-2.5 text-[12.5px] max-md:grid-cols-[36px_minmax(0,1fr)]" data-type={e.type}>
            <span className="num pt-0.5 text-[11.5px] text-subtle">#{e.seq}</span>
            <span className="num pt-0.5 text-[11.5px] text-muted max-md:hidden">{stamp(e.occurredAt)}</span>
            <span className="min-w-0">
              <span className={clsx('num mr-2 text-[11px] font-semibold', TYPE_TONE[e.type.split('.')[0]] ?? 'text-[var(--color-ink-2)]')}>{e.type}</span>
              <span className="text-ink">{e.summary}</span>
              <span className="mt-0.5 block text-[11.5px] text-subtle">
                {e.actor.agent ? `${AGENT_BY_ID[e.actor.agent].name} agent for ${e.actor.org}` : e.actor.org} · source {e.source.system}
                {e.recordedAt - e.occurredAt > 5 * 60_000 ? ` · recorded ${Math.round((e.recordedAt - e.occurredAt) / 60_000)} min after it happened` : ''}
                {e.evidence.map((v) => (
                  <span key={v.sha256} className="ml-2 inline-flex items-center gap-1" title={`${v.kind} sha256 ${v.sha256}`}>
                    <Fingerprint size={11} /> {v.label ?? v.kind} <span className="num">{v.sha256.slice(0, 8)}</span>
                  </span>
                ))}
              </span>
            </span>
            <span className="num pt-0.5 text-[10.5px] text-subtle max-md:hidden" title={`hash ${e.hash}\nprev ${e.prevHash}`}>
              {e.hash.slice(0, 10)}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-subtle">
        <span>
          {shown.length} events{refused.length ? ` · ${refused.length} duplicate${refused.length === 1 ? '' : 's'} refused by the idempotency key (source + reference + type)` : ''}. In the prototype the record lives in this tab; in production it is a server-side event store.
        </span>
        {shown.length > limit && (
          <button onClick={() => setLimit((l) => l + 20)} className="font-semibold text-muted hover:text-ink">
            Show older
          </button>
        )}
      </div>
    </Plate>
  );
}
