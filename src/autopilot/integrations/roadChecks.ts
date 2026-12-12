/**
 * Before the trucks roll: what the platform checks and prepares once a transporter
 * accepts the first-mile request.
 *
 * - Vehicle checks through ULIP's VAHAN API (registration, fitness, permit, insurance,
 *   PUC). Simulated: ULIP access needs an approved account, so these results are
 *   generated, labelled as such, for the demo's fictional "DEMO" plates.
 * - The GST e-way bill: Part A filled from the imported invoice and the brief, Part B
 *   (the vehicle) at dispatch. Real generation goes through a GST Suvidha Provider, so
 *   the number here is simulated too. Validity follows the rule of one day per 200 km
 *   for an ordinary vehicle, counted from Part B.
 *
 * Pure: everything comes from the request record, the brief and the invoice.
 */
import { PROVIDER_BY_ID } from '@/data/providers';
import { roadKm, roadKmBetween } from '../distance';
import { DEMO_EXPORTER } from '../compliance/rules';
import type { OutboundRequest } from '../store';
import { hashSeed, rng } from '../transport';
import type { ShipmentIntent } from '../types';
import type { ImportedInvoice } from './tally';

export type CheckState = 'ok' | 'warn' | 'fail';
export interface VehicleCheck {
  plate: string;
  owner: string;
  checks: { label: string; value: string; state: CheckState }[];
}

const DAY = 86_400_000;
const fmt = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** RTO codes near each Gujarat/Maharashtra city in the demo network. */
const RTO: Record<string, string> = { Rajkot: 'GJ 03', Morbi: 'GJ 36', Jamnagar: 'GJ 10', Ahmedabad: 'GJ 01', Bhiwandi: 'MH 04', 'Navi Mumbai': 'MH 43', Vapi: 'GJ 15', Gondal: 'GJ 03' };

/**
 * VAHAN-style checks for up to `count` of the trucks a transporter assigned. Plates use
 * the demo network's DEMO series, so they can never be a real registration.
 */
export function vehicleChecks(record: OutboundRequest, now: number, count = 3): VehicleCheck[] {
  const p = PROVIDER_BY_ID[record.providerId];
  const rand = rng(hashSeed(`vahan:${record.providerId}`));
  const n = Math.min(count, Math.max(1, record.units ?? 1));
  const rto = RTO[p?.city ?? ''] ?? 'GJ 03';
  return Array.from({ length: n }, (_, k) => {
    const plate = p?.vehicleNo && k === 0 ? p.vehicleNo : `${rto} DEMO ${String(1000 + Math.floor(rand() * 8999)).padStart(4, '0')}`;
    const fitness = now + (90 + Math.floor(rand() * 500)) * DAY;
    const insurance = now + (30 + Math.floor(rand() * 300)) * DAY;
    // One PUC certificate near expiry, so the check has something to say.
    const pucDays = k === n - 1 ? 6 : 40 + Math.floor(rand() * 120);
    return {
      plate,
      owner: p?.name ?? record.providerName,
      checks: [
        { label: 'Registration', value: 'Active · goods carrier', state: 'ok' },
        { label: 'Fitness', value: `Valid to ${fmt(fitness)}`, state: 'ok' },
        { label: 'National permit', value: 'Valid · all-India goods', state: 'ok' },
        { label: 'Insurance', value: `Valid to ${fmt(insurance)}`, state: 'ok' },
        { label: 'PUC', value: pucDays < 15 ? `Expires in ${pucDays} days` : `Valid to ${fmt(now + pucDays * DAY)}`, state: pucDays < 15 ? 'warn' : 'ok' },
      ],
    };
  });
}

/** Approximate road distances between the demo's origins and ports, in km. */
export { roadKm };

/** E-way bill validity for an ordinary vehicle: one day per 200 km or part of it. */
export const ewayValidityDays = (km: number) => Math.max(1, Math.ceil(km / 200));

export interface EwayField {
  label: string;
  value: string;
  from: 'invoice' | 'brief' | 'profile' | 'transporter' | 'rule' | 'pending';
}

export interface EwayBill {
  status: 'part_a_ready' | 'generated';
  partA: EwayField[];
  partB: EwayField[];
  km: number | null;
  validityDays: number | null;
  /** Only when generated; simulated, and says so. */
  number: string | null;
  heldReason: string | null;
}

/** GST state codes for the demo's ports of export. */
const STATE_CODE: Record<string, string> = { Maharashtra: '27 · Maharashtra', Gujarat: '24 · Gujarat' };

export function ewayBill(opts: { intent: ShipmentIntent; invoice: ImportedInvoice | null; record: OutboundRequest; vehicles: VehicleCheck[]; licenceHeld: boolean }): EwayBill {
  const { intent, invoice, record, vehicles, licenceHeld } = opts;
  const km = roadKm(intent.origin?.locode, intent.exportPort?.locode) ?? roadKmBetween(intent.origin, intent.exportPort);
  const hsn = invoice?.lines.map((l) => l.hsn).filter(Boolean)[0];
  const partA: EwayField[] = [
    { label: 'Supply type', value: 'Outward · Export', from: 'rule' },
    { label: 'Document', value: invoice ? `Tax invoice ${invoice.voucherNo} · ${invoice.date}` : 'Tax invoice (import it from Tally)', from: invoice ? 'invoice' : 'pending' },
    { label: 'From (GSTIN)', value: `${DEMO_EXPORTER.gstin} · ${intent.origin?.name ?? 'Origin'}, ${intent.origin?.region ?? ''}`.trim(), from: 'profile' },
    { label: 'To (GSTIN)', value: 'URP · export, unregistered person', from: 'rule' },
    { label: 'Ship to', value: `${intent.exportPort?.name ?? 'Port of export'} · state ${STATE_CODE[intent.exportPort?.region ?? ''] ?? (intent.exportPort?.region ?? '')}`, from: 'brief' },
    { label: 'Goods', value: invoice ? `${invoice.lines.length} line${invoice.lines.length === 1 ? '' : 's'} · HSN ${hsn ?? 'to be confirmed by the CHA'}` : intent.commodity, from: invoice ? 'invoice' : 'brief' },
    { label: 'Taxable value', value: invoice?.totalInr != null ? `₹${invoice.totalInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} (zero-rated, LUT)` : 'From the invoice', from: invoice ? 'invoice' : 'pending' },
    { label: 'Transport', value: `Road · ${km ? `about ${km} km` : 'distance to be confirmed'}`, from: 'brief' },
    { label: 'Transporter', value: record.providerName, from: 'transporter' },
  ];
  const vehicle = vehicles[0]?.plate;
  const partB: EwayField[] = licenceHeld
    ? [{ label: 'Vehicle', value: 'Added at dispatch, after the export licence clears', from: 'pending' }]
    : [{ label: 'Vehicle', value: vehicle ? `${vehicle}${vehicles.length > 1 ? ` (+ one bill per truck)` : ''}` : 'At dispatch', from: vehicle ? 'transporter' : 'pending' }];
  const generated = !licenceHeld && !!invoice && !!vehicle;
  const rand = rng(hashSeed(`ewb:${record.id}`));
  return {
    status: generated ? 'generated' : 'part_a_ready',
    partA,
    partB,
    km,
    validityDays: km ? ewayValidityDays(km) : null,
    number: generated ? `SIM-${String(Math.floor(rand() * 1e12)).padStart(12, '0')}` : null,
    heldReason: licenceHeld ? 'Part B waits for dispatch, which waits for the export licence.' : !invoice ? 'Import the invoice to complete Part A.' : null,
  };
}
