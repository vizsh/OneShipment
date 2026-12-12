/**
 * A problem, solved in the screens: the recovery plan for a diagnosis, as steps the ghost
 * cursor plays. Same step kinds, same approval gates and connectors as a new shipment;
 * only the story and the requests differ. Pure.
 */
import { CAPABILITY_LABEL, PROVIDER_BY_ID, type Capability } from '@/data/providers';
import type { ViewId } from '@/lib/routes';
import type { Diagnosis } from './advisor';
import { regionOf } from './gazetteer';
import { coverCapacity, match } from './matching';
import { featuredRecipient, PORTAL_GATES } from './portals';
import type { GateRequest, Script, Step } from './script';
import { T } from './targets';
import type { Plan, ProviderCategory, StageId } from './types';

export function buildIncidentScript(dx: Diagnosis, story: Partial<Record<string, string>> = {}): Script {
  const { intent, facts } = dx;
  const steps: Step[] = [];
  const requests: Script['requests'] = {};
  const n = facts.containers;
  const port = facts.port;
  const pod = intent.importPort;
  const lane = `${port.locode}-${pod?.locode ?? 'NLRTM'}`;
  const where = facts.place?.name ?? 'the breakdown point';
  const deadline = facts.deadline ?? 'the cut-off';
  const truck = dx.kind === 'truck_cutoff';

  const stages: Plan['stages'] = [
    { id: 'understand', title: 'Understand the problem', gates: [] },
    ...(truck ? [{ id: 'first_mile' as const, title: 'Send a recovery truck', gates: ['first_mile' as const] }] : []),
    { id: 'ocean', title: truck ? 'Protect the sailing' : 'Rebook the sailing', gates: ['ocean'] },
    { id: 'wrap_up', title: 'Recovery plan', gates: [] },
  ];
  const plan: Plan = { tonnes: n * 20, units: { kind: 'container20', count: n, perUnitT: 20 }, stages, controlled: false, onCarriage: null };

  const chapter = (stage: StageId) => {
    const s = stages.find((x) => x.id === stage);
    if (s) steps.push({ kind: 'chapter', stage, title: s.title });
  };
  const say = (text: string) => steps.push({ kind: 'narrate', text });
  const go = (view: ViewId) => steps.push({ kind: 'navigate', view, target: T.nav(view) });
  const tab = (category: ProviderCategory, label: string) => steps.push({ kind: 'ensure', target: T.partners.tab, value: category, label });
  const need = (caps: Capability[]) => caps.forEach((c) => steps.push({ kind: 'select', target: T.partners.need, value: c, label: CAPABILITY_LABEL[c] }));
  const pick = (ids: string[]) => ids.forEach((id) => steps.push({ kind: 'click', target: T.partners.select(id), label: PROVIDER_BY_ID[id].name }));
  const gate = (request: GateRequest) => {
    if (!request.recipients.length) return say(`No partner on the demo network covers this yet: ${request.title}.`);
    requests[request.gate] = request;
    steps.push({ kind: 'click', target: T.partners.review, label: 'Review request' });
    steps.push({ kind: 'approve', gate: request.gate, request });
    steps.push({ kind: 'send', gate: request.gate, request });
    const portal = PORTAL_GATES[request.gate];
    const featured = featuredRecipient(request);
    if (portal && featured) steps.push({ kind: 'portal', gate: request.gate, providerId: featured.id, portal: portal.kind });
  };
  const usd = (ids: { id: string; n: number }[]) => ({
    low: ids.reduce((a, { id, n: k }) => a + PROVIDER_BY_ID[id].price.low * k, 0),
    high: ids.reduce((a, { id, n: k }) => a + PROVIDER_BY_ID[id].price.high * k, 0),
  });

  /* Understand */
  chapter('understand');
  say(story.understand ?? `Here is the problem as I understand it. ${dx.situation} ${dx.stakes}`);
  const best = dx.options.find((o) => o.recommended);
  say(
    story.understand_options ??
      `There are ${dx.options.length} ways out: ${dx.options.map((o) => o.title.toLowerCase()).join('; ')}. ${truck ? 'I will do the first and the second together, and hold the third as a fallback, so whatever happens on the road, the cargo has a ship.' : `I recommend the first: ${best?.title.toLowerCase()}.`}`,
  );

  /* Recovery truck */
  if (truck) {
    chapter('first_mile');
    say(story.first_mile ?? `First, a recovery truck. I look for fleets that cover ${facts.place?.region ?? 'this stretch'} and reply fast, because the clock matters more than the price today.`);
    go('partners');
    tab('transporter', 'Transporters');
    steps.push({ kind: 'type', target: T.partners.from, text: `${where} (stranded truck)`, label: 'From' });
    steps.push({ kind: 'type', target: T.partners.to, text: `${port.name} (${port.locode})`, label: 'To' });
    need(['container_20ft']);
    steps.push({ kind: 'type', target: T.partners.quantity, text: String(n), label: 'Trucks' });
    const found = match({ categories: ['transporter'], covers: [regionOf(facts.place) ?? 'IN-MH', port.regionCode], needs: ['container_20ft'] })
      // Today the fastest reply wins, not the best rating.
      .sort((a, b) => a.provider.responseHrs - b.provider.responseHrs || b.score - a.score);
    const cover = coverCapacity(found, n);
    pick(cover.allocations.map((a) => a.provider.id));
    const recipients = cover.allocations.map((a) => ({ id: a.provider.id, name: a.provider.name, category: 'transporter' as const, units: a.units }));
    gate({
      gate: 'first_mile',
      stage: 'first_mile',
      title: `Recovery truck: ${where} → ${port.name} before ${deadline}`,
      recipients,
      shared: [
        { label: 'Pickup', value: `${where}, at the stranded truck` },
        { label: 'Drop', value: `${port.name} (${port.locode}), container gate` },
        { label: 'Task', value: 'Take over the loaded container and run straight to the gate' },
        { label: 'Units', value: `${n} × 20ft container trailer` },
        { label: 'Deadline', value: `Gate-in before ${deadline}` },
        { label: 'Cargo', value: facts.commodity },
      ],
      withheld: ['Invoice value', 'Buyer and end user', 'HS code'],
      rag: 'amber',
      licenceFlag: false,
      costRange: { ...usd(recipients.map((r) => ({ id: r.id, n: r.units ?? 1 }))), basis: 'per truck, indicative demo range' },
    });
    steps.push({ kind: 'connector', id: 'road_checks', gate: 'first_mile' });
    say(story.first_mile_after ?? 'One detail people miss: when the vehicle changes, Part B of the e-way bill must carry the new truck number before it moves. That is drafted with the checks.');
  }

  /* Protect or rebook the sailing */
  chapter('ocean');
  say(
    story.ocean ??
      (truck
        ? `Now the ship. I ask the line for a late gate-in at ${port.name}, and in the same message for space on the next sailing, so if the road loses we have already won the fallback.`
        : `Next, the earliest sailing. I compare what leaves ${port.name} next, then ask the strongest carriers for space.`),
  );
  go('partners');
  const ranked = match({ categories: ['shipping_line', 'forwarder'], covers: [lane], needs: [] });
  const lines = ranked.filter((m) => m.provider.category === 'shipping_line').slice(0, truck ? 1 : 2);
  const forwarders = truck ? [] : ranked.filter((m) => m.provider.category === 'forwarder').slice(0, 1);
  for (const [category, label, group] of [
    ['shipping_line', 'Shipping lines', lines],
    ['forwarder', 'Freight forwarders', forwarders],
  ] as const) {
    if (!group.length) continue;
    tab(category, label);
    steps.push({ kind: 'type', target: T.partners.from, text: `${port.name} (${port.locode})`, label: 'Port of loading' });
    steps.push({ kind: 'type', target: T.partners.to, text: `${pod?.name ?? 'Rotterdam'} (${pod?.locode ?? 'NLRTM'})`, label: 'Port of discharge' });
    pick(group.map((m) => m.provider.id));
  }
  steps.push({ kind: 'sailings', from: port.locode ?? 'INNSA', to: pod?.locode ?? 'NLRTM' });
  const recipients = [...lines, ...forwarders].map((m) => ({ id: m.provider.id, name: m.provider.name, category: m.provider.category }));
  gate({
    gate: 'ocean',
    stage: 'ocean',
    title: truck ? `Late gate-in, or space on the next sailing: ${port.locode} → ${pod?.locode ?? 'NLRTM'}` : `Rebook on the earliest sailing: ${port.locode} → ${pod?.locode ?? 'NLRTM'}`,
    recipients,
    shared: [
      { label: 'Lane', value: `${port.name} (${port.locode}) → ${pod?.name ?? 'Rotterdam'} (${pod?.locode ?? 'NLRTM'})` },
      { label: 'Equipment', value: `${n} × 20ft` },
      { label: 'Issue', value: truck ? `Truck breakdown near ${where}; recovery truck dispatched` : 'Container rolled from the planned vessel' },
      { label: 'Ask', value: truck ? `Late gate-in until our new arrival, or space on the next sailing` : 'Space on the earliest sailing; waive the rebooking fee' },
    ],
    withheld: ['Invoice value', 'Buyer'],
    rag: 'amber',
    licenceFlag: false,
    costRange: { ...usd(recipients.map((r) => ({ id: r.id, n }))), basis: 'per container, indicative demo range' },
  });
  if (lines.length) steps.push({ kind: 'connector', id: 'email', gate: 'ocean' });

  /* Wrap up */
  chapter('wrap_up');
  go('tower');
  steps.push({ kind: 'internal', target: T.tower.track, label: 'Fly the route' });
  say(
    story.wrap_up ??
      (truck
        ? 'That is the recovery in place: a truck on its way, the new vehicle checked, the e-way bill updated, and the line holding a fallback. Last step is yours: tell the buyer the cargo is safe and when it will arrive.'
        : 'The cargo has a ship again. Before the documents go to the bank, check the letter of credit’s latest shipment date against the new on-board date, and tell the buyer the new arrival.'),
  );
  steps.push({ kind: 'internal', target: T.summary.open, label: 'Mission summary' });

  return { intent, plan, steps, requests };
}
