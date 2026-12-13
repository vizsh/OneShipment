/**
 * The organisation's agent settings and the Comms agent's outbox.
 *
 * At level 2 (the default) a reminder or escalation is drafted and waits here until a
 * person sends it. At level 3 (opt-in) it goes out on its own, because the rule was
 * agreed in advance. Sent keys are kept so the same alert is never sent twice.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { DueAlert } from '@/lib/alerts';

export interface AgentSettings {
  commsLevel: 2 | 3;
  sent: string[];
  drafts: DueAlert[];
  setCommsLevel: (l: 2 | 3) => void;
  queue: (alerts: DueAlert[]) => void;
  markSent: (keys: string[]) => void;
  discard: (keys: string[]) => void;
}

export const useAgents = create<AgentSettings>()(
  persist(
    (set) => ({
      commsLevel: 2,
      sent: [],
      drafts: [],
      setCommsLevel: (commsLevel) => set({ commsLevel }),
      queue: (alerts) => set((s) => ({ drafts: [...s.drafts, ...alerts.filter((a) => !s.drafts.some((d) => d.key === a.key))] })),
      markSent: (keys) => set((s) => ({ sent: [...new Set([...s.sent, ...keys])].slice(-400), drafts: s.drafts.filter((d) => !keys.includes(d.key)) })),
      // A discarded draft is not sent, and not drafted again.
      discard: (keys) => set((s) => ({ sent: [...new Set([...s.sent, ...keys])].slice(-400), drafts: s.drafts.filter((d) => !keys.includes(d.key)) })),
    }),
    { name: 'one-shipment.agents.v1', storage: createJSONStorage(() => localStorage) },
  ),
);
