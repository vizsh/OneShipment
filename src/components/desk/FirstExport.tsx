import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Check, CircleAlert, CircleDashed, Lock } from 'lucide-react';

import { Plate } from '@/components/panel/kit';
import { aggregate, funnel, MIN_CELL, STAGES, STAGE_LABEL, syntheticCohort, type Dim } from '@/lib/outcomes';
import { DEMO_PROFILE, readiness, readinessScore, type ExporterProfile } from '@/lib/readiness';
import { useCollab } from '@/store/collab';
import { emit } from '@/store/record';

const KEY = 'one-shipment.readiness.v1';
const load = (): ExporterProfile => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEMO_PROFILE, ...(JSON.parse(raw) as Partial<ExporterProfile>) } : DEMO_PROFILE;
  } catch {
    return DEMO_PROFILE;
  }
};

const ICON = { ok: Check, todo: CircleDashed, invalid: CircleAlert } as const;
const TONE = { ok: 'text-[var(--color-emerald)]', todo: 'text-subtle', invalid: 'text-[var(--color-crimson)]' } as const;

/**
 * First-export readiness: the six registrations, each checked as you type. Anything
 * missing becomes a task on your own desk.
 */
export function ReadinessDesk() {
  const [p, setP] = useState<ExporterProfile>(load);
  const [editing, setEditing] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const items = useMemo(() => readiness(p, today), [p, today]);
  const score = readinessScore(items);
  const createTask = useCollab((s) => s.createTask);
  const tasks = useCollab((s) => s.tasks);
  const update = (patch: Partial<ExporterProfile>) => {
    const next = { ...p, ...patch };
    setP(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };
  const todo = items.filter((i) => i.state !== 'ok');
  const tasked = (label: string) => tasks.some((t) => t.title === `Readiness: ${label}` && t.status !== 'done');

  return (
    <Plate
      title="First-export readiness"
      meta="The registrations an MSME needs before its first shipment, each checked against its published format. Well-formed is not verified: in production each goes to its issuer (GSTN, DGFT, Udyam)."
      action={
        <button onClick={() => setEditing((v) => !v)} className="key-btn !h-8 !text-[12px]">
          {editing ? 'Done' : 'Edit details'}
        </button>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
        <span className={clsx('font-semibold', score.ready ? 'text-[var(--color-emerald)]' : 'text-[var(--color-crimson)]')}>
          {score.ready ? 'Ready to ship' : `${score.blockers.length} blocker${score.blockers.length === 1 ? '' : 's'} before the first shipment`}
        </span>
        <span className="text-muted">
          {score.ok} of {score.total} in order
        </span>
        {todo.length > 0 && (
          <button
            className="font-semibold text-[var(--lever)] hover:underline"
            onClick={() => {
              for (const i of todo)
                if (!tasked(i.label)) createTask({ shipmentRef: 'Readiness', title: `Readiness: ${i.label}`, detail: `${i.detail} How: ${i.howTo}`, assignee: 'exporter', createdBy: 'exporter', dueAt: Date.now() + (i.blocking ? 48 : 14 * 24) * 3_600_000 });
              emit({ shipmentId: 'readiness', type: 'readiness.checked', occurredAt: Date.now(), actor: { org: p.firm, seat: 'exporter' }, source: { system: 'readiness', ref: `${today}:${todo.map((i) => i.id).join(',')}` }, payload: { ok: score.ok, total: score.total, ready: score.ready }, summary: `Readiness checked: ${score.ok}/${score.total} in order. Tasks opened for ${todo.map((i) => i.label).join(', ')}.` });
            }}
          >
            Turn {todo.length} into task{todo.length === 1 ? '' : 's'}
          </button>
        )}
      </div>

      {editing && (
        <div className="well mb-3 grid grid-cols-3 gap-2.5 p-3 max-lg:grid-cols-2 max-md:grid-cols-1">
          {(
            [
              ['IEC', p.iec, (v: string) => update({ iec: v })],
              ['GSTIN', p.gstin, (v: string) => update({ gstin: v })],
              ['AD code', p.adCode, (v: string) => update({ adCode: v })],
              ['LUT ARN', p.lut.arn, (v: string) => update({ lut: { ...p.lut, arn: v } })],
              ['LUT year', p.lut.fy, (v: string) => update({ lut: { ...p.lut, fy: v } })],
              ['RCMC valid to', p.rcmc.validTo, (v: string) => update({ rcmc: { ...p.rcmc, validTo: v } })],
              ['Udyam', p.udyam, (v: string) => update({ udyam: v })],
            ] as [string, string, (v: string) => void][]
          ).map(([label, value, on]) => (
            <label key={label} className="block">
              <span className="mb-1 block text-[11.5px] text-muted">{label}</span>
              <input className="field num !h-9 !text-[12.5px]" value={value} onChange={(e) => on(e.target.value)} />
            </label>
          ))}
        </div>
      )}

      <ul className="well divide-y divide-[var(--color-hairline)] overflow-hidden">
        {items.map((i) => {
          const Icon = ICON[i.state];
          return (
            <li key={i.id} className="grid grid-cols-[22px_minmax(0,1fr)_minmax(0,1.1fr)] gap-3 px-3.5 py-2.5 text-[12.5px] max-md:grid-cols-[22px_minmax(0,1fr)]" data-state={i.state}>
              <Icon size={16} className={clsx('mt-0.5', TONE[i.state])} />
              <span className="min-w-0">
                <span className="block font-semibold text-ink">
                  {i.label} {i.blocking && <span className="ml-1 text-[11px] font-normal text-subtle">required</span>}
                </span>
                <span className={clsx('num block text-[11.5px]', TONE[i.state])}>{i.detail}</span>
              </span>
              <span className="text-[11.5px] text-muted max-md:col-start-2">
                <span className="text-[var(--color-ink-2)]">{i.unlocks}</span> {i.state !== 'ok' && <span className="block">{i.authority}: {i.howTo}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </Plate>
  );
}

const DIMS: [Dim, string][] = [
  ['district', 'District'],
  ['sector', 'Sector'],
  ['cohort', 'Cohort'],
];

/**
 * What a state programme sees: meetings → orders → shipments → realised value, from
 * consented events, with small cells suppressed and values in bands.
 */
export function ProgrammeOutcomes() {
  const rows = useMemo(() => syntheticCohort(), []);
  const [dim, setDim] = useState<Dim>('district');
  const { cells, excludedNoConsent } = useMemo(() => aggregate(rows, dim), [rows, dim]);
  const f = funnel(rows);
  const top = Math.max(1, f.meeting);
  return (
    <Plate
      title="Programme outcomes"
      meta={`For a state MSME agency: did buyer meetings become exports? Built from shipment events, anonymised, only with each MSME's consent. Cells with fewer than ${MIN_CELL} MSMEs are hidden; values are shown in bands. Synthetic cohort of ${rows.length} fictional MSMEs.`}
      action={
        <div className="well flex gap-0.5 p-0.5" role="radiogroup" aria-label="Group by">
          {DIMS.map(([k, l]) => (
            <button key={k} role="radio" aria-checked={dim === k} onClick={() => setDim(k)} className={clsx('h-8 rounded-[5px] px-3 text-[12px] font-semibold', dim === k ? 'bg-white text-ink shadow-[0_1px_2px_rgb(28_35_33/0.2)]' : 'text-muted hover:text-ink')}>
              {l}
            </button>
          ))}
        </div>
      }
    >
      <div className="mb-4 grid grid-cols-4 gap-3 max-md:grid-cols-2">
        {STAGES.map((s) => (
          <div key={s} className="well px-3.5 py-3">
            <div className="text-[11.5px] text-muted">{STAGE_LABEL[s]}</div>
            <div className="num mt-0.5 text-[22px] font-semibold text-ink">{f[s]}</div>
            <div className="mt-1.5 h-[4px] overflow-hidden rounded-full bg-[rgb(28_35_33/0.1)]">
              <div className="h-full rounded-full bg-[var(--lever)]" style={{ width: `${(100 * f[s]) / top}%` }} />
            </div>
            <div className="num mt-1 text-[11px] text-subtle">{Math.round((100 * f[s]) / top)}% of those who met a buyer</div>
          </div>
        ))}
      </div>
      <div className="well overflow-x-auto">
        <table className="w-full min-w-[640px] text-[12.5px]">
          <thead>
            <tr className="text-left text-[11.5px] text-muted">
              <th className="px-3.5 py-2 font-semibold">{DIMS.find(([k]) => k === dim)![1]}</th>
              {STAGES.map((s) => (
                <th key={s} className="px-3 py-2 text-right font-semibold">
                  {STAGE_LABEL[s]}
                </th>
              ))}
              <th className="px-3.5 py-2 text-right font-semibold">Realised value</th>
            </tr>
          </thead>
          <tbody>
            {cells.map((c) => (
              <tr key={c.key} className="border-t border-[var(--color-hairline)]" data-suppressed={c.suppressed || undefined}>
                <td className="px-3.5 py-2 font-semibold text-ink">{c.key}</td>
                {c.suppressed ? (
                  <td colSpan={5} className="px-3 py-2 text-right text-subtle">
                    <Lock size={11} className="mr-1 inline" />
                    Fewer than {MIN_CELL} MSMEs: hidden to protect them
                  </td>
                ) : (
                  <>
                    {STAGES.map((s) => (
                      <td key={s} className="num px-3 py-2 text-right">
                        {c.counts![s]}
                      </td>
                    ))}
                    <td className="px-3.5 py-2 text-right text-[var(--color-ink-2)]">{c.valueBand}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11.5px] text-subtle">{excludedNoConsent} MSMEs have not consented and are not counted anywhere.</p>
    </Plate>
  );
}
