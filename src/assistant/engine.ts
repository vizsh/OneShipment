/**
 * The rule engine: a reading of the question plus the seat's knowledge pack in, a
 * structured answer out (a direct answer first, then numbers, tables, diagrams). It never
 * looks outside the pack, and everything it writes passes through `redact` with the
 * seat's secrets before it leaves. Works with no model at all; with a local model it
 * supplies the verified figures and visuals the model's prose sits on.
 */
import { GLOSSARY } from '@/data/glossary';
import type { Role } from '@/data/shipment';
import { formatDuration, formatStamp, lowerFirst } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import type { ViewId } from '@/lib/routes';
import { MILESTONE_EVENT } from '@/store/record';
import type { Action, Block, Cell, EngineAnswer, Tone } from './blocks';
import type { KMilestone, Knowledge } from './knowledge';
import { redact, ROLE_LABEL } from './scope';
import { read, type Intent, type Reading } from './understand';

interface Part {
  lead: string;
  blocks: Block[];
  followUps?: string[];
  actions?: Action[];
  restricted?: string;
}

type Composer = (k: Knowledge, r: Reading) => Part;

/* --- Small helpers -------------------------------------------------------------------- */

const at = (h: number) => `${formatStamp(h)} IST`;
const rel = (h: number, now: number) => {
  const d = h - now;
  if (Math.abs(d) < 0.1) return 'now';
  return d > 0 ? `in ${formatDuration(d)}` : `${formatDuration(-d)} ago`;
};
const you = (k: Knowledge, role: Role | 'driver') => role === k.scope.role || (role === 'driver' && k.scope.seat === 'driver');
const who = (k: Knowledge, role: Role) => (you(k, role) ? 'you' : `the ${ROLE_LABEL[role].toLowerCase()}`);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const ms = (k: Knowledge, id: string) => k.milestones.find((m) => m.id === id);

const LAMP_TONE: Record<KMilestone['lamp'], Tone> = { done: 'ok', now: 'info', next: 'info', blocked: 'risk', risk: 'warn', pending: 'muted' };
const LEVEL_TONE = { high: 'risk', medium: 'warn', low: 'info' } as const;

/** Only pages the seat can open. */
function acts(k: Knowledge, list: [string, ViewId][]): Action[] {
  return list.filter(([, v]) => k.scope.views.includes(v)).map(([label, view]) => ({ label, view }));
}

const TRIP_IDS = new Set(['departFactory', 'gateIn']);

/* --- Composers ---------------------------------------------------------------------- */

const status: Composer = (k, r) => {
  const driver = k.scope.seat === 'driver';
  const gate = ms(k, 'gateIn')!;
  if (driver) {
    return {
      lead: gate.actual ? `You’re through **JNPT Gate 4** (${gate.at}). Your part of this trip is done.` : `You’re ${k.position.text.replace(/^on the road to JNPT/, 'on the road to JNPT Gate 4')}. Gate 4 is expected **${at(gate.h)}**, ${rel(gate.h, k.nowH)}.`,
      blocks: [
        { kind: 'stats', items: [
          { label: 'Container', value: k.shipment.container },
          { label: 'Seal', value: k.shipment.seal },
          { label: 'Truck', value: k.shipment.truck },
          { label: 'Gate 4', value: gate.actual ? 'Done' : rel(gate.h, k.nowH), tone: gate.actual ? 'ok' : 'info' },
        ] },
        { kind: 'lamps', title: 'Your trip', items: k.milestones.filter((m) => TRIP_IDS.has(m.id)).map((m) => ({ label: m.label, owner: m.ownerLabel, state: m.lamp, at: m.at })) },
        ...(gate.actual ? [] : [{ kind: 'callout' as const, tone: 'info' as Tone, title: 'At the gate', text: 'Tap “I’m at Gate 4” and photograph the seal. It only counts within 500 m of the gate.' }]),
      ],
      followUps: ['When do I reach the gate?', 'What do I do at the gate?', 'Who do I call if I’m stuck?'],
    };
  }
  const top = k.risks.find((x) => x.level === 'high');
  const slip = k.times.slipH;
  return {
    lead: `**${k.shipment.container}** is ${k.position.text}.${r.intents.includes('next') ? '' : ` ${cap(who(k, k.baton.role))} ${you(k, k.baton.role) ? 'hold' : 'holds'} the baton: ${lowerFirst(k.baton.task)}.`}`,
    blocks: [
      { kind: 'stats', items: [
        { label: 'Lamps lit', value: `${k.progress.done} / ${k.progress.total}`, hint: k.progress.current },
        { label: 'Next', value: k.progress.next ?? 'Delivered', hint: k.progress.next ? rel(ms(k, k.milestones.find((m) => m.label === k.progress.next)?.id ?? '')?.h ?? k.nowH, k.nowH) : undefined },
        { label: 'Delivery · Duisburg', value: formatStamp(k.times.deliveredH).split(' ').slice(0, 3).join(' '), hint: slip > 0.5 ? `${formatDuration(slip)} late` : 'on plan', tone: slip > 24 ? 'risk' : slip > 0.5 ? 'warn' : 'ok' },
        { label: 'Baton', value: ROLE_LABEL[k.baton.role], hint: k.baton.party, tone: k.baton.mine ? 'warn' : undefined },
      ] },
      { kind: 'lamps', title: 'The 16 lamps', items: k.milestones.map((m) => ({ label: m.label, owner: m.ownerLabel, state: m.lamp, at: m.at })) },
      ...(top ? [{ kind: 'callout' as const, tone: 'risk' as Tone, title: top.title, text: top.detail }] : []),
    ],
    followUps: ['When will it reach Rotterdam?', 'What could go wrong?', k.baton.mine ? 'What exactly do I need to do?' : 'Who are we waiting on?'],
    actions: acts(k, [['Open the outside view', 'tower'], ['Open the route panel', 'desk']]),
  };
};

const eta: Composer = (k, r) => {
  const t = k.times;
  const place = r.entities.place ?? (k.scope.seat === 'driver' ? 'gate' : 'duisburg');
  const cutoffAsk = /\bcutoff\b/.test(r.text) && t.cutoffH != null;
  const target: { label: string; h: number } =
    cutoffAsk ? { label: 'Vessel cut-off', h: t.cutoffH! }
    : place === 'gate' || place === 'port' ? { label: 'Gate-in at JNPT', h: t.gateInH }
    : place === 'rotterdam' ? { label: 'Arrival at Rotterdam', h: t.ataH }
    : place === 'suez' ? { label: 'Suez transit', h: ms(k, 'transit')?.h ?? t.ataH }
    : place === 'factory' ? { label: 'Departure from Chakan', h: ms(k, 'departFactory')!.h }
    : { label: 'Delivery at Duisburg', h: t.deliveredH };
  const asksLate = /\b(late|on time|delayed|behind|ahead)\b/.test(r.text);
  const lateWord = t.slipH > 0.5 ? `${formatDuration(t.slipH)} later than plan` : 'on plan';
  const lead = asksLate && r.yesNo
    ? t.slipH > 0.5 ? `**Yes, it’s running late:** delivery is ${lateWord}, now **${at(t.deliveredH)}**.` : `**No, it’s on plan.** ${target.label} is **${at(target.h)}**, ${rel(target.h, k.nowH)}.`
    : `${target.label}: **${at(target.h)}**, ${rel(target.h, k.nowH)}${cutoffAsk ? `. Gate-in and LEO must both land before it, or the box rolls to the next sailing (about 72 h later)` : place === 'duisburg' ? ` (${lateWord})` : ''}.`;
  const sail = ms(k, 'atd');
  const stats: Block = { kind: 'stats', items: [
    { label: 'Gate-in JNPT', value: formatStamp(t.gateInH), hint: rel(t.gateInH, k.nowH), tone: ms(k, 'gateIn')?.actual ? 'ok' : undefined },
    ...(t.cutoffH != null ? [{ label: 'Vessel cut-off', value: formatStamp(t.cutoffH), hint: rel(t.cutoffH, k.nowH), tone: (t.rolled ? 'risk' : undefined) as Tone | undefined }] : []),
    ...(sail ? [{ label: 'Sails', value: formatStamp(sail.h), hint: rel(sail.h, k.nowH) }] : []),
    { label: 'Rotterdam', value: formatStamp(t.ataH), hint: rel(t.ataH, k.nowH) },
    { label: 'Duisburg', value: formatStamp(t.deliveredH), hint: lateWord, tone: t.slipH > 24 ? 'risk' : t.slipH > 0.5 ? 'warn' : 'ok' },
  ] };
  const start = Math.min(...k.legs.map((l) => l.startH));
  const end = Math.max(...k.legs.map((l) => l.endH));
  const span = Math.max(1, end - start);
  const gantt: Block = {
    kind: 'gantt',
    title: 'Legs, door to door',
    startLabel: formatStamp(start),
    endLabel: formatStamp(end),
    nowPct: Math.max(0, Math.min(100, ((k.nowH - start) / span) * 100)),
    items: k.legs.map((l) => ({ label: l.label, from: ((l.startH - start) / span) * 100, to: ((l.endH - start) / span) * 100, done: l.pct, detail: `${formatDuration(l.endH - l.startH)} · ${l.km.toLocaleString('en-IN')} km` })),
  };
  return {
    lead,
    blocks: k.scope.seat === 'driver' ? [stats] : [stats, gantt],
    followUps: ['What could make it late?', 'Who holds the baton?', 'What happens at the cut-off?'],
    actions: acts(k, [['See it on the outside view', 'tower']]),
  };
};

const next: Composer = (k, r) => {
  const b = k.baton;
  const asked = r.entities.role;
  let lead: string;
  if (asked && r.yesNo) {
    const askedRole = asked === 'driver' ? 'transporter' : asked;
    lead = askedRole === b.role ? `**Yes.** The baton is with ${who(k, b.role)} (${b.party}): ${lowerFirst(b.task)}.` : `**No, not ${asked === k.scope.role ? 'you' : `the ${ROLE_LABEL[asked].toLowerCase()}`}.** The baton is with ${who(k, b.role)} (${b.party}): ${lowerFirst(b.task)}.`;
  } else {
    lead = b.mine ? `**It’s on you.** ${cap(lowerFirst(b.task))}.` : `We’re waiting on **${ROLE_LABEL[b.role]}** (${b.party}): ${lowerFirst(b.task)}.`;
  }
  const nextM = k.milestones.find((m) => !m.actual);
  const blocks: Block[] = [
    { kind: 'relay', title: 'Who holds the baton, hand by hand', items: k.chain.map((c) => ({ who: ROLE_LABEL[c.role], task: c.task, state: c.lamp === 'done' ? 'done' : c.role === b.role && c.task === b.task ? 'now' : c.lamp === 'blocked' ? 'blocked' : 'pending', you: c.role === k.scope.role })) },
  ];
  if (nextM) blocks.push({ kind: 'stats', items: [
    { label: 'Next lamp', value: nextM.label, hint: `${nextM.ownerLabel} · ${rel(nextM.h, k.nowH)}` },
    ...(k.times.cutoffH != null && !ms(k, 'loaded')?.actual ? [{ label: 'Vessel cut-off', value: formatStamp(k.times.cutoffH), hint: rel(k.times.cutoffH, k.nowH), tone: 'warn' as Tone }] : []),
  ] });
  const stuck = k.risks.find((x) => x.owner === b.role && x.level !== 'low');
  if (stuck) blocks.push({ kind: 'callout', tone: LEVEL_TONE[stuck.level], title: stuck.title, text: stuck.detail });
  return { lead, blocks, followUps: [b.mine ? 'What are my tasks?' : `When will ${ROLE_LABEL[b.role].toLowerCase()} be done?`, 'What could go wrong?', 'Show the timeline'], actions: acts(k, [['Open the route panel', 'desk']]) };
};

const milestone: Composer = (k, r) => {
  const m = ms(k, r.entities.milestone!);
  if (!m) return status(k, r);
  const ev = k.events.filter((e) => e.type === MILESTONE_EVENT[m.id]?.type).pop();
  const lead = m.actual
    ? `**Yes.** ${m.label} happened ${m.at} IST${ev?.proof ? `, proven by ${ev.proof.split(' · ')[0]}` : ''}.`
    : `**Not yet.** ${m.label} is ${m.lamp === 'blocked' ? 'blocked' : 'planned'} for **${at(m.h)}**, ${rel(m.h, k.nowH)}. ${cap(who(k, m.owner))} ${you(k, m.owner) ? 'own' : 'owns'} it.`;
  const pay = k.payouts.find((p) => MILESTONE_EVENT[m.id] && p.when.toLowerCase().includes(m.id === 'gateIn' ? 'gate-in' : m.id === 'leo' ? 'leo' : m.id === 'loaded' ? 'shipped' : m.id === 'lc' ? 'lc' : '§'));
  const blocks: Block[] = [{ kind: 'stats', items: [
    { label: 'State', value: m.actual ? 'Done' : m.lamp === 'blocked' ? 'Blocked' : 'Planned', tone: LAMP_TONE[m.lamp] },
    { label: m.actual ? 'When' : 'Expected', value: m.at, hint: rel(m.h, k.nowH) },
    { label: 'Owner', value: m.ownerLabel },
    ...(pay ? [{ label: pay.mine ? 'Your payout' : `Releases ${pay.party}`, value: pay.amount, hint: pay.status, tone: (pay.status === 'released' ? 'ok' : 'muted') as Tone }] : []),
  ] }];
  if (m.note) blocks.push({ kind: 'callout', tone: m.lamp === 'blocked' ? 'risk' : 'warn', title: m.note });
  if (ev) blocks.push({ kind: 'timeline', title: 'On the record', items: [{ at: ev.at, title: ev.summary, detail: ev.by, proof: ev.proof ?? undefined, tone: 'ok' }] });
  else blocks.push({ kind: 'text', text: `Proof expected: ${MILESTONE_EVENT[m.id]?.proof ?? 'a record event'}.` });
  return { lead, blocks, followUps: ['What’s after that?', 'Show the proof', 'When will it reach Duisburg?'] };
};

const tasks: Composer = (k, r) => {
  const role = r.entities.role;
  const exporter = k.scope.role === 'exporter';
  if (role && role !== 'driver' && !exporter && role !== k.scope.role) {
    return { lead: `You see your own tasks only. The ${ROLE_LABEL[role].toLowerCase()}’s task list is private to them and the exporter.`, blocks: [], restricted: 'Other parties’ tasks', followUps: ['What are my tasks?'] };
  }
  const mineOnly = /\b(my|me|i)\b/.test(r.text) || !exporter;
  let list = k.tasks.filter((t) => (role && role !== 'driver' ? t.assignee === role : mineOnly ? t.mine : true));
  const open = list.filter((t) => t.status !== 'done');
  const overdue = open.filter((t) => t.overdue);
  if (/\boverdue|late\b/.test(r.text)) list = overdue;
  if (!list.length) return { lead: overdue.length === 0 && /\boverdue|late\b/.test(r.text) ? '**Nothing is overdue.**' : 'There are no tasks for you on this shipment right now.', blocks: [], followUps: ['Who holds the baton?', 'What could go wrong?'] };
  const soonest = open.sort((a, b) => a.dueH - b.dueH)[0];
  const lead = open.length
    ? `${mineOnly ? 'You have' : 'There are'} **${open.length} open task${open.length > 1 ? 's' : ''}**${overdue.length ? `, **${overdue.length} overdue**` : ''}. ${soonest ? `First up: ${lowerFirst(soonest.title)}, due ${rel(soonest.dueH, k.nowH)}.` : ''}`
    : `All ${list.length} task${list.length > 1 ? 's are' : ' is'} done.`;
  const rows: Cell[][] = list.map((t) => [
    { text: t.title, strong: t.mine && t.status !== 'done' },
    ...(mineOnly ? [] : [t.assigneeLabel]),
    t.status === 'done' ? '—' : `${t.due.split(' ').slice(1).join(' ')} · ${rel(t.dueH, k.nowH)}`,
    { text: t.overdue ? 'Overdue' : cap(t.status), tone: t.overdue ? 'risk' : t.status === 'done' ? 'ok' : t.status === 'assigned' ? 'warn' : 'info' },
  ]);
  return {
    lead,
    blocks: [
      { kind: 'stats', items: [
        { label: 'Open', value: String(open.length) },
        { label: 'Overdue', value: String(overdue.length), tone: overdue.length ? 'risk' : 'ok' },
        { label: 'Done', value: String(list.length - open.length), tone: 'ok' },
      ] },
      { kind: 'table', columns: ['Task', ...(mineOnly ? [] : ['Owner']), 'Due', 'Status'], rows },
      ...(overdue.length ? [{ kind: 'callout' as const, tone: 'risk' as Tone, title: 'Overdue tasks escalate', text: 'Two hours past the deadline, the exporter is told automatically.' }] : []),
    ],
    followUps: ['What’s the most urgent?', 'Who holds the baton?', 'Any alerts for me?'],
    actions: acts(k, [['Open the task board', 'requests']]),
  };
};

const DOC_NAMES: Record<string, string> = { ci: 'Commercial Invoice', pl: 'Packing List', ebl: 'e-Bill of Lading', sb: 'Shipping Bill', ewb: 'e-Way Bill', vgm: 'VGM Declaration', eir: 'Gate Pass / EIR', coo: 'Certificate of Origin' };

const documents: Composer = (k, r) => {
  const id = r.entities.doc;
  if (id) {
    const d = k.docs.find((x) => x.id === id);
    if (!d) return { lead: `The **${DOC_NAMES[id]}** isn’t shared with the ${k.scope.seatLabel.toLowerCase()} seat.`, blocks: [{ kind: 'callout', tone: 'locked', title: 'Not visible from your seat', text: k.scope.withheld.find((w) => w.includes(DOC_NAMES[id])) ?? 'Access to each paper is set per seat by whoever issued it.' }], restricted: DOC_NAMES[id], followUps: ['Which documents can I see?'] };
    const blocks: Block[] = [{ kind: 'stats', items: [
      { label: 'Reference', value: d.ref },
      { label: 'Issued by', value: d.issuer },
      { label: 'State', value: d.state, tone: /disagree|not filed|pending|due/i.test(d.state) ? 'warn' : 'ok' },
      { label: 'Your access', value: d.access, tone: d.access === 'Full' ? 'ok' : 'locked' },
    ] }];
    if ((id === 'ci' || id === 'pl' || id === 'ebl') && k.mismatch?.open) blocks.push({ kind: 'callout', tone: 'risk', title: 'Gross weight disagrees across the papers', text: k.mismatch.fix });
    return { lead: `**${d.name}** (${d.ref}): ${lowerFirst(d.state)}. You have ${d.access.toLowerCase()} access.`, blocks, followUps: ['Do the papers agree?', 'Which documents can I see?'], actions: acts(k, [['Open documents', 'documents']]) };
  }
  const rows: Cell[][] = k.docs.map((d) => [{ text: d.name, strong: true }, d.ref, d.issuer, { text: d.state, tone: /disagree|not filed|pending|due/i.test(d.state) ? 'warn' : 'ok' }, { text: d.access, tone: d.access === 'Full' ? 'ok' : 'locked' }]);
  const pending = k.docs.filter((d) => /disagree|not filed|pending|due|draft/i.test(d.state));
  return {
    lead: `You can open **${k.docs.length} of ${k.docs.length + k.hiddenDocs}** shipment papers.${pending.length ? ` ${pending.length} still need${pending.length === 1 ? 's' : ''} something: ${pending.map((d) => d.name).join(', ')}.` : ' All are in order.'}`,
    blocks: [
      { kind: 'table', columns: ['Document', 'Ref', 'From', 'State', 'Your access'], rows, note: k.hiddenDocs ? `${k.hiddenDocs} more ${k.hiddenDocs === 1 ? 'is' : 'are'} not shared with your seat.` : undefined },
      ...(k.mismatch?.open ? [{ kind: 'callout' as const, tone: 'risk' as Tone, title: 'Weights disagree across the papers', text: k.mismatch.fix }] : []),
    ],
    followUps: ['Do the papers agree?', 'What can’t I see?', 'Has the shipping bill been filed?'],
    actions: acts(k, [['Open documents', 'documents']]),
  };
};

const mismatch: Composer = (k, r) => {
  const m = k.mismatch;
  if (!m) return { lead: 'The trade documents (invoice, packing list, e-BL) aren’t shared with your seat, so there is nothing for you to reconcile.', blocks: [], followUps: ['What are my tasks?'] };
  const values = m.values.map((v) => v.value);
  const majority = values.sort((a, b) => values.filter((x) => x === b).length - values.filter((x) => x === a).length)[0];
  return {
    lead: (() => {
      // "Do they match?" and "do they disagree?" need opposite yes/no answers.
      const askedProblem = /\b(mismatch|disagree|differ|wrong|conflict|discrepanc|error|inconsisten)/.test(r.text);
      const detail = m.values.map((v) => `${v.doc} says ${v.value}`).join('; ');
      if (m.open) return `**${askedProblem ? 'Yes, they disagree' : 'No, they don’t match'} on gross weight.** ${detail}.`;
      return `**${askedProblem ? 'No, not any more' : 'Yes, they match'}.** The invoice was amended to 12,850 kg and everything re-synced.`;
    })(),
    blocks: [
      { kind: 'compare', title: 'Document X-Ray', field: m.field, items: m.values.map((v) => ({ doc: v.doc, value: v.value, odd: v.value !== majority })), verdict: m.open ? '3.6% apart: customs raises a query on a gap like this, and the LEO waits.' : 'All papers agree.', tone: m.open ? 'risk' : 'ok' },
      { kind: 'callout', tone: m.open ? 'warn' : 'ok', title: m.open ? 'The fix' : 'Fixed', text: m.fix },
      ...(m.open ? [{ kind: 'list' as const, ordered: true, items: ['Exporter amends the invoice to 12,850 kg in Document X-Ray.', 'The shipping bill and e-BL draft re-sync to version 2.', 'The broker files the shipping bill on the reconciled weight.'] }] : []),
    ],
    followUps: ['Who needs to fix it?', 'Does this put the cut-off at risk?', 'Show the documents'],
    actions: acts(k, [['Open Document X-Ray', 'documents']]),
  };
};

const money: Composer = (k, r) => {
  const s = k.scope;
  const lockedNotes: Block[] = [];
  let restricted: string | undefined;
  if (r.asks.invoiceValue && !s.invoiceValue) {
    restricted = 'invoice value';
    lockedNotes.push({ kind: 'callout', tone: 'locked', title: 'The invoice value isn’t visible from your seat', text: 'Only the exporter and the customs broker see commercial pricing. Your papers show weights and counts, not prices.' });
  }
  if (r.asks.othersMoney && s.money !== 'all') {
    restricted = restricted ?? 'other parties’ payouts';
    lockedNotes.push({ kind: 'callout', tone: 'locked', title: 'Other parties’ payouts are private', text: 'Each partner sees only its own fee; the exporter sees them all.' });
  }
  const payWords = /\b(paid|pay|payment|fee|escrow|payout|release|released|money)\b/.test(r.text);
  // "How much is the cargo worth?" from a seat that cannot see it: say so first.
  if (r.asks.invoiceValue && !s.invoiceValue && !payWords) {
    return { lead: `**The cargo’s value isn’t visible from the ${s.seatLabel.toLowerCase()} seat.** Only the exporter and the customs broker see commercial pricing.`, blocks: [{ kind: 'stats', items: [{ label: 'What you can see', value: `${k.shipment.grossKg.toLocaleString('en-IN')} kg`, hint: `${k.shipment.packages} · ${k.shipment.cargo}` }, { label: 'HS code', value: k.shipment.hs }] }], restricted: 'invoice value', followUps: ['Which documents can I see?', s.money === 'none' ? 'When do I reach the gate?' : 'When do I get paid?'] };
  }
  if (r.asks.invoiceValue && s.invoiceValue && k.shipment.invoiceValue && !payWords) {
    return { lead: `The invoice value is **${k.shipment.invoiceValue}**, ${k.shipment.incoterm}.`, blocks: [{ kind: 'stats', items: [{ label: 'Invoice value', value: k.shipment.invoiceValue, hint: k.shipment.incoterm }, { label: 'Per kg gross', value: `$${(186420 / k.shipment.grossKg).toFixed(2)}`, hint: `${k.shipment.grossKg.toLocaleString('en-IN')} kg` }, { label: 'HS code', value: k.shipment.hs }] }, { kind: 'text', text: 'This figure is shared only with the exporter and the customs broker; the forwarder sees the invoice with prices hidden, the transporter not at all.' }], followUps: ['Do the invoice and packing list agree?', 'When is my fee released?'] };
  }
  if (s.money === 'none') {
    return { lead: (r.asks.invoiceValue ? '**The cargo’s value isn’t shown on the trip link.** ' : '') + 'Payments aren’t on the trip link. Sahyadri Roadlines’ office is paid automatically when your gate-in photo lands.', blocks: lockedNotes, restricted: restricted ?? 'payments', followUps: ['When do I reach the gate?'] };
  }
  const total = k.payouts.reduce((a, p) => a + p.inr, 0);
  const released = k.payouts.filter((p) => p.status === 'released').reduce((a, p) => a + p.inr, 0);
  if (s.money === 'own') {
    const p = k.payouts[0];
    const trig = k.milestones.find((m) => p && p.when.toLowerCase().includes(m.id === 'gateIn' ? 'gate-in' : m.id === 'leo' ? 'leo' : m.id === 'loaded' ? 'shipped' : '§'));
    const lead = !p ? 'There is no payout for your seat on this shipment.'
      : p.status === 'released' ? `**Your ${p.amount} has been released**, ${p.when}.` : `Your fee **${p.amount}** is held in escrow and releases automatically **${p.when}**${trig ? `, expected ${at(trig.h)} (${rel(trig.h, k.nowH)})` : ''}.`;
    return {
      lead: (r.asks.invoiceValue && !s.invoiceValue ? '**The cargo’s value isn’t visible from your seat.** ' : r.asks.othersMoney ? '**Other parties’ payouts are private.** ' : '') + lead,
      blocks: [
        ...lockedNotes,
        ...(p ? [{ kind: 'stats' as const, items: [
          { label: 'Your fee', value: p.amount },
          { label: 'Released', value: p.when.replace(/^on /, 'On '), hint: 'by rule, no invoice chasing' },
          { label: 'Status', value: cap(p.status), tone: (p.status === 'released' ? 'ok' : p.status === 'blocked' ? 'risk' : 'info') as Tone },
          ...(trig ? [{ label: 'Expected', value: formatStamp(trig.h), hint: rel(trig.h, k.nowH) }] : []),
        ] }] : []),
        { kind: 'text', text: 'The money sits in escrow from the award. When the proof event lands on the record, the Finance agent releases it; nobody has to approve or chase it.' },
      ],
      restricted,
      followUps: ['What proves my milestone?', 'What could delay it?'],
      actions: acts(k, [['Open money', 'financials']]),
    };
  }
  const blocks: Block[] = [...lockedNotes];
  if (s.invoiceValue && k.shipment.invoiceValue) blocks.push({ kind: 'stats', items: [
    { label: 'Invoice value', value: k.shipment.invoiceValue, hint: k.shipment.incoterm },
    { label: 'Held in escrow', value: formatMoney(total - released, 'INR'), hint: `${k.payouts.filter((p) => p.status !== 'released').length} lines` },
    { label: 'Released', value: formatMoney(released, 'INR'), tone: 'ok' },
  ] });
  blocks.push({ kind: 'table', title: 'Escrow, released on proof', columns: ['Party', 'Amount', 'Releases', 'Status'], numeric: [1], rows: k.payouts.map((p) => [{ text: p.party, strong: p.mine }, p.amount, p.when, { text: cap(p.status), tone: p.status === 'released' ? 'ok' : p.status === 'blocked' ? 'risk' : p.status === 'scheduled' ? 'info' : 'muted' }]) });
  blocks.push({ kind: 'bars', title: 'Each line in rupees', unit: '₹', items: k.payouts.map((p) => ({ label: p.party, value: p.inr, display: p.amount, tone: p.status === 'released' ? 'ok' : 'muted' })) });
  const nextPay = k.payouts.find((p) => p.status !== 'released' && !p.mine);
  return {
    lead: r.asks.invoiceValue && k.shipment.invoiceValue ? `The invoice value is **${k.shipment.invoiceValue}** (${k.shipment.incoterm}).` : `**${formatMoney(released, 'INR')} released, ${formatMoney(total - released, 'INR')} still held**${nextPay ? `. Next to release: ${nextPay.party} ${nextPay.amount}, ${nextPay.when}` : ''}.`,
    blocks,
    followUps: ['When do we get the LC proceeds?', 'What does a one-day slip cost?', 'Compare the quotes'],
    actions: acts(k, [['Open money', 'financials']]),
  };
};

const quotes: Composer = (k, r) => {
  const s = k.scope;
  if (s.bids === 'none') return { lead: 'Quotes and service requests aren’t part of the trip link.', blocks: [], restricted: 'service requests', followUps: ['When do I reach the gate?'] };
  if (!k.requests.length) return { lead: s.bids === 'own' ? 'You haven’t been invited to quote on any open request for this shipment.' : 'There are no service requests yet.', blocks: [], followUps: ['What are my tasks?'] };
  const blocks: Block[] = [];
  if (r.asks.othersBids && s.bids === 'own') blocks.push({ kind: 'callout', tone: 'locked', title: 'Other providers’ quotes are private', text: 'A provider sees only its own quote and whether it won. Only the exporter compares bids side by side.' });
  let lead = '';
  for (const req of k.requests) {
    blocks.push({ kind: 'section', title: `${req.ref} · ${req.service} · ${req.route}` });
    if (s.bids === 'own') {
      const q = req.quotes[0];
      const out = req.myOutcome;
      if (!lead) lead = (r.asks.othersBids ? '**Other providers’ quotes are private; you see only your own.** ' : '') + (out === 'won' ? `**You won ${req.ref}.** Your quote of ${q?.amount} was awarded; the fee is held in escrow.` : out === 'lost' ? `**${req.ref} went to another provider.** Your quote was ${q?.amount}.` : out === 'open' ? `Your quote on **${req.ref}** (${q?.amount}) is in; the request is ${req.stageLabel.toLowerCase()}.` : `You haven’t quoted on **${req.ref}** yet; it is ${req.stageLabel.toLowerCase()}.`);
      blocks.push({ kind: 'stats', items: [
        { label: 'Stage', value: req.stageLabel },
        { label: 'Your quote', value: q?.amount ?? 'Not sent' },
        { label: 'Outcome', value: out === 'won' ? 'Won' : out === 'lost' ? 'Another provider' : out === 'open' ? 'Waiting' : '—', tone: out === 'won' ? 'ok' : out === 'lost' ? 'muted' : 'info' },
      ] });
      continue;
    }
    const qs = [...req.quotes];
    const pick = r.superlative === 'fastest' ? [...qs].sort((a, b) => (a.transitDays ?? 99) - (b.transitDays ?? 99))[0] : qs[0];
    if (!lead && pick) lead = req.awardedTo
      ? `**${req.ref} is awarded to ${req.awardedTo}**${qs.find((q) => q.won) ? ` at ${qs.find((q) => q.won)!.amount}` : ''}.${pick.from !== req.awardedTo ? ` The ${r.superlative === 'fastest' ? 'fastest' : 'cheapest'} answer was ${pick.from} (${pick.amount}).` : ' It was also the cheapest.'}`
      : `On **${req.ref}**, the ${r.superlative === 'fastest' ? 'fastest' : 'cheapest'} live quote is **${pick.from} at ${pick.amount}**${pick.vsContract != null ? ` (${pick.vsContract <= 0 ? `$${Math.abs(pick.vsContract)} under` : `$${pick.vsContract} over`} contract)` : ''}.`;
    if (!qs.length) {
      blocks.push({ kind: 'text', text: `No quotes yet. Stage: ${req.stageLabel}.` });
      continue;
    }
    blocks.push({
      kind: 'table',
      columns: ['Provider', 'Price', '≈ USD', 'vs contract', 'Transit', 'Validity'],
      numeric: [1, 2, 3],
      rows: qs.map((q) => [
        { text: `${q.from}${q.won ? ' ✓' : ''}`, strong: q.won, tone: q.won ? 'ok' : undefined },
        q.amount,
        `$${q.usd.toLocaleString('en-US')}`,
        q.vsContract == null ? '—' : { text: `${q.vsContract > 0 ? '+' : '−'}$${Math.abs(q.vsContract).toLocaleString('en-US')}`, tone: q.vsContract > 0 ? 'warn' : 'ok' },
        q.transitDays ? `${q.transitDays} d` : '—',
        q.valid,
      ]),
      note: `${qs.some((q) => q.simulated) ? 'Some answers are simulated replies from the demo network. ' : ''}${req.declined ? `${req.declined} declined. ` : ''}${req.contract ? `Contract rate ${req.contract}.` : ''}`.trim() || undefined,
    });
    if (qs.length > 1) blocks.push({ kind: 'bars', title: 'Price in USD', unit: '$', items: qs.map((q) => ({ label: q.from, value: q.usd, display: `$${q.usd.toLocaleString('en-US')}`, tone: q.won ? 'ok' : q === pick ? 'info' : 'muted', mark: q.won ? 'awarded' : q === pick ? r.superlative ?? 'cheapest' : undefined })) });
  }
  return { lead: lead || 'Here are the requests.', blocks, restricted: r.asks.othersBids && s.bids === 'own' ? 'other providers’ quotes' : undefined, followUps: s.bids === 'all' ? ['Which is fastest?', 'What happens when I award?', 'Is any quote about to lapse?'] : ['When do I get paid?', 'What are my tasks?'], actions: acts(k, [['Open requests', 'requests']]) };
};

const risks: Composer = (k, r) => {
  const party = r.entities.role && r.entities.role !== 'driver' ? r.entities.role : null;
  const list = party ? k.risks.filter((x) => x.owner === party) : k.risks;
  if (party && !list.length) return { lead: `**Nothing open for the ${ROLE_LABEL[party].toLowerCase()}.** None of the current risks sits with ${you(k, party) ? 'you' : 'them'}.`, blocks: [], followUps: ['What could go wrong overall?', 'Who holds the baton?'] };
  const serious = list.filter((x) => x.level !== 'low');
  const negatedCheck = r.yesNo && r.negated; // "nothing's late, right?"
  const lead = !serious.length
    ? negatedCheck ? '**Right, nothing serious.** ' + (list[0] ? `One thing to keep an eye on: ${lowerFirst(list[0].title)}.` : 'Every lamp is on plan.') : `**Nothing serious right now.**${list[0] ? ` Watch: ${lowerFirst(list[0].title)}.` : ''}`
    : negatedCheck ? `**Not quite: ${serious.length} thing${serious.length > 1 ? 's' : ''} need${serious.length > 1 ? '' : 's'} attention.** The biggest: ${lowerFirst(serious[0].title)}.` : `**${serious.length} thing${serious.length > 1 ? 's' : ''} could hurt this shipment.** The biggest: ${lowerFirst(serious[0].title)}.`;
  const t = k.times;
  const leo = ms(k, 'leo');
  const blocks: Block[] = [];
  if (t.cutoffH != null && !ms(k, 'loaded')?.actual) {
    const ready = Math.max(t.gateInH, leo?.h ?? t.gateInH);
    blocks.push({ kind: 'stats', items: [
      { label: 'Vessel cut-off', value: formatStamp(t.cutoffH), hint: rel(t.cutoffH, k.nowH) },
      { label: 'Slack before cut-off', value: formatDuration(Math.max(0, t.cutoffH - ready)), tone: t.cutoffH - ready < 2 ? 'risk' : t.cutoffH - ready < 4 ? 'warn' : 'ok', hint: 'after gate-in and LEO' },
      { label: 'Delivery vs plan', value: t.slipH > 0.5 ? `+${formatDuration(t.slipH)}` : 'On plan', tone: t.slipH > 24 ? 'risk' : t.slipH > 0.5 ? 'warn' : 'ok' },
    ] });
  }
  for (const x of list.slice(0, 5)) blocks.push({ kind: 'callout', tone: LEVEL_TONE[x.level], title: x.title, text: `${x.detail}${x.owner ? ` Owner: ${you(k, x.owner) ? 'you' : ROLE_LABEL[x.owner]}.` : ''}` });
  if (serious.some((x) => /cut-off|weight/i.test(x.title)) && k.scope.role !== 'transporter') blocks.push({ kind: 'text', text: 'Missing the cut-off rolls the box to the next sailing, about 72 hours later, with storage, a roll fee and a buyer penalty on top.' });
  return { lead, blocks, followUps: ['What do I do about the biggest one?', 'When will it reach Duisburg?', 'Who holds the baton?'], actions: acts(k, [['Open the outside view', 'tower'], ['Open the command center', 'command']]) };
};

const timeline: Composer = (k, r) => {
  const since = r.entities.sinceH;
  const evs = k.events.filter((e) => (since ? e.agoH <= since : true)).slice(-8).reverse();
  if (!evs.length) return { lead: since ? `Nothing new on the record in the last ${formatDuration(since)}.` : 'Nothing on the record yet for your seat.', blocks: [], followUps: ['Where is it now?'] };
  const toneOf = (t: string): Tone => (t.includes('mismatch') || t.includes('stuck') ? 'risk' : t.startsWith('escrow.released') || t.includes('reconciled') ? 'ok' : t.startsWith('request') || t.startsWith('task') ? 'info' : 'muted');
  return {
    lead: `**${evs.length} latest event${evs.length > 1 ? 's' : ''}${since ? ` in the last ${formatDuration(since)}` : ''}.** Most recent: ${lowerFirst(evs[0].summary.replace(/\.$/, ''))} (${formatDuration(evs[0].agoH)} ago).`,
    blocks: [{ kind: 'timeline', title: 'The shared record, newest first', items: evs.map((e) => ({ at: e.at, title: e.summary, detail: `#${e.seq} · ${e.by}`, proof: e.proof ?? undefined, tone: toneOf(e.type) })) }],
    followUps: ['Can I trust this record?', 'What’s next?', 'Anything in the last 2 hours?'],
    actions: acts(k, [['Open the full ledger', 'integrations']]),
  };
};

const proof: Composer = (k, r) => {
  const id = r.entities.milestone;
  const c = k.chainCheck;
  const chainLine = c.ok ? `The record’s hash chain verifies: ${c.count} events, none edited, removed or reordered.` : `The hash chain is broken at event ${c.brokenAt}: something was changed after it was recorded.`;
  const blocks: Block[] = [{ kind: 'callout', tone: c.ok ? 'ok' : 'risk', title: c.ok ? 'Chain intact' : 'Chain broken', text: chainLine }];
  let lead = c.ok ? `**Yes, you can rely on it.** ${chainLine}` : `**Careful.** ${chainLine}`;
  if (id) {
    const m = ms(k, id);
    const ev = k.events.filter((e) => e.type === MILESTONE_EVENT[id]?.type).pop();
    if (m && ev) {
      lead = `**${m.label}** is proven by ${ev.proof ?? 'its record event'}, recorded ${ev.at} IST by ${ev.by}.`;
      blocks.unshift({ kind: 'stats', items: [{ label: 'Event', value: `#${ev.seq}` }, { label: 'Proof', value: (ev.proof ?? '—').split(' · ')[0] }, { label: 'Fingerprint', value: ev.hash.slice(0, 12) + '…' }] });
    } else if (m) {
      lead = `**${m.label}** hasn’t happened yet, so there is no proof. It will be proven by ${MILESTONE_EVENT[id]?.proof ?? 'a record event'}.`;
    }
  } else {
    const proven = k.events.filter((e) => e.proof).slice(-4).reverse();
    if (proven.length) blocks.push({ kind: 'timeline', title: 'Latest proofs', items: proven.map((e) => ({ at: e.at, title: e.summary, proof: e.proof ?? undefined, tone: 'ok' })) });
  }
  blocks.push({ kind: 'text', text: 'Each event’s SHA-256 fingerprint covers its contents and the one before it, so changing any past event breaks every link after it.' });
  return { lead, blocks, followUps: ['Show the timeline', 'What proves gate-in?'], actions: acts(k, [['Verify it yourself', 'integrations']]) };
};

const whoC: Composer = (k, r) => {
  const role = r.entities.role;
  if (role && role !== 'driver') {
    const p = k.parties.find((x) => x.role === role)!;
    return { lead: `The ${p.label.toLowerCase()} is **${p.org}**, ${p.person}. ${p.part}`, blocks: [{ kind: 'table', columns: ['Company', 'Person', 'Their part'], rows: [[{ text: p.org, strong: true }, p.person, p.part]] }], followUps: [`What is ${role === k.scope.role ? 'my' : 'their'} next task?`, 'Who holds the baton?'], actions: acts(k, [['Message them', 'comms']]) };
  }
  if (role === 'driver') return { lead: `The driver is **${k.shipment.driver}**, truck ${k.shipment.truck}, for Sahyadri Roadlines.`, blocks: [], followUps: ['Where is the truck?'] };
  return {
    lead: `Four companies run this shipment together on one record${k.scope.seat === 'driver' ? '' : `; you are the ${k.scope.seatLabel.toLowerCase()}`}.`,
    blocks: [{ kind: 'table', columns: ['Seat', 'Company', 'People', 'Their part'], rows: k.parties.map((p) => [{ text: p.label, strong: you(k, p.role) }, p.org, p.person, p.part]) }],
    followUps: ['Who holds the baton?', 'Who can see the invoice?'],
    actions: acts(k, [['Open messages', 'comms']]),
  };
};

/** Glossary terms that are also a live thing on this shipment. */
const TERM_LIVE: Record<string, { milestone?: string; doc?: string }> = {
  leo: { milestone: 'leo' }, vgm: { milestone: 'vgm', doc: 'vgm' }, 'shipping-bill': { milestone: 'shippingBill', doc: 'sb' }, 'e-way-bill': { milestone: 'ewaybill', doc: 'ewb' },
  ewb: { milestone: 'ewaybill', doc: 'ewb' }, ebl: { milestone: 'ebl', doc: 'ebl' }, 'e-bl': { milestone: 'ebl', doc: 'ebl' }, 'gate-in': { milestone: 'gateIn' }, eir: { doc: 'eir' },
  coo: { doc: 'coo' }, 'packing-list': { doc: 'pl' }, 'commercial-invoice': { doc: 'ci' }, lc: { milestone: 'lc' }, stuffing: { milestone: 'stuffing' },
};

const define: Composer = (k, r) => {
  const t = r.entities.term;
  if (!t) return fallback(k, r);
  const live = TERM_LIVE[t.id];
  let here: string | undefined;
  if (live?.milestone) {
    const m = ms(k, live.milestone);
    if (m) here = m.actual ? `On ${k.shipment.id}: done ${m.at} IST.` : `On ${k.shipment.id}: expected ${m.at} IST (${rel(m.h, k.nowH)}), owned by ${m.ownerLabel.toLowerCase()}.`;
  } else if (live?.doc) {
    const d = k.docs.find((x) => x.id === live.doc);
    here = d ? `On ${k.shipment.id}: ${d.ref}, ${lowerFirst(d.state)}.` : `On ${k.shipment.id}: not shared with your seat.`;
  }
  const see = (t.see ?? []).map((id) => GLOSSARY.find((g) => g.id === id)?.term).filter(Boolean) as string[];
  return { lead: `**${t.term}**${t.full ? ` (${t.full})` : ''}: ${t.meaning}`, blocks: [{ kind: 'definition', term: t.term, full: t.full, meaning: t.meaning, inApp: t.inApp, here, see }], followUps: see.slice(0, 2).map((x) => `What is ${x}?`).concat(['Where is my container?']) };
};

const portfolio: Composer = (k) => {
  if (!k.scope.portfolio) return { lead: `Other shipments aren’t visible from the ${k.scope.seatLabel.toLowerCase()} seat. You see ${k.shipment.id}, the shipment you work on.`, blocks: [], restricted: 'other shipments', followUps: ['Where is my container?'] };
  const p = k.portfolio;
  const rolled = p.filter((x) => x.rolled);
  return {
    lead: `**${p.length} shipments in the book.** ${rolled.length ? `${rolled.length} rolled to a later sailing.` : 'None has rolled.'} The furthest along is ${[...p].sort((a, b) => b.done / b.total - a.done / a.total)[0].id}.`,
    blocks: [
      { kind: 'table', columns: ['Shipment', 'Route', 'Mode', 'Lamps', 'Baton', 'Delivery'], rows: p.map((x) => [{ text: x.id, strong: x.flagship }, x.route, x.modes, `${x.done}/${x.total}`, ROLE_LABEL[x.holder], { text: formatStamp(x.deliveredH), tone: x.rolled ? 'risk' : undefined }]) },
      { kind: 'bars', title: 'Progress, lamps lit', unit: '%', items: p.map((x) => ({ label: x.id, value: Math.round((x.done / x.total) * 100), display: `${Math.round((x.done / x.total) * 100)}%`, tone: x.rolled ? 'risk' : x.flagship ? 'info' : 'muted' })) },
    ],
    followUps: ['Which shipment is most at risk?', 'Where is SHP-2611-0482?'],
    actions: acts(k, [['Open shipments', 'shipments'], ['Open the command center', 'command']]),
  };
};

const notices: Composer = (k) => {
  if (!k.notices.length) return { lead: 'No alerts for you right now.', blocks: [], followUps: ['What are my tasks?'] };
  const TONE: Record<string, Tone> = { exception: 'risk', reminder: 'warn', request: 'info', update: 'muted' };
  return {
    lead: `**${k.notices.length} alert${k.notices.length > 1 ? 's' : ''}** for your seat. Latest: ${lowerFirst(k.notices[0].title)}.`,
    blocks: [{ kind: 'timeline', items: k.notices.slice(0, 6).map((n) => ({ at: `${formatDuration(n.agoH)} ago`, title: n.title, detail: n.body, tone: TONE[n.kind] ?? 'muted' })) }],
    followUps: ['What are my tasks?', 'What could go wrong?'],
  };
};

const carbon: Composer = (k) => ({
  lead: `This journey emits about **${(k.co2Kg / 1000).toFixed(2)} t CO₂e** door to door, most of it on ${[...k.legs].sort((a, b) => b.co2Kg - a.co2Kg)[0].label.toLowerCase()}.`,
  blocks: [{ kind: 'bars', title: 'CO₂e by leg', unit: 'kg', items: k.legs.map((l) => ({ label: l.label, value: l.co2Kg, display: `${l.co2Kg.toLocaleString('en-IN')} kg` })) }, { kind: 'text', text: 'Figures use GLEC-style intensity factors on surveyed distances; the greener-leg planner on Connections prices the alternatives.' }],
  followUps: ['Is there a greener option?', 'When will it arrive?'],
  actions: acts(k, [['Open the greener-leg planner', 'integrations']]),
});

const scope: Composer = (k) => ({
  lead: `As the **${k.scope.seatLabel.toLowerCase()}**, you see the shared shipment and your own work. ${k.scope.withheld.length} kinds of information are kept from your seat.`,
  blocks: [
    { kind: 'table', title: 'Papers', columns: ['Document', 'Your access'], rows: Object.entries(k.scope.docs).map(([id, a]) => [DOC_NAMES[id] ?? id, { text: a === 'full' ? 'Full' : a === 'redacted' ? 'Prices hidden' : a === 'view' ? 'Read only' : 'Hidden', tone: a === 'full' ? 'ok' : a === 'none' ? 'locked' : 'info' }]) },
    { kind: 'section', title: 'Kept from your seat' },
    { kind: 'list', items: k.scope.withheld },
  ],
  followUps: ['Which documents can I see?', 'Why can’t I see the invoice value?'],
});

const SUGGEST: Record<string, string[]> = {
  exporter: ['Where is my container and who has the baton?', 'Compare the ocean quotes', 'What could make us miss the cut-off?', 'How much is held in escrow and when is it released?', 'Do the invoice and packing list agree?', 'How are all my shipments doing?'],
  forwarder: ['When is the vessel cut-off and are we safe?', 'What are my tasks?', 'Did my ocean quote win?', 'When do I get paid?', 'Is the VGM done?'],
  broker: ['Can I file the shipping bill yet?', 'Do the weights match?', 'When is LEO expected?', 'When is my fee released?', 'What is the invoice value?'],
  transporter: ['When does the truck reach Gate 4?', 'When is my ₹18,500 released?', 'Which documents can I see?', 'What is the invoice value?', 'Who holds the baton?'],
  driver: ['Where am I going?', 'When do I reach the gate?', 'What do I do at the gate?', 'Who do I call if I’m stuck?'],
};
export const suggestionsFor = (seat: string) => SUGGEST[seat] ?? SUGGEST.exporter;

const help: Composer = (k) => ({
  lead: `Ask me anything about **${k.shipment.id}** in plain words. I answer from the shared record, limited to what the ${k.scope.seatLabel.toLowerCase()} seat can see, with the numbers, tables and diagrams behind each answer.`,
  blocks: [{ kind: 'list', items: suggestionsFor(k.scope.seat) }, { kind: 'text', text: 'Follow-ups work too: “and the broker?”, “why?”, “when?”.' }],
  followUps: suggestionsFor(k.scope.seat).slice(0, 3),
});

const greet: Composer = (k) => ({ lead: `Hi ${k.scope.person.split(' ')[0]}. Ask me anything about **${k.shipment.id}** from the ${k.scope.seatLabel.toLowerCase()}’s side.`, blocks: [], followUps: suggestionsFor(k.scope.seat).slice(0, 3) });
const thanks: Composer = () => ({ lead: 'Glad to help.', blocks: [], followUps: ['What’s next?', 'What could go wrong?'] });

/* --- When nothing fits: the closest facts --------------------------------------------- */

const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'of', 'to', 'and', 'what', 'my', 'i', 'it', 'on', 'in', 'for', 'do', 'does', 'how', 'when', 'where', 'who', 'this', 'that', 'with', 'be', 'can', 'me', 'you', 'we', 'our', 'about', 'any', 'there', 'please', 'tell', 'show']);

function fallback(k: Knowledge, r: Reading): Part {
  const words = r.text.split(/\W+/).filter((w) => w.length > 2 && !STOP.has(w));
  const facts: { line: string; score: number }[] = [];
  const add = (line: string) => {
    const l = line.toLowerCase();
    const score = words.reduce((a, w) => a + (l.includes(w) ? (w.length > 5 ? 2 : 1) : 0), 0);
    if (score > 0) facts.push({ line, score });
  };
  const sh = k.shipment;
  add(`Cargo: ${sh.cargo}, HS ${sh.hs}, ${sh.packages}, ${sh.grossKg.toLocaleString('en-IN')} kg gross, in ${sh.container} (${sh.equipment}), seal ${sh.seal}.`);
  add(`Route: ${sh.route}. Vessel ${sh.vessel}; truck ${sh.truck}, driver ${sh.driver}; consignee ${sh.consignee}; ${sh.incoterm}.`);
  for (const m of k.milestones) add(`${m.label}: ${m.actual ? 'done' : 'expected'} ${m.at} IST (${m.ownerLabel}).`);
  for (const d of k.docs) add(`${d.name} ${d.ref}: ${d.state}.`);
  for (const x of k.risks) add(`${x.title}. ${x.detail}`);
  for (const t of k.tasks) add(`Task: ${t.title} (${t.assigneeLabel}, ${t.status}, due ${t.due}).`);
  for (const e of k.events.slice(-30)) add(e.summary);
  for (const p of k.parties) add(`${p.label}: ${p.org}, ${p.person}. ${p.part}`);
  const top = facts.sort((a, b) => b.score - a.score).slice(0, 5).map((f) => f.line);
  return {
    lead: top.length ? 'I’m not sure I read that right. Here is what the record has that looks related:' : 'I couldn’t match that to anything on the record for your seat. Try one of these:',
    blocks: top.length ? [{ kind: 'list', items: top }] : [{ kind: 'list', items: suggestionsFor(k.scope.seat).slice(0, 4) }],
    followUps: suggestionsFor(k.scope.seat).slice(0, 3),
  };
}

const COMPOSE: Record<Intent, Composer> = { status, eta, next, milestone, tasks, documents, mismatch, money, quotes, risks, timeline, proof, who: whoC, define, portfolio, notices, carbon, scope, help, greet, thanks };

/* --- Putting it together -------------------------------------------------------------- */

function plain(md: string) {
  return md.replace(/\*\*/g, '');
}

export function answer(question: string, k: Knowledge, prev: Reading | null = null): { reading: Reading; answer: EngineAnswer } {
  const reading = read(question, prev);
  const ORDER: Intent[] = ['greet', 'status', 'next', 'milestone', 'eta', 'risks', 'mismatch', 'documents', 'tasks', 'money', 'quotes', 'timeline', 'proof', 'who', 'define', 'portfolio', 'notices', 'carbon', 'scope', 'help', 'thanks'];
  let intents = [...reading.intents].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  // An ETA question about Rotterdam or delivery does not need the milestone card too.
  if (intents.includes('eta') && intents.includes('milestone') && ['ata', 'delivered', 'gateIn'].includes(reading.entities.milestone ?? '')) intents = intents.filter((i) => i !== 'milestone');
  // A restricted ask with no other topic is still answered (as a refusal) by its topic.
  if (!intents.length && reading.asks.invoiceValue) intents = ['money'];

  const parts: Part[] = intents.length ? intents.map((i) => COMPOSE[i](k, reading)) : [fallback(k, reading)];
  const blocks: Block[] = [];
  const leads = parts.map((p) => p.lead).filter(Boolean);
  blocks.push({ kind: 'lead', text: leads.join(' ') });
  parts.forEach((p, i) => {
    if (parts.length > 1 && p.blocks.length) blocks.push({ kind: 'section', title: SECTION[intents[i]] ?? cap(intents[i]) });
    blocks.push(...p.blocks);
  });
  const follow = [...new Set(parts.flatMap((p) => p.followUps ?? []))].filter((f) => f.toLowerCase() !== question.trim().toLowerCase()).slice(0, 3);
  const actions = parts.flatMap((p) => p.actions ?? []).filter((a, i, all) => all.findIndex((b) => b.view === a.view) === i).slice(0, 2);
  const restricted = parts.map((p) => p.restricted).find(Boolean);

  const out: EngineAnswer = {
    intents: intents.length ? intents : ['unknown'],
    confidence: intents.length ? Math.max(0.35, reading.confidence) : 0.15,
    blocks: scrub(blocks, k.secrets),
    followUps: follow,
    actions,
    restricted,
    draft: redact(plain(leads.join(' ')), k.secrets),
  };
  return { reading, answer: out };
}

const SECTION: Partial<Record<Intent, string>> = { status: 'Where it is', eta: 'When it gets there', next: 'Who we’re waiting on', milestone: 'That step', tasks: 'Tasks', documents: 'Documents', mismatch: 'Do the papers agree?', money: 'Money', quotes: 'Quotes', risks: 'What could go wrong', timeline: 'Timeline', proof: 'Proof', who: 'Who’s who', define: 'Meaning', portfolio: 'All shipments', notices: 'Alerts', carbon: 'Carbon', scope: 'Your access' };

/** Masks every string field in every block. */
function scrub(blocks: Block[], secrets: string[]): Block[] {
  if (!secrets.length) return blocks;
  const walk = (v: unknown): unknown => (typeof v === 'string' ? redact(v, secrets) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, walk(b)])) : v);
  return walk(blocks) as Block[];
}
