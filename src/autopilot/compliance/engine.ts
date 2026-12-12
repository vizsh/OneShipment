/**
 * Which rules apply to a shipment, and where each one stands.
 *
 * Status is about the platform's paperwork only: "provided" means a profile field is
 * filled in, "drafted" means the platform produced a draft, "pending" means a document
 * has to come from someone else. A licence is never marked anything but pending until
 * a document is uploaded; the engine has no way to issue or invent one.
 */
import { hasExplosives } from '../localParser';
import type { Answers, ShipmentIntent } from '../types';
import { RULES, type ExporterProfile, type Rule, type RuleTrigger } from './rules';

export type ItemStatus = 'provided' | 'drafted' | 'uploaded' | 'pending' | 'with_partner';

export interface ComplianceItem {
  rule: Rule;
  status: ItemStatus;
  /** Shown in the field: a profile value, a document name, or "Upload pending". */
  display: string;
  /** Still holding up booking and dispatch. */
  blocksDispatch: boolean;
}

export type Rag = 'red' | 'amber' | 'green';

export interface ComplianceReport {
  items: ComplianceItem[];
  rag: Rag;
  blocking: ComplianceItem[];
  /** Booking and dispatch are allowed only when nothing blocking is open. */
  canBook: boolean;
  /** RFQs can still go out, flagged as subject to licence. */
  licenceFlag: boolean;
}

export const EU = new Set(['FR', 'DE', 'NL', 'BE', 'IT', 'ES', 'PT', 'AT', 'IE', 'PL', 'SE', 'DK', 'FI', 'GR', 'CZ', 'HU', 'RO', 'BG', 'SK', 'SI', 'HR', 'LT', 'LV', 'EE', 'LU', 'MT', 'CY']);

export function triggers(intent: ShipmentIntent, answers: Answers = {}): Set<RuleTrigger> {
  const t = new Set<RuleTrigger>();
  if ((intent.origin?.country ?? intent.exportPort?.country ?? 'IN') === 'IN' && intent.services.includes('export_customs')) t.add('export_from_india');
  if (intent.cargoCategory === 'defence_military') t.add('defence_military');
  if (hasExplosives(intent, answers)) t.add('explosives');
  // EU import rules apply when import clearance is ours to arrange (on most Incoterms it is the buyer's).
  if ((EU.has(intent.destination?.country ?? '') || EU.has(intent.importPort?.country ?? '')) && intent.services.includes('import_customs')) t.add('eu_import');
  if (answers.cargoForm === 'out_of_gauge') t.add('out_of_gauge');
  if (intent.cargoCategory === 'pharma' || intent.cargoCategory === 'perishable') t.add('temperature_controlled');
  if (intent.cargoCategory === 'pharma' && (EU.has(intent.destination?.country ?? '') || EU.has(intent.importPort?.country ?? '')) && /\bapis?\b|active (pharmaceutical )?(ingredient|substance)|bulk drug/i.test(intent.commodity)) t.add('pharma_eu');
  return t;
}

export interface Evidence {
  profile?: Partial<ExporterProfile> | null;
  drafted?: ReadonlySet<string>;
  uploaded?: ReadonlySet<string>;
}

export function evaluate(intent: ShipmentIntent, answers: Answers = {}, ev: Evidence = {}): ComplianceReport {
  const on = triggers(intent, answers);
  const items = RULES.filter((r) => on.has(r.appliesWhen)).map((rule): ComplianceItem => {
    if (ev.uploaded?.has(rule.id)) return { rule, status: 'uploaded', display: 'Uploaded, not verified by the platform', blocksDispatch: false };
    if (rule.fields) {
      const vals = rule.fields.map((f) => ev.profile?.[f]).filter(Boolean) as string[];
      const ok = vals.length === rule.fields.length;
      return { rule, status: ok ? 'provided' : 'pending', display: ok ? vals.join(' · ') : 'Missing from profile', blocksDispatch: rule.blocking && !ok };
    }
    if (rule.document?.kind === 'draft') {
      const ok = !!ev.drafted?.has(rule.id);
      return { rule, status: ok ? 'drafted' : 'pending', display: ok ? rule.document.name : 'Not drafted yet', blocksDispatch: rule.blocking && !ok };
    }
    if (rule.document?.kind === 'upload') return { rule, status: 'pending', display: 'Upload pending', blocksDispatch: rule.blocking };
    return { rule, status: 'with_partner', display: `With ${rule.whoProvides === 'cha' ? 'the CHA' : `the ${rule.whoProvides}`}`, blocksDispatch: rule.blocking };
  });
  const blocking = items.filter((i) => i.blocksDispatch);
  const amber = items.some((i) => i.status === 'pending' || i.status === 'with_partner');
  return {
    items,
    blocking,
    rag: blocking.length ? 'red' : amber ? 'amber' : 'green',
    canBook: blocking.length === 0,
    licenceFlag: blocking.some((i) => i.rule.document?.kind === 'upload'),
  };
}

export const GUIDANCE_LABEL = 'Guidance only, confirm with your licensed customs broker';
export const VERIFY_LABEL = 'Confirm with your licensed customs broker';
export const LICENCE_FLAG = 'Subject to export licence';
