/**
 * The programme outcome view for a state MSME agency (doc §9.2): how buyer meetings
 * became orders, shipments and realised value, by district, sector or cohort.
 *
 * Built from shipment events with each MSME's consent. Published only anonymised:
 * any cell describing fewer than 5 MSMEs is suppressed, and values are shown in bands,
 * never as one firm's figure. The cohort here is synthetic and labelled so.
 */
export type Stage = 'meeting' | 'order' | 'shipment' | 'realised';
export const STAGES: Stage[] = ['meeting', 'order', 'shipment', 'realised'];
export const STAGE_LABEL: Record<Stage, string> = { meeting: 'Met a buyer', order: 'Won an order', shipment: 'Shipped', realised: 'Proceeds realised' };

export interface Msme {
  id: string;
  district: string;
  sector: string;
  cohort: string;
  /** Furthest stage reached. */
  stage: Stage;
  /** Realised export value, ₹ lakh (0 until realised). */
  valueLakh: number;
  consent: boolean;
}

export type Dim = 'district' | 'sector' | 'cohort';
export const MIN_CELL = 5;

export interface Cell {
  key: string;
  /** Null when the cell is suppressed (fewer than MIN_CELL consenting MSMEs). */
  counts: Record<Stage, number> | null;
  n: number;
  valueBand: string | null;
  suppressed: boolean;
}

export function band(lakh: number): string {
  if (lakh <= 0) return '—';
  if (lakh < 100) return 'under ₹1 crore';
  if (lakh < 500) return '₹1–5 crore';
  if (lakh < 1000) return '₹5–10 crore';
  return 'over ₹10 crore';
}

const reached = (m: Msme, s: Stage) => STAGES.indexOf(m.stage) >= STAGES.indexOf(s);

/** Aggregate consenting MSMEs by one dimension, suppressing small cells. */
export function aggregate(rows: Msme[], dim: Dim): { cells: Cell[]; excludedNoConsent: number } {
  const ok = rows.filter((r) => r.consent);
  const keys = [...new Set(ok.map((r) => r[dim]))].sort();
  const cells = keys.map((key) => {
    const g = ok.filter((r) => r[dim] === key);
    if (g.length < MIN_CELL) return { key, counts: null, n: g.length, valueBand: null, suppressed: true };
    const counts = Object.fromEntries(STAGES.map((s) => [s, g.filter((m) => reached(m, s)).length])) as Record<Stage, number>;
    return { key, counts, n: g.length, valueBand: band(g.reduce((a, m) => a + m.valueLakh, 0)), suppressed: false };
  });
  return { cells, excludedNoConsent: rows.length - ok.length };
}

/** Totals across every consenting MSME, for the funnel. */
export function funnel(rows: Msme[]): Record<Stage, number> {
  const ok = rows.filter((r) => r.consent);
  return Object.fromEntries(STAGES.map((s) => [s, ok.filter((m) => reached(m, s)).length])) as Record<Stage, number>;
}

/* --- Synthetic cohort ------------------------------------------------------------------ */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DISTRICTS = ['Pune', 'Nashik', 'Chhatrapati Sambhajinagar', 'Kolhapur', 'Thane', 'Nagpur', 'Satara', 'Sindhudurg'];
const SECTORS = ['Auto components', 'Engineering goods', 'Agro and food', 'Textiles', 'Pharma and chemicals'];
const COHORTS = ['Cohort 1 (2026)', 'Cohort 2 (2026)', 'Cohort 3 (2027)'];

/** 140 fictional MSMEs. Weighted so Pune and auto components are large and Sindhudurg too small to publish. */
export function syntheticCohort(seed = 2027): Msme[] {
  const r = rng(seed);
  const pick = <T,>(xs: T[], w: number[]) => {
    const total = w.reduce((a, b) => a + b, 0);
    let x = r() * total;
    for (let i = 0; i < xs.length; i++) if ((x -= w[i]) < 0) return xs[i];
    return xs[xs.length - 1];
  };
  return Array.from({ length: 140 }, (_, i) => {
    const roll = r();
    const stage: Stage = roll < 0.3 ? 'meeting' : roll < 0.55 ? 'order' : roll < 0.78 ? 'shipment' : 'realised';
    return {
      id: `msme-${i + 1}`,
      district: pick(DISTRICTS, [34, 18, 16, 14, 12, 10, 4, 1.5]),
      sector: pick(SECTORS, [30, 24, 18, 16, 12]),
      cohort: pick(COHORTS, [45, 35, 20]),
      stage,
      valueLakh: stage === 'realised' ? Math.round(12 + r() * 140) : 0,
      consent: r() > 0.06,
    };
  });
}
