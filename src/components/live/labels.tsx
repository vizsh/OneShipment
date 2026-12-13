import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { AdditiveBlending, Color, DoubleSide, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';

/**
 * Labels pinned to points in a live scene: a pill with a coloured edge, a stem and a
 * marker pointing at the spot, and (optionally) a pulsing ring on the ground around it,
 * like a dispatcher's annotation. DOM elements register here; one projector inside the
 * Canvas writes their screen positions every frame.
 */

export type LabelTone = 'crimson' | 'amber' | 'emerald' | 'cobalt' | 'gold';

export interface LiveLabel {
  id: string;
  at: [number, number, number];
  title: string;
  detail?: string;
  tone: LabelTone;
  /** Radius of a ground ring, metres. */
  ring?: number;
  /** Follow a moving object instead: called every frame to write the position. */
  track?: (out: Vector3) => void;
}

export const TONE_HEX: Record<LabelTone, string> = {
  crimson: '#ef4444',
  amber: '#f59e0b',
  emerald: '#10b981',
  cobalt: '#60a5fa',
  gold: '#e8b54a',
};

const els = new Map<string, HTMLElement>();

/** Story mode's spotlight: the labels a chapter is about. Others dim; these stay lit at any distance. */
let spot: Set<string> | null = null;
export function setSpotlight(ids: string[] | null) {
  spot = ids && ids.length ? new Set(ids) : null;
}
const pos = new Map<string, Vector3>();

export function LabelLayer({ labels }: { labels: LiveLabel[] }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {labels.map((l) => (
        <div
          key={l.id}
          ref={(el) => {
            if (el) els.set(l.id, el);
            else els.delete(l.id);
          }}
          className="absolute top-0 left-0 will-change-transform"
          style={{ opacity: 0 }}
        >
          <div className="flex -translate-x-1/2 -translate-y-full flex-col items-center">
            <div
              className="max-w-[260px] rounded-lg border border-white/10 bg-[rgb(10_14_26/0.82)] py-1.5 pr-2.5 pl-2 shadow-[0_8px_24px_rgb(0_0_0/0.35)]"
              style={{ borderLeft: `3px solid ${TONE_HEX[l.tone]}` }}
            >
              <div className="text-[12px] leading-tight font-semibold whitespace-nowrap text-white">{l.title}</div>
              {l.detail && <div className="mt-0.5 text-[11px] leading-snug text-white/65">{l.detail}</div>}
            </div>
            <div className="w-px" style={{ height: 'calc(20px + var(--lift, 0px))', background: `linear-gradient(${TONE_HEX[l.tone]}, ${TONE_HEX[l.tone]}55)` }} />
            <svg width="12" height="9" viewBox="0 0 12 9" aria-hidden className="-mt-1">
              <path d="M0 0 L12 0 L6 9 Z" fill={TONE_HEX[l.tone]} />
            </svg>
          </div>
        </div>
      ))}
    </div>
  );
}

const ndc = new Vector3();
const camPos = new Vector3();

/** Who keeps their place when two labels collide: the shipment's own, then alerts, then the rest. */
const RANK: Record<LabelTone, number> = { gold: 0, crimson: 1, amber: 2, cobalt: 3, emerald: 4 };
/** Marker and minimum stem below the pill, px. */
const FOOT = 28;

interface Placed {
  l: LiveLabel;
  el: HTMLElement;
  x: number;
  y: number;
  o: number;
  dist: number;
}

/**
 * Writes every registered label's transform; also pulses the ground rings. Labels that would
 * overlap on screen lift on a longer stem, so each still points at its spot.
 */
export function LabelProjector({ labels }: { labels: LiveLabel[] }) {
  const size = useThree((s) => s.size);
  const last = useRef(new Map<string, string>());
  const dims = useRef(new Map<string, { w: number; h: number }>());
  const frame = useRef(0);
  useMemo(() => {
    for (const l of labels) if (!pos.has(l.id)) pos.set(l.id, new Vector3(...l.at));
    for (const l of labels) pos.get(l.id)!.set(...l.at);
  }, [labels]);
  useFrame(({ camera }) => {
    camera.getWorldPosition(camPos);
    // Pill sizes change only with their text: measure now and then, not every frame.
    const measure = frame.current++ % 45 === 0;
    const items: Placed[] = [];
    for (const l of labels) {
      const el = els.get(l.id);
      const p = pos.get(l.id);
      if (!el || !p) continue;
      if (l.track) l.track(p);
      if (measure || !dims.current.has(l.id)) {
        const pill = el.firstElementChild?.firstElementChild as HTMLElement | null;
        if (pill) dims.current.set(l.id, { w: pill.offsetWidth, h: pill.offsetHeight });
      }
      ndc.copy(p).project(camera);
      const dist = camPos.distanceTo(p);
      const visible = ndc.z < 1 && Math.abs(ndc.x) < 1.15 && Math.abs(ndc.y) < 1.15;
      // Fade far labels so a wide shot is not buried in text.
      let o = visible ? Math.max(0, Math.min(1, 1.6 - dist / 1400)) : 0;
      if (spot) o = spot.has(l.id) ? (visible ? 1 : 0) : o * 0.16;
      items.push({ l, el, x: ((ndc.x + 1) / 2) * size.width, y: ((1 - ndc.y) / 2) * size.height, o, dist });
    }
    items.sort((a, b) => RANK[a.l.tone] - RANK[b.l.tone] || a.dist - b.dist);
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const it of items) {
      const d = dims.current.get(it.l.id) ?? { w: 180, h: 40 };
      let lift = 0;
      // Keep clear of the header bar.
      if (it.y - FOOT - d.h < 72) it.o = 0;
      if (it.o > 0.05) {
        for (let pass = 0; pass < 8; pass++) {
          const x0 = it.x - d.w / 2 - 4;
          const x1 = it.x + d.w / 2 + 4;
          const y1 = it.y - FOOT - lift;
          const y0 = y1 - d.h - 4;
          const hit = boxes.find((b) => x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0);
          if (!hit) {
            boxes.push({ x0, x1, y0, y1 });
            break;
          }
          lift += y1 - hit.y0 + 2;
        }
      }
      const v = `${it.x.toFixed(1)}|${it.y.toFixed(1)}|${it.o.toFixed(2)}|${lift.toFixed(0)}`;
      if (last.current.get(it.l.id) === v) continue;
      last.current.set(it.l.id, v);
      it.el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0)`;
      it.el.style.opacity = String(it.o);
      it.el.style.setProperty('--lift', `${Math.min(lift, 260)}px`);
    }
  });
  return null;
}

/** Pulsing rings on the ground around labelled hazards. */
export function GroundRings({ labels }: { labels: LiveLabel[] }) {
  const rings = labels.filter((l) => l.ring);
  const refs = useRef<(Mesh | null)[]>([]);
  const geo = useMemo(() => new RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), []);
  const mats = useMemo(() => rings.map((l) => new MeshBasicMaterial({ color: new Color(TONE_HEX[l.tone]).multiplyScalar(1.6), transparent: true, opacity: 0.8, side: DoubleSide, depthWrite: false, blending: AdditiveBlending, fog: false })), [rings]);
  useFrame(({ clock }) => {
    rings.forEach((l, i) => {
      const m = refs.current[i];
      if (!m) return;
      const p = pos.get(l.id);
      if (p) m.position.set(p.x, (l.track ? p.y - 4 : l.at[1]) + 0.25, p.z);
      const k = (clock.elapsedTime * 0.6 + i * 0.3) % 1;
      m.scale.setScalar(l.ring! * (0.75 + k * 0.5));
      mats[i].opacity = 0.9 * (1 - k);
    });
  });
  return (
    <>
      {rings.map((l, i) => (
        <mesh
          key={l.id}
          ref={(m) => {
            refs.current[i] = m;
          }}
          geometry={geo}
          material={mats[i]}
          renderOrder={4}
        />
      ))}
    </>
  );
}
