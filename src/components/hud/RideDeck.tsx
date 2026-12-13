import { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Box, Pause, Play, SkipBack, SkipForward, Truck, X } from 'lucide-react';
import clsx from 'clsx';

import { useCameraMode } from '@/components/globe/cameraMode';
import { diveIntoContainer, diveToLive, liveNear } from '@/components/globe/dive';
import { useRide } from '@/components/globe/interact';
import { MODE_ICON, MODE_WORD, modeHex } from '@/components/overlay/RouteProbeCards';
import { GAP, useHudLayout } from '@/components/shell/hudLayout';
import { FLEET } from '@/data/fleet';
import { formatStamp } from '@/lib/format';
import { STAGE } from '@/lib/stage';
import { journeyPoint, rideAt, ridePlan } from '@/lib/journey';
import { useSelectedSchedule, useShipment } from '@/store/shipment';

/**
 * The route ride's deck: one chapter per leg, sized by its share of the ride and
 * coloured by mode, with the ride's head on it. Drag or click the bar to move the ride;
 * Space plays and pauses, the arrows jump a leg, Esc ends the ride.
 */
export function RideDeck() {
  const active = useRide((s) => s.active);
  const focusMode = useShipment((s) => s.focusMode);
  return <AnimatePresence>{active && !focusMode && <Deck key="deck" />}</AnimatePresence>;
}

function Deck() {
  const layout = useHudLayout();
  const { playing, free, speed, u, play, pause, seek, setSpeed, stop } = useRide();
  const selected = useShipment((s) => s.selected);
  const schedule = useSelectedSchedule();
  const plan = useMemo(() => ridePlan(schedule), [schedule]);
  const at = rideAt(plan, u);
  const point = useMemo(() => journeyPoint(schedule, at.legIndex, at.f), [schedule, at.legIndex, at.f]);
  const bar = useRef<HTMLDivElement>(null);
  const ended = u >= 1 && !playing;
  const def = FLEET[selected];
  const lastEnd = journeyPoint(schedule, schedule.legs.length - 1, 1);
  const street = liveNear(lastEnd.lat, lastEnd.lon, 200);

  const exit = () => {
    stop();
    useCameraMode.getState().set('corridor');
  };
  const jump = (dir: 1 | -1) => {
    const i = Math.max(0, Math.min(schedule.legs.length - 1, at.legIndex + (dir > 0 ? 1 : at.f < 0.08 ? -1 : 0)));
    seek(plan.starts[i] + 1e-4);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const R = useRide.getState();
      if (e.key === ' ') {
        e.preventDefault();
        if (R.playing) R.pause();
        else R.play();
      } else if (e.key === 'ArrowRight') jump(1);
      else if (e.key === 'ArrowLeft') jump(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const seekAt = (clientX: number) => {
    const r = bar.current?.getBoundingClientRect();
    if (!r) return;
    seek((clientX - r.left) / r.width);
  };

  const Icon = MODE_ICON[point.leg.mode];
  return (
    <motion.section
      aria-label="Route ride"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className={clsx(
        'glass-strong pointer-events-auto absolute z-30 w-[min(680px,calc(100%-32px))] -translate-x-1/2 rounded-2xl p-3 shadow-[0_18px_50px_-12px_rgb(0_0_0/0.6)]',
        STAGE === 'dark' ? 'bg-[rgb(7_11_20/0.95)]' : 'bg-white/95',
      )}
      style={{
        bottom: layout.insets.bottom + GAP,
        left: (layout.free.left + layout.free.right) / 2,
      }}
    >
      <div className="flex items-center gap-3">
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => jump(-1)}
            aria-label="Previous leg"
            className="grid h-8 w-8 max-sm:hidden place-items-center rounded-lg text-muted transition-colors hover:bg-white/10 hover:text-ink"
          >
            <SkipBack size={15} />
          </button>
          <button
            onClick={() => (playing ? pause() : play())}
            aria-label={playing ? 'Pause the ride' : 'Play the ride'}
            className="grid h-9 w-9 place-items-center rounded-full bg-cobalt text-white transition hover:brightness-110"
          >
            {playing ? <Pause size={16} /> : <Play size={16} className="translate-x-px" />}
          </button>
          <button
            onClick={() => jump(1)}
            aria-label="Next leg"
            className="grid h-8 w-8 max-sm:hidden place-items-center rounded-lg text-muted transition-colors hover:bg-white/10 hover:text-ink"
          >
            <SkipForward size={15} />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
              <Icon size={14} style={{ color: modeHex(point.leg.mode) }} aria-hidden />
              <span className="truncate font-semibold text-ink">{point.label}</span>
            </div>
            <span className="num shrink-0 text-[11.5px] text-muted">{formatStamp(point.h).slice(4, 16)} IST</span>
          </div>

          {/* Chapters: one per leg. */}
          <div
            ref={bar}
            role="slider"
            tabIndex={0}
            aria-label="Ride position"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(u * 100)}
            aria-valuetext={`${MODE_WORD[point.leg.mode]} leg ${at.legIndex + 1} of ${schedule.legs.length}, ${Math.round(point.kmFromOrigin)} km from origin`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              seekAt(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons) seekAt(e.clientX);
            }}
            className="group relative mt-2 h-5 cursor-pointer touch-none"
          >
            <div className="absolute inset-x-0 top-[7px] flex h-[6px] gap-[3px]">
              {schedule.legs.map((l, i) => {
                const w = plan.starts[i + 1] - plan.starts[i];
                const fill = Math.max(0, Math.min(1, (u - plan.starts[i]) / w));
                return (
                  <span
                    key={l.id}
                    className="relative h-full overflow-hidden rounded-full bg-white/12"
                    style={{ width: `${w * 100}%` }}
                    title={`${MODE_WORD[l.mode]} · ${Math.round(l.km).toLocaleString('en-IN')} km`}
                  >
                    <span
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{
                        width: `${fill * 100}%`,
                        background: modeHex(l.mode),
                        opacity: i === at.legIndex ? 1 : 0.7,
                      }}
                    />
                  </span>
                );
              })}
            </div>
            <span
              className="absolute top-[2px] h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white shadow-[0_0_0_4px_rgb(106_139_245/0.25)] transition-transform group-active:scale-110"
              style={{
                left: `${u * 100}%`,
                background: modeHex(point.leg.mode),
              }}
            />
          </div>

          <div className="num mt-1 flex justify-between gap-3 text-[11px] text-muted">
            <span>
              {MODE_WORD[point.leg.mode]} · leg {at.legIndex + 1} of {schedule.legs.length}
            </span>
            <span className="max-sm:hidden">
              {Math.round(point.kmFromOrigin).toLocaleString('en-IN')} of {Math.round(point.totalKm).toLocaleString('en-IN')} km · {(point.co2Kg / 1000).toFixed(2)} t CO₂e
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <div className="hud-sunken flex rounded-lg p-0.5 max-sm:hidden" role="radiogroup" aria-label="Ride speed">
            {([1, 2, 4] as const).map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={speed === s}
                onClick={() => setSpeed(s)}
                className={clsx('num h-6 rounded-md px-1.5 text-[11px] font-semibold transition-colors', speed === s ? 'bg-white text-[#0b1220]' : 'text-muted hover:text-ink')}
              >
                {s}×
              </button>
            ))}
          </div>
          <button
            onClick={exit}
            className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] font-semibold text-muted transition-colors hover:bg-white/10 hover:text-ink"
          >
            <X size={12} /> <span className="max-sm:sr-only">End ride</span> <kbd className="num ml-0.5 text-[10.5px] text-subtle max-sm:hidden">Esc</kbd>
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {(ended || free) && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="hairline mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-[12px]">
              <span className="text-muted">
                {ended ? (
                  <>
                    Arrived · <span className="text-ink">{lastEnd.label}</span>
                  </>
                ) : (
                  'Paused while you look around. Play to pick the ride back up.'
                )}
              </span>
              {ended && (
                <span className="flex gap-1.5">
                  {def.twin && (
                    <button
                      onClick={() => diveIntoContainer(selected)}
                      className="flex h-8 items-center gap-1.5 rounded-lg bg-cobalt px-2.5 font-semibold text-white transition hover:brightness-110"
                    >
                      <Box size={13} /> Inside the container
                    </button>
                  )}
                  {street && (
                    <button onClick={() => diveToLive(street.id)} className="hud-raised hud-hover flex h-8 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-ink">
                      <Truck size={13} /> Street level · {street.name}
                    </button>
                  )}
                </span>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
