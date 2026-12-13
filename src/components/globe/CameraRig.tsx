import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls, CameraControlsImpl } from '@react-three/drei';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';

import { FLEET, type Zone } from '@/data/fleet';
import { latLonToVector3 } from '@/lib/geo';
import { rideAt, ridePlan, type RidePlan } from '@/lib/journey';
import { BASE_ALT, getRoute, vectorAt } from '@/lib/route';
import { timeAtFraction, type Schedule } from '@/lib/schedule';
import { useShipment } from '@/store/shipment';
import { useCameraMode } from './cameraMode';
import { frame } from './frame';
import { ride, RIDE_SECONDS, rig, useRide } from './interact';

const { ACTION } = CameraControlsImpl;

/**
 * Camera zones, one per stakeholder lens.
 *
 * Global zones orbit the planet's centre. Port-scale zones orbit a point on the
 * surface, looking in from the south at an oblique angle so pillars and arcs read as
 * 3D objects rather than a map.
 */
type Pose = Pick<Zone, 'cam' | 'camR' | 'target'>;

const INTRO: Pose = { cam: [14, 62], camR: 4.6, target: null };
const tmpTarget = new Vector3();
const tmpPos = new Vector3();
const tmpTurn = new Quaternion();

/**
 * The route ride's camera height above the route, by mode, in globe radii: low enough on
 * a road to read the country it crosses, high enough at sea to see the coast ahead.
 */
const RIDE_ALT = { road: 0.016, rail: 0.022, sea: 0.12, air: 0.16 } as const;
const RIDE_TILT = (54 * Math.PI) / 180;
const plans = new WeakMap<Schedule, RidePlan>();
const planOf = (s: Schedule) => {
  let p = plans.get(s);
  if (!p) {
    p = ridePlan(s);
    plans.set(s, p);
  }
  return p;
};
const rp = new Vector3();
const ra = new Vector3();
const rb = new Vector3();
const rn = new Vector3();
const rt = new Vector3();
const goalPos = new Vector3();
const goalTarget = new Vector3();

/** Moves `cur` toward `goal` by `k`, turning about the planet's centre so it never cuts through it. */
function swing(cur: Vector3, goal: Vector3, k: number) {
  const r = cur.length() + (goal.length() - cur.length()) * k;
  const a = cur.clone().normalize();
  const b = goal.clone().normalize();
  const om = a.angleTo(b);
  if (om > 1e-6) {
    const s = Math.sin(om);
    a.multiplyScalar(Math.sin((1 - k) * om) / s).addScaledVector(b, Math.sin(k * om) / s);
  }
  cur.copy(a.normalize().multiplyScalar(r));
}

/** Where the camera hangs relative to a surface point: `dist` out, `tilt` degrees off vertical, to the south. */
export function hang(target: Vector3, dist: number, tiltDeg: number): Vector3 {
  const n = target.clone().normalize();
  const north = new Vector3(0, 1, 0).sub(n.clone().multiplyScalar(n.y)).normalize();
  const t = (tiltDeg * Math.PI) / 180;
  return target.clone().addScaledVector(n, dist * Math.cos(t)).addScaledVector(north, -dist * Math.sin(t));
}

/**
 * How close the camera may get. Orbiting the planet's centre it can come down to about
 * 20 km; orbiting a surface point it can come within about 16 km of it. Both are
 * above the surface, so the camera never clips into the globe.
 */
const MIN_CENTRE_DISTANCE = 1.0032;
const MIN_SURFACE_DISTANCE = 0.0025;

interface Flight {
  p0: Vector3;
  p1: Vector3;
  t0: Vector3;
  t1: Vector3;
  rc: number;
  elapsed: number;
  duration: number;
  surface: boolean;
  onDone?: () => void;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function zonePose(z: Pose): { pos: Vector3; target: Vector3 } {
  return {
    pos: latLonToVector3(z.cam[0], z.cam[1], z.camR),
    target: z.target ? latLonToVector3(z.target[0], z.target[1], 1) : new Vector3(),
  };
}

export function CameraRig() {
  const controlsRef = useRef<CameraControlsImpl>(null);
  const flight = useRef<Flight | null>(null);
  const idle = useRef({ since: 0, sway: 0, active: false });
  const camera = useThree((s) => s.camera);

  const role = useShipment((s) => s.role);
  const selected = useShipment((s) => s.selected);
  const nonce = useShipment((s) => s.flightNonce);
  const twin = useShipment((s) => s.twin);
  const focus = useShipment((s) => s.focus);
  const modeNonce = useCameraMode((s) => s.nonce);
  /** Chase and overhead: the camera rides along with the box once the flight lands. */
  const following = useRef(false);

  const fly = (pos: Vector3, target: Vector3, surface: boolean, onDone?: () => void, minDuration = 1.5) => {
    const c = controlsRef.current;
    if (!c) return;
    const p0 = c.getPosition(new Vector3());
    const t0 = c.getTarget(new Vector3());
    const angle = p0.clone().normalize().angleTo(pos.clone().normalize());
    const r0 = p0.length();
    const r1 = pos.length();
    // Lift mid-flight in proportion to how far round the planet the camera travels,
    // so a long hop arcs over the globe instead of skimming its surface.
    const rc = Math.min(3.4, Math.max((r0 + r1) / 2, 1 + angle * 1.25, Math.min(r0, r1) + angle * 0.6));

    // Relax constraints for the flight; the destination zone sets its own.
    c.minDistance = 0.004;
    c.maxDistance = 12;
    c.minPolarAngle = 0;
    c.maxPolarAngle = Math.PI;
    c.minAzimuthAngle = -Infinity;
    c.maxAzimuthAngle = Infinity;

    flight.current = {
      p0,
      p1: pos,
      t0,
      t1: target,
      rc,
      elapsed: 0,
      // With motion paused (and so under prefers-reduced-motion) a flight is a short cut.
      duration: useShipment.getState().motionPaused ? 0.35 : Math.min(2.6, minDuration + angle * 1.1 + Math.abs(Math.log(r1 / r0)) * 0.25),
      surface,
      onDone,
    };
    idle.current.active = false;
  };

  const settle = (surface: boolean) => {
    const c = controlsRef.current;
    if (!c) return;
    if (surface) {
      const d = c.distance;
      c.minDistance = Math.min(d, MIN_SURFACE_DISTANCE);
      c.maxDistance = d * 6;
      // Keep the camera well above the local horizon when orbiting a surface point.
      const p = c.polarAngle;
      const a = c.azimuthAngle;
      c.minPolarAngle = Math.max(0.02, p - 0.42);
      c.maxPolarAngle = Math.min(Math.PI - 0.02, p + 0.42);
      c.minAzimuthAngle = a - 0.55;
      c.maxAzimuthAngle = a + 0.55;
    } else {
      c.minDistance = MIN_CENTRE_DISTANCE;
      c.maxDistance = 6;
      c.minPolarAngle = 0.05;
      c.maxPolarAngle = Math.PI - 0.05;
      c.minAzimuthAngle = -Infinity;
      c.maxAzimuthAngle = Infinity;
    }
    idle.current = { since: performance.now(), sway: 0, active: !surface };
  };

  // A dive from the HUD falls through the same flight.
  useEffect(() => {
    rig.fly = fly;
    return () => {
      rig.fly = null;
    };
  });

  // The route ride: free the camera while it runs; give the clock back to LIVE when it ends.
  const rideOn = useRide((s) => s.active);
  const rideCam = useRef({ pos: new Vector3(), target: new Vector3(), alt: 0.1, init: false, lastSync: 0 });
  const wasRiding = useRef(false);
  useEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    if (rideOn) {
      flight.current = null;
      following.current = false;
      idle.current.active = false;
      rideCam.current.init = false;
      c.minDistance = 0.004;
      c.maxDistance = 12;
      c.minPolarAngle = 0;
      c.maxPolarAngle = Math.PI;
      c.minAzimuthAngle = -Infinity;
      c.maxAzimuthAngle = Infinity;
    } else if (wasRiding.current) {
      useShipment.getState().scrub(null);
      settle(c.getTarget(new Vector3()).lengthSq() > 0.25);
    }
    wasRiding.current = rideOn;
  }, [rideOn]);
  // Another shipment ends the ride.
  useEffect(() => {
    if (useRide.getState().active) useRide.getState().stop();
  }, [selected]);

  // Input bindings: rotate and dolly only. Truck would drag the orbit centre off the
  // globe and there is no good way back from that.
  useLayoutEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    c.mouseButtons.right = ACTION.NONE;
    c.mouseButtons.middle = ACTION.DOLLY;
    c.touches.two = ACTION.TOUCH_DOLLY;
    c.touches.three = ACTION.NONE;
    c.dollyToCursor = false;

    // Open from deep space and fly in, so the first frame already has motion in it.
    const intro = zonePose(INTRO);
    c.setLookAt(intro.pos.x, intro.pos.y, intro.pos.z, 0, 0, 0, false);

    const cancel = () => {
      // Grabbing the camera mid-ride pauses the ride and hands the camera over.
      const R = useRide.getState();
      if (R.active && !R.free) R.pause(true);
      if (flight.current && !flight.current.onDone) {
        flight.current = null;
        settle(c.getTarget(new Vector3()).lengthSq() > 0.25);
      }
      idle.current.active = false;
    };
    c.addEventListener('controlstart', cancel);
    return () => c.removeEventListener('controlstart', cancel);
  }, []);

  // Role lens -> fly to that stakeholder's zone.
  useEffect(() => {
    if (useShipment.getState().twin !== 'closed') return;
    // Role lenses are per shipment: the Broker's zone for 0494 is the Mundra customs
    // yard, for 0519 the Bengaluru air cargo terminal.
    const z = FLEET[selected].zones[role];
    const { pos, target } = zonePose(z);
    following.current = false;
    if (useCameraMode.getState().mode !== 'corridor') useCameraMode.setState({ mode: 'corridor', at: null });
    fly(pos, target, z.target !== null, undefined, nonce === 0 ? 2.2 : 1.5);
  }, [role, nonce, selected]);

  // The watch panel's camera buttons.
  useEffect(() => {
    if (modeNonce === 0 || useShipment.getState().twin !== 'closed') return;
    if (useRide.getState().active) useRide.getState().stop();
    const { mode, at } = useCameraMode.getState();
    following.current = false;
    if (mode === 'corridor') {
      const { pos, target } = zonePose({ ...FLEET[useShipment.getState().selected].zones.forwarder, target: null });
      fly(pos, target, false);
      return;
    }
    const target = mode === 'place' && at ? latLonToVector3(at.lat, at.lon, 1) : frame.position.clone().normalize();
    const pos = mode === 'overhead' ? hang(target, 0.42, 1.5) : mode === 'chase' ? hang(target, 0.3, 60) : hang(target, 0.36, 46);
    fly(pos, target, true, undefined, 1.2);
    if (mode !== 'place') following.current = true;
  }, [modeNonce]);

  // Watch-list shipment tracked from the Shipments dashboard -> fly to its corridor.
  useEffect(() => {
    if (!focus || useShipment.getState().twin !== 'closed') return;
    const { pos, target } = zonePose({ cam: focus.cam, camR: focus.camR, target: null });
    fly(pos, target, false);
  }, [focus]);

  // Dev-only: fly to any surface point, for the smoke test and for inspecting dioramas.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __flyTo: unknown }).__flyTo = (lat: number, lon: number, dist = 0.012, tiltDeg = 42) => {
      const target = latLonToVector3(lat, lon, 1);
      const n = target.clone().normalize();
      const north = new Vector3(0, 1, 0).sub(n.clone().multiplyScalar(n.y)).normalize();
      const t = (tiltDeg * Math.PI) / 180;
      const pos = target.clone().addScaledVector(n, dist * Math.cos(t)).addScaledVector(north, -dist * Math.sin(t));
      fly(pos, target, true);
    };
  });

  // Orbital-to-container dive: fall onto the cargo marker, then hand over to the twin.
  useEffect(() => {
    if (twin !== 'diving') return;
    const p = frame.position.clone();
    const n = p.clone().normalize();
    const south = new Vector3(0, -1, 0).sub(n.clone().multiplyScalar(-n.y)).normalize();
    const pos = p.clone().addScaledVector(n, 0.012).addScaledVector(south, 0.006);
    fly(pos, p, true, () => useShipment.getState().finishDive(), 1.1);
  }, [twin]);

  useFrame((_, dt) => {
    const c = controlsRef.current;
    const f = flight.current;
    if (!c) return;

    if (f) {
      // Wall-clock based, so a slow device lands on time rather than in slow motion.
      f.elapsed += Math.min(dt, 0.25);
      const t = Math.min(1, f.elapsed / f.duration);
      const e = ease(t);
      const dir = f.p0.clone().normalize();
      const d1 = f.p1.clone().normalize();
      // Slerp the camera's direction from the planet centre, so it travels along a
      // great circle and never cuts through the globe.
      const omega = dir.angleTo(d1);
      if (omega > 1e-5) {
        const s = Math.sin(omega);
        dir.multiplyScalar(Math.sin((1 - e) * omega) / s).addScaledVector(d1, Math.sin(e * omega) / s);
      }
      const r0 = f.p0.length();
      const r1 = f.p1.length();
      const r = (1 - e) * (1 - e) * r0 + 2 * e * (1 - e) * f.rc + e * e * r1;
      const pos = dir.multiplyScalar(r);
      const tgt = f.t0.clone().lerp(f.t1, ease(Math.min(1, t * 1.08)));
      c.setLookAt(pos.x, pos.y, pos.z, tgt.x, tgt.y, tgt.z, false);
      if (t >= 1) {
        flight.current = null;
        settle(f.surface);
        f.onDone?.();
      }
      return;
    }

    // The route ride: hang behind and above the route, look a little ahead, and let the
    // shipment's own clock follow, so the box rides with the camera.
    const R = useRide.getState();
    if (R.active) {
      const st = useShipment.getState();
      const track = frame.tracks[st.selected];
      if (!track) return;
      const sched = track.schedule;
      const plan = planOf(sched);
      const step = Math.min(dt, 0.1);
      if (R.playing && !R.free) {
        if (ride.hold > 0) ride.hold -= step;
        else ride.u = Math.min(1, ride.u + (step * R.speed) / RIDE_SECONDS);
      }
      const at = rideAt(plan, ride.u);
      const leg = sched.legs[at.legIndex];
      const g = getRoute(leg.routeId);
      const ground = leg.mode === 'road' || leg.mode === 'rail';
      const scale = ground ? (1 + frame.groundLift) / (1 + BASE_ALT[leg.mode]) : 1;
      const dF = Math.min(0.05, Math.max(0.0015, 60 / Math.max(1, g.km)));
      vectorAt(g, at.f, rp).multiplyScalar(scale);
      vectorAt(g, Math.min(1, at.f + dF), ra).multiplyScalar(scale);
      vectorAt(g, Math.max(0, at.f - dF), rb).multiplyScalar(scale);
      rn.copy(rp).normalize();
      rt.copy(ra).sub(rb);
      rt.addScaledVector(rn, -rt.dot(rn));
      if (rt.lengthSq() < 1e-12) rt.set(0, 1, 0).addScaledVector(rn, -rn.y);
      rt.normalize();

      const rc = rideCam.current;
      if (!rc.init) {
        c.getPosition(rc.pos);
        c.getTarget(rc.target);
        rc.alt = RIDE_ALT[leg.mode];
        rc.init = true;
      }
      rc.alt += (RIDE_ALT[leg.mode] - rc.alt) * (1 - Math.exp(-step * 1.1));
      goalPos.copy(rp).addScaledVector(rn, rc.alt * Math.cos(RIDE_TILT)).addScaledVector(rt, -rc.alt * Math.sin(RIDE_TILT));
      goalTarget.copy(rp).addScaledVector(rt, rc.alt * 0.4);

      if (!R.free) {
        const k = 1 - Math.exp(-step * (st.motionPaused ? 12 : 2.6));
        swing(rc.pos, goalPos, k);
        rc.target.lerp(goalTarget, k);
        c.setLookAt(rc.pos.x, rc.pos.y, rc.pos.z, rc.target.x, rc.target.y, rc.target.z, false);
      } else {
        // Handed over: pick up from wherever the user leaves the camera.
        c.getPosition(rc.pos);
        c.getTarget(rc.target);
      }

      const now = performance.now();
      const ended = ride.u >= 1 && R.playing;
      if (now - rc.lastSync > 110 || ended) {
        rc.lastSync = now;
        R.sync(ride.u, R.playing && ride.u < 1);
        st.scrub(timeAtFraction(leg.segs, at.f));
      }
      return;
    }

    // Riding along: turn the whole rig about the planet's centre by however far the box has
    // moved, so the user's own orbit and zoom are kept.
    if (following.current) {
      c.getTarget(tmpTarget);
      const n0 = tmpTarget.clone().normalize();
      const n1 = frame.position.clone().normalize();
      const a = n0.angleTo(n1);
      if (a > 1e-6) {
        tmpTurn.setFromUnitVectors(n0, n1);
        c.getPosition(tmpPos).applyQuaternion(tmpTurn);
        tmpTarget.applyQuaternion(tmpTurn);
        c.minAzimuthAngle = -Infinity;
        c.maxAzimuthAngle = Infinity;
        c.minPolarAngle = 0.02;
        c.maxPolarAngle = Math.PI - 0.02;
        c.setLookAt(tmpPos.x, tmpPos.y, tmpPos.z, tmpTarget.x, tmpTarget.y, tmpTarget.z, false);
      }
    }

    // Sensitivity follows altitude. Orbiting the centre, a drag or a wheel notch scales
    // with height above the ground, so the surface moves at a steady screen speed from
    // orbit right down to the port terminals instead of lurching at low altitude.
    const surfaceTarget = c.getTarget(tmpTarget).lengthSq() > 0.25;
    const alt = Math.max(0.0005, camera.position.length() - 1);
    const rotate = surfaceTarget ? 0.6 : Math.min(0.6, Math.max(0.004, alt * 0.3));
    c.azimuthRotateSpeed = rotate;
    c.polarRotateSpeed = rotate;
    c.dollySpeed = surfaceTarget ? 0.45 : Math.min(0.45, Math.max(0.025, alt * 0.75));

    // Idle sway on the global zones: a slow breath, never a spin, so the corridor
    // stays framed while the scene still feels alive.
    const i = idle.current;
    if (i.active && !useShipment.getState().motionPaused && alt > 1.2 && performance.now() - i.since > 2500) {
      const t = (performance.now() - i.since - 2500) / 1000;
      const target = Math.sin((t / 46) * Math.PI * 2) * 0.09;
      c.rotate(target - i.sway, 0, false);
      i.sway = target;
    }
  });

  return (
    <CameraControls
      ref={controlsRef}
      makeDefault
      camera={camera as PerspectiveCamera}
      smoothTime={0.28}
      draggingSmoothTime={0.12}
      dollySpeed={0.45}
      azimuthRotateSpeed={0.6}
      polarRotateSpeed={0.6}
    />
  );
}
