import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';

import { FLAGSHIP, SHIPMENT, type ShipmentId } from '@/data/shipment';
import type { LiveView } from '@/data/liveViews';
import { formatDuration } from '@/lib/format';
import { useScheduleFor, useShipment } from '@/store/shipment';

/**
 * Story mode for a live view: the place told in four or five chapters. Each chapter flies
 * the camera to a part of the scene, says what is happening there, what the shared record
 * shows for it (and what is proven, pending or blocked), and why that matters to the
 * people on the shipment. It is how the live view earns its place in the platform: the
 * terminal and the road are where proof is made and where delays begin.
 */

export type RecordState = 'done' | 'next' | 'blocked' | 'watch' | 'info';

export interface Chapter {
  id: string;
  /** The camera preset to fly to, by its label. */
  pose: string;
  title: string;
  body: string;
  stats: [string, string][];
  record: { state: RecordState; text: string };
  why: string;
}

const LAMP: Record<RecordState, { color: string; word: string }> = {
  done: { color: '#2FA866', word: 'Proven' },
  next: { color: '#6A8BF5', word: 'Next' },
  blocked: { color: '#D63A2F', word: 'Blocked' },
  watch: { color: '#E7A51C', word: 'Watch' },
  info: { color: '#9aa6b2', word: 'Context' },
};

const CHAPTER_S = 11;

export interface StoryInput {
  view: LiveView;
  cranes: number;
  gateQueue: number;
  customsAlert?: string;
  hero: boolean;
  incident: boolean;
  poses: string[];
}

const dur = (h: number) => (h > 0 ? formatDuration(h) : 'passed');

function useChapters(input: StoryInput): Chapter[] {
  const { view, cranes, gateQueue, customsAlert, hero, incident, poses } = input;
  const id = (view.shipment ?? FLAGSHIP) as ShipmentId;
  const mine = !!view.shipment;
  const flagship = view.shipment === FLAGSHIP;
  const schedule = useScheduleFor(id);
  const actuals = useShipment((s) => s.actuals);
  const nowH = useShipment((s) => s.nowH);

  return useMemo(() => {
    const done = (m: string) => (flagship ? (actuals as Record<string, number | undefined>)[m] !== undefined : (schedule.byId[m]?.plannedH ?? Infinity) <= nowH);
    const gateIn = schedule.gateInH - nowH;
    const cutoff = schedule.cutoffH !== null ? schedule.cutoffH - nowH : null;
    const has = (p: string) => poses.includes(p);
    const out: Chapter[] = [];

    if (view.kind === 'port') {
      const v = view.vessel;
      out.push({
        id: 'overview',
        pose: 'Overview',
        title: 'The terminal, from every seat',
        body: `${view.activity}. ${cranes} cranes are working the bays at ${view.sub.split('·')[0].trim()}, and ${gateQueue} trucks are queued at the gate.`,
        stats: [
          ['Cranes on the vessel', String(cranes)],
          ['Trucks at the gate', String(gateQueue)],
          ['Vessel length', v ? `${v.loa} m` : '—'],
        ],
        record: mine ? { state: 'info', text: `${id} moves through this terminal. Everything below is read off its record.` } : { state: 'info', text: 'None of your boxes is here. The terminal still feeds your ETA and demurrage forecasts.' },
        why: 'The exporter, forwarder, broker and transporter look at the same terminal instead of phoning it for a status.',
      });
      if (has('Gate'))
        out.push({
          id: 'gate',
          pose: 'Gate',
          title: 'Gate-in, proven on the record',
          body: `Trucks queue at the in-gate, where each box is checked against its booking, weighed and its seal read. ${gateQueue} trucks are waiting now, about ${gateQueue * 4} minutes.`,
          stats: [
            ['Queue', `${gateQueue} trucks`],
            ['Typical wait', `${gateQueue * 4} min`],
            [mine ? 'Your box at the gate' : 'Gate hours', mine ? (done('gateIn') ? 'In' : dur(gateIn)) : 'Round the clock'],
          ],
          record: !mine
            ? { state: 'info', text: 'Gate events for your own boxes arrive as proof: photo, geofence and the terminal’s gate receipt.' }
            : done('gateIn')
              ? { state: 'done', text: 'Gate-in confirmed by the driver’s geotagged photo, the geofence and the gate receipt.' }
              : { state: 'next', text: `The driver confirms gate-in from the phone link in about ${dur(gateIn)}.` },
          why: flagship
            ? 'That one photo releases the transporter’s ₹18,500 from escrow the same minute. No invoice, no waiting weeks.'
            : 'Proof at the gate pays the haulier at once and closes the argument about when the box arrived.',
        });
      if (has('Yard'))
        out.push({
          id: 'yard',
          pose: 'Yard',
          title: 'Customs and the stack',
          body: 'In the yard the box waits for customs to let it go and for its weighed mass to be confirmed before it can be planned onto the ship.',
          stats: [
            ['Let Export Order', mine ? (done('leo') ? 'Granted' : customsAlert ? 'On hold' : 'Pending') : '—'],
            ['Verified gross mass', mine ? (done('vgm') ? 'Verified' : 'Due') : '—'],
            ['Vessel cut-off', cutoff !== null && mine ? dur(cutoff) : '—'],
          ],
          record: customsAlert
            ? { state: 'blocked', text: customsAlert }
            : !mine
              ? { state: 'info', text: 'Customs holds here show on the record of the box they hit, the minute they are raised.' }
              : done('leo')
                ? { state: 'done', text: 'LEO on the record from the customs gateway (simulated). The box is free to load.' }
                : { state: 'watch', text: 'Shipping bill filed. LEO expected before the cut-off.' },
          why: 'Document X-Ray checks the invoice, packing list and shipping bill against each other before filing, so a weight mismatch is caught at a desk, not by customs in this yard.',
        });
      if (has('Crane'))
        out.push({
          id: 'crane',
          pose: 'Crane',
          title: 'Loaded on board',
          body: `Ship-to-shore cranes lift the boxes into their bays in the stowage plan's order. ${v ? `${v.name} sails when the last bay is closed.` : ''}`,
          stats: [
            ['Cranes working', String(cranes)],
            ['Voyage', v?.voyage ?? '—'],
            [mine ? 'Your box' : 'Bays', mine ? (done('loaded') ? 'On board' : 'In the stack') : 'Planned'],
          ],
          record: !mine
            ? { state: 'info', text: 'The loaded-on-board event comes from the carrier’s DCSA feed, not a phone call.' }
            : done('loaded')
              ? { state: 'done', text: 'Loaded-on-board event received from the carrier feed.' }
              : { state: 'next', text: 'Loads when its bay comes up; the carrier’s event lands on the record.' },
          why: flagship
            ? 'Loading releases the forwarder’s $2,140 and starts the e-bill of lading the bank needs to pay the exporter.'
            : 'Loading is the event that releases the forwarder’s payment and starts the title document.',
        });
    } else {
      out.push({
        id: 'overview',
        pose: 'Overview',
        title: 'The stretch, live',
        body: `${view.name}, ${view.sub}. ${view.activity}.`,
        stats: [
          ['Toll plaza', view.toll ?? '—'],
          ['Truck', flagship ? SHIPMENT.truck : mine ? 'On this road' : '—'],
          ['Gate-in due', mine ? (done('gateIn') ? 'Done' : dur(gateIn)) : '—'],
        ],
        record: { state: 'info', text: mine ? `${id} is on this road on its way to the port.` : 'Traffic here feeds the ETA of every truck on the lane.' },
        why: 'The transporter and the exporter see the road the truck is on, not a dot on a map.',
      });
      if (hero && has('Follow truck'))
        out.push({
          id: 'truck',
          pose: 'Follow truck',
          title: 'Riding with the box',
          body: 'The truck’s position comes from the driver’s phone link and FASTag reads at each toll plaza, so the ETA to the gate is computed, not guessed.',
          stats: [
            ['ETA at the gate', dur(gateIn)],
            ['Slack before cut-off', cutoff !== null ? dur(cutoff - gateIn) : '—'],
            ['Driver app', 'One link, no install'],
          ],
          record: { state: 'next', text: `FASTag read at ${view.toll ?? 'the toll plaza'} on the record. Next: gate-in photo at the port.` },
          why: 'Every party reads the same ETA, so nobody calls the driver three times an hour.',
        });
      if (incident && has('Incident'))
        out.push({
          id: 'incident',
          pose: 'Incident',
          title: 'When the road goes wrong',
          body: 'The driver tapped “I’m stuck” on the phone link. The hold-up is pinned where it happened and the schedule re-plans around it.',
          stats: [
            ['Reported by', 'Driver'],
            ['Seen by', 'Every seat'],
            ['Cut-off slack', cutoff !== null ? dur(cutoff - gateIn) : '—'],
          ],
          record: { state: 'blocked', text: 'Highway hold-up on the record. The baton shows who acts next.' },
          why: 'A delay shows up as risk against the vessel cut-off hours before the box would miss the ship.',
        });
      if (has('Top'))
        out.push({
          id: 'top',
          pose: 'Top',
          title: 'Congestion ahead',
          body: 'From above, the queues build at the toll plaza and the ghats. Turn on congestion heat to see where trucks are slowing.',
          stats: [
            ['Toll plaza', view.toll ?? '—'],
            ['Effect', 'Feeds the ETA'],
            ['Cut-off', cutoff !== null && mine ? dur(cutoff) : '—'],
          ],
          record: { state: 'watch', text: 'Slow traffic raises the delay risk on the command center’s 14-day board.' },
          why: 'The exporter sees the risk early enough to ask for a later gate slot instead of paying for a missed sailing.',
        });
    }
    return out;
  }, [view, cranes, gateQueue, customsAlert, hero, incident, poses, actuals, nowH, schedule, mine, flagship, id]);
}

export function LiveStory({ input, onFly, onClose }: { input: StoryInput; onFly: (pose: string) => void; onClose: () => void }) {
  const chapters = useChapters(input);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [t, setT] = useState(0);
  const ch = chapters[Math.min(i, chapters.length - 1)];

  // Fly to each chapter's view as it opens.
  useEffect(() => {
    if (ch) onFly(ch.pose);
  }, [ch?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Autoplay: one chapter every CHAPTER_S seconds; stops on the last.
  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - t * CHAPTER_S * 1000;
    const id = window.setInterval(() => {
      const k = (performance.now() - start) / (CHAPTER_S * 1000);
      if (k >= 1) {
        setT(0);
        if (i < chapters.length - 1) setI((n) => n + 1);
        else setPlaying(false);
      } else setT(k);
    }, 120);
    return () => window.clearInterval(id);
  }, [playing, i, chapters.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(i + 1);
      else if (e.key === 'ArrowLeft') go(i - 1);
      else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const go = (n: number) => {
    if (n < 0 || n >= chapters.length) return;
    setI(n);
    setT(0);
  };
  if (!ch) return null;
  const lamp = LAMP[ch.record.state];

  return (
    <>
      {/* Letterbox: the scene becomes a film while the story plays. */}
      <motion.div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 bg-black" initial={{ height: 0 }} animate={{ height: 34 }} exit={{ height: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} />
      <motion.div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 bg-black" initial={{ height: 0 }} animate={{ height: 34 }} exit={{ height: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} />

      <motion.section
        aria-label="Story mode"
        initial={{ opacity: 0, x: -18 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -18 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="absolute bottom-[54px] left-5 w-[min(440px,calc(100%-40px))] rounded-2xl border border-white/10 bg-[rgb(9_12_22/0.94)] p-4 text-white shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8)]"
      >
        {/* Chapters: one segment each, the current one filling with time. */}
        <div className="flex gap-1.5" role="tablist" aria-label="Chapters">
          {chapters.map((c, k) => (
            <button key={c.id} role="tab" aria-selected={k === i} aria-label={`${k + 1}. ${c.title}`} onClick={() => go(k)} className="group h-5 flex-1 py-2">
              <span className="block h-[3px] overflow-hidden rounded-full bg-white/15 transition-colors group-hover:bg-white/25">
                <span className="block h-full rounded-full bg-white" style={{ width: k < i ? '100%' : k === i ? `${t * 100}%` : '0%', transition: k === i ? 'width 120ms linear' : undefined }} />
              </span>
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={ch.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}>
            <div className="mt-2 flex items-baseline justify-between gap-3">
              <h2 className="text-[18px] leading-tight font-semibold">{ch.title}</h2>
              <span className="font-mono text-[11px] text-white/45">
                {i + 1}/{chapters.length}
              </span>
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-white/75">{ch.body}</p>

            <dl className="mt-3 grid grid-cols-3 gap-2">
              {ch.stats.map(([k, v], n) => (
                <motion.div key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 + n * 0.06, duration: 0.3 }} className="rounded-lg bg-white/[0.06] px-2.5 py-2">
                  <dt className="truncate text-[10.5px] text-white/50">{k}</dt>
                  <dd className="mt-0.5 truncate font-mono text-[13px] font-semibold">{v}</dd>
                </motion.div>
              ))}
            </dl>

            <div className="mt-3 flex items-start gap-2.5 rounded-lg bg-white/[0.04] px-3 py-2.5">
              <span className="relative mt-1 flex h-2 w-2 shrink-0">
                {ch.record.state !== 'info' && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: lamp.color }} />}
                <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: lamp.color }} />
              </span>
              <div className="min-w-0 text-[12.5px] leading-snug">
                <span className="font-semibold" style={{ color: lamp.color }}>
                  On the record · {lamp.word}
                </span>
                <p className="mt-0.5 text-white/80">{ch.record.text}</p>
              </div>
            </div>

            <h3 className="mt-3 text-[11.5px] font-semibold text-white/50">Why it matters</h3>
            <p className="mt-0.5 text-[13px] leading-snug text-white">{ch.why}</p>
          </motion.div>
        </AnimatePresence>

        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous chapter" className="grid h-8 w-8 place-items-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30">
              <ChevronLeft size={16} />
            </button>
            <button onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause the story' : 'Play the story'} className="grid h-9 w-9 place-items-center rounded-full bg-white text-[#0b1220] transition hover:bg-white/90">
              {playing ? <Pause size={15} /> : <Play size={15} className="translate-x-px" />}
            </button>
            <button onClick={() => go(i + 1)} disabled={i === chapters.length - 1} aria-label="Next chapter" className="grid h-8 w-8 place-items-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30">
              <ChevronRight size={16} />
            </button>
          </div>
          <button onClick={onClose} className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white">
            <X size={13} /> Explore freely
          </button>
        </div>
      </motion.section>
    </>
  );
}
