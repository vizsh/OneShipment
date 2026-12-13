/**
 * Who hears about what, and when (doc §5.10): the reminder and escalation rules as
 * data, and a pure function that says which alerts are due right now.
 *
 * - Reminder: once half of a task's time has gone and it is not acknowledged.
 * - Overdue: past due and not done → the holder is told first.
 * - Escalation: still not done after the grace period → the exporter (who owns the
 *   shipment) is told too.
 * - Baton overdue: the party whose move it is has let a manual milestone pass its plan.
 *
 * Every alert has a stable key, so running the rules again never sends it twice.
 */
export type AlertRole = 'exporter' | 'forwarder' | 'broker' | 'transporter';

export interface AlertTask {
  id: string;
  shipmentRef: string;
  title: string;
  assignee: AlertRole;
  createdBy: string;
  createdAt: number;
  dueAt: number;
  status: 'assigned' | 'acknowledged' | 'in_progress' | 'done' | 'query';
}

export interface DueAlert {
  key: string;
  kind: 'reminder' | 'exception';
  rule: 'half-time' | 'overdue' | 'escalation' | 'baton';
  to: AlertRole[];
  title: string;
  body: string;
  shipmentRef: string;
}

export const GRACE_MS = 2 * 3_600_000;

export const ROUTING_RULES: { event: string; to: string; channel: string }[] = [
  { event: 'Document mismatch found', to: 'Exporter, customs broker', channel: 'In-app task and notice; reminder at half the time to cut-off' },
  { event: 'Gate-in proven', to: 'Every seat', channel: 'Lamp and notice; payout receipt to the transporter' },
  { event: 'Task not acknowledged at half-time', to: 'The assignee', channel: 'Reminder' },
  { event: 'Task or baton overdue', to: 'The holder first, then the exporter after 2 h', channel: 'Exception notice; WhatsApp link to the driver in production' },
  { event: 'Lane disruption', to: 'Exporter, forwarder', channel: 'Co-Pilot options with days and cost; the decision is logged' },
  { event: 'Driver “I’m stuck”', to: 'Every moving party at once', channel: 'Location and reason' },
];

const hrs = (ms: number) => {
  const h = Math.abs(ms) / 3_600_000;
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.round(h * 10) / 10} h`;
};

export function tasksDue(tasks: AlertTask[], now: number): DueAlert[] {
  const out: DueAlert[] = [];
  for (const t of tasks) {
    if (t.status === 'done') continue;
    const span = t.dueAt - t.createdAt;
    const half = t.createdAt + span / 2;
    if (t.status === 'assigned' && span > 0 && now >= half && now < t.dueAt)
      out.push({
        key: `${t.id}:half`,
        kind: 'reminder',
        rule: 'half-time',
        to: [t.assignee],
        title: `Reminder: ${t.title}`,
        body: `Half the time is gone and it is not acknowledged yet. Due in ${hrs(t.dueAt - now)}.`,
        shipmentRef: t.shipmentRef,
      });
    if (now >= t.dueAt)
      out.push({
        key: `${t.id}:overdue`,
        kind: 'exception',
        rule: 'overdue',
        to: [t.assignee],
        title: `Overdue: ${t.title}`,
        body: `It was due ${hrs(now - t.dueAt)} ago${t.status === 'query' ? ' and has an open query' : ''}. The exporter is told if it is still open in 2 h.`,
        shipmentRef: t.shipmentRef,
      });
    if (now >= t.dueAt + GRACE_MS && t.assignee !== 'exporter')
      out.push({
        key: `${t.id}:escalated`,
        kind: 'exception',
        rule: 'escalation',
        to: ['exporter', t.assignee],
        title: `Escalated: ${t.title}`,
        body: `Still open ${hrs(now - t.dueAt)} after its due time. Raised to the exporter as the owner of ${t.shipmentRef}.`,
        shipmentRef: t.shipmentRef,
      });
  }
  return out;
}

export interface BatonInfo {
  shipmentRef: string;
  role: AlertRole;
  task: string;
  /** When the milestone was planned (ms); the baton is overdue after it. */
  plannedAt: number;
  milestoneId: string;
}

export function batonDue(b: BatonInfo | null, now: number): DueAlert[] {
  if (!b || now < b.plannedAt) return [];
  const out: DueAlert[] = [
    {
      key: `baton:${b.shipmentRef}:${b.milestoneId}`,
      kind: 'exception',
      rule: 'baton',
      to: [b.role],
      title: `Your move is overdue on ${b.shipmentRef}`,
      body: `${b.task}. Planned ${hrs(now - b.plannedAt)} ago; the next party is waiting on you.`,
      shipmentRef: b.shipmentRef,
    },
  ];
  if (now >= b.plannedAt + GRACE_MS && b.role !== 'exporter')
    out.push({
      key: `baton:${b.shipmentRef}:${b.milestoneId}:esc`,
      kind: 'exception',
      rule: 'escalation',
      to: ['exporter'],
      title: `${b.shipmentRef} is stuck with the ${b.role}`,
      body: `${b.task} is ${hrs(now - b.plannedAt)} late. You may want to call them or use the Co-Pilot.`,
      shipmentRef: b.shipmentRef,
    });
  return out;
}

/** Alerts not yet sent. */
export const unsent = (alerts: DueAlert[], sent: ReadonlySet<string>) => alerts.filter((a) => !sent.has(a.key));
