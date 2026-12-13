/**
 * The golden scenario: the sentence the demo (`?autopilot=demo`) runs, and the intent
 * both parser paths must agree on.
 */
import type { ShipmentIntent } from './types';

export const GOLDEN_TEXT =
  'I want to export 1000 tons of defence equipments to paris france by water I also want to store the materials at the factory at france and I also want to transport my goods from my rajkot warehouse to mumbai port so transports facilites are required here also.';

export const EXAMPLES = [
  GOLDEN_TEXT,
  'Ship 18 tonnes of forged crankshafts from our Pune factory to Hamburg by sea, FOB, ready by 20 Jan.',
  'Export 40,000 kg of pharma APIs from Ahmedabad to Rotterdam by sea and store them near the port for 30 days.',
  'Send 6 containers of cotton yarn from Tiruppur to Felixstowe, FOB.',
  'Customs raised a query on our shipping bill at Nhava Sheva and the LEO is pending. The vessel cut-off is tomorrow at 10 am.',
  'Where is my container?',
  'The Red Sea is closed, what now?',
];

export const GOLDEN_INTENT: ShipmentIntent = {
  commodity: 'defence equipment',
  cargoCategory: 'defence_military',
  quantity: { value: 1000, unit: 't' },
  origin: { name: 'Rajkot', region: 'Gujarat', country: 'IN', kind: 'warehouse', locode: 'INRAJ', assumed: false },
  exportPort: { name: 'Nhava Sheva (JNPT)', region: 'Maharashtra', country: 'IN', kind: 'port', locode: 'INNSA', assumed: true, alternatives: ['INBOM', 'INMUN', 'INPAV'] },
  mainMode: 'sea',
  destination: { name: 'Paris', region: 'Île-de-France', country: 'FR', kind: 'city', locode: 'FRPAR', assumed: false },
  importPort: { name: 'Le Havre', region: 'Normandy', country: 'FR', kind: 'port', locode: 'FRLEH', assumed: true, alternatives: [] },
  onCarriage: { options: ['inland_waterway_seine', 'road'], chosen: null },
  services: ['first_mile_transport', 'export_customs', 'ocean_freight', 'import_customs', 'on_carriage', 'destination_warehousing'],
  warehousing: { region: 'Paris region (Île-de-France)', nearFactory: true, durationDays: null },
  missing: ['equipmentType_or_HS', 'containerisable', 'containsExplosives', 'readyDate', 'incoterm', 'buyerAndEndUser', 'warehouseDuration'],
  notes: [
    '"Mumbai port" could be Nhava Sheva (JNPT, INNSA) or Mumbai Port (INBOM). Assumed Nhava Sheva, which handles most containers. Mundra or Pipavav are closer to Rajkot.',
    'Paris is inland: assumed Le Havre (FRLEH) as the port of discharge.',
  ],
};
