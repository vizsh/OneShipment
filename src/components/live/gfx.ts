/**
 * Graphics levels for the live views, so a scene that a laptop GPU cannot carry steps down
 * instead of going black.
 *
 * - `high`: shadows from a 4k map, ambient occlusion, bloom, 4× MSAA, up to 1.5× pixel density.
 * - `balanced`: shadows from a 1k map, bloom, 2× MSAA, at 1× pixel density. No ambient occlusion.
 * - `fast`: no shadows and no post-processing chain (tone mapping is done by the renderer,
 *   antialiasing by the browser), at 1× pixel density.
 *
 * The starting level comes from the GPU's name: software renderers start on `fast`,
 * integrated GPUs on `balanced`, the rest on `high`. The view then steps down on its own
 * when the driver resets, a shader fails, the composer returns a black frame, or the frame
 * rate is too low, and remembers that for the rest of the session. `?gfx=high|balanced|fast`
 * or the Graphics button in a live view picks a level by hand.
 *
 * Plain module, no three.js: the app shell imports it for the error notice.
 */
import { create } from 'zustand';

export type Quality = 'high' | 'balanced' | 'fast';

export interface QualitySpec {
  label: string;
  /** Device pixel ratio range for the canvas. */
  dpr: number | [number, number];
  /** Shadow map size; 0 turns shadows off. */
  shadowMap: number;
  /** Post-processing chain: ambient occlusion + bloom + tone mapping, or none. */
  post: 'full' | 'light' | 'none';
  /** MSAA samples in the composer. */
  msaa: number;
}

export const QUALITY: Record<Quality, QualitySpec> = {
  high: { label: 'High', dpr: [1, 1.5], shadowMap: 4096, post: 'full', msaa: 4 },
  balanced: { label: 'Balanced', dpr: 1, shadowMap: 1024, post: 'light', msaa: 2 },
  fast: { label: 'Fast', dpr: 1, shadowMap: 0, post: 'none', msaa: 0 },
};

export const QUALITY_ORDER: Quality[] = ['high', 'balanced', 'fast'];

export function lower(q: Quality): Quality | null {
  const i = QUALITY_ORDER.indexOf(q);
  return i < QUALITY_ORDER.length - 1 ? QUALITY_ORDER[i + 1] : null;
}

let gpu: string | null = null;
/** Whether the GPU can render to half-float targets, which bloom and the composer need. */
let floatTargets = true;

/** The GPU's name as WebGL reports it, read once from a throwaway context. */
export function gpuName(): string {
  if (gpu !== null) return gpu;
  gpu = '';
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
      floatTargets = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    // No WebGL 2 here: the Canvas will fail too, and the boundary will say so.
  }
  return gpu;
}

function startingQuality(): Quality {
  const forced = new URLSearchParams(window.location.search).get('gfx');
  if (forced === 'high' || forced === 'balanced' || forced === 'fast') return forced;
  const name = gpuName().toLowerCase();
  if (!floatTargets || /swiftshader|llvmpipe|softpipe|basic render|software/.test(name)) return 'fast';
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  if (small || /intel|uhd|iris|mali|adreno|powervr|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|apple gpu/.test(name)) return 'balanced';
  return 'high';
}

let lastStep = -1e9;

interface GfxState {
  quality: Quality;
  /** Set by hand: the automatic step-downs leave it alone. */
  manual: boolean;
  /** Why the level last changed on its own, shown for a few seconds. */
  note: string | null;
  /** Bumped to rebuild the canvas at the same level (Retry). */
  epoch: number;
  pick: (q: Quality) => void;
  /** Step down one level; returns false when already on the lowest. */
  stepDown: (why: string, to?: Quality) => boolean;
  retry: () => void;
  clearNote: () => void;
}

export const useLiveGfx = create<GfxState>((set, get) => ({
  quality: typeof window === 'undefined' ? 'balanced' : startingQuality(),
  manual: false,
  note: null,
  epoch: 0,
  pick: (quality) => set((s) => ({ quality, manual: true, note: null, epoch: s.epoch + 1 })),
  stepDown: (why, to) => {
    // Several reports can arrive in one burst (each failing shader of one compile pass):
    // they are one failure, worth one step.
    const now = performance.now();
    if (now - lastStep < 1000) return true;
    const s = get();
    const next = to ?? lower(s.quality);
    if (!next || next === s.quality) return false;
    console.warn(`Live view: ${why} Switching graphics from ${QUALITY[s.quality].label} to ${QUALITY[next].label}.`);
    lastStep = now;
    set({ quality: next, note: `${why} Switched to ${QUALITY[next].label} graphics.`, epoch: s.epoch + 1 });
    return true;
  },
  retry: () => set((s) => ({ epoch: s.epoch + 1, note: null })),
  clearNote: () => set({ note: null }),
}));
