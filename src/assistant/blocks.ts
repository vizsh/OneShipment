/**
 * An answer is a list of blocks: plain data, so it can be stored per seat, tested, and
 * drawn by AnswerBlocks as stat tiles, tables, diagrams and charts.
 */
import type { ViewId } from '@/lib/routes';

export type Tone = 'ok' | 'warn' | 'risk' | 'info' | 'muted' | 'locked';

export type Block =
  | { kind: 'lead'; text: string }
  | { kind: 'section'; title: string }
  | { kind: 'text'; text: string }
  | { kind: 'stats'; items: { label: string; value: string; hint?: string; tone?: Tone }[] }
  | { kind: 'table'; title?: string; columns: string[]; rows: Cell[][]; numeric?: number[]; note?: string }
  | { kind: 'lamps'; title?: string; items: { label: string; owner: string; state: 'done' | 'now' | 'next' | 'blocked' | 'risk' | 'pending'; at: string }[] }
  | { kind: 'relay'; title?: string; items: { who: string; task: string; state: 'done' | 'now' | 'pending' | 'blocked'; you?: boolean }[] }
  | { kind: 'gantt'; title?: string; startLabel: string; endLabel: string; nowPct: number; items: { label: string; from: number; to: number; done: number; tone?: Tone; detail?: string }[] }
  | { kind: 'bars'; title?: string; unit?: string; items: { label: string; value: number; display: string; tone?: Tone; mark?: string }[] }
  | { kind: 'timeline'; title?: string; items: { at: string; title: string; detail?: string; tone?: Tone; proof?: string }[] }
  | { kind: 'compare'; title?: string; field: string; items: { doc: string; value: string; odd: boolean }[]; verdict: string; tone: Tone }
  | { kind: 'callout'; tone: Tone; title: string; text?: string }
  | { kind: 'list'; ordered?: boolean; items: string[] }
  | { kind: 'definition'; term: string; full?: string; meaning: string; inApp?: string; here?: string; see?: string[] }
  | { kind: 'sources'; items: string[] };

/** A table cell: text, optionally toned (drawn as a chip) or emphasised. */
export type Cell = string | { text: string; tone?: Tone; strong?: boolean };

export interface Action {
  label: string;
  view: ViewId;
}

export interface EngineAnswer {
  /** What the engine took the question to be about, in order. */
  intents: string[];
  /** 0..1: how sure the engine is that it understood. */
  confidence: number;
  blocks: Block[];
  followUps: string[];
  actions: Action[];
  /** Set when the question asked for something this seat cannot see. */
  restricted?: string;
  /** One or two sentences, for the model as a verified starting point. */
  draft: string;
}
