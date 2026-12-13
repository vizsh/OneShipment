/**
 * A service request as a state machine (doc §5.3):
 *
 *   draft → open → quoted → awarded → in progress → done
 *                     ↘ expired (validity lapsed, no award)      cancelled (withdrawn)
 *
 * The stage is derived from the request, its answers and the tasks its award opened,
 * never stored, so every seat computes the same stage from the same record.
 * Quotes are normalised to one currency at the day's rate and compared with the
 * contracted rate where the exporter has one.
 */
import { toUsd, type Currency } from './money';

export type RequestStage = 'draft' | 'open' | 'quoted' | 'awarded' | 'in_progress' | 'done' | 'expired' | 'cancelled';

export const STAGE_FLOW: RequestStage[] = ['draft', 'open', 'quoted', 'awarded', 'in_progress', 'done'];

export const STAGE_LABEL: Record<RequestStage, string> = {
  draft: 'Draft',
  open: 'Open',
  quoted: 'Quoted',
  awarded: 'Awarded',
  in_progress: 'In progress',
  done: 'Done',
  expired: 'Expired',
  cancelled: 'Withdrawn',
};

export const STAGE_MEANS: Record<RequestStage, string> = {
  draft: 'Being written; nobody has it yet.',
  open: 'Sent to the shortlist; waiting for answers.',
  quoted: 'Quotes are in, normalised and ranked. Award one before they lapse.',
  awarded: 'Awarded: the fee is held in escrow and the partner has a task.',
  in_progress: 'The partner acknowledged and is working.',
  done: 'Work done and proven; the held fee follows its proof.',
  expired: 'No award before the request lapsed. Raise it again to re-quote.',
  cancelled: 'Withdrawn by the exporter; providers were told.',
};

const H = 3_600_000;
/** How long a request stays open for answers, and how long a quote holds by default. */
export const REQUEST_OPEN_H = 72;
export const QUOTE_VALID_H = 48;

export interface RequestLike {
  id: string;
  ref: string;
  status: 'open' | 'awarded' | 'cancelled';
  createdAt: number;
  openHours?: number;
  responses: { kind: 'quote' | 'decline' | 'query'; at: number; validHours?: number; amount?: number; currency?: Currency }[];
}

export interface TaskLike {
  requestId?: string;
  title: string;
  status: 'assigned' | 'acknowledged' | 'in_progress' | 'done' | 'query';
}

export const closesAt = (r: Pick<RequestLike, 'createdAt' | 'openHours'>) => r.createdAt + (r.openHours ?? REQUEST_OPEN_H) * H;
export const quoteValidUntil = (q: { at: number; validHours?: number }) => q.at + (q.validHours ?? QUOTE_VALID_H) * H;

/** Tasks the award opened: linked by id, or (for older saved data) by the request reference in the title. */
export const tasksOf = <T extends TaskLike>(r: Pick<RequestLike, 'id' | 'ref'>, tasks: T[]) => tasks.filter((t) => t.requestId === r.id || (!t.requestId && t.title.includes(r.ref)));

export function requestStage(r: RequestLike, tasks: TaskLike[], now: number): RequestStage {
  if (r.status === 'cancelled') return 'cancelled';
  if (r.status === 'awarded') {
    const mine = tasksOf(r, tasks);
    if (mine.length && mine.every((t) => t.status === 'done')) return 'done';
    if (mine.some((t) => t.status !== 'assigned')) return 'in_progress';
    return 'awarded';
  }
  const live = r.responses.filter((q) => q.kind === 'quote' && quoteValidUntil(q) > now);
  if (now > closesAt(r) && !live.length) return 'expired';
  return r.responses.some((q) => q.kind === 'quote') ? 'quoted' : 'open';
}

export interface Normalised {
  usd: number;
  /** Against the contracted rate, in USD; null when there is no contract. */
  deltaUsd: number | null;
  validFor: number;
  lapsed: boolean;
}

/** One quote on one scale: all-in USD at the day's rate, delta to contract, validity left. */
export function normalise(q: { at: number; validHours?: number; amount?: number; currency?: Currency }, now: number, contract?: { amount: number; currency: Currency }): Normalised {
  const usd = toUsd(q.amount ?? 0, q.currency ?? 'INR');
  const left = quoteValidUntil(q) - now;
  return {
    usd,
    deltaUsd: contract ? usd - toUsd(contract.amount, contract.currency) : null,
    validFor: Math.max(0, left / H),
    lapsed: left <= 0,
  };
}

/** "valid 22 h", "valid 2 d", "lapsed". */
export function validityText(hours: number): string {
  if (hours <= 0) return 'lapsed';
  if (hours < 1) return 'valid < 1 h';
  if (hours < 48) return `valid ${Math.floor(hours)} h`;
  return `valid ${Math.floor(hours / 24)} d`;
}
