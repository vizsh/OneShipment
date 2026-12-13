import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3 } from 'three';

import { BASE_ALT, getRoute, vectorAt } from '@/lib/route';
import { STAGE } from '@/lib/stage';
import { anchor } from './anchors';
import { frame } from './frame';
import { probe, type ProbeHit } from './interact';

/**
 * The route probe: a ring lying on the ground, a beam standing out of it and a pulse,
 * placed wherever the pointer touches a live route (dim) and where a point has been
 * pinned (bright, with its card anchored to the top of the beam). It holds the same size
 * on screen from orbit down to port scale.
 */

const Z = new Vector3(0, 0, 1);
const DARK = STAGE === 'dark';
const RING = DARK ? '#8FB0FF' : '#2747B8';
const CORE = DARK ? '#FFFFFF' : '#2747B8';

const tmp = new Vector3();
const cam = new Vector3();
const q = new Quaternion();

/** World position of a probe hit, on the arc as drawn (ground legs sink to the surface as the camera closes in). */
export function probePosition(h: ProbeHit, out: Vector3): boolean {
  const track = frame.tracks[h.id];
  if (!track) return false;
  if (h.vehicle) {
    out.copy(track.position);
    return true;
  }
  const leg = track.schedule.legs[h.legIndex];
  if (!leg) return false;
  const ground = leg.mode === 'road' || leg.mode === 'rail';
  const scale = ground ? (1 + frame.groundLift) / (1 + BASE_ALT[leg.mode]) : 1;
  vectorAt(getRoute(leg.routeId), h.f, out).multiplyScalar(scale);
  return true;
}

/** True while `p` faces the camera (above its horizon). */
function facing(p: Vector3, camPos: Vector3): boolean {
  tmp.copy(camPos).sub(p);
  return tmp.dot(p) > 0;
}

function Marker({ which }: { which: 'hover' | 'pinned' }) {
  const group = useRef<Group>(null);
  const pulse = useRef<Mesh>(null);
  const beam = useRef<Mesh>(null);
  const pinned = which === 'pinned';

  const geo = useMemo(
    () => ({
      ring: new RingGeometry(1.35, 1.75, 64),
      halo: new RingGeometry(1.75, 2.05, 64),
      core: new SphereGeometry(0.55, 20, 14),
      // Along +Z once rotated, from the ground up.
      beam: new CylinderGeometry(0.09, 0.22, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    }),
    [],
  );
  const mat = useMemo(() => {
    const m = (color: string, opacity: number, additive = false) =>
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        side: DoubleSide,
        blending: additive && DARK ? AdditiveBlending : undefined,
      });
    return {
      ring: m(RING, pinned ? 0.95 : 0.7),
      halo: m(RING, 0.5, true),
      core: m(CORE, 1),
      beam: m(RING, pinned ? 0.55 : 0.3, true),
    };
  }, [pinned]);

  useFrame(({ camera, clock }) => {
    const g = group.current;
    if (!g) return;
    const h = pinned ? probe.pinned : probe.hover;
    const a = pinned ? anchor('probe') : null;
    // The hover marker steps aside where the pinned one already stands.
    const dup = !pinned && h && probe.pinned && h.id === probe.pinned.id && h.legIndex === probe.pinned.legIndex && Math.abs(h.f - probe.pinned.f) < 0.004;
    const at = pinned ? probe.pinnedAt : probe.hoverAt;
    if (!h || dup || !probePosition(h, at)) {
      g.visible = false;
      if (a) a.opacity = 0;
      return;
    }
    camera.getWorldPosition(cam);
    const seen = facing(at, cam);
    g.visible = seen;
    if (a) {
      a.priority = 0;
      a.opacity = seen ? 1 : 0;
    }
    if (!seen) return;

    // Constant screen size: scale with distance to the camera.
    const s = cam.distanceTo(at) * (pinned ? 0.0105 : 0.0085);
    g.position.copy(at);
    q.setFromUnitVectors(Z, tmp.copy(at).normalize());
    g.quaternion.copy(q);
    g.scale.setScalar(s);
    g.renderOrder = 20;

    const t = clock.elapsedTime;
    const k = (t * (pinned ? 0.7 : 1.1)) % 1;
    if (pulse.current) {
      pulse.current.scale.setScalar(1 + k * 2.2);
      (pulse.current.material as MeshBasicMaterial).opacity = (1 - k) * (pinned ? 0.55 : 0.35);
    }
    if (beam.current) beam.current.scale.set(1, 1, pinned ? 9 + Math.sin(t * 2.4) * 0.6 : 5);

    // The card is anchored to the point itself and lifted on screen, whatever the view.
    if (a) a.position.copy(at);
  });

  return (
    <group ref={group} visible={false}>
      <mesh geometry={geo.ring} material={mat.ring} renderOrder={21} />
      <mesh ref={pulse} geometry={geo.halo} material={mat.halo} renderOrder={21} />
      <mesh geometry={geo.core} material={mat.core} renderOrder={22} />
      <mesh ref={beam} geometry={geo.beam} material={mat.beam} renderOrder={21} />
    </group>
  );
}

export function RouteProbe() {
  return (
    <>
      <Marker which="hover" />
      <Marker which="pinned" />
    </>
  );
}
