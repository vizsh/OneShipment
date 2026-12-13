/**
 * The agentic layer (doc §6.8–6.10): eight narrow agents around one orchestrator.
 * Each has a trigger, a fixed set of tools, an output that is a proposal or a draft,
 * and a guardrail. What each one actually did is read back from the shared record
 * (events carry `actor.agent`), so the roster shows work, not claims.
 */
import type { AgentId, RecordEvent } from '@/lib/record';

export type BuildStatus = 'built' | 'simulated' | 'designed';

/** How much an agent may do on its own. */
export type Autonomy = 0 | 1 | 2 | 3;

export const AUTONOMY: Record<Autonomy, { name: string; means: string }> = {
  0: { name: 'Inform', means: 'Reads and tells: lamps, ETA, baton, mismatch flags, CO₂e. Nothing leaves the record.' },
  1: { name: 'Recommend', means: 'Ranks and explains: shortlists, Co-Pilot options, compliance items. A person chooses.' },
  2: { name: 'Draft, then approve', means: 'Prepares the send (RFQs, reminders, driver links); it goes only after a typed approval.' },
  3: { name: 'Within policy', means: 'Acts inside limits agreed in advance: reminders on a timer, escrow releases on a proof event.' },
};

export interface AgentContract {
  id: AgentId;
  name: string;
  job: string;
  trigger: string;
  tools: string;
  output: string;
  guardrail: string;
  status: BuildStatus;
  /** The level it runs at in this prototype; `adjustable` means the organisation can opt in to 3. */
  autonomy: Autonomy;
  adjustable?: boolean;
  where: string;
}

export const AGENTS: AgentContract[] = [
  { id: 'intake', name: 'Intake', job: 'Turns the exporter’s sentence into a typed intent', trigger: 'A sentence typed into the Autopilot', tools: 'Claude (structured output), offline parser, gazetteer', output: 'Typed intent, missing fields as questions', guardrail: 'Schema rejects anything untyped; both parsers must agree on the golden prompts', status: 'built', autonomy: 1, where: 'src/autopilot/parseRequirement.ts' },
  { id: 'compliance', name: 'Compliance', job: 'Finds every rule that applies to this cargo and lane', trigger: 'An intent, cargo or lane change', tools: 'Rule table (27 rules as data)', output: 'Blocking and advisory items with owner and authority', guardrail: 'Rules are data, reviewed and tested', status: 'built', autonomy: 1, where: 'src/autopilot/compliance' },
  { id: 'sourcing', name: 'Sourcing', job: 'Shortlists partners per leg and drafts the RFQs', trigger: 'A planned stage', tools: 'Directory, matching score', output: 'Top three with reasons; RFQ drafts', guardrail: 'Reasons come only from the provider’s record; sends wait for a gate', status: 'built', autonomy: 2, where: 'src/autopilot/matching.ts' },
  { id: 'document', name: 'Document', job: 'Checks papers against each other before filing', trigger: 'An upload or a new version', tools: 'X-Ray rules, ISO 6346, field extraction', output: 'Mismatch, amended drafts re-synced', guardrail: 'Extraction proposes; deterministic rules decide', status: 'built', autonomy: 1, where: 'src/data/xray.ts' },
  { id: 'tracking', name: 'Tracking', job: 'Matches outside events to milestones and attaches the proof', trigger: 'The schedule, a ULIP read, a DCSA webhook', tools: 'ULIP (FASTag, VAHAN, e-Way bill, ICEGATE), DCSA, AIS', output: 'Proof attached to a milestone', guardrail: 'Idempotent on source + reference; the source is kept', status: 'simulated', autonomy: 0, where: 'src/components/agents/useAgentLoop.ts' },
  { id: 'recovery', name: 'Recovery', job: 'Prices the options when a lane turns amber', trigger: 'A disruption or a slip', tools: 'What-if engine, lane data', output: 'Options in days, cost and confidence', guardrail: 'The exporter decides; the decision is logged', status: 'built', autonomy: 1, where: 'src/lib/command.ts' },
  { id: 'finance', name: 'Finance', job: 'Holds each fee at award and releases it on its proof', trigger: 'A proof event (gate-in, LEO, on board, e-BL)', tools: 'Escrow rule table; partner-bank API in production', output: 'Hold and release instructions', guardrail: 'Rules agreed at award; no model involved; the bank executes', status: 'simulated', autonomy: 3, where: 'src/store/record.ts' },
  { id: 'comms', name: 'Comms', job: 'Drafts reminders, escalations and partner messages', trigger: 'A task at half-time, an overdue task or baton', tools: 'Notices; WhatsApp, SMS and email in production', output: 'Drafted message to the right seat', guardrail: 'Held for approval unless the organisation opts in to policy sends', status: 'built', autonomy: 2, adjustable: true, where: 'src/lib/alerts.ts' },
];

export const AGENT_BY_ID = Object.fromEntries(AGENTS.map((a) => [a.id, a])) as Record<AgentId, AgentContract>;

/** What each agent has written to the record, newest first. */
export function workOf(events: RecordEvent[], id: AgentId): RecordEvent[] {
  return events.filter((e) => e.actor.agent === id).reverse();
}
