import { useEffect } from 'react';

import { MILESTONES, ESCROW, FLAGSHIP, type Role } from '@/data/shipment';
import { batonDue, tasksDue, unsent, type AlertRole, type DueAlert } from '@/lib/alerts';
import { ANCHOR_MS } from '@/lib/format';
import { isDoneAt } from '@/lib/schedule';
import { useAgents } from '@/store/agents';
import { useCollab } from '@/store/collab';
import { emit, milestoneDraft, releaseDraft } from '@/store/record';
import { getScheduleFor, payeeOf, useShipment } from '@/store/shipment';

const atMs = (h: number) => Math.round(ANCHOR_MS + h * 3_600_000);
const AUTO = new Set(MILESTONES.filter((m) => !m.manual).map((m) => m.id));

/** Send one alert: a notice to the right seats and a line on the record, written by the Comms agent. */
export function sendAlert(a: DueAlert, approvedBy?: string) {
  useCollab.getState().notify({ kind: a.kind, title: a.title, body: a.body, to: a.to as Role[], link: '/requests' });
  emit({
    shipmentId: a.shipmentRef,
    type: a.rule === 'half-time' ? 'notice.reminder' : 'notice.escalated',
    occurredAt: Date.now(),
    actor: { org: 'One Shipment', seat: 'platform', agent: 'comms' },
    source: { system: 'alert-rules', ref: a.key },
    payload: { rule: a.rule, to: a.to.join(','), ...(approvedBy ? { approvedBy } : { policy: 'level 3' }) },
    summary: `${a.title}. Sent to ${a.to.join(', ')}${approvedBy ? `, approved by ${approvedBy}` : ' under the agreed policy'}.`,
  });
  useAgents.getState().markSent([a.key]);
}

/**
 * The agents that run on their own clock, every 20 s:
 * - Tracking: milestones that complete by the schedule (vessel departed, Suez, arrival,
 *   delivery) are written to the record with their proof, once.
 * - Finance: a held fee whose proof event landed is released by rule.
 * - Comms: reminders and escalations are drafted (level 2) or sent (level 3).
 */
export function useAgentLoop() {
  useEffect(() => {
    const run = () => {
      const s = useShipment.getState();
      const schedule = getScheduleFor(FLAGSHIP);

      // Tracking + Finance.
      for (const m of schedule.milestones) {
        if (!AUTO.has(m.id) || !isDoneAt(m, s.nowH, s.nowH)) continue;
        const at = atMs(m.actualH ?? m.plannedH);
        emit({ ...milestoneDraft(m.id, at), actor: { ...milestoneDraft(m.id, at).actor, agent: 'tracking' } });
        const line = ESCROW.find((e) => e.trigger === m.id);
        const rel = line ? releaseDraft(m.id, at + 2_000, payeeOf(s.assignments, FLAGSHIP, line)) : null;
        if (rel) emit(rel);
      }

      // Comms.
      const now = Date.now();
      const tasks = useCollab.getState().tasks.filter((t) => t.assignee !== ('driver' as string));
      const step = schedule.baton.find((b) => !isDoneAt(schedule.byId[b.m], s.nowH, s.nowH));
      const planned = step ? schedule.byId[step.m] : null;
      const baton =
        step && planned?.meta.manual
          ? { shipmentRef: FLAGSHIP, role: step.role as AlertRole, task: step.task, plannedAt: atMs(planned.plannedH), milestoneId: step.m }
          : null;
      const { sent, commsLevel, queue } = useAgents.getState();
      const due = unsent([...tasksDue(tasks, now), ...batonDue(baton, now)], new Set(sent));
      if (!due.length) return;
      if (commsLevel === 3) due.forEach((a) => sendAlert(a));
      else queue(due);
    };
    run();
    const id = setInterval(run, 20_000);
    return () => clearInterval(id);
  }, []);
}
