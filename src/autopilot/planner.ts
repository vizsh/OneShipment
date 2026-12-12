/**
 * Intent to plan: how many units, which stages, which gates.
 */
import { hasExplosives } from './localParser';
import type { Answers, GateId, Plan, ShipmentIntent, Stage, Units } from './types';

export const TONNES_PER_20FT = 20;

export function unitsFor(tonnes: number, form: Answers['cargoForm']): Units {
  if (form === 'out_of_gauge') return { kind: 'breakbulk', count: null, perUnitT: null };
  return { kind: 'container20', count: Math.max(1, Math.ceil(tonnes / TONNES_PER_20FT)), perUnitT: TONNES_PER_20FT };
}

export function describeUnits(u: Units): string {
  return u.kind === 'container20' ? `${u.count} × 20ft` : 'Break-bulk / RoRo (out of gauge)';
}

export function plan(intent: ShipmentIntent, answers: Answers = {}): Plan {
  const tonnes = intent.quantity?.value ?? 0;
  const has = (s: ShipmentIntent['services'][number]) => intent.services.includes(s);
  const stages: Stage[] = [
    { id: 'understand', title: 'Understand the brief', gates: [] },
    { id: 'consignment', title: 'Create the consignment', gates: [] },
    { id: 'compliance', title: 'Compliance check', gates: [] },
  ];
  if (has('first_mile_transport')) stages.push({ id: 'first_mile', title: 'First-mile transport', gates: ['first_mile'] });
  if (has('export_customs')) stages.push({ id: 'export_customs', title: 'Export customs broker', gates: ['export_customs'] });
  if (has('ocean_freight') || has('air_freight')) stages.push({ id: 'ocean', title: has('air_freight') ? 'Air freight' : 'Ocean freight', gates: ['ocean'] });
  const dest: GateId[] = [];
  if (has('import_customs')) dest.push('import_customs');
  if (has('on_carriage')) dest.push('on_carriage');
  if (dest.length) stages.push({ id: 'destination', title: 'Destination customs & on-carriage', gates: dest });
  if (has('destination_warehousing')) stages.push({ id: 'warehousing', title: 'Destination warehouse', gates: ['warehousing'] });
  stages.push({ id: 'wrap_up', title: 'Mission summary', gates: [] });

  const controlled = intent.cargoCategory === 'defence_military' || hasExplosives(intent, answers);
  const onCarriage = intent.onCarriage ? (answers.onCarriage ?? intent.onCarriage.chosen ?? intent.onCarriage.options[0] ?? null) : null;
  return { tonnes, units: unitsFor(tonnes, answers.cargoForm), stages, controlled, onCarriage };
}

export interface Question {
  id: 'equipmentType' | 'cargoForm' | 'containsExplosives' | 'readyIncoterm';
  text: string;
  chips: { label: string; answer: Answers; hint?: string }[];
}

/** Up to four follow-ups, most consequential first. Each chip carries its own answer. */
export function questions(intent: ShipmentIntent): Question[] {
  const out: Question[] = [];
  const m = new Set(intent.missing);
  // The equipment chips are defence categories; for anything else the broker confirms the HS code.
  if (m.has('equipmentType_or_HS') && intent.cargoCategory === 'defence_military')
    out.push({
      id: 'equipmentType',
      text: 'What kind of equipment is it? This sets the HS code.',
      chips: [
        { label: 'Vehicles', answer: { equipmentType: 'vehicles' }, hint: 'HS 87 (suggested, confirm with your CHA)' },
        { label: 'Electronics', answer: { equipmentType: 'electronics' }, hint: 'HS 85 / 90 (suggested, confirm with your CHA)' },
        { label: 'Spares', answer: { equipmentType: 'spares' }, hint: 'HS 93.05 (suggested, confirm with your CHA)' },
        { label: 'Ammunition', answer: { equipmentType: 'ammunition' }, hint: 'HS 93.06, IMDG Class 1 (suggested, confirm with your CHA)' },
      ],
    });
  if (m.has('containerisable'))
    out.push({
      id: 'cargoForm',
      text: 'Does it fit in standard containers?',
      chips: [
        { label: 'Containerised', answer: { cargoForm: 'container' } },
        { label: 'Out of gauge', answer: { cargoForm: 'out_of_gauge' }, hint: 'Break-bulk or RoRo, and specialised trailers' },
      ],
    });
  if (m.has('containsExplosives'))
    out.push({
      id: 'containsExplosives',
      text: 'Does any of it contain explosives or ammunition (IMDG Class 1)?',
      chips: [
        { label: 'No explosives', answer: { containsExplosives: false } },
        { label: 'Yes, Class 1', answer: { containsExplosives: true } },
      ],
    });
  if (m.has('readyDate') || m.has('incoterm'))
    out.push({
      id: 'readyIncoterm',
      text: 'When is it ready, and on what Incoterm?',
      chips: [
        { label: 'FOB', answer: { incoterm: 'FOB' } },
        { label: 'CIF', answer: { incoterm: 'CIF' } },
        { label: 'DAP', answer: { incoterm: 'DAP' } },
      ],
    });
  return out.slice(0, 4);
}
