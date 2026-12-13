import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BadgeCheck } from 'lucide-react';

import { Card, DashPage, Pill, Segmented, ShipmentPicker } from '@/components/dash/kit';
import { BidBoard, BidFrontier, BidRadar, hueOf, PRIORITY_HEX } from '@/components/partners/BidAnalysis';
import { ProviderDirectory } from '@/components/autopilot/ProviderDirectory';
import { useAutopilotTarget } from '@/autopilot/registry';
import { useAutopilot, type DirTab } from '@/autopilot/store';
import { T } from '@/autopilot/targets';
import { COSTS } from '@/data/finance';
import { FLEET } from '@/data/fleet';
import { INCUMBENT, PARTNERS, PRIORITY_PRESETS, QUOTES, quoteBadges, scoreQuotes, type PartnerId, type Priority, type Weights } from '@/data/partners';
import { showUsd } from '@/lib/money';
import type { Tone } from '@/lib/palette';
import { escrowStatus, milestoneStatuses } from '@/lib/schedule';
import { useScheduleFor, useShipment } from '@/store/shipment';

/** Reassignment is closed once the forwarder's payout has been released: the freight already moved. */
function useAssignLock(): string | null {
  const id = useShipment((s) => s.selected);
  const schedule = useScheduleFor(id);
  const nowH = useShipment((s) => s.nowH);
  const line = FLEET[id].escrow.find((e) => e.id === 'forwarder')!;
  const st = escrowStatus(milestoneStatuses(schedule, nowH, nowH)[line.trigger]);
  return st === 'released' ? 'Freight already executed. Reassignment applies to the next booking.' : null;
}

const TABS: { value: DirTab; label: string }[] = [
  { value: 'marketplace', label: 'Forwarder marketplace' },
  { value: 'transporter', label: 'Transporters' },
  { value: 'customs_broker', label: 'Customs brokers' },
  { value: 'forwarder', label: 'Freight forwarders' },
  { value: 'shipping_line', label: 'Shipping lines' },
  { value: 'barge', label: 'Barge' },
  { value: 'warehouse', label: 'Warehouses' },
];

const OCEAN_TABS: DirTab[] = ['forwarder', 'shipping_line'];
const oceanPair = (a: DirTab, b: DirTab) => OCEAN_TABS.includes(a) && OCEAN_TABS.includes(b);

export default function PartnersPage() {
  const tab = useAutopilot((s) => s.ws.dirTab);
  // A new tab starts with clean filters. Selections carry over only between forwarders
  // and shipping lines, which share one ocean RFQ; any other switch clears them.
  const setTab = (dirTab: DirTab) =>
    useAutopilot.getState().setWs((w) =>
      w.dirTab === dirTab
        ? {}
        : {
            dirTab,
            from: '',
            to: '',
            needs: [],
            quantity: '',
            picks: oceanPair(w.dirTab, dirTab) ? w.picks : [],
            reviewOpen: false,
          },
    );
  const tabRef = useAutopilotTarget<HTMLDivElement>(T.partners.tab, {
    select: (v) => TABS.some((t) => t.value === v) && setTab(v as DirTab),
  });
  return (
    <DashPage
      view="partners"
      subtitle={
        tab === 'marketplace'
          ? 'Live bids from vetted forwarders for the active shipment, scored on reliability, customs speed, demurrage and carbon. Assigning one rewires escrow, documents and comms.'
          : 'The demo partner network: transporters and owner-drivers, customs brokers, forwarders, lines and warehouses. Filter, select, and send one request for quotes after you approve it.'
      }
      actions={tab === 'marketplace' ? <ShipmentPicker /> : undefined}
    >
      <div ref={tabRef} className="mb-4 max-w-full">
        <Segmented id="partners-tab" label="Partner type" value={tab} onChange={setTab} options={TABS} />
      </div>
      {tab === 'marketplace' ? <Marketplace /> : <ProviderDirectory category={tab} />}
    </DashPage>
  );
}

function Marketplace() {
  const id = useShipment((s) => s.selected);
  const assigned = useShipment((s) => s.assignments[s.selected]);
  const assign = useShipment((s) => s.assignPartner);
  const quotes = QUOTES[id];
  const badges = quoteBadges(quotes);
  const def = FLEET[id];
  const lock = useAssignLock();
  const [weights, setWeights] = useState<Weights>(PRIORITY_PRESETS[0].weights);
  const [focus, setFocus] = useState<PartnerId | null>(null);
  const scored = scoreQuotes(quotes, weights);
  const hue = hueOf(quotes);
  const contract = COSTS[id].freight;
  const leader = scored[0].quote.partner;
  const cheapest = [...quotes].sort((a, b) => a.priceUsd - b.priceUsd)[0];
  const fastest = [...quotes].sort((a, b) => a.transitDays - b.transitDays)[0];

  return (
    <>
      <CurrentPartner />

      <div className="mt-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-semibold tracking-tight text-ink">
            {quotes.length} bids for {def.origin} → {def.destination}
          </h2>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {def.unit.equipment} · all-in, US dollars · {def.incoterm}. {PARTNERS[leader].short} leads on your priorities; {PARTNERS[cheapest.partner].short} is cheapest at{' '}
            <span className="num text-ink">{showUsd(cheapest.priceUsd, 'USD')}</span>, {PARTNERS[fastest.partner].short} fastest at <span className="num text-ink">{fastest.transitDays} d</span>.
          </p>
        </div>
      </div>

      <Priorities weights={weights} onChange={setWeights} />

      <div className="mt-4 grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-4 max-[1180px]:grid-cols-1">
        <Card title="How the bids compare" eyebrow="Outer is better on every spoke. Hover a bid to bring it forward.">
          <BidRadar quotes={quotes} hue={hue} focus={focus} onFocus={setFocus} leader={leader} />
          <ul className="mt-2 flex flex-wrap justify-center gap-1.5" aria-label="Bids">
            {scored.map((s) => (
              <li key={s.quote.partner}>
                <button
                  onPointerEnter={() => setFocus(s.quote.partner)}
                  onPointerLeave={() => setFocus(null)}
                  onFocus={() => setFocus(s.quote.partner)}
                  onBlur={() => setFocus(null)}
                  className={`flex h-7 items-center gap-1.5 rounded-[5px] px-2 text-[12px] transition-colors ${(focus ?? leader) === s.quote.partner ? 'bg-white text-ink shadow-[0_1px_2px_rgb(28_35_33/0.2)]' : 'text-muted hover:text-ink'}`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: hue[s.quote.partner] }} />
                  {PARTNERS[s.quote.partner].short}
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Price against transit" eyebrow="Bids on the green line are worth considering; each one off it is beaten on both price and time.">
          <BidFrontier scored={scored} hue={hue} focus={focus} onFocus={setFocus} contract={contract} />
        </Card>
      </div>

      <Card className="mt-4" pad={false} title="Ranked for your priorities" eyebrow="Open a forwarder to see its score breakdown, what the price includes and its terms.">
        <div className="pb-2">
          <BidBoard scored={scored} weights={weights} hue={hue} badges={badges} focus={focus} onFocus={setFocus} assigned={assigned} contract={contract} lock={lock} onAssign={assign} />
        </div>
      </Card>

      <p className="mt-3 text-[11px] text-subtle">All partners here are fictional companies. Quotes, scores, contacts and volumes are invented demo data.</p>
    </>
  );
}

function CurrentPartner() {
  const id = useShipment((s) => s.selected);
  const assigned = useShipment((s) => s.assignments[s.selected]);
  const def = FLEET[id];
  const p = assigned ? PARTNERS[assigned] : null;
  const quote = p ? QUOTES[id].find((q) => q.partner === p.id) : null;
  return (
    <Card className="relative overflow-hidden">
      <AnimatePresence>
        {p && (
          <motion.div
            key={p.id}
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-emerald/[0.10] via-emerald/[0.03] to-transparent"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 0.55] }}
            transition={{ duration: 1.2 }}
          />
        )}
      </AnimatePresence>
      <div className="relative flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <Monogram text={p?.monogram ?? 'AG'} accent={p?.accent ?? '#4F46E5'} size={44} />
          <div className="min-w-0 leading-tight">
            <div className="eyebrow">Assigned freight forwarder · {id}</div>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={p?.id ?? 'incumbent'}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="mt-0.5 text-[17px] font-semibold tracking-tight text-ink"
              >
                {p?.name ?? INCUMBENT.org}
              </motion.div>
            </AnimatePresence>
            <div className="text-[11.5px] text-muted">{p ? `${p.contact.person} · ${p.contact.title}` : `${def.parties.forwarder.person} · ${def.parties.forwarder.title}`}</div>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {p ? (
            <Pill tone="emerald">
              <span className="flex items-center gap-1">
                <BadgeCheck size={12} /> Assigned via marketplace · {showUsd(quote!.priceUsd, 'USD')}
              </span>
            </Pill>
          ) : (
            <Pill tone="slate">Incumbent · contracted rate {showUsd(COSTS[id].freight, 'USD')}</Pill>
          )}
          <Pill tone="cobalt">Escrow payee: {p?.short ?? INCUMBENT.short}</Pill>
        </div>
      </div>
    </Card>
  );
}

function Monogram({ text, accent, size = 36 }: { text: string; accent: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-xl font-bold tracking-tight text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.34,
        background: `linear-gradient(135deg, ${accent}, color-mix(in oklab, ${accent} 70%, #0F172A))`,
        boxShadow: `0 8px 18px -8px ${accent}`,
      }}
    >
      {text}
    </span>
  );
}

const PRIORITY_META: Record<Priority, { label: string; hint: string; tone: Tone }> = {
  cost: { label: 'Cost', hint: 'All-in price', tone: 'cobalt' },
  speed: {
    label: 'Transit speed',
    hint: 'Transit days + customs hours',
    tone: 'violet',
  },
  carbon: { label: 'Carbon', hint: 'g CO₂e / t-km', tone: 'emerald' },
  reliability: {
    label: 'Reliability',
    hint: 'OTP + demurrage rate',
    tone: 'amber',
  },
};

/** Weight the four criteria; the bids below re-score and re-rank as you drag. */
function Priorities({ weights, onChange }: { weights: Weights; onChange: (w: Weights) => void }) {
  const preset = PRIORITY_PRESETS.find((p) => (Object.keys(p.weights) as Priority[]).every((k) => p.weights[k] === weights[k]));
  return (
    <Card className="mt-3" pad={false}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <div>
          <h3 className="text-[13px] font-semibold text-ink">Re-rank the bids for what matters on this shipment</h3>
          <p className="mt-0.5 text-[11.5px] text-muted">Your priorities set the weights; every bid re-scores live.</p>
        </div>
        <div role="radiogroup" aria-label="Priority preset" className="flex flex-wrap gap-1.5">
          {PRIORITY_PRESETS.map((p) => {
            const active = preset?.id === p.id;
            return (
              <button
                key={p.id}
                role="radio"
                aria-checked={active}
                onClick={() => onChange(p.weights)}
                className={`h-8 rounded-[5px] px-3 text-[12px] font-semibold transition-colors ${active ? 'bg-[var(--graphite)] text-white' : 'text-muted shadow-[inset_0_0_0_1px_var(--hud-ring)] hover:text-ink'}`}
              >
                {p.label}
              </button>
            );
          })}
          {!preset && <span className="grid h-8 place-items-center rounded-full bg-violet/10 px-3 text-[11.5px] font-semibold text-violet">Custom</span>}
        </div>
      </div>
      <WeightMix weights={weights} />
      <div className="grid grid-cols-4 gap-5 px-5 pt-3 pb-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
        {(Object.keys(PRIORITY_META) as Priority[]).map((k) => (
          <label key={k} className="block">
            <span className="flex items-baseline justify-between text-[11.5px]">
              <span className="font-semibold text-ink">{PRIORITY_META[k].label}</span>
              <span className="num font-semibold" style={{ color: PRIORITY_HEX[k] }}>
                {weights[k]}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={weights[k]}
              onChange={(e) => onChange({ ...weights, [k]: Number(e.target.value) })}
              aria-label={`${PRIORITY_META[k].label} weight`}
              className="mt-1.5 w-full"
              style={{ accentColor: PRIORITY_HEX[k] }}
            />
            <span className="text-[10px] text-subtle">{PRIORITY_META[k].hint}</span>
          </label>
        ))}
      </div>
    </Card>
  );
}

/** The four weights as one bar: what share of the score each priority carries. */
function WeightMix({ weights }: { weights: Weights }) {
  const keys = Object.keys(PRIORITY_META) as Priority[];
  const total = keys.reduce((a, k) => a + weights[k], 0) || 1;
  return (
    <div className="px-5 pt-3">
      <div className="flex h-3 overflow-hidden rounded-[3px]" role="img" aria-label={keys.map((k) => `${PRIORITY_META[k].label} ${Math.round((weights[k] / total) * 100)}%`).join(', ')}>
        {keys.map((k) => (
          <motion.span
            key={k}
            className="h-full first:rounded-l-[3px] last:rounded-r-[3px]"
            style={{ background: PRIORITY_HEX[k] }}
            initial={false}
            animate={{ width: `${(weights[k] / total) * 100}%` }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10.5px] text-subtle">
        {keys.map((k) => (
          <span key={k} className="num">
            {PRIORITY_META[k].label} {Math.round((weights[k] / total) * 100)}%
          </span>
        ))}
      </div>
    </div>
  );
}
