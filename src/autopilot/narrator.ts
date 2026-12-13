/**
 * The storyteller: the autopilot explains what it is doing, as captions and (when the
 * voice is on) aloud through the browser's speech synthesis.
 *
 * One clock drives both. A line's progress (how far into it we are, in characters) comes
 * from the voice's word-boundary events when it is speaking, and from a reading-pace timer
 * otherwise, so captions and voice never drift apart and captions still play with the voice
 * off. Lines play one at a time, in order; `say` never blocks, `settle` waits until
 * everything queued has been told, which is how the engine keeps the cursor and the story
 * together without gaps or overlaps.
 *
 * Speed, pause and skip all restart the voice from the word it had reached, so nothing is
 * repeated or dropped. Engines that never fire events cannot hang a run: a watchdog
 * finishes the line on the timer instead.
 */
import { create } from 'zustand';

import type { Speed } from './store';

export interface NarrationLine {
  id: number;
  text: string;
  /** A short heading for the caption, e.g. the chapter. */
  heading: string | null;
}

interface NarrationState {
  voiceOn: boolean;
  captionsOn: boolean;
  /** A voice the person chose, by its URI; null picks the best available. */
  voiceURI: string | null;
  voices: { uri: string; name: string; lang: string; natural: boolean }[];
  line: NarrationLine | null;
  /** Characters of `line.text` told so far. */
  progress: number;
  /** The voice is actually producing sound right now. */
  speaking: boolean;
  /** The heading the next lines inherit. */
  heading: string | null;
  set: (p: Partial<Omit<NarrationState, 'set'>>) => void;
}

const STORE_KEY = 'one-shipment.narration';
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Partial<Pick<NarrationState, 'voiceOn' | 'captionsOn' | 'voiceURI'>>;
  } catch {
    return {};
  }
})();

export const useNarration = create<NarrationState>((set) => ({
  voiceOn: saved.voiceOn ?? false,
  captionsOn: saved.captionsOn ?? true,
  voiceURI: saved.voiceURI ?? null,
  voices: [],
  line: null,
  progress: 0,
  speaking: false,
  heading: null,
  set: (p) => set(p),
}));

useNarration.subscribe((s, prev) => {
  if (s.voiceOn === prev.voiceOn && s.captionsOn === prev.captionsOn && s.voiceURI === prev.voiceURI) return;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ voiceOn: s.voiceOn, captionsOn: s.captionsOn, voiceURI: s.voiceURI }));
  } catch {
    /* private mode: keep it for this session only */
  }
});

/* --- Text for the ear ---------------------------------------------------------------- */

/** Written forms that read badly aloud. Captions show the same string, so they match word for word. */
export function forSpeech(text: string): string {
  return text
    // "Haul Co.." where a name ending in a full stop meets the sentence's own.
    .replace(/(?<!\.)\.\.(?!\.)/g, '.')
    .replace(/\(([A-Z]{5})\)/g, '')
    .replace(/(\d)\s*×\s*20ft\b/g, '$1 twenty-foot containers')
    .replace(/(\d)\s*×\s*40ft\b/g, '$1 forty-foot containers')
    .replace(/\b20ft\b/g, 'twenty-foot')
    .replace(/\b40ft\b/g, 'forty-foot')
    .replace(/(\d[\d,.]*)\s*t\b(?!\w)/g, '$1 tonnes')
    .replace(/(\d[\d,.]*)\s*km\b/g, '$1 kilometres')
    .replace(/\s*→\s*/g, ' to ')
    .replace(/\s*↔\s*/g, ' and ')
    .replace(/×/g, ' by ')
    .replace(/\be\.g\.\s*/gi, 'for example, ')
    .replace(/\bi\.e\.\s*/gi, 'that is, ')
    .replace(/\bvs\.?\s/gi, 'versus ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Speech rate for each run speed: brisk, never chipmunk. */
export const RATE: Record<Speed, number> = { 0.5: 0.9, 1: 0.97, 2: 1.1, 4: 1.25, 8: 1.4 };
/** Reading pace for the caption clock when no voice drives it: ~165 words a minute at 1.0. */
const CHARS_PER_SEC = 15;

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

/* --- Voices -------------------------------------------------------------------------- */

const NATURAL = /natural|neural|online|google|premium|enhanced|siri/i;

function rankVoice(v: SpeechSynthesisVoice): number {
  const lang = v.lang.toLowerCase();
  let s = 0;
  if (!lang.startsWith('en')) return -1;
  if (NATURAL.test(v.name)) s += 100;
  // Indian English first: a natural en-IN voice (Neerja, Prabhat) over any other natural voice.
  if (lang === 'en-in') s += NATURAL.test(v.name) ? 60 : 30;
  else if (lang === 'en-gb') s += 22;
  else if (lang === 'en-us') s += 18;
  else s += 10;
  if (/neerja|prabhat|sonia|libby|ryan|aria|jenny|guy|daniel|serena|samantha|karen/i.test(v.name)) s += 8;
  if (v.localService) s += 2; // starts faster than a network voice
  return s;
}

function loadVoices() {
  if (!speechSupported()) return;
  const all = window.speechSynthesis.getVoices();
  const en = all
    .filter((v) => rankVoice(v) >= 0)
    .sort((a, b) => rankVoice(b) - rankVoice(a))
    .map((v) => ({ uri: v.voiceURI, name: v.name, lang: v.lang, natural: NATURAL.test(v.name) }));
  useNarration.getState().set({ voices: en });
}

function chosenVoice(): SpeechSynthesisVoice | null {
  if (!speechSupported()) return null;
  const all = window.speechSynthesis.getVoices();
  const want = useNarration.getState().voiceURI;
  return (want && all.find((v) => v.voiceURI === want)) || all.filter((v) => rankVoice(v) >= 0).sort((a, b) => rankVoice(b) - rankVoice(a))[0] || null;
}

if (speechSupported()) {
  loadVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

/* --- The player ---------------------------------------------------------------------- */

let nextId = 1;
const queue: NarrationLine[] = [];
let current: NarrationLine | null = null;
let rate = 0.97;
let paused = false;
let waiters: (() => void)[] = [];

/** Everything about the utterance in flight, so a restart can pick up where it was. */
let session = 0;
let utter: SpeechSynthesisUtterance | null = null; // kept referenced: Chrome drops events of collected utterances
let timer: ReturnType<typeof setInterval> | null = null;
let watchdog: ReturnType<typeof setTimeout> | null = null;
let clockFrom = 0; // timer clock: progress at `clockAt`
let clockAt = 0;
let voiceDriving = false;

const st = () => useNarration.getState();
const voiceActive = () => st().voiceOn && speechSupported();

function setProgress(p: number) {
  if (!current) return;
  st().set({ progress: Math.min(current.text.length, Math.max(st().progress, p)) });
}

function clearTimers() {
  if (timer) clearInterval(timer);
  if (watchdog) clearTimeout(watchdog);
  timer = null;
  watchdog = null;
}

function stopVoice() {
  session++;
  utter = null;
  voiceDriving = false;
  if (speechSupported() && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) window.speechSynthesis.cancel();
  st().set({ speaking: false });
}

/** The caption clock: advances at reading pace whenever the voice is not reporting words. */
function startClock() {
  clockFrom = st().progress;
  clockAt = performance.now();
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    if (!current || paused) return;
    if (voiceDriving) {
      clockFrom = st().progress;
      clockAt = performance.now();
      return;
    }
    const p = Math.floor(clockFrom + ((performance.now() - clockAt) / 1000) * CHARS_PER_SEC * rate);
    // Whole words only: fewer updates, and the caption never shows half a word.
    const end = p >= current.text.length ? current.text.length : wordStart(current.text, p);
    if (end > st().progress) setProgress(end);
    else if (p >= current.text.length) setProgress(current.text.length);
    // Without a voice, the clock is what ends the line.
    if (!utter && st().progress >= current.text.length) finishLine();
  }, 60);
}

/** Back up to the start of the word at `at`, so a restart never begins mid-word. */
function wordStart(text: string, at: number) {
  let i = Math.min(at, text.length);
  while (i > 0 && /\S/.test(text[i - 1])) i--;
  return i;
}

/**
 * Sentence-sized pieces of a line, each with its offset. Engines (Chrome's network voices
 * above all) clip or stall on long utterances, so a line is queued as short pieces that
 * the engine plays back to back with no gap.
 */
export function chunks(text: string, max = 160): { start: number; text: string }[] {
  const out: { start: number; text: string }[] = [];
  let i = 0;
  while (i < text.length) {
    let end = text.length;
    if (end - i > max) {
      const win = text.slice(i, i + max);
      // Prefer a sentence end, then a clause, then a comma, then any space.
      const cut = [/[.!?]\s(?=\S)/g, /[;:]\s/g, /,\s/g, /\s/g].map((re) => {
        let last = -1;
        for (let m = re.exec(win); m; m = re.exec(win)) last = m.index + m[0].length;
        return last;
      }).find((x) => x > max * 0.35);
      end = i + (cut ?? max);
    }
    const piece = text.slice(i, end);
    if (piece.trim()) out.push({ start: i, text: piece });
    i = end;
  }
  return out;
}

/** Seconds a voice may take to start before the captions go on alone: natural online voices are slow to warm up. */
const START_GRACE_MS = 4500;

function speakFrom(at: number) {
  if (!current) return;
  stopVoice();
  const line = current;
  const from = wordStart(line.text, at);
  const rest = line.text.slice(from);
  if (!rest.trim()) return finishLine();
  if (!voiceActive()) {
    startClock();
    return;
  }
  const mine = ++session;
  const v = chosenVoice();
  const live = () => mine === session && current === line;
  const pieces = chunks(rest);
  const capFor = (chars: number) => (chars / (CHARS_PER_SEC * rate)) * 1000 * 1.8 + 3000;

  pieces.forEach((piece, k) => {
    const u = new SpeechSynthesisUtterance(piece.text);
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    } else u.lang = 'en-IN';
    u.rate = rate;
    u.pitch = 1;
    const base = from + piece.start;
    u.onstart = () => {
      if (!live()) return;
      utter = u;
      st().set({ speaking: true });
      clockFrom = Math.max(st().progress, base);
      clockAt = performance.now();
      // Each piece resets the safety net to what is left of the line.
      if (watchdog) clearTimeout(watchdog);
      watchdog = setTimeout(() => live() && finishLine(), capFor(line.text.length - base));
    };
    u.onboundary = (e) => {
      if (!live() || e.name === 'sentence') return;
      voiceDriving = true;
      const idx = base + e.charIndex;
      const end = line.text.slice(idx).search(/\s|$/);
      const p = idx + (end < 0 ? 0 : end);
      if (p > st().progress) setProgress(p);
    };
    u.onend = () => {
      if (!live()) return;
      if (k === pieces.length - 1) finishLine();
      else setProgress(Math.max(st().progress, from + pieces[k + 1].start));
    };
    u.onerror = (e) => {
      if (!live()) return;
      // "interrupted"/"canceled" come from our own restarts; anything else falls back to captions.
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      stopVoice();
      utter = null;
      voiceDriving = false;
      st().set({ speaking: false });
      startClock();
    };
    if (k === 0) utter = u;
    window.speechSynthesis.speak(u);
  });
  startClock();
  // If the engine never starts (no audio device, blocked autoplay), stop it for good and let
  // the captions carry on alone, so a late start can never talk over the next line.
  watchdog = setTimeout(() => {
    if (live() && !st().speaking) {
      session++;
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) window.speechSynthesis.cancel();
      utter = null;
      voiceDriving = false;
      startClock();
    }
  }, START_GRACE_MS);
  // Chrome sometimes leaves the queue paused after a cancel.
  if (window.speechSynthesis.paused) window.speechSynthesis.resume();
}

function finishLine() {
  if (!current) return;
  clearTimers();
  stopVoice();
  st().set({ progress: current.text.length });
  current = null;
  playNext();
}

function playNext() {
  if (current || paused) return;
  const line = queue.shift();
  if (!line) {
    st().set({ line: null, progress: 0, speaking: false });
    const w = waiters;
    waiters = [];
    w.forEach((f) => f());
    return;
  }
  current = line;
  st().set({ line, progress: 0 });
  speakFrom(0);
}

/* --- Public API ---------------------------------------------------------------------- */

/** Set the heading the next lines are shown under. */
export function chapter(heading: string | null) {
  st().set({ heading });
}

/** Queue a line. Never blocks. */
export function say(text: string) {
  const t = forSpeech(text);
  if (!t) return;
  queue.push({ id: nextId++, text: t, heading: st().heading });
  playNext();
}

/** Resolves once everything queued has been told (immediately when nothing is). */
export function settle(signal?: AbortSignal): Promise<void> {
  if (!current && !queue.length) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      signal?.removeEventListener('abort', done);
      resolve();
    };
    waiters.push(done);
    signal?.addEventListener('abort', done, { once: true });
  });
}

export function isTelling() {
  return !!current || queue.length > 0;
}

/** Finish the current line now and go on to the next. */
export function skipLine() {
  if (current) finishLine();
}

/** Drop everything queued and stop. */
export function silence() {
  queue.length = 0;
  clearTimers();
  stopVoice();
  current = null;
  paused = false;
  st().set({ line: null, progress: 0, speaking: false });
  const w = waiters;
  waiters = [];
  w.forEach((f) => f());
}

export function pause() {
  if (paused) return;
  paused = true;
  clearTimers();
  stopVoice();
}

export function resume() {
  if (!paused) return;
  paused = false;
  if (current) speakFrom(st().progress);
  else playNext();
}

/**
 * Follow the run's speed. The line being spoken finishes at its own pace, because cutting
 * a voice off to restart it breaks the word it is on; the new rate starts with the next line.
 */
export function setRateForSpeed(speed: Speed) {
  const next = RATE[speed] ?? 1;
  if (next === rate) return;
  rate = next;
  if (current && !utter) startClock();
}

/** Voice switched on or off, or another voice chosen: carry on from the same word. */
export function voiceChanged() {
  if (current && !paused) speakFrom(st().progress);
}

/**
 * Prime the speech engine inside a click, so a later `say` is not blocked as autoplay, and
 * the first line starts without the engine's cold-start delay.
 */
export function unlock() {
  if (!speechSupported()) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  const v = chosenVoice();
  if (v) u.voice = v;
  window.speechSynthesis.speak(u);
}

/** For tests: the current rate. */
export const currentRate = () => rate;
