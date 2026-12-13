import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { CircleHelp, Plus, Send, X } from 'lucide-react';

import { NoticeBell, PanelClock, Plate, SeatMenu } from '@/components/panel/kit';
import { GlossaryButton } from '@/components/shell/Glossary';
import { LampDot } from '@/components/panel/RoutePanel';
import { BidRoom, laneOf } from '@/components/pages/BidRoom';
import { TaskBoard } from '@/components/pages/TaskBoard';
import { PROVIDERS } from '@/data/providers';
import { ROLES, type Role } from '@/data/shipment';
import { formatAgo } from '@/lib/format';
import { CURRENCY_SYMBOL, formatMoney } from '@/lib/money';
import { scoreProvider } from '@/autopilot/matching';
import { requestStage, STAGE_LABEL } from '@/lib/requests';
import { PERSONA_BY_ID, SERVICE_CURRENCY, SERVICE_META, useCollab, usePersona, type ServiceKind, type ServiceRequest } from '@/store/collab';

type Tab = 'requests' | 'tasks';

export default function RequestsPage() {
  const persona = usePersona();
  const [tab, setTab] = useState<Tab>('requests');
  if (!persona) return null;
  const isExporter = persona.role === 'exporter';
  return (
    <div className="scroll-quiet absolute inset-0 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1480px] px-7 pt-6 pb-12 max-md:px-4">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="plate-title text-[clamp(30px,3.4vw,46px)] text-ink">Requests &amp; tasks</h1>
            <p className="mt-2 max-w-[680px] text-[13.5px] text-muted">
              {isExporter
                ? 'Ask verified providers for a service, compare their answers side by side, award one, and the work becomes a task on the shipment.'
                : `Requests from exporters that need ${ROLES[persona.role].label.toLowerCase()} work, and the tasks assigned to your seat.`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PanelClock />
            <GlossaryButton />
            <NoticeBell />
            <SeatMenu />
          </div>
        </header>

        <div role="tablist" aria-label="Section" className="well mt-6 inline-flex gap-1 p-1">
          {(['requests', 'tasks'] as Tab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={clsx('relative h-9 rounded-[5px] px-4 text-[13px] font-semibold transition-colors', tab === t ? 'text-ink' : 'text-muted hover:text-ink')}
            >
              {tab === t && <motion.span layoutId="req-tab" className="absolute inset-0 rounded-[5px] bg-[var(--plate-hi)] shadow-[0_1px_2px_rgb(28_35_33/0.18),inset_0_1px_0_#fff]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              <span className="relative">{t === 'requests' ? 'Service requests' : 'Tasks'}</span>
            </button>
          ))}
        </div>

        <div className="mt-5">{tab === 'requests' ? isExporter ? <ExporterRequests /> : <PartnerInbox role={persona.role} /> : <TaskBoard />}</div>
      </div>
    </div>
  );
}

/* --- Exporter: ask, compare, award ---------------------------------------------------------- */

const SERVICES: ServiceKind[] = ['ocean_freight', 'customs_clearance', 'transport', 'warehousing', 'air_freight'];

const DEFAULTS: Record<ServiceKind, { from: string; to: string; cargo: string }> = {
  ocean_freight: { from: 'Nhava Sheva (INNSA)', to: 'Hamburg (DEHAM)', cargo: 'Forged crankshafts, 2 × 20′' },
  air_freight: { from: 'Bengaluru (INBLR)', to: 'Frankfurt (DEFRA)', cargo: 'Sensor modules, 14 cartons' },
  customs_clearance: { from: 'Nhava Sheva (INNSA)', to: 'Nhava Sheva (INNSA)', cargo: 'Auto parts, HS 8708.40' },
  transport: { from: 'Chakan MIDC (Pune)', to: 'Nhava Sheva (INNSA)', cargo: '1 × 40′ HC, 12.85 t' },
  warehousing: { from: 'Duisburg (DEDUI)', to: 'Duisburg (DEDUI)', cargo: '36 pallets, racked, 30 days' },
};

function ExporterRequests() {
  const requests = useCollab((s) => s.requests);
  const tasks = useCollab((s) => s.tasks);
  const visible = requests.filter((r) => r.status !== 'cancelled');
  const [picked, setPicked] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const now = useNow();
  const r = visible.find((x) => x.id === picked) ?? visible[0];
  return (
    <div className="grid grid-cols-[308px_minmax(0,1fr)] items-start gap-5 max-lg:grid-cols-1">
      <div>
        <button onClick={() => setComposing(true)} className="lever-btn w-full">
          <Plus size={16} /> New service request
        </button>
        <ol className="glass mt-3 divide-y divide-[var(--color-hairline)] overflow-hidden rounded-[8px]">
          {visible.map((x) => {
            const quotes = x.responses.filter((y) => y.kind === 'quote').length;
            const on = !composing && x.id === r?.id;
            return (
              <li key={x.id}>
                <button
                  onClick={() => {
                    setPicked(x.id);
                    setComposing(false);
                  }}
                  aria-current={on}
                  className={clsx('block w-full px-4 py-3 text-left transition-colors', on ? 'bg-white' : 'hover:bg-white/60')}
                >
                  <span className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
                    <LampDot state={x.status === 'awarded' ? 'green' : quotes ? 'lever' : 'white'} blink={x.status === 'open' && quotes > 0} />
                    <span className="min-w-0 flex-1 truncate">{SERVICE_META[x.service].label}</span>
                    <span className="num text-[11.5px] font-normal text-subtle">{formatAgo((now - x.createdAt) / 3_600_000)}</span>
                  </span>
                  <span className="mt-1 block truncate text-[12.5px] text-muted">{laneOf(x)}</span>
                  <span className="mt-0.5 block text-[12px] text-subtle">
                    <span className="font-semibold text-[var(--color-ink-2)]">{STAGE_LABEL[requestStage(x, tasks, now)]}</span> ·{' '}
                    {x.status === 'awarded' ? `${x.awardedTo}` : quotes ? `${quotes} quote${quotes === 1 ? '' : 's'} to compare` : 'Waiting for answers'}
                  </span>
                </button>
              </li>
            );
          })}
          {visible.length === 0 && <li className="px-4 py-8 text-center text-[13px] text-muted">No requests yet.</li>}
        </ol>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={composing ? 'new' : (r?.id ?? 'none')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="min-w-0">
          {composing ? (
            <NewRequest
              onDone={() => {
                setComposing(false);
                setPicked(null);
              }}
            />
          ) : (
            r && <BidRoom r={r} now={now} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Wall-clock milliseconds, refreshed every 30 s. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function NewRequest({ onDone }: { onDone: () => void }) {
  const createRequest = useCollab((s) => s.createRequest);
  const [service, setService] = useState<ServiceKind>('customs_clearance');
  const [form, setForm] = useState({ ...DEFAULTS.customs_clearance, shipmentRef: 'SHP-2611-0482', weightT: 12.85, readyDate: '2026-12-16', notes: '' });
  const meta = SERVICE_META[service];
  const candidates = useMemo(
    () =>
      PROVIDERS.filter((p) => meta.provider.includes(p.category))
        .map((p) => ({ p, score: scoreProvider(p) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 6),
    [meta],
  );
  const [invited, setInvited] = useState<string[]>([]);
  const pick = (s: ServiceKind) => {
    setService(s);
    setForm((f) => ({ ...f, ...DEFAULTS[s] }));
    setInvited([]);
  };
  const toggle = (id: string) => setInvited((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  return (
    <Plate title="New service request" action={<button onClick={onDone} className="text-muted hover:text-ink" aria-label="Close"><X size={16} /></button>}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createRequest({ service, ...form, invited, seats: meta.role ? [meta.role] : [] });
          onDone();
        }}
        className="flex flex-col gap-3"
      >
        <fieldset>
          <legend className="mb-1.5 text-[12px] text-muted">Service</legend>
          <div className="flex flex-wrap gap-1.5">
            {SERVICES.map((s) => (
              <button type="button" key={s} onClick={() => pick(s)} aria-pressed={service === s} className={clsx('h-8 rounded-[5px] px-2.5 text-[12px] font-semibold transition-colors', service === s ? 'bg-[var(--lever)] text-white shadow-[0_2px_0_#18296c]' : 'bg-[var(--enamel-deep)] text-[var(--color-ink-2)] hover:bg-[var(--enamel-well)]')}>
                {SERVICE_META[s].label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="From" value={form.from} onChange={(v) => setForm({ ...form, from: v })} />
          <Field label="To" value={form.to} onChange={(v) => setForm({ ...form, to: v })} />
        </div>
        <Field label="Cargo" value={form.cargo} onChange={(v) => setForm({ ...form, cargo: v })} />
        <div className="grid grid-cols-3 gap-2.5">
          <Field label="Shipment" value={form.shipmentRef} onChange={(v) => setForm({ ...form, shipmentRef: v })} mono />
          <Field label="Weight, t" value={String(form.weightT)} onChange={(v) => setForm({ ...form, weightT: Number(v) || 0 })} mono />
          <Field label="Ready" type="date" value={form.readyDate} onChange={(v) => setForm({ ...form, readyDate: v })} mono />
        </div>
        <label className="block">
          <span className="mb-1 block text-[12px] text-muted">Notes for providers</span>
          <textarea className="field" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Cutoff, Incoterm, special handling" />
        </label>
        <fieldset>
          <legend className="mb-1.5 text-[12px] text-muted">
            Invite providers · {meta.role ? `${PERSONA_BY_ID[meta.role].org} answers from its own seat` : 'the demo network answers'}
          </legend>
          <ul className="well divide-y divide-[var(--color-hairline)] overflow-hidden">
            {candidates.map(({ p, score }) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-white/40">
                  <input type="checkbox" checked={invited.includes(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 accent-[var(--lever)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold text-ink">{p.name}</span>
                    <span className="block truncate text-[11.5px] text-muted">{p.city} · {p.onTimePct}% on time · replies ~{p.responseHrs}h</span>
                  </span>
                  <span className="num text-[12px] font-semibold text-[var(--color-ink-2)]" title="Match score: on-time 45%, rating 20%, response 20%, fit 15%">{Math.round(score)}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11.5px] text-subtle">Providers are fictional demo companies; their replies are simulated and labelled.</p>
        </fieldset>
        <button className="lever-btn mt-1 w-full">
          <Send size={15} /> Send to {invited.length + (meta.role ? 1 : 0)} provider{invited.length + (meta.role ? 1 : 0) === 1 ? '' : 's'}
        </button>
      </form>
    </Plate>
  );
}

function Field({ label, value, onChange, mono, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; mono?: boolean; type?: string }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[12px] text-muted">{label}</span>
      <input type={type} className={clsx('field', mono && 'num')} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/* --- Partner: inbox and answer -------------------------------------------------------------- */

function PartnerInbox({ role }: { role: Role }) {
  const requests = useCollab((s) => s.requests);
  const list = requests.filter((r) => SERVICE_META[r.service].role === role && r.status !== 'cancelled');
  if (list.length === 0)
    return (
      <Plate>
        <div className="flex flex-col items-center py-10 text-center">
          <LampDot state="off" />
          <div className="mt-3 text-[15px] font-semibold text-ink">No requests for your service yet</div>
          <p className="mt-1 max-w-[420px] text-[13px] text-muted">When an exporter asks for {ROLES[role].label.toLowerCase()} work on a lane you cover, it lands here and your lamp lights.</p>
        </div>
      </Plate>
    );
  return (
    <div className="grid grid-cols-2 gap-5 max-xl:grid-cols-1">
      {list.map((r) => (
        <PartnerRequest key={r.id} r={r} />
      ))}
    </div>
  );
}

function PartnerRequest({ r }: { r: ServiceRequest }) {
  const persona = usePersona()!;
  const respond = useCollab((s) => s.respond);
  const mine = r.responses.find((x) => x.seat === persona.id);
  const [amount, setAmount] = useState(r.service === 'customs_clearance' ? '14200' : r.service === 'transport' ? '18500' : '2140');
  const [days, setDays] = useState(r.service === 'ocean_freight' ? '24' : r.service === 'customs_clearance' ? '1' : '1');
  const [note, setNote] = useState('');
  const send = (kind: 'quote' | 'decline' | 'query') =>
    respond(r.id, {
      from: persona.org,
      fromName: persona.org,
      seat: persona.id,
      kind,
      amount: kind === 'quote' ? Number(amount) : undefined,
      currency: SERVICE_CURRENCY[r.service],
      transitDays: kind === 'quote' ? Number(days) : undefined,
      note: note.trim() || (kind === 'quote' ? 'Valid 72 hours. Includes documentation.' : kind === 'decline' ? 'No capacity for this date.' : 'Please confirm the HS code and Incoterm.'),
      simulated: false,
    });
  const won = r.awardedTo === persona.org;
  return (
    <Plate
      title={
        <span className="flex items-center gap-2">
          <LampDot state={won ? 'green' : mine ? 'white' : 'lever'} blink={!mine && r.status === 'open'} /> {SERVICE_META[r.service].label} · <span className="num normal-case">{r.ref}</span>
        </span>
      }
      meta={`From Deccan Precision Components · ${r.shipmentRef}`}
      action={won ? <span className="stamp" data-tone="green">You won it</span> : r.status === 'awarded' ? <span className="stamp" data-tone="ink">Closed</span> : null}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
        {[
          ['Lane', r.from === r.to ? r.from : `${r.from} → ${r.to}`],
          ['Cargo', r.cargo],
          ['Weight', `${r.weightT} t`],
          ['Ready', r.readyDate],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd className="mt-0.5 text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {r.notes && <p className="well mt-3 px-3 py-2 text-[12.5px] text-[var(--color-ink-2)]">{r.notes}</p>}
      <div className="mt-3 text-[11.5px] text-subtle">Not shared with you: invoice value, buyer and end user.</div>
      {mine ? (
        <div className="mt-4 flex items-center justify-between rounded-[6px] border border-dashed border-[var(--color-hairline)] px-3 py-2.5 text-[13px]">
          <span className="text-muted">
            You {mine.kind === 'quote' ? 'quoted' : mine.kind === 'decline' ? 'declined' : 'asked'}{' '}
            {mine.kind === 'quote' && <span className="num font-semibold text-ink">{formatMoney(mine.amount ?? 0, mine.currency ?? SERVICE_CURRENCY[r.service])}</span>}
          </span>
          {r.status === 'open' && <span className="text-[12px] text-subtle">Waiting for the exporter</span>}
        </div>
      ) : r.status === 'open' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send('quote');
          }}
          className="mt-4 border-t border-[var(--color-hairline)] pt-4"
        >
          <div className="grid grid-cols-[1fr_110px] gap-2.5">
            <label className="block">
              <span className="mb-1 block text-[12px] text-muted">Your price in {CURRENCY_SYMBOL[SERVICE_CURRENCY[r.service]]}, {SERVICE_META[r.service].unit}</span>
              <input className="field num" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-muted">Days</span>
              <input className="field num" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            </label>
          </div>
          <input className="field mt-2.5" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the exporter (optional)" aria-label="Note" />
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="lever-btn !h-10">
              <Send size={14} /> Send quote
            </button>
            <button type="button" onClick={() => send('query')} className="key-btn !h-10">
              <CircleHelp size={14} /> Ask a question
            </button>
            <button type="button" onClick={() => send('decline')} className="key-btn !h-10">
              Decline
            </button>
          </div>
        </form>
      ) : null}
    </Plate>
  );
}
