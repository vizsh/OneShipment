/**
 * The demo provider network: transporters (fleets and owner-drivers), customs brokers,
 * freight forwarders, shipping lines, barge operators and warehouses.
 *
 * EVERY COMPANY AND PERSON HERE IS FICTIONAL. Names were made up for the demo, and
 * every statistic (on-time %, response time, capacity, price band) is invented. Vehicle
 * numbers carry a DEMO series so they cannot be mistaken for real registrations. Do not
 * replace these with real company names or real performance data.
 */
import type { ProviderCategory } from '@/autopilot/types';
import type { Currency } from '@/lib/money';

export type Capability =
  | 'container_20ft'
  | 'container_40ft'
  | 'odc_trailer'
  | 'secure_escort'
  | 'gps_sealed'
  | 'imdg_class1'
  | 'export_clearance'
  | 'import_clearance'
  | 'defence_scomet'
  | 'defence_import'
  | 'aeo'
  | 'restricted_cargo'
  | 'breakbulk_roro'
  | 'barge'
  | 'bonded'
  | 'secure'
  | 'climate';

export interface Provider {
  id: string;
  name: string;
  category: ProviderCategory;
  /** Transporters only: a fleet operator, or one owner-driver with one truck. */
  kind?: 'fleet' | 'driver';
  city: string;
  country: string;
  /** Coverage tokens: ISO 3166-2 regions, UN/LOCODEs, or POL-POD lanes ("INNSA-FRLEH", "INNSA-*"). */
  serves: string[];
  capabilities: Capability[];
  badges: string[];
  /** Typical first reply, hours. */
  responseHrs: number;
  /** On time over the last 90 days on the demo network, 0–100. */
  onTimePct: number;
  rating: number;
  /** Trucks for a transporter, tonnes for a warehouse, TEU per sailing for a line. */
  capacity: number;
  vehicleNo?: string;
  /** Indicative demo price band, USD base, per `per`. */
  price: { low: number; high: number; per: 'truck' | 'container' | 'shipment' | 'tonne-month' | 'barge' };
  transitDays?: number;
  /** Ocean and barge: g CO2e per tonne-km. */
  gPerTkm?: number;
  /** Customs brokers: typical clearance, hours. */
  customsHrs?: number;
  demurrageRate?: number;
  contact: string;
}

/** Freight is quoted in dollars everywhere; local services in the provider's own currency. */
export function providerCurrency(p: Pick<Provider, 'category' | 'country'>): Currency {
  if (p.category === 'forwarder' || p.category === 'shipping_line') return 'USD';
  return p.country === 'IN' ? 'INR' : 'EUR';
}

type P = Omit<Provider, 'category'>;
const of = (category: ProviderCategory, xs: P[]): Provider[] => xs.map((x) => ({ ...x, category }));

const GJ_MH = ['IN-GJ', 'IN-MH'];

const TRANSPORTERS = of('transporter', [
  { id: 'tr-kathiawar', name: 'Kathiawar Haul Co.', kind: 'fleet', city: 'Rajkot', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'container_40ft', 'gps_sealed', 'secure_escort'], badges: ['Defence-cleared drivers', 'GPS sealed'], responseHrs: 1.5, onTimePct: 96, rating: 4.8, capacity: 20, price: { low: 690, high: 820, per: 'truck' }, contact: 'Dispatch desk' },
  { id: 'tr-girline', name: 'Girline Roadways', kind: 'fleet', city: 'Rajkot', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'gps_sealed', 'secure_escort'], badges: ['GPS sealed'], responseHrs: 2, onTimePct: 94, rating: 4.7, capacity: 18, price: { low: 670, high: 800, per: 'truck' }, contact: 'Fleet manager' },
  { id: 'tr-sabar', name: 'Sabar Trailer Lines', kind: 'fleet', city: 'Ahmedabad', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'container_40ft', 'odc_trailer'], badges: ['ODC permits in-house'], responseHrs: 3, onTimePct: 92, rating: 4.6, capacity: 14, price: { low: 650, high: 790, per: 'truck' }, contact: 'Operations' },
  { id: 'tr-konkanpath', name: 'Konkanpath Movers', kind: 'fleet', city: 'Navi Mumbai', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'container_40ft'], badges: [], responseHrs: 4, onTimePct: 89, rating: 4.4, capacity: 12, price: { low: 640, high: 760, per: 'truck' }, contact: 'Bookings' },
  { id: 'tr-heavyaxle', name: 'Heavy Axle Projects', kind: 'fleet', city: 'Vadodara', country: 'IN', serves: GJ_MH, capabilities: ['odc_trailer', 'secure_escort'], badges: ['Hydraulic axles', 'Route surveys'], responseHrs: 6, onTimePct: 91, rating: 4.5, capacity: 8, price: { low: 2100, high: 3400, per: 'truck' }, contact: 'Projects desk' },
  { id: 'tr-sentinel', name: 'Sentinel Hazmat Carriers', kind: 'fleet', city: 'Bharuch', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'imdg_class1', 'secure_escort', 'gps_sealed'], badges: ['PESO-licensed fleet (demo)', 'Class 1 trained'], responseHrs: 5, onTimePct: 93, rating: 4.6, capacity: 12, price: { low: 1100, high: 1450, per: 'truck' }, contact: 'Hazmat desk' },
  { id: 'tr-tapi', name: 'Tapi Valley Logistics', kind: 'fleet', city: 'Surat', country: 'IN', serves: ['IN-GJ', 'IN-MH', 'IN-RJ'], capabilities: ['container_20ft'], badges: [], responseHrs: 2.5, onTimePct: 87, rating: 4.2, capacity: 9, price: { low: 620, high: 740, per: 'truck' }, contact: 'Dispatch' },
  { id: 'tr-drv-1', name: 'Mahesh P. (owner-driver)', kind: 'driver', city: 'Rajkot', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'gps_sealed'], badges: ['12 yrs on JNPT run'], responseHrs: 0.5, onTimePct: 95, rating: 4.9, capacity: 1, vehicleNo: 'GJ 03 DEMO 0417', price: { low: 660, high: 740, per: 'truck' }, contact: 'Direct' },
  { id: 'tr-drv-2', name: 'Imran S. (owner-driver)', kind: 'driver', city: 'Morbi', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft'], badges: [], responseHrs: 0.8, onTimePct: 93, rating: 4.7, capacity: 1, vehicleNo: 'GJ 36 DEMO 1182', price: { low: 650, high: 730, per: 'truck' }, contact: 'Direct' },
  { id: 'tr-drv-3', name: 'Gurpreet K. (owner-driver)', kind: 'driver', city: 'Jamnagar', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'container_40ft'], badges: ['Night-run certified'], responseHrs: 1, onTimePct: 92, rating: 4.6, capacity: 1, vehicleNo: 'GJ 10 DEMO 2290', price: { low: 655, high: 745, per: 'truck' }, contact: 'Direct' },
  { id: 'tr-drv-4', name: 'Ravi D. (owner-driver)', kind: 'driver', city: 'Bhiwandi', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft'], badges: [], responseHrs: 1.2, onTimePct: 90, rating: 4.5, capacity: 1, vehicleNo: 'MH 04 DEMO 3356', price: { low: 640, high: 720, per: 'truck' }, contact: 'Direct' },
  { id: 'tr-drv-5', name: 'Sunita R. (owner-driver)', kind: 'driver', city: 'Rajkot', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'gps_sealed'], badges: ['Women-led fleet network'], responseHrs: 0.7, onTimePct: 94, rating: 4.8, capacity: 1, vehicleNo: 'GJ 03 DEMO 4471', price: { low: 660, high: 735, per: 'truck' }, contact: 'Direct' },
  { id: 'tr-drv-6', name: 'Anil V. (owner-driver)', kind: 'driver', city: 'Gondal', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft'], badges: [], responseHrs: 1.5, onTimePct: 88, rating: 4.3, capacity: 1, vehicleNo: 'GJ 03 DEMO 5508', price: { low: 630, high: 710, per: 'truck' }, contact: 'Direct' },
  { id: 'tr-drv-7', name: 'Prakash T. (owner-driver)', kind: 'driver', city: 'Vapi', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft', 'container_40ft'], badges: [], responseHrs: 1.1, onTimePct: 91, rating: 4.5, capacity: 1, vehicleNo: 'GJ 15 DEMO 6620', price: { low: 645, high: 725, per: 'truck' }, contact: 'Direct' },
  { id: 'tr-drv-8', name: 'Joseph M. (owner-driver)', kind: 'driver', city: 'Panvel', country: 'IN', serves: GJ_MH, capabilities: ['container_20ft'], badges: ['Port pass holder'], responseHrs: 0.9, onTimePct: 92, rating: 4.6, capacity: 1, vehicleNo: 'MH 46 DEMO 7714', price: { low: 650, high: 730, per: 'truck' }, contact: 'Direct' },
  // France: on-carriage from Le Havre by road.
  { id: 'tr-seinefret', name: 'Seinefret Routier', kind: 'fleet', city: 'Rouen', country: 'FR', serves: ['FR-NOR', 'FR-IDF'], capabilities: ['container_20ft', 'container_40ft', 'secure_escort', 'gps_sealed'], badges: ['Secure escort', 'TAPA-style security (demo)'], responseHrs: 3, onTimePct: 95, rating: 4.7, capacity: 30, price: { low: 780, high: 950, per: 'truck' }, contact: 'Exploitation' },
  { id: 'tr-normandie', name: 'Transports Côte d’Albâtre', kind: 'fleet', city: 'Le Havre', country: 'FR', serves: ['FR-NOR', 'FR-IDF'], capabilities: ['container_20ft', 'container_40ft'], badges: [], responseHrs: 4, onTimePct: 91, rating: 4.4, capacity: 25, price: { low: 740, high: 900, per: 'truck' }, contact: 'Affrètement' },
  { id: 'tr-lutece', name: 'Lutèce Convoyage', kind: 'fleet', city: 'Gennevilliers', country: 'FR', serves: ['FR-NOR', 'FR-IDF'], capabilities: ['container_20ft', 'odc_trailer', 'secure_escort'], badges: ['ODC convoys'], responseHrs: 5, onTimePct: 92, rating: 4.5, capacity: 22, price: { low: 760, high: 980, per: 'truck' }, contact: 'Convois exceptionnels' },
  // Other origins and destinations, for briefs beyond the Gujarat–Maharashtra corridor.
  { id: 'tr-deccanlink', name: 'Deccan Link Carriers', kind: 'fleet', city: 'Bengaluru', country: 'IN', serves: ['IN-KA', 'IN-TN'], capabilities: ['container_20ft', 'container_40ft', 'gps_sealed'], badges: ['GPS sealed'], responseHrs: 2.5, onTimePct: 93, rating: 4.6, capacity: 16, price: { low: 620, high: 760, per: 'truck' }, contact: 'Dispatch' },
  { id: 'tr-kaveri', name: 'Kaveri Road Freight', kind: 'fleet', city: 'Coimbatore', country: 'IN', serves: ['IN-TN', 'IN-KA', 'IN-KL'], capabilities: ['container_20ft', 'container_40ft'], badges: ['Tiruppur textile runs'], responseHrs: 3, onTimePct: 91, rating: 4.4, capacity: 12, price: { low: 560, high: 690, per: 'truck' }, contact: 'Bookings' },
  { id: 'tr-gtroad', name: 'Grand Trunk Haulage', kind: 'fleet', city: 'Ludhiana', country: 'IN', serves: ['IN-PB', 'IN-HR', 'IN-DL', 'IN-UP', 'IN-RJ'], capabilities: ['container_20ft', 'container_40ft', 'gps_sealed'], badges: ['ICD rail links'], responseHrs: 3.5, onTimePct: 90, rating: 4.4, capacity: 22, price: { low: 640, high: 780, per: 'truck' }, contact: 'Control room' },
  { id: 'tr-hansaroad', name: 'Hansa Strassen Logistik', kind: 'fleet', city: 'Hamburg', country: 'DE', serves: ['DE-HH', 'DE-BY', 'DE-HE', 'DE-BE'], capabilities: ['container_20ft', 'container_40ft', 'odc_trailer'], badges: ['Heavy-haul permits (demo)'], responseHrs: 4, onTimePct: 94, rating: 4.6, capacity: 15, price: { low: 780, high: 1150, per: 'truck' }, contact: 'Disposition' },
  { id: 'tr-maasweg', name: 'Maasweg Koel Transport', kind: 'fleet', city: 'Rotterdam', country: 'NL', serves: ['NL-ZH', 'NL-NH'], capabilities: ['container_20ft', 'climate'], badges: ['Reefer and GDP trucks (demo)'], responseHrs: 3, onTimePct: 95, rating: 4.7, capacity: 10, price: { low: 520, high: 760, per: 'truck' }, contact: 'Planning' },
]);

const BARGES = of('barge', [
  { id: 'bg-fluvia', name: 'Fluvia Seine Shuttle', city: 'Le Havre', country: 'FR', serves: ['FR-NOR', 'FR-IDF'], capabilities: ['barge', 'container_20ft', 'secure'], badges: ['Weekly Le Havre ↔ Gennevilliers', 'Lowest CO₂e'], responseHrs: 6, onTimePct: 90, rating: 4.5, capacity: 200, price: { low: 9800, high: 12400, per: 'barge' }, transitDays: 2, gPerTkm: 21, contact: 'Planning fluvial' },
  { id: 'bg-batelier', name: 'Batelier Express', city: 'Rouen', country: 'FR', serves: ['FR-NOR', 'FR-IDF'], capabilities: ['barge', 'container_20ft'], badges: ['Twice weekly'], responseHrs: 8, onTimePct: 86, rating: 4.2, capacity: 120, price: { low: 9200, high: 11800, per: 'barge' }, transitDays: 2, gPerTkm: 23, contact: 'Booking' },
]);

const BROKERS = of('customs_broker', [
  { id: 'cb-arvind', name: 'Arvind Clearing House', city: 'Navi Mumbai', country: 'IN', serves: ['INNSA', 'INBOM'], capabilities: ['export_clearance', 'defence_scomet', 'aeo'], badges: ['AEO-T2 (demo)', 'SCOMET filings'], responseHrs: 2, onTimePct: 97, rating: 4.8, capacity: 0, price: { low: 450, high: 700, per: 'shipment' }, customsHrs: 5.5, contact: 'Licensing cell' },
  { id: 'cb-portline', name: 'Portline Customs Associates', city: 'Navi Mumbai', country: 'IN', serves: ['INNSA'], capabilities: ['export_clearance', 'defence_scomet', 'aeo'], badges: ['AEO-T1 (demo)', 'Defence exports desk'], responseHrs: 3, onTimePct: 95, rating: 4.7, capacity: 0, price: { low: 420, high: 650, per: 'shipment' }, customsHrs: 6.2, contact: 'Export desk' },
  { id: 'cb-dhruv', name: 'Dhruv Shipping Agency (CHA)', city: 'Mumbai', country: 'IN', serves: ['INNSA', 'INBOM'], capabilities: ['export_clearance', 'aeo'], badges: ['AEO-T1 (demo)'], responseHrs: 2.5, onTimePct: 93, rating: 4.5, capacity: 0, price: { low: 300, high: 480, per: 'shipment' }, customsHrs: 6.8, contact: 'Operations' },
  { id: 'cb-saurashtra', name: 'Saurashtra Customs Brokers', city: 'Mundra', country: 'IN', serves: ['INMUN', 'INPAV'], capabilities: ['export_clearance', 'defence_scomet'], badges: ['Mundra & Pipavav'], responseHrs: 3, onTimePct: 94, rating: 4.6, capacity: 0, price: { low: 380, high: 560, per: 'shipment' }, customsHrs: 6, contact: 'Clearance' },
  { id: 'cb-nhava', name: 'Nhava Gate Clearing', city: 'Uran', country: 'IN', serves: ['INNSA'], capabilities: ['export_clearance'], badges: [], responseHrs: 4, onTimePct: 88, rating: 4.1, capacity: 0, price: { low: 260, high: 400, per: 'shipment' }, customsHrs: 8.4, contact: 'Desk' },
  { id: 'cb-havre-douane', name: 'Normandie Douane Conseil', city: 'Le Havre', country: 'FR', serves: ['FRLEH'], capabilities: ['import_clearance', 'defence_import', 'aeo'], badges: ['OEA (demo)', 'Controlled-goods imports'], responseHrs: 3, onTimePct: 96, rating: 4.8, capacity: 0, price: { low: 520, high: 820, per: 'shipment' }, customsHrs: 7, contact: 'Service douane' },
  { id: 'cb-estuaire', name: 'Estuaire Transit & Douane', city: 'Le Havre', country: 'FR', serves: ['FRLEH'], capabilities: ['import_clearance', 'aeo'], badges: ['OEA (demo)'], responseHrs: 2.5, onTimePct: 93, rating: 4.5, capacity: 0, price: { low: 420, high: 650, per: 'shipment' }, customsHrs: 6.5, contact: 'Déclarations' },
  { id: 'cb-portmaritime', name: 'Port Maritime Déclarants', city: 'Le Havre', country: 'FR', serves: ['FRLEH', 'FRFOS'], capabilities: ['import_clearance', 'defence_import'], badges: ['Le Havre & Fos'], responseHrs: 5, onTimePct: 91, rating: 4.3, capacity: 0, price: { low: 460, high: 700, per: 'shipment' }, customsHrs: 8, contact: 'Import' },
  { id: 'cb-coromandel', name: 'Coromandel Customs House', city: 'Chennai', country: 'IN', serves: ['INMAA'], capabilities: ['export_clearance', 'aeo'], badges: ['AEO-T1 (demo)', 'Textile & auto exports'], responseHrs: 2.5, onTimePct: 94, rating: 4.6, capacity: 0, price: { low: 260, high: 380, per: 'shipment' }, customsHrs: 7, contact: 'Filing desk' },
  { id: 'cb-kutch', name: 'Kutch Gate Clearing Agency', city: 'Mundra', country: 'IN', serves: ['INMUN'], capabilities: ['export_clearance', 'aeo'], badges: ['AEO-T1 (demo)', 'Pharma export desk'], responseHrs: 2, onTimePct: 95, rating: 4.6, capacity: 0, price: { low: 280, high: 410, per: 'shipment' }, customsHrs: 6, contact: 'Docs desk' },
  { id: 'cb-elbe', name: 'Elbkai Zollagentur', city: 'Hamburg', country: 'DE', serves: ['DEHAM'], capabilities: ['import_clearance', 'aeo'], badges: ['AEO (demo)'], responseHrs: 3, onTimePct: 95, rating: 4.6, capacity: 0, price: { low: 380, high: 590, per: 'shipment' }, customsHrs: 6, contact: 'Zollabteilung' },
  { id: 'cb-nordkai', name: 'Nordkai Customs Services', city: 'Hamburg', country: 'DE', serves: ['DEHAM'], capabilities: ['import_clearance'], badges: [], responseHrs: 5, onTimePct: 90, rating: 4.3, capacity: 0, price: { low: 340, high: 520, per: 'shipment' }, customsHrs: 9, contact: 'Desk' },
  { id: 'cb-maasvlakte', name: 'Maasvlakte Douane Partners', city: 'Rotterdam', country: 'NL', serves: ['NLRTM'], capabilities: ['import_clearance', 'aeo'], badges: ['AEO (demo)', 'Pharma imports'], responseHrs: 2.5, onTimePct: 96, rating: 4.7, capacity: 0, price: { low: 400, high: 620, per: 'shipment' }, customsHrs: 5, contact: 'Declarations' },
  { id: 'cb-waalhaven', name: 'Waalhaven Customs Agency', city: 'Rotterdam', country: 'NL', serves: ['NLRTM'], capabilities: ['import_clearance'], badges: [], responseHrs: 4, onTimePct: 91, rating: 4.3, capacity: 0, price: { low: 350, high: 540, per: 'shipment' }, customsHrs: 8, contact: 'Desk' },
]);

const FORWARDERS = of('forwarder', [
  { id: 'fw-meridian', name: 'Meridian Arc Forwarding', city: 'Mumbai', country: 'IN', serves: ['INNSA-*', 'INMUN-*'], capabilities: ['restricted_cargo', 'breakbulk_roro', 'container_20ft'], badges: ['Project & defence cargo', 'FIATA-style FBL (demo)'], responseHrs: 4, onTimePct: 95, rating: 4.7, capacity: 0, price: { low: 1650, high: 2100, per: 'container' }, transitDays: 24, gPerTkm: 9.8, demurrageRate: 2.4, contact: 'Key accounts' },
  { id: 'fw-bluewake', name: 'Bluewake Global Logistics', city: 'Ahmedabad', country: 'IN', serves: ['INNSA-*', 'INMUN-*', 'INPAV-*'], capabilities: ['restricted_cargo', 'container_20ft'], badges: ['Licensed-cargo desk'], responseHrs: 5, onTimePct: 92, rating: 4.5, capacity: 0, price: { low: 1500, high: 1950, per: 'container' }, transitDays: 26, gPerTkm: 9.2, demurrageRate: 3.1, contact: 'Ocean desk' },
  { id: 'fw-tradewind', name: 'Tradewind Cargo Partners', city: 'Navi Mumbai', country: 'IN', serves: ['INNSA-*'], capabilities: ['container_20ft'], badges: [], responseHrs: 3, onTimePct: 90, rating: 4.3, capacity: 0, price: { low: 1380, high: 1760, per: 'container' }, transitDays: 25, gPerTkm: 10.4, demurrageRate: 3.8, contact: 'Sales' },
  { id: 'fw-saffron', name: 'Saffron Route Freight', city: 'Pune', country: 'IN', serves: ['INNSA-FRLEH', 'INNSA-DEHAM', 'INNSA-NLRTM'], capabilities: ['restricted_cargo', 'container_20ft', 'imdg_class1'], badges: ['DG & Class 1 desk'], responseHrs: 6, onTimePct: 93, rating: 4.6, capacity: 0, price: { low: 1720, high: 2250, per: 'container' }, transitDays: 25, gPerTkm: 9.6, demurrageRate: 2.9, contact: 'DG desk' },
  { id: 'fw-indigo', name: 'Indigo Compass Logistics', city: 'Vadodara', country: 'IN', serves: ['INNSA-*', 'INPAV-*'], capabilities: ['container_20ft', 'breakbulk_roro'], badges: ['Out-of-gauge specialists'], responseHrs: 5, onTimePct: 89, rating: 4.3, capacity: 0, price: { low: 1420, high: 1880, per: 'container' }, transitDays: 26, gPerTkm: 10.1, demurrageRate: 3.5, contact: 'Projects' },
]);

const LINES = of('shipping_line', [
  { id: 'sl-orion', name: 'Orion Meridional Line', city: 'Mumbai', country: 'IN', serves: ['INNSA-FRLEH', 'INNSA-DEHAM', 'INNSA-NLRTM'], capabilities: ['restricted_cargo', 'container_20ft', 'container_40ft'], badges: ['Weekly INNSA → FRLEH (demo)'], responseHrs: 8, onTimePct: 88, rating: 4.4, capacity: 9000, price: { low: 1450, high: 1800, per: 'container' }, transitDays: 23, gPerTkm: 8.9, demurrageRate: 3.4, contact: 'Line agency' },
  { id: 'sl-cobaltsea', name: 'Cobalt Sea Carriers', city: 'Mumbai', country: 'IN', serves: ['INNSA-*'], capabilities: ['restricted_cargo', 'breakbulk_roro', 'imdg_class1'], badges: ['RoRo & break-bulk', 'Class 1 stowage'], responseHrs: 10, onTimePct: 86, rating: 4.2, capacity: 4200, price: { low: 1600, high: 2300, per: 'container' }, transitDays: 27, gPerTkm: 11.2, demurrageRate: 4.1, contact: 'Chartering' },
  { id: 'sl-azurewake', name: 'Azure Wake Shipping', city: 'Chennai', country: 'IN', serves: ['INMAA-*', 'INNSA-FRLEH'], capabilities: ['container_20ft', 'container_40ft'], badges: [], responseHrs: 9, onTimePct: 84, rating: 4.0, capacity: 7000, price: { low: 1320, high: 1650, per: 'container' }, transitDays: 25, gPerTkm: 9.1, demurrageRate: 4.6, contact: 'Agency' },
  { id: 'sl-northstar', name: 'Northstar Feeder & Ocean', city: 'Mundra', country: 'IN', serves: ['INMUN-*', 'INPAV-*', 'INNSA-NLRTM'], capabilities: ['container_20ft'], badges: ['Gujarat ports'], responseHrs: 7, onTimePct: 87, rating: 4.1, capacity: 5200, price: { low: 1280, high: 1600, per: 'container' }, transitDays: 24, gPerTkm: 9.4, demurrageRate: 4.0, contact: 'Agency' },
]);

const WAREHOUSES = of('warehouse', [
  { id: 'wh-gennevilliers', name: 'Entrepôt Sécurisé Gennevilliers', city: 'Gennevilliers', country: 'FR', serves: ['FR-IDF'], capabilities: ['secure', 'bonded', 'climate'], badges: ['Bonded (demo)', '24/7 armed guarding', '12 km from Paris'], responseHrs: 5, onTimePct: 97, rating: 4.8, capacity: 2500, price: { low: 14, high: 19, per: 'tonne-month' }, contact: 'Gestion des stocks' },
  { id: 'wh-roissy', name: 'Roissy Bonded Logistics Park', city: 'Roissy', country: 'FR', serves: ['FR-IDF'], capabilities: ['secure', 'bonded'], badges: ['Bonded (demo)', 'Near CDG'], responseHrs: 4, onTimePct: 94, rating: 4.6, capacity: 1800, price: { low: 13, high: 17, per: 'tonne-month' }, contact: 'Logistique' },
  { id: 'wh-evry', name: 'Évry Défense Stockage', city: 'Évry', country: 'FR', serves: ['FR-IDF'], capabilities: ['secure', 'bonded', 'climate'], badges: ['Defence-grade vault (demo)', 'Climate control'], responseHrs: 7, onTimePct: 95, rating: 4.7, capacity: 1200, price: { low: 17, high: 23, per: 'tonne-month' }, contact: 'Direction' },
  { id: 'wh-bonneuil', name: 'Bonneuil Port Warehousing', city: 'Bonneuil-sur-Marne', country: 'FR', serves: ['FR-IDF'], capabilities: ['bonded'], badges: ['Riverside, barge berth'], responseHrs: 3, onTimePct: 91, rating: 4.4, capacity: 3000, price: { low: 10, high: 14, per: 'tonne-month' }, contact: 'Accueil' },
  { id: 'wh-cergy', name: 'Cergy Industrial Storage', city: 'Cergy', country: 'FR', serves: ['FR-IDF'], capabilities: ['secure'], badges: [], responseHrs: 6, onTimePct: 89, rating: 4.1, capacity: 800, price: { low: 9, high: 12, per: 'tonne-month' }, contact: 'Commercial' },
  { id: 'wh-havre', name: 'Docks Sous Douane du Havre', city: 'Le Havre', country: 'FR', serves: ['FR-NOR'], capabilities: ['secure', 'bonded'], badges: ['Port-side bonded (demo)'], responseHrs: 4, onTimePct: 93, rating: 4.5, capacity: 5000, price: { low: 11, high: 15, per: 'tonne-month' }, contact: 'Exploitation' },
  { id: 'wh-massy', name: 'Massy Sud Logistique', city: 'Massy', country: 'FR', serves: ['FR-IDF'], capabilities: ['secure', 'bonded'], badges: ['Bonded (demo)', 'Rail siding'], responseHrs: 6, onTimePct: 92, rating: 4.4, capacity: 1500, price: { low: 12, high: 16, per: 'tonne-month' }, contact: 'Plateforme' },
  { id: 'wh-botlek', name: 'Botlek Pharma Logistics Centre', city: 'Rotterdam', country: 'NL', serves: ['NL-ZH'], capabilities: ['bonded', 'climate', 'secure'], badges: ['GDP pharma storage (demo)', '2–8 °C and 15–25 °C zones'], responseHrs: 3, onTimePct: 96, rating: 4.8, capacity: 2500, price: { low: 18, high: 26, per: 'tonne-month' }, contact: 'Customer service' },
  { id: 'wh-europoort', name: 'Europoort Bonded Storage', city: 'Rotterdam', country: 'NL', serves: ['NL-ZH'], capabilities: ['bonded'], badges: ['Bonded (demo)'], responseHrs: 4, onTimePct: 92, rating: 4.4, capacity: 6000, price: { low: 10, high: 14, per: 'tonne-month' }, contact: 'Operations' },
  { id: 'wh-waltershof', name: 'Waltershof Zolllager', city: 'Hamburg', country: 'DE', serves: ['DE-HH'], capabilities: ['bonded', 'secure'], badges: ['Bonded (demo)'], responseHrs: 4, onTimePct: 93, rating: 4.5, capacity: 4000, price: { low: 11, high: 16, per: 'tonne-month' }, contact: 'Lagerverwaltung' },
]);

export const PROVIDERS: Provider[] = [...TRANSPORTERS, ...BARGES, ...BROKERS, ...FORWARDERS, ...LINES, ...WAREHOUSES];
export const PROVIDER_BY_ID: Record<string, Provider> = Object.fromEntries(PROVIDERS.map((p) => [p.id, p]));

export const CATEGORY_LABEL: Record<ProviderCategory, string> = {
  transporter: 'Transporters',
  customs_broker: 'Customs brokers',
  forwarder: 'Freight forwarders',
  shipping_line: 'Shipping lines',
  barge: 'Barge operators',
  warehouse: 'Warehouses',
};

export const CAPABILITY_LABEL: Record<Capability, string> = {
  container_20ft: '20ft container',
  container_40ft: '40ft container',
  odc_trailer: 'ODC / hydraulic trailer',
  secure_escort: 'Secure escort',
  gps_sealed: 'GPS e-seal',
  imdg_class1: 'IMDG Class 1',
  export_clearance: 'Export clearance',
  import_clearance: 'Import clearance',
  defence_scomet: 'Defence / SCOMET',
  defence_import: 'Controlled-goods import',
  aeo: 'AEO / OEA',
  restricted_cargo: 'Restricted cargo (licence)',
  breakbulk_roro: 'Break-bulk / RoRo',
  barge: 'Barge',
  bonded: 'Bonded',
  secure: 'Secure',
  climate: 'Climate control',
};
