import { LIVE_BY_ID, LIVE_VIEWS, type LiveView } from '@/data/liveViews';
import type { ShipmentId } from '@/data/shipment';
import { haversineKm, latLonToVector3 } from '@/lib/geo';
import { useShipment } from '@/store/shipment';
import { hang } from './CameraRig';
import { rig, setProbePinned, useDive, useRide } from './interact';

/**
 * The dives: from the globe down into a 3D view of the same place.
 *
 * - Street level (a port terminal or a highway stretch): the camera falls onto the place,
 *   an iris closes over the globe, and the live scene opens out of it.
 * - Inside the container: the existing cargo-twin dive, from the box's own marker.
 */

/** The live view nearest a point, if one is within `km`. */
export function liveNear(lat: number, lon: number, km = 160): LiveView | null {
  let best: LiveView | null = null;
  let bestD = km;
  for (const v of LIVE_VIEWS) {
    const d = haversineKm([lat, lon], v.at);
    if (d < bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

/** The road view that follows this shipment's own truck, if there is one. */
export function roadViewFor(id: ShipmentId): LiveView | null {
  return LIVE_VIEWS.find((v) => v.kind === 'road' && v.shipment === id) ?? null;
}

const IRIS_MS = 440;
const OPEN_MS = 650;

export function diveToLive(id: string) {
  const v = LIVE_BY_ID[id];
  const dive = useDive.getState();
  if (!v || dive.phase !== 'idle') return;
  if (useRide.getState().active) useRide.getState().stop();
  setProbePinned(null);
  dive.set('falling', v.name, v.kind === 'port' ? `${v.sub} · street level` : `${v.sub} · on the road`);

  const st = useShipment.getState();
  const quick = st.motionPaused;
  const land = () => {
    useDive.getState().set('closing');
    window.setTimeout(
      () => {
        useShipment.getState().enterLive(id);
        useDive.getState().set('opening');
        window.setTimeout(() => useDive.getState().set('idle'), quick ? 0 : OPEN_MS);
      },
      quick ? 0 : IRIS_MS,
    );
  };
  const target = latLonToVector3(v.at[0], v.at[1], 1);
  if (!rig.fly || quick) land();
  else rig.fly(hang(target, 0.011, 58), target, true, land, 1.3);
}

export function diveIntoContainer(id: ShipmentId) {
  const st = useShipment.getState();
  if (useRide.getState().active) useRide.getState().stop();
  setProbePinned(null);
  if (st.selected !== id) st.selectShipment(id);
  // Without a twin (air freight) startDive says why instead.
  useShipment.getState().startDive();
}

// Dev-only: lets the smoke test run a dive and watch its phases.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __dive: unknown }).__dive = {
    toLive: diveToLive,
    phase: () => useDive.getState().phase,
    rig: () => rig.fly !== null,
  };
}
