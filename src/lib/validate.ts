/**
 * Validators for the identifiers an export runs on. Each returns a plain reason when a
 * value is wrong, so an import preview or a readiness check can say exactly what to fix.
 *
 * Formats are the published ones (GSTN, DGFT, MSME Udyam, UN/LOCODE, ISO 6346). A value
 * that passes is well-formed, not verified: in production the GSTIN goes to a GST
 * Suvidha Provider, the IEC to DGFT and the Udyam number to the MSME portal.
 */
import { BY_LOCODE } from '@/autopilot/gazetteer';
import { isValidContainerId } from './iso6346';

const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** GSTIN check character (GSTN's mod-36 scheme over the first 14 characters). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = B36.indexOf(first14[i]);
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36];
}

export type Check = { ok: true } | { ok: false; why: string };
const ok: Check = { ok: true };
const bad = (why: string): Check => ({ ok: false, why });

export function checkGstin(raw: string): Check {
  const v = raw.trim().toUpperCase();
  if (!v) return bad('GSTIN is empty.');
  if (v.length !== 15) return bad(`GSTIN has ${v.length} characters; it needs 15.`);
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v)) return bad('GSTIN pattern is state code (2 digits), PAN (10), entity number, "Z", check character.');
  const st = Number(v.slice(0, 2));
  if (st < 1 || st > 38) return bad(`GSTIN state code ${v.slice(0, 2)} does not exist.`);
  const want = gstinCheckChar(v.slice(0, 14));
  if (v[14] !== want) return bad(`GSTIN check character is ${v[14]}; it should be ${want}. One character is mistyped.`);
  return ok;
}

/** IEC: since 2019 the IEC is the firm's PAN, 10 characters. */
export function checkIec(raw: string): Check {
  const v = raw.trim().toUpperCase();
  if (!v) return bad('IEC is empty.');
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(v)) return bad('IEC is the firm’s PAN: 5 letters, 4 digits, 1 letter.');
  return ok;
}

/** The IEC must be the PAN inside the GSTIN. */
export function iecMatchesGstin(iec: string, gstin: string): boolean {
  return gstin.trim().toUpperCase().slice(2, 12) === iec.trim().toUpperCase();
}

export function checkHs(raw: string): Check {
  const v = raw.trim().replace(/\s/g, '');
  if (!v) return bad('HS code is empty.');
  if (!/^\d{4}(\.?\d{2}){0,3}$/.test(v)) return bad(`HS code "${raw}" is not 4, 6, 8 or 10 digits.`);
  const ch = Number(v.slice(0, 2));
  if (ch < 1 || ch > 97 || ch === 77) return bad(`HS chapter ${v.slice(0, 2)} does not exist.`);
  return ok;
}

/** A UN/LOCODE from a field like "Rotterdam (NLRTM)" or "NLRTM". */
export function locodeIn(text: string): string | null {
  const m = text.toUpperCase().match(/\b([A-Z]{2}[A-Z2-9]{3})\b/g);
  if (!m) return null;
  return m.find((c) => BY_LOCODE[c]) ?? m[m.length - 1];
}

export function checkLocode(text: string): Check & { code?: string; known?: boolean } {
  const code = locodeIn(text);
  if (!code) return bad(`No UN/LOCODE in "${text}". Add the five-letter code, e.g. "Rotterdam (NLRTM)".`);
  return { ok: true, code, known: Boolean(BY_LOCODE[code]) };
}

export function checkContainer(raw: string): Check {
  if (!raw.trim()) return ok;
  return isValidContainerId(raw.toUpperCase()) ? ok : bad(`Container ${raw} fails the ISO 6346 check digit.`);
}

export function checkDate(raw: string, today: string): Check & { past?: boolean } {
  const v = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return bad(`Date "${raw}" is not YYYY-MM-DD.`);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return bad(`${v} is not a real date.`);
  return { ok: true, past: v < today };
}

export function checkUdyam(raw: string): Check {
  const v = raw.trim().toUpperCase();
  if (!/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(v)) return bad('Udyam number looks like UDYAM-MH-26-0123456.');
  return ok;
}

/** Authorised Dealer code: 14 digits, issued by the exporter's bank and registered on ICEGATE. */
export function checkAdCode(raw: string): Check {
  const v = raw.replace(/\s/g, '');
  if (!/^\d{14}$/.test(v)) return bad('AD code is the 14-digit code from your bank, registered at the port on ICEGATE.');
  return ok;
}

/* --- Order rows (assisted import) ---------------------------------------------------- */

export interface OrderRow {
  po: string;
  buyer: string;
  product: string;
  hs: string;
  qty: number;
  weightKg: number;
  value: number;
  currency: string;
  destination: string;
  readyDate: string;
  container?: string;
}

export interface RowIssue {
  field: keyof OrderRow;
  level: 'error' | 'warn';
  text: string;
}

export type RowAction = 'add' | 'update' | 'reject' | 'unchanged';

export interface RowVerdict {
  action: RowAction;
  issues: RowIssue[];
  locode?: string;
}

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'JPY', 'CNY', 'SGD'];

/**
 * Validate one row and decide what committing it would do. A row whose order number is
 * already imported becomes an update (or "unchanged" if nothing differs), never a
 * duplicate: the import is idempotent on source + order number.
 */
export function judgeRow(row: OrderRow, existing: Map<string, OrderRow>, today: string): RowVerdict {
  const issues: RowIssue[] = [];
  const err = (field: keyof OrderRow, text: string) => issues.push({ field, level: 'error', text });
  const warn = (field: keyof OrderRow, text: string) => issues.push({ field, level: 'warn', text });

  if (!row.po.trim()) err('po', 'Order number is missing.');
  if (!row.product.trim()) err('product', 'Product is missing.');
  const hs = checkHs(row.hs);
  if (!hs.ok) (row.hs.trim() ? err : warn)('hs', hs.why);
  const lo = checkLocode(row.destination);
  if (!row.destination.trim()) err('destination', 'Destination is missing.');
  else if (!lo.ok) warn('destination', lo.why);
  else if (!lo.known) warn('destination', `${lo.code} is well-formed but not in our port list; check it.`);
  if (row.readyDate.trim()) {
    const d = checkDate(row.readyDate, today);
    if (!d.ok) err('readyDate', d.why);
    else if (d.past) warn('readyDate', `Ready date ${row.readyDate} is in the past.`);
  } else warn('readyDate', 'No ready date; the request will ask for one.');
  if (!(row.weightKg > 0)) warn('weightKg', 'No gross weight; providers will quote without it.');
  if (!(row.value > 0)) warn('value', 'No invoice value; the e-Way bill and insurance need it.');
  if (row.currency && !CURRENCIES.includes(row.currency.toUpperCase())) warn('currency', `Currency "${row.currency}" is not one we price in.`);
  if (row.container) {
    const c = checkContainer(row.container);
    if (!c.ok) err('container', c.why);
  }

  const locode = lo.ok ? lo.code : undefined;
  if (issues.some((i) => i.level === 'error')) return { action: 'reject', issues, locode };
  const prev = existing.get(row.po.trim());
  if (!prev) return { action: 'add', issues, locode };
  const same = (Object.keys(row) as (keyof OrderRow)[]).every((k) => String(row[k] ?? '') === String(prev[k] ?? ''));
  return { action: same ? 'unchanged' : 'update', issues, locode };
}
