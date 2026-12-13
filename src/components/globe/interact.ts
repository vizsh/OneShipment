import { useSyncExternalStore } from 'react';
import { Vector3 } from 'three';
import { create } from 'zustand';

import type { ShipmentId } from '@/data/shipment';

/**
 * State for the globe's 3D interactions: the route probe, the route ride and the dive
 * into a street-level view. Module state where it changes at pointer or frame rate, a
 * small zustand store where the HUD needs to re-render.
 */

// --- Route probe ------------------------------------------------------------------

/** A point on a live shipment's route, or its vehicle. */
export interface ProbeHit {
  id: ShipmentId;
  legIndex: number;
  /** Ground fraction along the leg. */
  f: number;
  vehicle: boolean;
}

export const probe = {
  /** Under the pointer now. */
  hover: null as ProbeHit | null,
  /** Clicked and held, with its card open. */
  pinned: null as ProbeHit | null,
  /** World position of each, written by the 3D layer so the HUD can follow it. */
  hoverAt: new Vector3(),
  pinnedAt: new Vector3(),
};

/** The hover card's element, moved straight from the picker so following the pointer costs no render. */
export const probeTip = { el: null as HTMLElement | null };

const listeners = new Set<() => void>();
let version = 0;
const notify = () => {
  version++;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Hover moves continuously; subscribers hear about it in steps of 0.2% of a leg. */
export function setProbeHover(h: ProbeHit | null) {
  const a = probe.hover;
  const same = a === h || (a && h && a.id === h.id && a.legIndex === h.legIndex && a.vehicle === h.vehicle && Math.abs(a.f - h.f) < 0.002);
  if (same) return;
  probe.hover = h;
  notify();
}

export function setProbePinned(h: ProbeHit | null) {
  probe.pinned = h;
  notify();
}

/** Re-renders on every probe change; read `probe` for the values. */
export function useProbeVersion() {
  return useSyncExternalStore(subscribe, () => version);
}

// --- Route ride ---------------------------------------------------------------------

/**
 * The cinematic ride along the selected shipment's route. `u` is the ride fraction,
 * 0 at the origin and 1 at delivery; the camera rig advances it every frame and mirrors
 * it into the store a few times a second for the HUD.
 */
export const ride = {
  u: 0,
  /** Seconds the camera holds at the start, so the swoop down lands before the ride moves. */
  hold: 0,
};

/** Seconds for the whole ride at 1×. */
export const RIDE_SECONDS = 42;

interface RideState {
  active: boolean;
  playing: boolean;
  /** Set when the user grabs the camera: the ride pauses and leaves the camera alone. */
  free: boolean;
  speed: 1 | 2 | 4;
  u: number;
  start: (u?: number) => void;
  play: () => void;
  pause: (free?: boolean) => void;
  seek: (u: number) => void;
  setSpeed: (s: 1 | 2 | 4) => void;
  stop: () => void;
  /** Rig only: mirror the precise ride position into the store. */
  sync: (u: number, playing: boolean) => void;
}

export const useRide = create<RideState>((set, get) => ({
  active: false,
  playing: false,
  free: false,
  speed: 1,
  u: 0,
  start: (u = 0) => {
    ride.u = u;
    ride.hold = 1.1;
    set({ active: true, playing: true, free: false, u });
  },
  play: () => {
    if (ride.u >= 1) ride.u = 0;
    ride.hold = get().free ? 0.6 : 0;
    set({ playing: true, free: false, u: ride.u });
  },
  pause: (free = false) => set({ playing: false, free: free || get().free }),
  seek: (u) => {
    ride.u = Math.max(0, Math.min(1, u));
    set({ u: ride.u, free: false });
  },
  setSpeed: (speed) => set({ speed }),
  stop: () => set({ active: false, playing: false, free: false }),
  sync: (u, playing) => set({ u, playing }),
}));

// --- Dive into a street-level view ------------------------------------------------

export type DivePhase = 'idle' | 'falling' | 'closing' | 'opening';

interface DiveState {
  phase: DivePhase;
  /** What is waiting at the bottom: "Mumbai–Pune Expressway", "JNPT · Nhava Sheva". */
  label: string;
  sub: string;
  set: (phase: DivePhase, label?: string, sub?: string) => void;
}

export const useDive = create<DiveState>((set) => ({
  phase: 'idle',
  label: '',
  sub: '',
  set: (phase, label, sub) => set((s) => ({ phase, label: label ?? s.label, sub: sub ?? s.sub })),
}));

/** The camera rig's flight, exposed so a dive can fall onto any point. Set by CameraRig. */
export const rig = {
  fly: null as null | ((pos: Vector3, target: Vector3, surface: boolean, onDone?: () => void, minDuration?: number) => void),
};
