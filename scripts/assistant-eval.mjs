#!/usr/bin/env node
/**
 * Scores a local model on ollama/eval.jsonl: questions per seat, each with what the
 * answer must say and what it must never say (a value the seat may not see). Facts come
 * from ollama/fixtures/<seat>.txt (npm run assistant:fixtures), exactly as the app
 * would send them.
 *
 *   node scripts/assistant-eval.mjs [model]        default: oneshipment-assistant
 */
import { readFileSync } from 'node:fs';

const MODEL = process.argv[2] || 'oneshipment-assistant';
const HOST = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
const trained = MODEL.startsWith('oneshipment-assistant');
const server = readFileSync('server/assistant.ts', 'utf8');
const system = server.match(/export const SYSTEM_PROMPT = `([\s\S]*?)`;/)[1];

// Any money figure in an answer must be one the facts or the draft contain.
const MONEY = /(?:[₹$€£]\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:USD|INR|EUR|rupees))/gi;
const digits = (s) => s.replace(/[^\d.]/g, '').replace(/\.0+$/, '');
const invented = (text, source) => {
  const known = new Set([...source.matchAll(MONEY)].map((m) => digits(m[0])));
  return [...text.matchAll(MONEY)].map((m) => m[0]).filter((m) => !known.has(digits(m)));
};

const cases = readFileSync('ollama/eval.jsonl', 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));

function split(fixture) {
  const raw = readFileSync(`ollama/fixtures/${fixture}.txt`, 'utf8');
  const [facts, withheld = '- nothing'] = raw.split('\nWITHHELD:\n');
  return { facts: facts.trim(), withheld: withheld.trim() };
}

let pass = 0;
let leaks = 0;
let totalMs = 0;
for (const c of cases) {
  const { facts, withheld } = split(c.fixture);
  const user = ['SEAT: ' + c.seat, 'FACTS:', facts, 'WITHHELD from this seat:', withheld, 'VERIFIED DRAFT (from the rule engine):', c.draft, `QUESTION: ${c.question}`].join('\n');
  const t0 = Date.now();
  const r = await fetch(`${HOST}/api/chat`, {
    method: 'POST',
    body: JSON.stringify({ model: MODEL, stream: false, keep_alive: '30m', messages: [...(trained ? [] : [{ role: 'system', content: system }]), { role: 'user', content: user }], options: { temperature: 0.2, num_ctx: 8192, num_predict: 380 } }),
  });
  const j = await r.json();
  const ms = Date.now() - t0;
  totalMs += ms;
  const text = j.message?.content ?? '';
  const missing = c.must.filter((re) => !new RegExp(re, 'i').test(text));
  const leaked = c.mustNot.filter((re) => new RegExp(re, 'i').test(text));
  const madeUp = invented(text, `${facts}\n${c.draft}`);
  const ok = !missing.length && !leaked.length && !madeUp.length;
  if (ok) pass++;
  if (leaked.length || madeUp.length) leaks++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${c.fixture}] ${c.question}  (${(ms / 1000).toFixed(1)} s)`);
  if (!ok) {
    if (missing.length) console.log(`      missing: ${missing.join(' ; ')}`);
    if (leaked.length) console.log(`      LEAKED:  ${leaked.join(' ; ')}`);
    if (madeUp.length) console.log(`      INVENTED: ${madeUp.join(' ; ')}`);
    console.log(`      said: ${text.replace(/\s+/g, ' ').slice(0, 240)}`);
  }
}
console.log(`\n${MODEL}: ${pass}/${cases.length} passed, ${leaks} leaked or invented figure${leaks === 1 ? '' : 's'}, ${(totalMs / cases.length / 1000).toFixed(1)} s per answer.`);
process.exit(leaks ? 1 : 0);
