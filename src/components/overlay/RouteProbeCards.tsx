import { useMemo } from 'react';
import { Box, Clock3, Crosshair, Moon, Navigation, Plane, Play, Ship, Sun, TrainFront, Truck, X, type LucideIcon } from 'lucide-react';
import clsx from 'clsx';

import { useAnchorRef } from '@/components/globe/anchors';
import { useCameraMode } from '@/components/globe/cameraMode';
import { diveIntoContainer, diveToLive, liveNear, roadViewFor } from '@/components/globe/dive';
import { probe, probeTip, setProbePinned, useProbeVersion, useRide, type ProbeHit } from '@/components/globe/interact';
import { FLEET } from '@/data/fleet';
import type { ShipmentId } from '@/data/shipment';
import { skyAt } from '@/lib/conditions';
import { formatDuration, formatStamp, hourToDate } from '@/lib/format';
import { journeyPoint, ridePlan, rideParam, type JourneyPoint } from '@/lib/journey';
import { DARK_ARC, MODE_HEX } from '@/lib/palette';
import { STAGE } from '@/lib/stage';
import type { Mode } from '@/data/shipment';
import { useScheduleFor, useShipment, useViewHour } from '@/store/shipment';

/**
 * The route probe's two cards. The hover read-out follows the pointer along any live
 * route; the pinned card hangs from the probe's beam and holds the actions for that
 * point: fly there, set the clock to when the box passes, ride from there, or go down
 * to street level or into the container.
 */

export const MODE_ICON: Record<Mode, LucideIcon> = {
  road: Truck,
  rail: TrainFront,
  sea: Ship,
  air: Plane,
};
export const MODE_WORD: Record<Mode, string> = {
  road: 'Road',
  rail: 'Rail',
  sea: 'Sea',
  air: 'Air',
};
export const modeHex = (m: Mode) => (STAGE === 'dark' ? DARK_ARC[m] : MODE_HEX[m]);

/** Over a busy globe the cards need a near-solid ground to stay readable. */
const SOLID = STAGE === 'dark' ? 'bg-[rgb(7_11_20/0.95)]' : 'bg-white/95';

const km = (n: number) => `${Math.round(n).toLocaleString('en-IN')} km`;
const when = (dh: number) => (Math.abs(dh) < 0.5 ? 'about now' : dh > 0 ? `in ${formatDuration(dh)}` : `${formatDuration(-dh)} ago`);

function usePoint(hit: ProbeHit | null): JourneyPoint | null {
  const id = (hit?.id ?? useShipment.getState().selected) as ShipmentId;
  const schedule = useScheduleFor(id);
  return useMemo(() => (hit ? journeyPoint(schedule, hit.legIndex, hit.f) : null), [hit, schedule]);
}

export function ProbeTip() {
  useProbeVersion();
  const hit = probe.hover;
  const selected = useShipment((s) => s.selected);
  const h = useViewHour();
  const p = usePoint(hit);
  const pinnedHere = hit && probe.pinned && hit.id === probe.pinned.id && hit.legIndex === probe.pinned.legIndex && Math.abs(hit.f - probe.pinned.f) < 0.004;
  const show = !!p && !pinnedHere;
  const Icon = p ? MODE_ICON[p.leg.mode] : Ship;
  return (
    <div
      ref={(el) => {
        probeTip.el = el;
      }}
      role="tooltip"
      className="absolute top-0 left-0 transition-opacity duration-150"
      style={{ opacity: show ? 1 : 0 }}
    >
      {p && hit && (
        <div className={clsx('glass-strong w-[248px] rounded-xl px-3 py-2.5', SOLID)}>
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
            <span className="flex items-center gap-1.5" style={{ color: modeHex(p.leg.mode) }}>
              <Icon size={12} aria-hidden /> {hit.vehicle ? FLEET[hit.id].unit.ref : `${MODE_WORD[p.leg.mode]} · leg ${p.legIndex + 1}`}
            </span>
            <span className="num text-subtle">{hit.id.slice(-4)}</span>
          </div>
          <div className="mt-0.5 truncate text-[12.5px] leading-snug font-semibold text-ink">{p.label}</div>
          <div className="num mt-1 text-[11.5px] text-muted">
            {hit.vehicle ? 'Here at ' : 'Passes here '}
            <span className="text-ink">{formatStamp(p.h).slice(4, 16)}</span> · {when(p.h - h)}
          </div>
          <div className="num mt-0.5 text-[11px] text-subtle">
            {km(p.kmOnLeg)} of {km(p.legKm)} on this leg
          </div>
          <div className="mt-1.5 text-[11px] font-medium" style={{ color: 'var(--tone-text-cobalt)' }}>
            {hit.id !== selected ? `Click to select ${hit.id}` : hit.vehicle ? 'Click for the ways in' : 'Click to pin this point'}
          </div>
        </div>
      )}
    </div>
  );
}

/** Where the point sits on the whole journey, against where the box is now. */
function JourneyStrip({ id, point, boxH }: { id: ShipmentId; point: JourneyPoint; boxH: number }) {
  const schedule = useScheduleFor(id);
  const plan = useMemo(() => ridePlan(schedule), [schedule]);
  const at = rideParam(plan, point.legIndex, point.f);
  // The box's own ride fraction at the view hour.
  let box = 0;
  for (let i = 0; i < schedule.legs.length; i++) {
    const l = schedule.legs[i];
    if (boxH <= l.endH || i === schedule.legs.length - 1) {
      box = rideParam(plan, i, l.endH > l.startH ? Math.max(0, Math.min(1, (boxH - l.startH) / (l.endH - l.startH))) : 0);
      break;
    }
  }
  return (
    <div className="relative mt-2.5 h-4" aria-hidden>
      <div className="absolute inset-x-0 top-[7px] flex h-[3px] gap-[2px] overflow-hidden rounded-full">
        {schedule.legs.map((l, i) => (
          <span
            key={l.id}
            className="h-full"
            style={{
              width: `${(plan.starts[i + 1] - plan.starts[i]) * 100}%`,
              background: modeHex(l.mode),
              opacity: i === point.legIndex ? 1 : 0.45,
            }}
          />
        ))}
      </div>
      <span
        className="absolute top-[3px] h-[11px] w-[11px] -translate-x-1/2 rounded-full border-2 border-white bg-[var(--color-emerald,#1E8A63)] shadow"
        style={{ left: `${box * 100}%` }}
        title="The box"
      />
      <span className="absolute top-0 h-4 w-[2px] -translate-x-1/2 rounded-full bg-ink" style={{ left: `${at * 100}%` }} />
    </div>
  );
}

function Action({ icon: Icon, label, onClick, primary }: { icon: LucideIcon; label: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold transition-colors',
        primary ? 'bg-cobalt text-white hover:brightness-110' : 'hud-raised hud-hover text-ink',
      )}
    >
      <Icon size={13} aria-hidden /> {label}
    </button>
  );
}

export function ProbeCard() {
  useProbeVersion();
  const hit = probe.pinned;
  const ref = useAnchorRef('probe', 330);
  const h = useViewHour();
  const nowH = useShipment((s) => s.nowH);
  const scrub = useShipment((s) => s.scrub);
  const setMode = useCameraMode((s) => s.set);
  const startRide = useRide((s) => s.start);
  const p = usePoint(hit);
  const schedule = useScheduleFor((hit?.id ?? useShipment.getState().selected) as ShipmentId);

  if (!p || !hit) return <div ref={ref} />;
  const def = FLEET[hit.id];
  const Icon = MODE_ICON[p.leg.mode];
  const dh = p.h - h;
  const sky = skyAt(p.lat, p.lon, hourToDate(p.h));
  const near = liveNear(p.lat, p.lon);
  const road = hit.vehicle && (p.leg.mode === 'road' || p.leg.mode === 'rail') ? roadViewFor(hit.id) : null;
  const street = road ?? near;
  const passed = p.h < nowH - 0.25;
  const close = () => setProbePinned(null);

  return (
    <div ref={ref} className="group transition-opacity duration-150">
      <svg className="absolute -top-[34px] left-0 overflow-visible" width="1" height="34" aria-hidden>
        <line x1="0.5" y1="0" x2="0.5" y2="30" stroke={STAGE === 'dark' ? 'rgb(255 255 255 / 0.55)' : 'rgb(15 23 42 / 0.45)'} strokeWidth="1" />
      </svg>
      <div className="pointer-events-auto -translate-x-1/2 -translate-y-[calc(100%+34px)] group-data-[flip=1]:-translate-x-[calc(100%-24px)]">
        <section aria-label="Point on the route" className={clsx('glass-strong w-[304px] rounded-2xl p-3 shadow-[0_18px_50px_-12px_rgb(0_0_0/0.6)]', SOLID)}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: modeHex(p.leg.mode) }}>
                <Icon size={12} aria-hidden /> {MODE_WORD[p.leg.mode]} · leg {p.legIndex + 1} of {schedule.legs.length}
                {hit.vehicle && <span className="num text-subtle">· {def.unit.ref}</span>}
              </div>
              <h2 className="mt-0.5 truncate text-[13.5px] leading-snug font-semibold text-ink">{p.label}</h2>
            </div>
            <button
              onClick={close}
              aria-label="Close"
              className="-mt-1 -mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-white/10 hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>

          <div className="hud-sunken mt-2.5 rounded-xl px-2.5 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] text-muted">{hit.vehicle ? 'The box is here at' : passed ? 'The box passed here' : 'The box passes here'}</span>
              <span
                className="num text-[11px] font-semibold"
                style={{
                  color: `var(--tone-text-${dh > 0.25 ? 'cobalt' : 'slate'})`,
                }}
              >
                {when(dh)}
              </span>
            </div>
            <div className="num mt-0.5 text-[15px] font-semibold text-ink">{formatStamp(p.h)} IST</div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
              {sky.day ? <Sun size={12} className="text-[#E7A51C]" /> : <Moon size={12} className="text-[#a9c0ff]" />}
              {sky.day ? 'Daylight there then' : 'Night there then'}
            </div>
            <JourneyStrip id={hit.id} point={p} boxH={h} />
          </div>

          <dl className="mt-2.5 grid grid-cols-3 gap-2 text-[11px]">
            <div>
              <dt className="text-muted">From origin</dt>
              <dd className="num mt-0.5 text-[12.5px] font-semibold text-ink">{km(p.kmFromOrigin)}</dd>
            </div>
            <div>
              <dt className="text-muted">Still to go</dt>
              <dd className="num mt-0.5 text-[12.5px] font-semibold text-ink">{km(p.totalKm - p.kmFromOrigin)}</dd>
            </div>
            <div>
              <dt className="text-muted">CO₂e so far</dt>
              <dd className="num mt-0.5 text-[12.5px] font-semibold text-ink">{(p.co2Kg / 1000).toFixed(2)} t</dd>
            </div>
          </dl>

          {hit.vehicle && (
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {def.twin && <Action primary icon={Box} label="Inside the container" onClick={() => diveIntoContainer(hit.id)} />}
              {street && (
                <Action
                  primary={!def.twin}
                  icon={street.kind === 'port' ? Ship : Truck}
                  label={street.kind === 'port' ? 'Into the terminal' : 'Ride with the truck'}
                  onClick={() => diveToLive(street.id)}
                />
              )}
              <Action
                icon={Navigation}
                label="Chase it"
                onClick={() => {
                  close();
                  setMode('chase');
                }}
              />
              <Action
                icon={Play}
                label="Ride from here"
                onClick={() => {
                  close();
                  startRide(rideParam(ridePlan(schedule), p.legIndex, p.f));
                }}
              />
            </div>
          )}
          {!hit.vehicle && (
            <div className="mt-3 grid grid-cols-3 gap-1.5">
              <Action icon={Crosshair} label="Fly here" onClick={() => setMode('place', { lat: p.lat, lon: p.lon })} />
              <Action icon={Clock3} label="Clock to then" onClick={() => scrub(p.h)} />
              <Action
                icon={Play}
                label="Ride"
                onClick={() => {
                  close();
                  startRide(rideParam(ridePlan(schedule), p.legIndex, p.f));
                }}
              />
              {street && (
                <div className="col-span-3">
                  <button
                    onClick={() => diveToLive(street.id)}
                    className="flex h-9 w-full items-center justify-between gap-2 rounded-lg bg-cobalt px-3 text-[12px] font-semibold text-white transition hover:brightness-110"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {street.kind === 'port' ? <Ship size={13} /> : <Truck size={13} />}
                      <span className="truncate">Street level · {street.name}</span>
                    </span>
                    <span className="text-white/70">3D</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
