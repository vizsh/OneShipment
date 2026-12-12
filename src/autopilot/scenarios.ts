/**
 * Four prepared scenarios: a brief, the answers to its follow-ups, and the story told over
 * each chapter. Each one replays the same way every time (offline parser, fixed seed) and
 * puts a different mix of connectors to work. The fourth is a problem, not a shipment: the
 * autopilot diagnoses it and runs the recovery.
 *
 * Every company is fictional; partner replies come from the simulated transport.
 */
import { GOLDEN_TEXT } from './golden';
import type { Answers } from './types';

export interface Scenario {
  id: string;
  title: string;
  tagline: string;
  kind: 'shipment' | 'incident';
  text: string;
  answers: Answers;
  /** The connectors this scenario shows, in the order they run. */
  connectors: string[];
  /** What the autopilot will teach, in one line, for the card. */
  lesson: string;
  /** Chapter lines that replace the generated story. */
  story: Partial<Record<string, string>>;
  seed: number;
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'defence-paris',
    title: 'Controlled cargo to Paris',
    tagline: '1,000 t of defence equipment, Rajkot → Nhava Sheva → Le Havre, by barge to Paris, with secure storage',
    kind: 'shipment',
    text: GOLDEN_TEXT,
    answers: { cargoForm: 'container', containsExplosives: false, incoterm: 'CIF' },
    connectors: ['Tally invoice', 'VAHAN checks', 'E-way bill', 'Broker desk', 'Maersk sailings', 'Booking email reader'],
    lesson: 'Quotes go out while licences are pending, but nothing can be booked.',
    seed: 2026,
    story: {
      understand:
        'A defence manufacturer in Rajkot wants to move a thousand tonnes of equipment to a customer near Paris, by sea, and store it near the factory there. That is fifty twenty-foot containers, six stages and six sets of partners. It is controlled cargo, so here is the rule I work by: we can ask for prices today, but nothing gets booked until the export authorisation and the end-user certificate are in.',
      compliance:
        'Paperwork next. Instead of typing the invoice again, I import it from Tally, so the value, the items and the weights are exactly what the accounts say. Then the rules: for defence equipment that means a SCOMET authorisation, an end-user certificate, screening every party against sanctions lists, and an import authorisation on the French side.',
      first_mile:
        'Fifty containers need fifty trucks from Rajkot to Nhava Sheva, about eight hundred and fifty kilometres. I only ask fleets with defence-cleared drivers, escorts and GPS seals, and I split the load between the best two, because no single fleet has fifty trucks free.',
      export_customs:
        'At Nhava Sheva, a customs broker has to file the shipping bill. For controlled cargo I want brokers who file SCOMET cases every week. They get the exporter, the goods and the port, but not the invoice value, until one of them is appointed.',
      ocean:
        'Now the sea leg to Le Havre. I check the carrier’s sailings, then ask two forwarders and a shipping line directly, so you compare apples with apples. Every request says, in plain words, subject to export licence.',
      destination:
        'Paris is inland. The cleanest way in is a barge up the Seine from Le Havre: fewer trucks on the road and the lowest carbon. A French broker clears import first, under the import authorisation.',
      warehousing: 'Last, secure bonded storage near the customer’s factory, priced by the tonne per month, for a thousand tonnes.',
    },
  },
  {
    id: 'auto-hamburg',
    title: 'Auto parts to Hamburg, clean run',
    tagline: '18 t of forged crankshafts, Pune → Nhava Sheva → Hamburg, CIF, ready by 20 January',
    kind: 'shipment',
    text: 'Ship 18 tonnes of forged crankshafts from our Pune factory to Hamburg by sea in a container, CIF, ready by 20 Jan.',
    answers: { cargoForm: 'container', containsExplosives: false, incoterm: 'CIF', readyDate: '20 Jan' },
    connectors: ['Tally invoice', 'VAHAN checks', 'E-way bill generated', 'Broker desk', 'Maersk sailings', 'Booking email reader'],
    lesson: 'Nothing blocks, so the plan ends ready to book.',
    seed: 1811,
    story: {
      understand:
        'A precision forging shop in Pune has eighteen tonnes of crankshafts for a customer in Hamburg. That is one twenty-foot container. On CIF, we pay the freight and insure the cargo to Hamburg, and the buyer clears German customs, so I leave import clearance out of the plan.',
      compliance:
        'The invoice comes straight from Tally. Ordinary engineering goods, so the rules are the standard ones: exporter codes, the shipping bill, an e-way bill for the road leg and cargo insurance, which is ours to buy on CIF. Nothing blocks.',
      first_mile:
        'Pune to Nhava Sheva is a short run, about a hundred and thirty kilometres. One truck. I pick the transporter with the best record on this corridor.',
      export_customs: 'Export clearance at Nhava Sheva: two brokers, both used to engineering exports. They also see the suggested HS code, flagged for them to confirm.',
      ocean:
        'The sea leg to Hamburg. I check the sailings and ask two forwarders and a line. One thing worth asking each of them: do they go through Suez or round the Cape, because that changes the transit by up to two weeks.',
    },
  },
  {
    id: 'pharma-rotterdam',
    title: 'Pharma to Rotterdam, cold chain',
    tagline: '40 t of pharma APIs, Ahmedabad → Mundra → Rotterdam, DDP, 30 days in GDP storage',
    kind: 'shipment',
    text: 'Export 40,000 kg of pharma APIs from Ahmedabad to Rotterdam by sea in containers, DDP, and store them in a temperature-controlled warehouse near the port for 30 days.',
    answers: { cargoForm: 'container', containsExplosives: false, warehouseDays: 30 },
    connectors: ['Tally invoice', 'VAHAN checks', 'E-way bill generated', 'Broker desk', 'Maersk sailings', 'Booking email reader'],
    lesson: 'DDP puts import clearance on us; APIs need a written confirmation for the EU.',
    seed: 4040,
    story: {
      understand:
        'An API maker in Ahmedabad is sending forty tonnes to Rotterdam, delivered duty paid, and wants it kept cold near the port for a month. No port was named, so I assumed Mundra, the usual container port for Gujarat. On DDP, everything up to the buyer’s door is ours, including Dutch import customs and the duty.',
      compliance:
        'From Tally, the invoice. Then the rules that make pharma different: a stated temperature range with a data logger in every container, insurance that covers temperature excursions by name, and, for active substances entering the EU, a written confirmation from CDSCO. Without it, the importer cannot release the goods.',
      first_mile: 'Ahmedabad to Mundra, about three hundred and thirty kilometres, two trucks. I look for fleets with sealed, tracked trailers on that run.',
      export_customs: 'At Mundra, I want brokers with a pharma desk, because the shipping bill for APIs gets more questions than most.',
      ocean: 'The sea leg, Mundra to Rotterdam. Gujarat lines and two forwarders, with the temperature range on every request.',
      destination: 'At Rotterdam, a Dutch broker lodges the import declaration and pays the duty for us, since we sold DDP.',
      warehousing: 'Then thirty days in GDP storage at the port, held at the range we stated, with bonded status so duty can be settled cleanly.',
    },
  },
  {
    id: 'breakdown-cutoff',
    title: 'Truck down before the cut-off',
    tagline: 'A loaded truck breaks down near Lonavala on the way to JNPT, with the vessel cut-off at 6 pm',
    kind: 'incident',
    text: 'Our truck carrying 2 containers of auto parts broke down near Lonavala on the way to JNPT, and the vessel cut-off is today at 6 pm. What should we do?',
    answers: {},
    connectors: ['VAHAN checks', 'E-way bill Part B', 'Dispatch desk', 'Maersk sailings', 'Booking email reader'],
    lesson: 'A problem in plain words becomes a recovery plan, run with your approval.',
    seed: 606,
    story: {
      understand:
        'Here is the problem. A truck with two loaded containers has broken down near Lonavala, on the expressway down to Nhava Sheva, about eighty kilometres out. The vessel cut-off is six this evening. Miss it, and the containers roll a week, with storage charges and a late shipment against the buyer’s date.',
    },
  },
];

export const SCENARIO_BY_ID: Record<string, Scenario> = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));
