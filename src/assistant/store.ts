/**
 * The assistant's conversations: one thread per seat, so an answer given to the exporter
 * is never shown after switching to the transporter's seat. Kept for the browser tab.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { SeatId } from '@/lib/routes';
import type { EngineAnswer } from './blocks';
import type { ModelHealth } from './llm';
import type { Reading } from './understand';

export interface Turn {
  id: string;
  q: string;
  at: number;
  answer: EngineAnswer;
  /** Kept so the next question can be read as a follow-up. */
  reading: Reading;
  llm: { state: 'off' | 'waiting' | 'streaming' | 'done' | 'error'; text: string; model?: string; ms?: number; tps?: number; error?: string; struck?: number };
}

export type PanelTab = 'ask' | 'plan';

interface AssistantState {
  threads: Partial<Record<SeatId, Turn[]>>;
  tab: PanelTab | null;
  wide: boolean;
  /** The user's switch: let the local model write the prose. */
  useModel: boolean;
  health: ModelHealth | null;
  setTab: (t: PanelTab) => void;
  setWide: (w: boolean) => void;
  setUseModel: (v: boolean) => void;
  setHealth: (h: ModelHealth) => void;
  push: (seat: SeatId, t: Turn) => void;
  patchLlm: (seat: SeatId, id: string, patch: Partial<Turn['llm']>) => void;
  appendLlm: (seat: SeatId, id: string, text: string) => void;
  clear: (seat: SeatId) => void;
}

const MAX_TURNS = 30;

export const useAssistant = create<AssistantState>()(
  persist(
    (set) => ({
      threads: {},
      tab: null,
      wide: false,
      useModel: true,
      health: null,
      setTab: (tab) => set({ tab }),
      setWide: (wide) => set({ wide }),
      setUseModel: (useModel) => set({ useModel }),
      setHealth: (health) => set({ health }),
      push: (seat, t) => set((s) => ({ threads: { ...s.threads, [seat]: [...(s.threads[seat] ?? []), t].slice(-MAX_TURNS) } })),
      patchLlm: (seat, id, patch) => set((s) => ({ threads: { ...s.threads, [seat]: (s.threads[seat] ?? []).map((t) => (t.id === id ? { ...t, llm: { ...t.llm, ...patch } } : t)) } })),
      appendLlm: (seat, id, text) => set((s) => ({ threads: { ...s.threads, [seat]: (s.threads[seat] ?? []).map((t) => (t.id === id ? { ...t, llm: { ...t.llm, state: 'streaming', text: t.llm.text + text } } : t)) } })),
      clear: (seat) => set((s) => ({ threads: { ...s.threads, [seat]: [] } })),
    }),
    {
      name: 'one-shipment.assistant.v1',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ threads: s.threads, wide: s.wide, useModel: s.useModel }),
      // A stream cut short by a reload shows as finished, not spinning forever.
      merge: (persisted, current) => {
        const p = persisted as Partial<AssistantState>;
        const threads = Object.fromEntries(Object.entries(p.threads ?? {}).map(([k, v]) => [k, (v ?? []).map((t) => (t.llm.state === 'streaming' || t.llm.state === 'waiting' ? { ...t, llm: { ...t.llm, state: t.llm.text ? 'done' : 'off' } } : t))]));
        return { ...current, ...p, threads } as AssistantState;
      },
    },
  ),
);
