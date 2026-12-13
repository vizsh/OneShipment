import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Flag,
  Flame,
  Megaphone,
  Moon,
  Pause,
  Play,
  Road,
  ScanLine,
  ShieldCheck,
  Ship,
  Siren,
  Snowflake,
  Truck,
  X,
} from 'lucide-react';

import { FLAGSHIP, ROLES, SHIPMENT, type ShipmentId } from '@/data/shipment';
import type { LiveView } from '@/data/liveViews';
import { formatDuration } from '@/lib/format';
import type { ViewId } from '@/lib/routes';
import { batonAt } from '@/lib/schedule';
import { useScheduleFor, useShipment } from '@/store/shipment';
import { setSpotlight } from './labels';

/**
 * Story mode for a live view: the place told in chapters. Each chapter flies the camera to
 * a part of the scene and spotlights its labels, says what is happening there, what the
 * shared record shows for it (proven, next, blocked or watch), why that matters to the
 * parties, and offers something to do: change the scene (night, rain, congestion) or open
 * the part of the platform where that step is acted on.
 *
 * It is how the live view earns its place: the terminal and the road are where proof is
 * made and where delays begin, and every number here is read off the shipment's record.
 */

export type RecordState = 'done' | 'next' | 'blocked' | 'watch' | 'info';
export type SceneToggle = 'night' | 'rain' | 'heat';
export type StoryAction = { label: string; toggle: SceneToggle } | { label: string; open: ViewId };

type Icon = ComponentType<{ size?: number; className?: string }>;

export interface Chapter {
  id: string;
  icon: Icon;
  /** The camera preset to fly to, by its label. */
  pose: string;
  /** Label ids to spotlight; empty lights them all. */
  focus: string[];
  kicker: string;
  title: string;
  body: string;
  stats: [string, string][];
  record: { state: RecordState; text: string };
  why: string;
  actions: StoryAction[];
}

const LAMP: Record<RecordState, { color: string; word: string }> = {
  done: { color: '#34c27a', word: 'Proven' },
  next: { color: '#7d9bff', word: 'Next' },
  blocked: { color: '#ff5a4e', word: 'Blocked' },
  watch: { color: '#f2b43a', word: 'Watch' },
  info: { color: '#a9b4c0', word: 'Context' },
};

const GOLD = '#e8b54a';
const EASE = [0.16, 1, 0.3, 1] as const;

export interface StoryInput {
  view: LiveView;
  cranes: number;
  gateQueue: number;
  customsAlert?: string;
  hero: boolean;
  incident: boolean;
  poses: string[];
  toggles: Record<SceneToggle, boolean>;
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
    const berth = view.sub.split('·')[0].trim();
    const out: Chapter[] = [];

    if (view.kind === 'port') {
      const v = view.vessel;
      out.push({
        id: 'overview',
        icon: Building2,
        pose: 'Overview',
        focus: ['vessel', 'gate', 'box'],
        kicker: 'Terminal',
        title: 'The terminal, from every seat',
        body: `${view.activity}. ${cranes} cranes are working the bays at ${berth}, and ${gateQueue} trucks are queued at the gate.`,
        stats: [
          ['Cranes on the vessel', String(cranes)],
          ['Trucks at the gate', String(gateQueue)],
          ['Vessel length', v ? `${v.loa} m` : '—'],
        ],
        record: mine ? { state: 'info', text: `${id} moves through this terminal. Everything in this story is read off its record.` } : { state: 'info', text: 'None of your boxes is here. The terminal still feeds your ETA and demurrage forecasts.' },
        why: 'The exporter, forwarder, broker and transporter look at one terminal instead of phoning it for a status.',
        actions: [{ label: 'Watch the night shift', toggle: 'night' }],
      });
      if (has('Gate'))
        out.push({
          id: 'gate',
          icon: ScanLine,
          pose: 'Gate',
          focus: ['gate', 'box'],
          kicker: 'In-gate',
          title: 'Gate-in, proven on the record',
          body: `Each truck is matched to its booking at the in-gate: the box number is read by camera, the seal checked and the truck weighed. ${gateQueue} trucks are waiting now.`,
          stats: [
            ['Queue', `${gateQueue} trucks`],
            ['Typical wait', `${Math.round(gateQueue * 1.6)} min`],
            [mine ? 'Your box at the gate' : 'Gate hours', mine ? (done('gateIn') ? 'In' : dur(gateIn)) : 'Round the clock'],
          ],
          record: !mine
            ? { state: 'info', text: 'Gate events for your own boxes arrive as proof: photo, geofence and the terminal’s gate receipt.' }
            : done('gateIn')
              ? { state: 'done', text: 'Gate-in confirmed by the driver’s geotagged photo, the geofence and the gate receipt.' }
              : { state: 'next', text: `The driver confirms gate-in from the phone link in about ${dur(gateIn)}.` },
          why: flagship
            ? 'That one photo releases the transporter’s ₹18,500 from escrow the same minute. No invoice, no waiting weeks.'
            : 'Proof at the gate pays the haulier at once and settles the argument about when the box arrived.',
          actions: [{ label: 'See the escrow', open: 'financials' }],
        });
      if (has('Yard'))
        out.push({
          id: 'customs',
          icon: ShieldCheck,
          pose: 'Yard',
          focus: customsAlert ? ['customs', 'box'] : ['box'],
          kicker: 'Customs',
          title: customsAlert ? 'Held for examination' : 'Customs and the stack',
          body: customsAlert
            ? 'Customs has pulled a box for examination. It waits in the examination yard until the query is answered and an officer releases it.'
            : 'In the yard the box waits for customs to let it go and for its weighed mass to be confirmed before it can be planned onto the ship.',
          stats: [
            ['Let Export Order', mine ? (done('leo') ? 'Granted' : customsAlert ? 'On hold' : 'Pending') : '—'],
            ['Verified gross mass', mine ? (done('vgm') ? 'Verified' : 'Due') : '—'],
            ['Vessel cut-off', cutoff !== null && mine ? dur(cutoff) : '—'],
          ],
          record: customsAlert
            ? { state: 'blocked', text: customsAlert }
            : !mine
              ? { state: 'info', text: 'A customs hold shows on the record of the box it hits, the minute it is raised.' }
              : done('leo')
                ? { state: 'done', text: 'LEO on the record from the customs gateway (simulated). The box is free to load.' }
                : { state: 'watch', text: 'Shipping bill filed. LEO expected before the cut-off.' },
          why: 'Document X-Ray checks the invoice, packing list and shipping bill against each other before filing, so a weight mismatch is caught at a desk, not by customs in this yard.',
          actions: [
            { label: 'Open Document X-Ray', open: 'documents' },
            { label: 'Add monsoon rain', toggle: 'rain' },
          ],
        });
      if (has('Yard') && !customsAlert)
        out.push({
          id: 'reefer',
          icon: Snowflake,
          pose: 'Yard',
          focus: ['reefer'],
          kicker: 'Cold chain',
          title: 'The reefer stack',
          body: 'Refrigerated boxes sit plugged in to power, each reporting its temperature. Pharma and food exporters need proof the cold chain held, not a promise.',
          stats: [
            ['Plugged in', '312 boxes'],
            ['Set point', '2–8 °C'],
            ['Alarms', 'None'],
          ],
          record: { state: 'info', text: 'Reefer readings attach to the record of each cold box, so the buyer’s claims desk sees the same log you do.' },
          why: 'A temperature log on the record settles a spoilage claim in minutes instead of a month of emails.',
          actions: [{ label: 'Open documents', open: 'documents' }],
        });
      if (has('Crane'))
        out.push({
          id: 'crane',
          icon: Ship,
          pose: 'Crane',
          focus: ['sts0', 'sts1', 'vessel'],
          kicker: 'Quay',
          title: 'Loaded on board',
          body: `Ship-to-shore cranes lift the boxes into their bays in the stowage plan's order.${v ? ` ${v.name} sails when the last bay is closed.` : ''}`,
          stats: [
            ['Cranes working', String(cranes)],
            ['Voyage', v?.voyage ?? '—'],
            [mine ? 'Your box' : 'Bays', mine ? (done('loaded') ? 'On board' : 'In the stack') : 'Planned'],
          ],
          record: !mine
            ? { state: 'info', text: 'The loaded-on-board event comes from the carrier’s feed, not a phone call.' }
            : done('loaded')
              ? { state: 'done', text: 'Loaded-on-board event received from the carrier feed.' }
              : { state: 'next', text: 'Loads when its bay comes up; the carrier’s event lands on the record.' },
          why: flagship
            ? 'Loading releases the forwarder’s $2,140 and starts the e-bill of lading the bank needs to pay the exporter.'
            : 'Loading is the event that releases the forwarder’s payment and starts the title document.',
          actions: [{ label: 'See what it releases', open: 'financials' }],
        });
    } else {
      out.push({
        id: 'overview',
        icon: Road,
        pose: 'Overview',
        focus: ['toll', 'hero', 'hold'],
        kicker: 'Road',
        title: 'The stretch, live',
        body: `${view.name}, ${view.sub}. ${view.activity}.`,
        stats: [
          ['Toll plaza', view.toll ?? '—'],
          ['Truck', flagship ? SHIPMENT.truck : mine ? 'On this road' : '—'],
          ['Gate-in due', mine ? (done('gateIn') ? 'Done' : dur(gateIn)) : '—'],
        ],
        record: { state: 'info', text: mine ? `${id} is on this road on its way to the port.` : 'Traffic here feeds the ETA of every truck on the lane.' },
        why: 'The transporter and the exporter see the road the truck is on, not a dot on a map.',
        actions: [{ label: 'Drive it at night', toggle: 'night' }],
      });
      if (hero && has('Follow truck'))
        out.push({
          id: 'truck',
          icon: Truck,
          pose: 'Follow truck',
          focus: ['hero'],
          kicker: 'Your truck',
          title: 'Riding with the box',
          body: 'The truck’s position comes from the driver’s phone link and FASTag reads at each toll plaza, so the ETA to the gate is computed, not guessed.',
          stats: [
            ['ETA at the gate', dur(gateIn)],
            ['Slack before cut-off', cutoff !== null ? dur(cutoff - gateIn) : '—'],
            ['Driver app', 'One link'],
          ],
          record: { state: 'next', text: `FASTag read at ${view.toll ?? 'the toll plaza'} on the record. Next: the gate-in photo at the port.` },
          why: 'Every party reads the same ETA, so nobody calls the driver three times an hour.',
          actions: [{ label: 'Open messages', open: 'comms' }],
        });
      if (has('Low'))
        out.push({
          id: 'reports',
          icon: Megaphone,
          pose: 'Low',
          focus: ['barricade', 'crossing', 'branch'],
          kicker: 'Driver reports',
          title: 'What drivers see on the road',
          body: 'Drivers flag hazards with one tap: a barricade, a crossing, debris. Reports pin to the spot and clear when a patrol confirms the road is open.',
          stats: [
            ['Open reports', '2'],
            ['Cleared today', '1'],
            ['Source', 'Driver app'],
          ],
          record: { state: 'watch', text: 'Hazards on the lane show to every transporter routing a truck through here.' },
          why: 'A hazard reported by one driver warns the next fifty, before anyone is stuck.',
          actions: [{ label: 'Add monsoon rain', toggle: 'rain' }],
        });
      if (incident && has('Incident'))
        out.push({
          id: 'incident',
          icon: Siren,
          pose: 'Incident',
          focus: ['hold', 'hero'],
          kicker: 'Incident',
          title: 'When the road goes wrong',
          body: 'The driver tapped “I’m stuck” on the phone link. The hold-up is pinned where it happened and the schedule re-plans around it.',
          stats: [
            ['Reported by', 'Driver'],
            ['Seen by', 'Every seat'],
            ['Cut-off slack', cutoff !== null ? dur(cutoff - gateIn) : '—'],
          ],
          record: { state: 'blocked', text: 'Highway hold-up on the record. The baton shows who acts next.' },
          why: 'A delay shows up as risk against the vessel cut-off hours before the box would miss the ship.',
          actions: [{ label: 'Open the delay board', open: 'command' }],
        });
      if (has('Top'))
        out.push({
          id: 'congestion',
          icon: Activity,
          pose: 'Top',
          focus: ['toll'],
          kicker: 'Congestion',
          title: 'Congestion ahead',
          body: 'From above, queues build at the toll plaza and on the ghats. Turn on congestion heat to see where trucks are slowing.',
          stats: [
            ['Toll plaza', view.toll ?? '—'],
            ['Effect', 'Feeds the ETA'],
            ['Cut-off', cutoff !== null && mine ? dur(cutoff) : '—'],
          ],
          record: { state: 'watch', text: 'Slow traffic raises the delay risk on the command center’s 14-day board.' },
          why: 'The exporter sees the risk early enough to ask for a later gate slot instead of paying for a missed sailing.',
          actions: [
            { label: 'Show congestion heat', toggle: 'heat' },
            { label: 'Open the delay board', open: 'command' },
          ],
        });
    }

    // Every story ends on who moves next.
    const baton = batonAt(schedule, nowH, nowH);
    out.push({
      id: 'next',
      icon: Flag,
      pose: 'Overview',
      focus: [],
      kicker: 'What happens next',
      title: mine ? `Baton with the ${ROLES[baton.role].label.toLowerCase()}` : 'Plan through here',
      body: mine
        ? `${baton.task}. Whoever holds the baton sees it at the top of their workspace; everyone else sees it here and on the route.`
        : 'This place is not on your shipment, but its queues and sailings feed the ETAs and risks on every lane that passes through it.',
      stats: mine
        ? [
            ['Holder', ROLES[baton.role].label],
            ['Gate-in', done('gateIn') ? 'Done' : dur(gateIn)],
            ['Vessel cut-off', cutoff !== null ? dur(cutoff) : '—'],
          ]
        : [
            ['Your boxes here', 'None'],
            ['Used for', 'ETA, risk'],
            ['Status', 'Live'],
          ],
      record: mine ? { state: 'next', text: `${ROLES[baton.role].person}: ${baton.task.charAt(0).toLowerCase()}${baton.task.slice(1)}.` } : { state: 'info', text: 'Open the command center to see how this place affects your lanes.' },
      why: 'One record, one baton: nobody has to ask whose turn it is.',
      actions: mine ? [{ label: 'Go to the workspace', open: 'desk' }] : [{ label: 'Open the command center', open: 'command' }],
    });
    return out;
  }, [view, cranes, gateQueue, customsAlert, hero, incident, poses, actuals, nowH, schedule, mine, flagship, id]);
}

/** A stat value that counts up when it is a number, so each chapter's figures arrive. */
function Count({ value }: { value: string }) {
  // Only plain quantities ("14", "312 boxes", "13h 59m"), never codes like a plate or voyage number.
  const m = /^()([1-9][\d,]*)((?:\s|[a-z]).*)?$/.exec(value);
  const target = m ? Number(m[2].replace(/,/g, '')) : 0;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!target) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 700);
      setN(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!m || !target) return <>{value}</>;
  return (
    <>
      {m[1]}
      {n.toLocaleString('en-IN')}
      {m[3] ?? ''}
    </>
  );
}

export function LiveStory({
  input,
  onFly,
  onClose,
  onToggle,
  onOpen,
  onPlaying,
}: {
  input: StoryInput;
  onFly: (pose: string) => void;
  onClose: () => void;
  onToggle: (t: SceneToggle) => void;
  onOpen: (v: ViewId) => void;
  onPlaying: (playing: boolean) => void;
}) {
  const chapters = useChapters(input);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hover, setHover] = useState(false);
  const [t, setT] = useState(0);
  // The chapter whose title card is still showing; it clears itself after 2.6 s.
  const [cardFor, setCardFor] = useState<string | null>(null);
  const ch = chapters[Math.min(i, chapters.length - 1)];
  const chapterS = ch ? 9 + Math.min(6, (ch.body.length + ch.why.length) / 45) : 10;
  const running = playing && !hover;

  // Each chapter: fly the camera, spotlight its labels, show its title card.
  useEffect(() => {
    if (!ch) return;
    onFly(ch.pose);
    setSpotlight(ch.focus);
    const show = window.setTimeout(() => setCardFor(ch.id), 0);
    const hide = window.setTimeout(() => setCardFor(null), 2600);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [ch?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => setSpotlight(null), []);
  useEffect(() => onPlaying(running), [running]); // eslint-disable-line react-hooks/exhaustive-deps

  // Autoplay, paused while the pointer is on the panel; stops on the last chapter.
  const tRef = useRef(0);
  useEffect(() => {
    if (!running) return;
    const start = performance.now() - tRef.current * chapterS * 1000;
    const timer = window.setInterval(() => {
      const k = (performance.now() - start) / (chapterS * 1000);
      if (k >= 1) {
        setT(0);
        tRef.current = 0;
        if (i < chapters.length - 1) setI((n) => n + 1);
        else setPlaying(false);
      } else {
        setT(k);
        tRef.current = k;
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [running, i, chapters.length, chapterS]);

  const go = (n: number) => {
    if (n < 0 || n >= chapters.length) return;
    setI(n);
    setT(0);
    tRef.current = 0;
  };

  // Keys: arrows step, space pauses, 1–9 jump. Dragging the scene pauses the story.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea')) return;
      if (e.key === 'ArrowRight') go(i + 1);
      else if (e.key === 'ArrowLeft') go(i - 1);
      else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (/^[1-9]$/.test(e.key)) go(Number(e.key) - 1);
    };
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).tagName === 'CANVAS') setPlaying(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  });

  if (!ch) return null;
  const lamp = LAMP[ch.record.state];
  const CIcon = ch.icon;

  return (
    <>
      {/* Film framing: letterbox bars and a soft vignette while the story plays. */}
      <motion.div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 bg-black" initial={{ height: 0 }} animate={{ height: 30 }} exit={{ height: 0 }} transition={{ duration: 0.6, ease: EASE }} />
      <motion.div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 bg-black" initial={{ height: 0 }} animate={{ height: 30 }} exit={{ height: 0 }} transition={{ duration: 0.6, ease: EASE }} />
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(120% 90% at 60% 45%, transparent 55%, rgb(0 0 0 / 0.45) 100%)' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.8 }}
      />

      {/* Chapter title card, top centre, for the first seconds of each chapter. */}
      <AnimatePresence>
        {cardFor === ch.id && (
          <motion.div
            key={ch.id}
            className="pointer-events-none absolute top-[78px] left-1/2 flex -translate-x-1/2 items-center gap-3 text-white max-md:hidden"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.5, ease: EASE }}
          >
            <span className="font-mono text-[30px] leading-none font-semibold tracking-tight [text-shadow:0_2px_18px_rgb(0_0_0/0.7)]" style={{ color: GOLD }}>
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="h-8 w-px bg-white/30" />
            <span className="leading-tight [text-shadow:0_2px_14px_rgb(0_0_0/0.8)]">
              <span className="block font-mono text-[10.5px] tracking-[0.2em] text-white/70 uppercase">{ch.kicker}</span>
              <motion.span
                className="block text-[19px] font-semibold whitespace-nowrap"
                initial={{ clipPath: 'inset(0 100% 0 0)' }}
                animate={{ clipPath: 'inset(0 0% 0 0)' }}
                transition={{ duration: 0.7, delay: 0.1, ease: EASE }}
              >
                {ch.title}
              </motion.span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The chapter panel. */}
      <motion.section
        aria-label="Story mode"
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        initial={{ opacity: 0, x: -24 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -24 }}
        transition={{ duration: 0.5, ease: EASE }}
        className="absolute bottom-[96px] left-5 w-[min(420px,calc(100%-40px))] overflow-hidden rounded-2xl border border-white/[0.14] text-white shadow-[0_24px_70px_-24px_rgb(0_0_0/0.85),inset_0_1px_0_rgb(255_255_255/0.08)]"
        style={{ background: 'linear-gradient(180deg, rgb(10 14 26 / 0.74) 0%, rgb(10 14 26 / 0.6) 100%)' }}
      >
        {/* Progress along the top edge of the panel. */}
        <div className="h-[2px] bg-white/10">
          <div className="h-full" style={{ width: `${t * 100}%`, background: GOLD, transition: 'width 100ms linear' }} />
        </div>

        <div className="p-4 [text-shadow:0_1px_8px_rgb(0_0_0/0.55)]">
          <div className="flex items-center justify-between gap-3 font-mono text-[10.5px] tracking-[0.16em] text-white/60 uppercase">
            <span className="flex items-center gap-2">
              <span className="relative flex h-1.5 w-1.5">
                {running && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#ff5a4e] opacity-70" />}
                <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${running ? 'bg-[#ff5a4e]' : 'bg-white/50'}`} />
              </span>
              Story · {input.view.name.split('·')[0].trim()}
            </span>
            <span>
              {String(i + 1).padStart(2, '0')} / {String(chapters.length).padStart(2, '0')}
            </span>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={ch.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.32, ease: EASE }}>
              <div className="mt-3 flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/[0.07]" style={{ color: GOLD }}>
                  <CIcon size={17} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[17px] leading-tight font-semibold">{ch.title}</h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-white/80">{ch.body}</p>
                </div>
              </div>

              <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10">
                {ch.stats.map(([k, v], n) => (
                  <motion.div key={k} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 + n * 0.07, duration: 0.3 }} className="bg-[rgb(10_14_26/0.55)] px-2.5 py-2">
                    <dt className="truncate text-[10.5px] text-white/55">{k}</dt>
                    <dd className="mt-0.5 truncate font-mono text-[13.5px] font-semibold">
                      <Count value={v} />
                    </dd>
                  </motion.div>
                ))}
              </dl>

              <motion.div
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3, duration: 0.35, ease: EASE }}
                className="mt-3 flex items-start gap-2.5 rounded-xl border-l-2 bg-white/[0.05] px-3 py-2.5"
                style={{ borderColor: lamp.color }}
              >
                <span className="relative mt-1 flex h-2 w-2 shrink-0">
                  {ch.record.state !== 'info' && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: lamp.color }} />}
                  <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: lamp.color }} />
                </span>
                <div className="min-w-0 text-[12.5px] leading-snug">
                  <span className="font-semibold" style={{ color: lamp.color }}>
                    On the record · {lamp.word}
                  </span>
                  <p className="mt-0.5 text-white/85">{ch.record.text}</p>
                </div>
              </motion.div>

              <p className="mt-3 text-[13px] leading-snug text-white">
                <span className="font-semibold" style={{ color: GOLD }}>
                  Why it matters.{' '}
                </span>
                {ch.why}
              </p>

              {ch.actions.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {ch.actions.map((a) => {
                    const on = 'toggle' in a && input.toggles[a.toggle];
                    const AIcon = 'toggle' in a ? (a.toggle === 'night' ? Moon : a.toggle === 'rain' ? CloudRain : Flame) : ArrowUpRight;
                    return (
                      <button
                        key={a.label}
                        onClick={() => ('toggle' in a ? onToggle(a.toggle) : onOpen(a.open))}
                        aria-pressed={'toggle' in a ? on : undefined}
                        className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                          on ? 'border-transparent text-[#1a1406]' : 'border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                        }`}
                        style={on ? { background: GOLD, textShadow: 'none' } : undefined}
                      >
                        <AIcon size={13} /> {a.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
            <div className="flex items-center gap-1">
              <button onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous chapter" className="grid h-8 w-8 place-items-center rounded-lg text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30">
                <ChevronLeft size={16} />
              </button>
              <button onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause the story' : 'Play the story'} className="grid h-9 w-9 place-items-center rounded-full bg-white text-[#0b1220] transition hover:scale-105">
                {playing ? <Pause size={15} /> : <Play size={15} className="translate-x-px" />}
              </button>
              <button onClick={() => go(i + 1)} disabled={i === chapters.length - 1} aria-label="Next chapter" className="grid h-8 w-8 place-items-center rounded-lg text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30">
                <ChevronRight size={16} />
              </button>
              <span className="ml-2 text-[11px] text-white/45 max-sm:hidden">{hover && playing ? 'Paused while you read' : '← → · space · 1–9'}</span>
            </div>
            <button onClick={onClose} className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white">
              <X size={13} /> Explore freely
            </button>
          </div>
        </div>
      </motion.section>

      {/* Filmstrip: every chapter at a glance; click to jump. */}
      <motion.nav
        aria-label="Chapters"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.5, delay: 0.1, ease: EASE }}
        className="absolute bottom-[40px] left-1/2 flex max-w-[calc(100%-40px)] -translate-x-1/2 gap-1 overflow-x-auto rounded-xl border border-white/[0.12] p-1"
        style={{ background: 'rgb(10 14 26 / 0.62)' }}
      >
        {chapters.map((c, k) => {
          const KIcon = c.icon;
          const active = k === i;
          return (
            <button
              key={c.id}
              onClick={() => go(k)}
              aria-current={active ? 'step' : undefined}
              title={c.title}
              className={`relative flex h-9 shrink-0 items-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-[12px] font-semibold whitespace-nowrap transition-colors ${
                active ? 'bg-white/[0.12] text-white' : k < i ? 'text-white/70 hover:bg-white/[0.07]' : 'text-white/50 hover:bg-white/[0.07] hover:text-white/80'
              }`}
            >
              <KIcon size={13} className={active ? 'text-[#e8b54a]' : undefined} />
              <span className="max-lg:hidden">{c.kicker}</span>
              <span className="font-mono text-[10.5px] text-white/40 lg:hidden">{k + 1}</span>
              <span className="absolute inset-x-1.5 bottom-0.5 h-[2px] overflow-hidden rounded-full bg-white/10">
                <span className="block h-full" style={{ width: k < i ? '100%' : active ? `${t * 100}%` : '0%', background: GOLD }} />
              </span>
            </button>
          );
        })}
      </motion.nav>
    </>
  );
}
