/**
 * What each seat may be told. The assistant builds its knowledge from this and nothing
 * else, so neither the rule engine nor the local model ever holds a fact the seat could
 * not open on its own pages. Mirrors SEAT_VIEWS (pages) and DOCUMENTS[].access (papers).
 */
import { DOCUMENTS, ROLES, SHIPMENT, type Access, type Role } from '@/data/shipment';
import { SEAT_VIEWS, type SeatId, type ViewId } from '@/lib/routes';
import { PERSONA_BY_ID } from '@/store/collab';

export interface Scope {
  seat: SeatId;
  /** The shipment role the seat acts as (the driver drives for the transporter). */
  role: Role;
  seatLabel: string;
  person: string;
  org: string;
  views: ViewId[];
  /** Access to each shipment document, by DOCUMENTS id. */
  docs: Record<string, Access>;
  /** Invoice value and unit prices. */
  invoiceValue: boolean;
  /** Payouts: every party's, only the seat's own, or none (the driver). */
  money: 'all' | 'own' | 'none';
  /** Service requests and their quotes: all of them, the ones the seat was invited to, or none. */
  bids: 'all' | 'own' | 'none';
  /** The other shipments in the book (Command center, Shipments). */
  portfolio: boolean;
  /** The exporter's registrations and programme data. */
  exporterDesk: boolean;
  /** The shared record: everything, the shipment without others' money and bids, or the trip only. */
  record: 'all' | 'shipment' | 'trip';
  /** Plain words for what this seat cannot see, for the model and for "what can't I see?". */
  withheld: string[];
}

const SEAT_LABEL: Record<SeatId, string> = {
  exporter: 'Exporter',
  forwarder: 'Freight forwarder',
  broker: 'Customs broker',
  transporter: 'Transporter',
  driver: 'Driver',
};

/** The driver's phone shows the trip papers, nothing commercial. */
const DRIVER_DOCS: Record<string, Access> = { ewb: 'view', eir: 'view', pl: 'view' };

export function scopeFor(seat: SeatId): Scope {
  const persona = PERSONA_BY_ID[seat];
  const role = persona.role;
  const driver = seat === 'driver';
  const docs = Object.fromEntries(DOCUMENTS.map((d) => [d.id, driver ? (DRIVER_DOCS[d.id] ?? 'none') : d.access[role]])) as Record<string, Access>;
  const invoiceValue = !driver && (role === 'exporter' || role === 'broker');
  const money: Scope['money'] = driver ? 'none' : role === 'exporter' ? 'all' : 'own';
  const bids: Scope['bids'] = driver ? 'none' : role === 'exporter' ? 'all' : 'own';
  const views = SEAT_VIEWS[seat];
  const portfolio = views.includes('shipments') || views.includes('command');
  const withheld: string[] = [];
  if (!invoiceValue) withheld.push('The invoice value and unit prices (only the exporter and the customs broker see them).');
  if (money === 'own') withheld.push("Other parties' payouts and the exporter's LC proceeds (each partner sees only its own fee).");
  if (money === 'none') withheld.push('Payments of any kind (they go to the transporter’s office, not the trip link).');
  if (bids === 'own') withheld.push("Other providers' quotes and who else was invited (a provider sees only its own quote).");
  if (bids === 'none') withheld.push('Service requests and quotes.');
  for (const d of DOCUMENTS) if (docs[d.id] === 'none') withheld.push(`The ${d.name}${d.restriction ? ` (${d.restriction.replace(/\.$/, '')})` : ''}.`);
  if (!portfolio) withheld.push('Other shipments in the exporter’s book.');
  if (role !== 'exporter') withheld.push('The exporter’s registrations, orders and programme figures.');
  return {
    seat,
    role,
    seatLabel: SEAT_LABEL[seat],
    person: persona.person,
    org: persona.org,
    views,
    docs,
    invoiceValue,
    money,
    bids,
    portfolio,
    exporterDesk: role === 'exporter',
    record: driver ? 'trip' : role === 'exporter' ? 'all' : 'shipment',
    withheld,
  };
}

/* --- The last line of defence ----------------------------------------------------- */

/** Strings this seat must never be shown, whatever produced the text. */
export function secretsFor(scope: Scope, extra: string[] = []): string[] {
  const out = [...extra];
  if (!scope.invoiceValue) {
    const v = SHIPMENT.invoiceValueUsd;
    out.push(v.toLocaleString('en-US'), v.toLocaleString('en-IN'), String(v), `${(v / 1000).toFixed(1)}k`, `${Math.round(v / 1000)}k`, `${Math.round(v / 1000)},000`);
  }
  return [...new Set(out.filter((s) => s.length >= 4))];
}

/** Masks anything in `secrets`. Applied to the engine's text and the model's output alike. */
export function redact(text: string, secrets: string[]): string {
  let t = text;
  for (const s of secrets) {
    if (!s) continue;
    t = t.split(s).join('▇▇▇▇');
  }
  return t;
}

export const ROLE_LABEL: Record<Role | 'driver', string> = {
  exporter: 'Exporter',
  forwarder: 'Freight forwarder',
  broker: 'Customs broker',
  transporter: 'Transporter',
  driver: 'Driver',
};

export const orgOf = (r: Role) => ROLES[r].org;
