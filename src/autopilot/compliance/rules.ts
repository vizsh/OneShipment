/**
 * Compliance rules, as data. Guidance only: every item is to be confirmed with the
 * exporter's licensed customs broker. Nothing here issues, numbers or validates a
 * licence; licence fields stay "Upload pending" until a real document is supplied.
 */
import type { StageId } from '../types';

export type RuleTrigger = 'export_from_india' | 'defence_military' | 'explosives' | 'eu_import' | 'out_of_gauge' | 'temperature_controlled' | 'pharma_eu';
export type WhoProvides = 'exporter' | 'cha' | 'forwarder' | 'transporter' | 'authority' | 'buyer' | 'importer' | 'insurer';

export interface Rule {
  id: string;
  title: string;
  authority: string;
  appliesWhen: RuleTrigger;
  stage: StageId;
  /** Profile fields that satisfy it, if any. */
  fields?: ('iec' | 'gstin' | 'adCode' | 'lut')[];
  /** A document the platform can draft, or that must be uploaded. */
  document?: { kind: 'draft' | 'upload'; name: string };
  blocking: boolean;
  whoProvides: WhoProvides;
  note: string;
  /** Show "Confirm with your licensed customs broker" beside it. */
  verify: boolean;
}

export const RULES: Rule[] = [
  // Always, for an export from India.
  { id: 'iec', title: 'Importer-Exporter Code (IEC)', authority: 'DGFT', appliesWhen: 'export_from_india', stage: 'compliance', fields: ['iec'], blocking: true, whoProvides: 'exporter', note: 'From the exporter profile.', verify: false },
  { id: 'gst', title: 'GST registration (GSTIN)', authority: 'GSTN', appliesWhen: 'export_from_india', stage: 'compliance', fields: ['gstin'], blocking: true, whoProvides: 'exporter', note: 'From the exporter profile.', verify: false },
  { id: 'lut', title: 'Letter of Undertaking (LUT) for zero-rated export', authority: 'GSTN', appliesWhen: 'export_from_india', stage: 'compliance', fields: ['lut'], blocking: false, whoProvides: 'exporter', note: 'Or pay IGST and claim a refund.', verify: true },
  { id: 'ad', title: 'AD code registered at the port', authority: 'Authorised dealer bank / ICEGATE', appliesWhen: 'export_from_india', stage: 'compliance', fields: ['adCode'], blocking: true, whoProvides: 'exporter', note: 'Registered against the port of export.', verify: true },
  { id: 'invoice', title: 'Commercial invoice', authority: 'Exporter', appliesWhen: 'export_from_india', stage: 'compliance', document: { kind: 'draft', name: 'Commercial invoice (draft)' }, blocking: false, whoProvides: 'exporter', note: 'Drafted from the brief; buyer and value to be completed.', verify: false },
  { id: 'packing', title: 'Packing list', authority: 'Exporter', appliesWhen: 'export_from_india', stage: 'compliance', document: { kind: 'draft', name: 'Packing list (draft)' }, blocking: false, whoProvides: 'exporter', note: 'Drafted from quantity and units.', verify: false },
  { id: 'sb', title: 'Shipping bill', authority: 'Indian Customs (ICEGATE)', appliesWhen: 'export_from_india', stage: 'export_customs', blocking: false, whoProvides: 'cha', note: 'Filed by the CHA on ICEGATE.', verify: true },
  { id: 'eway', title: 'E-way bill for the road leg', authority: 'GSTN', appliesWhen: 'export_from_india', stage: 'first_mile', blocking: false, whoProvides: 'transporter', note: 'Generated per vehicle before dispatch.', verify: false },
  { id: 'insurance', title: 'Marine cargo insurance', authority: 'Insurer', appliesWhen: 'export_from_india', stage: 'ocean', blocking: false, whoProvides: 'insurer', note: 'Depends on the Incoterm.', verify: false },
  { id: 'coo', title: 'Certificate of origin', authority: 'Export promotion council / chamber', appliesWhen: 'export_from_india', stage: 'export_customs', blocking: false, whoProvides: 'exporter', note: 'Non-preferential unless an agreement applies.', verify: true },

  // Defence and military goods.
  { id: 'scomet', title: 'SCOMET Category 6 export authorisation', authority: 'DDP, Ministry of Defence', appliesWhen: 'defence_military', stage: 'compliance', document: { kind: 'upload', name: 'SCOMET authorisation' }, blocking: true, whoProvides: 'authority', note: 'Munitions list items need a DDP authorisation before shipment.', verify: true },
  { id: 'euc', title: 'End-user certificate', authority: 'Foreign end user / government', appliesWhen: 'defence_military', stage: 'compliance', document: { kind: 'upload', name: 'End-user certificate' }, blocking: true, whoProvides: 'buyer', note: 'Signed by the end user; supports the SCOMET application.', verify: true },
  { id: 'dps', title: 'Denied-party screening', authority: 'Exporter (sanctions lists)', appliesWhen: 'defence_military', stage: 'compliance', document: { kind: 'upload', name: 'Screening record' }, blocking: true, whoProvides: 'exporter', note: 'Buyer, end user and every intermediary.', verify: true },
  { id: 'fr-import', title: 'Destination import authorisation (France)', authority: 'French authorities for war materiel', appliesWhen: 'defence_military', stage: 'destination', document: { kind: 'upload', name: 'Import authorisation (France)' }, blocking: true, whoProvides: 'importer', note: 'Held by the French importer before arrival.', verify: true },

  // Explosives (IMDG Class 1).
  { id: 'imdg', title: 'IMDG Class 1 dangerous-goods declaration', authority: 'IMO / carrier', appliesWhen: 'explosives', stage: 'ocean', document: { kind: 'upload', name: 'DG declaration' }, blocking: true, whoProvides: 'forwarder', note: 'Class, division and compatibility group per item.', verify: true },
  { id: 'peso', title: 'PESO licence for storage and transport', authority: 'PESO', appliesWhen: 'explosives', stage: 'first_mile', document: { kind: 'upload', name: 'PESO licence' }, blocking: true, whoProvides: 'exporter', note: 'Covers the road leg and any storage.', verify: true },
  { id: 'port-dg', title: 'Port permission for Class 1 cargo', authority: 'Port authority', appliesWhen: 'explosives', stage: 'export_customs', document: { kind: 'upload', name: 'Port permission' }, blocking: true, whoProvides: 'cha', note: 'Direct delivery to ship-side is common.', verify: true },
  { id: 'class1-carrier', title: 'Class 1 approved carriers only', authority: 'Carrier', appliesWhen: 'explosives', stage: 'ocean', blocking: true, whoProvides: 'forwarder', note: 'Only lines that accept Class 1 can be booked.', verify: true },

  // EU import.
  { id: 'eori', title: 'EORI number of the importer', authority: 'EU customs', appliesWhen: 'eu_import', stage: 'destination', blocking: false, whoProvides: 'importer', note: 'Held by the importer of record.', verify: true },
  { id: 'eu-decl', title: 'Import customs declaration', authority: 'Customs of the EU member state of arrival', appliesWhen: 'eu_import', stage: 'destination', blocking: false, whoProvides: 'cha', note: 'Lodged by the broker at the port of arrival.', verify: true },
  { id: 'eu-vat', title: 'Import VAT and duties', authority: 'Customs of the EU member state of arrival', appliesWhen: 'eu_import', stage: 'destination', blocking: false, whoProvides: 'importer', note: 'Depends on HS code and Incoterm.', verify: true },

  // Temperature-controlled cargo (pharma, perishables).
  { id: 'cold-chain', title: 'Temperature range and data loggers', authority: 'Exporter / buyer (GDP for medicines)', appliesWhen: 'temperature_controlled', stage: 'ocean', blocking: false, whoProvides: 'exporter', note: 'State the range on every request; reefer or insulated containers, with a logger in each.', verify: false },
  { id: 'cold-insurance', title: 'Cargo insurance covering temperature excursions', authority: 'Insurer', appliesWhen: 'temperature_controlled', stage: 'ocean', blocking: false, whoProvides: 'insurer', note: 'Standard cover may exclude spoilage; ask for it by name.', verify: false },
  // Active pharmaceutical ingredients into the EU.
  { id: 'api-wc', title: 'Written confirmation for active substances (EU)', authority: 'CDSCO, India, for the EU importer', appliesWhen: 'pharma_eu', stage: 'compliance', document: { kind: 'upload', name: 'Written confirmation (APIs)' }, blocking: false, whoProvides: 'exporter', note: 'The EU importer cannot release imported APIs without it, unless the manufacturing country is on the EU list. Get it before the ship sails.', verify: true },

  // Out of gauge.
  { id: 'survey', title: 'Route survey', authority: 'Transporter', appliesWhen: 'out_of_gauge', stage: 'first_mile', blocking: false, whoProvides: 'transporter', note: 'Bridges, wires and turns on the road leg.', verify: false },
  { id: 'odc', title: 'ODC permits per state', authority: 'State transport departments', appliesWhen: 'out_of_gauge', stage: 'first_mile', blocking: true, whoProvides: 'transporter', note: 'Gujarat and Maharashtra for this route.', verify: true },
  { id: 'bb', title: 'Break-bulk / RoRo booking', authority: 'Carrier', appliesWhen: 'out_of_gauge', stage: 'ocean', blocking: false, whoProvides: 'forwarder', note: 'Not a container booking.', verify: false },
];

/** Fictional exporter profile for the demo. Not a real business; values are visibly demo. */
export const DEMO_EXPORTER = {
  name: 'Saurashtra Precision Systems (demo)',
  iec: 'DEMO-IEC-0000',
  gstin: '24DEMO0000Z9Z9',
  adCode: 'DEMO-AD-INNSA',
  lut: 'DEMO-LUT-FY26',
};
export type ExporterProfile = typeof DEMO_EXPORTER;
