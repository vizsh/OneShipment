import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Globe2, Map as MapIcon, Moon, Navigation, Play, Sun, Waves, Wind } from 'lucide-react';
import clsx from 'clsx';

import { useCameraMode, type CameraMode } from '@/components/globe/cameraMode';
import { setProbePinned, useRide } from '@/components/globe/interact';
import { BAR_H, GAP, useHudLayout } from '@/components/shell/hudLayout';
import { crossings, motionAt, skyAt } from '@/lib/conditions';
import { formatDuration, formatLatLonShort, formatStamp, hourToDate } from '@/lib/format';
import { haversineKm } from '@/lib/geo';
import { cargoAt } from '@/lib/schedule';
import { useSelectedSchedule, useShipment, useViewHour } from '@/store/shipment';

const VIEWS: { id: CameraMode; label: string; icon: typeof Globe2 }[] = [
  { id: 'corridor', label: 'Corridor', icon: Globe2 },
  { id: 'chase', label: 'Chase', icon: Navigation },
  { id: 'overhead', label: 'Overhead', icon: MapIcon },
];

/** Zones for the shipment's local clock, by longitude: good enough to say what time it is there. */
const localTime = (d: Date, lon: number) => {
  const t = new Date(d.getTime() + Math.round(lon / 15) * 3_600_000);
  return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
};

const tone = (risk: number) => (risk >= 66 ? '#ff6a5c' : risk >= 40 ? '#ffc14d' : '#4fd18b');
const word = (risk: number) => (risk >= 66 ? 'High' : risk >= 40 ? 'Elevated' : 'Normal');

/**
 * The watch: where the box is, how it is moving, what sky it is under, and every named
 * water still ahead of it. Picking one flies the camera there and moves the clock to the
 * hour the box arrives.
 */
export function WatchPanel() {
  const layout = useHudLayout();
  const focusMode = useShipment((s) => s.focusMode);
  const legendOpen = useShipment((s) => s.legendOpen);
  const disruption = useShipment((s) => s.disruption);
  const scrub = useShipment((s) => s.scrub);
  const schedule = useSelectedSchedule();
  const h = useViewHour();
  const mode = useCameraMode((s) => s.mode);
  const setMode = useCameraMode((s) => s.set);
  const [open, setOpen] = useState(true);
  const riding = useRide((s) => s.active);
  const startRide = useRide((s) => s.start);
  const [picked, setPicked] = useState<string | null>(null);
  const list = useMemo(() => crossings(schedule, disruption?.kind === 'red_sea'), [schedule, disruption]);
  // Two decimals of an hour is finer than anything shown; it keeps the sky maths off most frames.
  const hq = Math.round(h * 20) / 20;
  const c = useMemo(() => cargoAt(schedule, hq), [schedule, hq]);
  const move = useMemo(() => motionAt(schedule, hq), [schedule, hq]);
  const when = useMemo(() => hourToDate(hq), [hq]);
  const sky = useMemo(() => skyAt(c.lat, c.lon, when), [c, when]);
  if (focusMode || layout.sheet) return null;

  const sea = c.leg.mode === 'sea';
  const next = list.find((x) => x.h > hq + 1);
  const speed = move.kmh < 0.5 ? 'Standing' : sea ? `${(move.kmh / 1.852).toFixed(1)} kn` : `${Math.round(move.kmh)} km/h`;

  return (
    <section
      aria-label="Watch"
      className="glass pointer-events-auto absolute z-20 flex w-[252px] flex-col overflow-hidden rounded-[10px]"
      style={{ top: BAR_H + GAP * 2, left: layout.rail + GAP, maxHeight: `calc(100% - ${layout.insets.top + layout.insets.bottom + GAP * 2}px)` }}
    >
      <div className="flex p-1" role="radiogroup" aria-label="Camera">
        {VIEWS.map((v) => (
          <button key={v.id} role="radio" aria-checked={!riding && mode === v.id} onClick={() => setMode(v.id)} className={clsx('flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[7px] text-[12px] font-semibold transition-colors', !riding && mode === v.id ? 'bg-white text-[#0b1220]' : 'text-muted hover:text-ink')}>
            <v.icon size={14} /> {v.label}
          </button>
        ))}
      </div>
      <div className="px-1 pb-1">
        <button
          onClick={() => {
            setProbePinned(null);
            startRide(0);
          }}
          aria-pressed={riding}
          className={clsx('flex h-9 w-full items-center justify-between rounded-[7px] px-3 text-[12px] font-semibold transition-colors', riding ? 'bg-white text-[#0b1220]' : 'hud-raised hud-hover text-ink')}
        >
          <span className="flex items-center gap-1.5">
            <Play size={13} /> {riding ? 'Riding the route' : 'Ride the route'}
          </span>
          <span className={clsx('text-[11px] font-medium', riding ? 'text-[#0b1220]/60' : 'text-muted')}>origin to door</span>
        </button>
      </div>

      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center justify-between px-3.5 pt-2 pb-2 text-left">
        <span>
          <span className="block text-[19px] leading-none font-semibold text-ink">{speed}</span>
          <span className="num mt-1.5 block text-[11.5px] text-muted">{move.course === null ? formatLatLonShort(c.lat, c.lon) : `${String(Math.round(move.course)).padStart(3, '0')}° ${move.compass} · ${formatLatLonShort(c.lat, c.lon)}`}</span>
        </span>
        <ChevronDown size={16} className={clsx('shrink-0 text-muted transition-transform', open && 'rotate-180')} />
      </button>

      <AnimatePresence initial={false}>
        {open && !legendOpen && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }} className="scroll-quiet min-h-0 overflow-y-auto">
            <div className="flex items-center gap-2 border-t border-white/10 px-3.5 py-2.5 text-[12px] text-muted">
              {sky.day ? <Sun size={14} className="text-[#ffcf70]" /> : <Moon size={14} className="text-[#a9c0ff]" />}
              <span>
                <span className="num text-ink">{localTime(when, c.lon)}</span> at the box. {sky.next}
              </span>
            </div>

            {list.length > 0 && (
              <div className="border-t border-white/10 pt-2.5 pb-1.5">
                <h2 className="px-3.5 text-[12.5px] font-semibold text-ink">On the way</h2>
                <ol className="mt-1">
                  {list.map((x) => {
                    const past = x.h < hq - 1;
                    const on = picked === x.id;
                    return (
                      <li key={x.id}>
                        <button
                          onClick={() => {
                            setPicked(on ? null : x.id);
                            if (on) return;
                            setMode('place', { lat: x.lat, lon: x.lon });
                            scrub(x.h);
                          }}
                          aria-expanded={on}
                          className={clsx('grid w-full grid-cols-[10px_1fr_auto] items-center gap-2.5 px-3.5 py-[7px] text-left text-[12.5px] transition-colors hover:bg-white/8', on && 'bg-white/10')}
                        >
                          <span className="h-2 w-2 rounded-full" style={{ background: tone(x.risk), opacity: past ? 0.4 : 1 }} />
                          <span className={clsx('truncate', past ? 'text-muted' : 'text-ink')}>{x.name}</span>
                          <span className="num text-[11px] text-muted">{past ? 'passed' : x === next ? formatDuration(x.h - hq) : formatStamp(x.h).slice(4, 10)}</span>
                        </button>
                        <AnimatePresence initial={false}>
                          {on && (
                            <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden bg-white/[0.06]">
                              <div className="px-3.5 pt-1 pb-3 pl-[34px] text-[12px] text-muted">
                                <p className="text-ink">
                                  {word(x.risk)} exposure, <span className="num">{x.risk}</span> of 100
                                </p>
                                <p className="mt-0.5">{x.note}</p>
                                <p className="num mt-1.5 flex items-center gap-3 text-[11.5px]">
                                  <span className="flex items-center gap-1"><Wind size={13} /> {x.windKn} kn</span>
                                  <span className="flex items-center gap-1"><Waves size={13} /> {x.swellM} m</span>
                                  {x.waitH !== null && <span>{x.waitH} h queue</span>}
                                </p>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </li>
                    );
                  })}
                </ol>
                {next && (
                  <p className="px-3.5 pt-1.5 pb-1 text-[11.5px] text-muted">
                    <span className="num">{Math.round(haversineKm([c.lat, c.lon], [next.lat, next.lon])).toLocaleString('en-IN')}</span> km to {next.name}. Wind, swell and queues are synthetic.
                  </p>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
