/**
 * Pick lists for the brief, and the matcher behind them.
 *
 * Each editable field of the brief (cargo, origin, ports, destination) offers a list to
 * choose from. Typing part of a name ranks the list by how well it matches, and leaving
 * the field picks the best match, so "nhav", "jnp" or "rotter" land on the right entry.
 */
import { PLACES, type GazPlace } from './gazetteer';
import type { CargoCategory } from './types';

export interface Commodity {
  name: string;
  category: CargoCategory;
  /** HS chapter or heading, a hint only. */
  hs: string;
  aliases?: string[];
}

export const COMMODITIES: Commodity[] = [
  { name: 'Auto parts', category: 'general', hs: '8708', aliases: ['automotive components', 'car parts', 'brake parts'] },
  { name: 'Engineering goods', category: 'general', hs: '84', aliases: ['machinery', 'machine parts'] },
  { name: 'Industrial pumps', category: 'general', hs: '8413', aliases: ['pumps'] },
  { name: 'Valves and fittings', category: 'general', hs: '8481', aliases: ['valves'] },
  { name: 'Steel pipes', category: 'general', hs: '7306', aliases: ['ms pipes', 'pipes'] },
  { name: 'PVC pipes', category: 'general', hs: '3917', aliases: ['plastic pipes'] },
  { name: 'Ceramic tiles', category: 'general', hs: '6907', aliases: ['tiles', 'vitrified tiles'] },
  { name: 'Sanitaryware', category: 'general', hs: '6910' },
  { name: 'Granite slabs', category: 'general', hs: '6802', aliases: ['granite', 'marble'] },
  { name: 'Cotton yarn', category: 'general', hs: '5205', aliases: ['yarn'] },
  { name: 'Readymade garments', category: 'general', hs: '61', aliases: ['garments', 'apparel', 'textiles', 'knitwear'] },
  { name: 'Home textiles', category: 'general', hs: '6302', aliases: ['bed linen', 'towels'] },
  { name: 'Leather goods', category: 'general', hs: '42', aliases: ['leather', 'footwear'] },
  { name: 'Brassware', category: 'general', hs: '7419', aliases: ['brass handicrafts', 'handicrafts'] },
  { name: 'Furniture', category: 'general', hs: '94' },
  { name: 'Electronics', category: 'general', hs: '85', aliases: ['electrical goods', 'cables'] },
  { name: 'Solar panels', category: 'general', hs: '8541' },
  { name: 'Tractors', category: 'general', hs: '8701' },
  { name: 'Two-wheelers', category: 'general', hs: '8711', aliases: ['motorcycles', 'scooters'] },
  { name: 'Basmati rice', category: 'general', hs: '1006', aliases: ['rice'] },
  { name: 'Spices', category: 'general', hs: '09', aliases: ['turmeric', 'chilli', 'cumin', 'pepper'] },
  { name: 'Tea', category: 'general', hs: '0902' },
  { name: 'Coffee', category: 'general', hs: '0901' },
  { name: 'Cashew kernels', category: 'general', hs: '0801', aliases: ['cashew'] },
  { name: 'Groundnuts', category: 'general', hs: '1202', aliases: ['peanuts'] },
  { name: 'Fresh grapes', category: 'perishable', hs: '0806', aliases: ['grapes'] },
  { name: 'Fresh mangoes', category: 'perishable', hs: '0804', aliases: ['mangoes', 'mango'] },
  { name: 'Frozen shrimp', category: 'perishable', hs: '0306', aliases: ['shrimp', 'prawns', 'seafood'] },
  { name: 'Onions', category: 'perishable', hs: '0703' },
  { name: 'Cut flowers', category: 'perishable', hs: '0603', aliases: ['flowers', 'roses'] },
  { name: 'Pharmaceutical formulations', category: 'pharma', hs: '3004', aliases: ['pharma', 'medicines', 'tablets', 'generics'] },
  { name: 'Pharma APIs', category: 'pharma', hs: '2941', aliases: ['active pharmaceutical ingredients', 'apis', 'bulk drugs'] },
  { name: 'Vaccines', category: 'pharma', hs: '3002' },
  { name: 'Organic chemicals', category: 'hazardous', hs: '29', aliases: ['chemicals', 'solvents'] },
  { name: 'Dyes and pigments', category: 'hazardous', hs: '3204', aliases: ['dyes', 'pigments'] },
  { name: 'Paints', category: 'hazardous', hs: '3208' },
  { name: 'Lithium batteries', category: 'hazardous', hs: '8507', aliases: ['batteries'] },
  { name: 'Fireworks', category: 'explosives', hs: '3604' },
  { name: 'Defence spares', category: 'defence_military', hs: '9306', aliases: ['defence equipment', 'military spares'] },
];

export const COMMODITY_BY_NAME = Object.fromEntries(COMMODITIES.map((c) => [c.name.toLowerCase(), c]));

/** A pick-list entry: what is shown, what it is matched on, and what it stands for. */
export interface Option<T> {
  label: string;
  hint?: string;
  terms: string[];
  value: T;
}

export const COMMODITY_OPTIONS: Option<Commodity>[] = COMMODITIES.map((c) => ({ label: c.name, hint: `HS ${c.hs}`, terms: [c.name, ...(c.aliases ?? [])], value: c }));

const placeOption = (p: GazPlace): Option<GazPlace> => ({
  label: p.name,
  hint: [p.locode, p.kind === 'port' ? 'Port' : p.region].filter(Boolean).join(' · '),
  terms: [p.name, ...p.aliases, ...(p.locode ? [p.locode] : [])],
  value: p,
});

export const PLACE_OPTIONS: Option<GazPlace>[] = PLACES.map(placeOption);
/** Ports: the seaports and airports, and the cities that stand for a port (Mumbai for JNPT). */
export const PORT_OPTIONS: Option<GazPlace>[] = PLACES.filter((p) => p.kind !== 'city' || p.ports).map(placeOption);

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Longest common subsequence length: rewards the letters typed in order, even with gaps or a typo. */
function lcs(a: string, b: string): number {
  const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : Math.max(prev[j], prev[j - 1]);
      diag = up;
    }
  }
  return prev[b.length];
}

/** How well `query` matches `term`, 0 to 1. Exact beats prefix beats word prefix beats substring beats letters in order. */
export function matchScore(query: string, term: string): number {
  const q = norm(query);
  const t = norm(term);
  if (!q || !t) return 0;
  if (t === q) return 1;
  if (t.startsWith(q)) return 0.9 + 0.08 * (q.length / t.length);
  const words = t.split(' ');
  if (words.some((w) => w.startsWith(q))) return 0.8 + 0.08 * (q.length / t.length);
  // Every typed word starts a word of the term: "rott port" for "Port of Rotterdam".
  const qw = q.split(' ');
  if (qw.length > 1 && qw.every((x) => words.some((w) => w.startsWith(x)))) return 0.75;
  if (t.includes(q)) return 0.65 + 0.1 * (q.length / t.length);
  const common = lcs(q, t.replace(/ /g, ''));
  const coverage = common / q.replace(/ /g, '').length;
  return coverage >= 0.7 ? 0.6 * coverage * Math.min(1, common / 3) : 0;
}

/** The options ranked by their best-matching term, strongest first. */
export function rankOptions<T>(query: string, options: Option<T>[], limit = 6): { option: Option<T>; score: number }[] {
  if (!norm(query)) return options.slice(0, limit).map((option) => ({ option, score: 0 }));
  return options
    .map((option) => ({ option, score: Math.max(...option.terms.map((t) => matchScore(query, t))) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.option.label.length - b.option.label.length)
    .slice(0, limit);
}

/** The single best match, if any is good enough to pick on the user's behalf. */
export function bestOption<T>(query: string, options: Option<T>[]): Option<T> | null {
  const top = rankOptions(query, options, 1)[0];
  return top && top.score >= 0.3 ? top.option : null;
}
