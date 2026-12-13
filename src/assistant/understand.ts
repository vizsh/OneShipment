/**
 * Reading a question: clean it up, fix obvious typos, find what it is about (one or more
 * intents) and the things it names (a party, a document, a milestone, a place, a time).
 * Built to survive twisted phrasing: negations ("nothing's late, right?"), yes/no checks
 * ("is the broker holding us up?"), comparisons, slang and follow-ups ("and the broker?").
 * Pure and deterministic, so every case is a unit test.
 */
import { GLOSSARY, type GlossaryTerm } from '@/data/glossary';
import type { Role } from '@/data/shipment';

export type Intent =
  | 'status'
  | 'eta'
  | 'next'
  | 'milestone'
  | 'tasks'
  | 'documents'
  | 'mismatch'
  | 'money'
  | 'quotes'
  | 'risks'
  | 'timeline'
  | 'proof'
  | 'who'
  | 'define'
  | 'portfolio'
  | 'notices'
  | 'carbon'
  | 'scope'
  | 'help'
  | 'greet'
  | 'thanks';

export interface Entities {
  role?: Role | 'driver';
  /** DOCUMENTS ids. */
  doc?: string;
  /** Milestone ids. */
  milestone?: string;
  place?: 'gate' | 'port' | 'rotterdam' | 'duisburg' | 'suez' | 'factory';
  term?: GlossaryTerm;
  /** Hours back, for "in the last 24 hours", "today", "since yesterday". */
  sinceH?: number;
  shipment?: string;
}

export interface Reading {
  raw: string;
  text: string;
  intents: Intent[];
  scores: Partial<Record<Intent, number>>;
  entities: Entities;
  yesNo: boolean;
  negated: boolean;
  /** "cheapest", "fastest", "best". */
  superlative?: 'cheapest' | 'fastest' | 'best' | 'latest' | 'earliest';
  /** Carried over from the previous question. */
  followUp: boolean;
  confidence: number;
  /** Asked for something by name that may be off limits ("invoice value", "other bids"). */
  asks: { invoiceValue: boolean; othersMoney: boolean; othersBids: boolean };
}

/* --- Cleaning ------------------------------------------------------------------------ */

const CONTRACTIONS: [RegExp, string][] = [
  [/[’‘`]/g, "'"],
  [/\bcan'?t\b/g, 'can not'],
  [/\bwon'?t\b/g, 'will not'],
  [/\bwhere'?s\b/g, 'where is'],
  [/\bwhat'?s\b/g, 'what is'],
  [/\bwho'?s\b/g, 'who is'],
  [/\bwhen'?s\b/g, 'when is'],
  [/\bhow'?s\b/g, 'how is'],
  [/\bit'?s\b/g, 'it is'],
  [/\bthat'?s\b/g, 'that is'],
  [/\bnothing'?s\b/g, 'nothing is'],
  [/\b(is|are|was|were|has|have|do|does|did|could|should|would)n'?t\b/g, '$1 not'],
  [/\bcan ?not\b/g, 'can not'],
  [/\bi'?m\b/g, 'i am'],
  [/\bi'?ve\b/g, 'i have'],
  [/\bwe'?re\b/g, 'we are'],
  [/\bu\b/g, 'you'],
  [/\bur\b/g, 'your'],
  [/\br\b/g, 'are'],
  [/\bpls|plz\b/g, 'please'],
  [/\bwanna\b/g, 'want to'],
  [/\bgonna\b/g, 'going to'],
  [/\bdocs?\b/g, 'documents'],
  [/\bpaperwork\b/g, 'documents'],
  [/\bcntr|ctnr\b/g, 'container'],
  [/\bshpt|shipmnt\b/g, 'shipment'],
  [/\brs\.?\s?(?=\d)|₹|\binr\b/g, ' rupees '],
  [/\bcha\b/g, 'customs broker'],
  [/\bclearing agent|customs agent|clearing house\b/g, 'customs broker'],
  [/\bff\b/g, 'forwarder'],
  [/\btrucker|haulier|hauler|trucking company\b/g, 'transporter'],
  [/\b(e[- ]?bl|ebl|bill of lading|b\/l)\b/g, 'ebl'],
  [/\b(e[- ]?way ?bill|ewb)\b/g, 'ewaybill'],
  [/\bshipping bill|\bsb\b/g, 'shippingbill'],
  [/\bpacking list\b/g, 'packinglist'],
  [/\b(commercial )?invoice\b/g, 'invoice'],
  [/\b(certificate of origin|coo)\b/g, 'certificateoforigin'],
  [/\b(gate pass|eir)\b/g, 'gatepass'],
  [/\bgate[- ]in\b/g, 'gatein'],
  [/\bcut[- ]?off\b/g, 'cutoff'],
  [/\bletter of credit\b/g, 'lc'],
  [/\bnhava sheva|jawaharlal nehru port|jnpa\b/g, 'jnpt'],
];

/** Words the intent patterns listen for; typos are pulled towards these. */
const VOCAB = [
  'where', 'container', 'shipment', 'cargo', 'status', 'location', 'position', 'arrive', 'arrival', 'reach', 'delivery', 'deliver', 'delayed', 'delay',
  'next', 'baton', 'waiting', 'holding', 'blocking', 'tasks', 'deadline', 'overdue', 'documents', 'invoice', 'packinglist', 'shippingbill', 'ewaybill',
  'mismatch', 'discrepancy', 'weight', 'payment', 'payments', 'escrow', 'released', 'release', 'money', 'quotes', 'quote', 'cheapest', 'compare', 'award',
  'awarded', 'request', 'requests', 'risks', 'risk', 'cutoff', 'history', 'timeline', 'happened', 'proof', 'evidence', 'verify', 'contact', 'partners',
  'shipments', 'notifications', 'alerts', 'carbon', 'emissions', 'customs', 'broker', 'forwarder', 'transporter', 'driver', 'exporter', 'rotterdam',
  'duisburg', 'vessel', 'cleared', 'clearance', 'gatein', 'submitted', 'issued', 'filed', 'expected', 'estimated', 'tomorrow', 'yesterday', 'today',
];

function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

const KNOWN = new Set(VOCAB);

/** "contaner" → "container", "shipmnet" → "shipment"; short and known words are left alone. */
function fixTypos(text: string): string {
  return text.replace(/[a-z]{5,}/g, (w) => {
    if (KNOWN.has(w)) return w;
    const allowed = w.length >= 8 ? 2 : 1;
    let best = w;
    let bestD = allowed + 1;
    for (const v of VOCAB) {
      const d = lev(w, v);
      if (d < bestD) {
        best = v;
        bestD = d;
      }
    }
    return bestD <= allowed ? best : w;
  });
}

export function clean(raw: string, typos = true): string {
  let t = ` ${raw.toLowerCase()} `;
  for (const [re, to] of CONTRACTIONS) t = t.replace(re, to);
  t = t.replace(/[^\p{L}\p{N}?$€£.%/ -]/gu, ' ').replace(/\s+/g, ' ').trim();
  return typos ? fixTypos(t) : t;
}

/* --- Intents --------------------------------------------------------------------------- */

type Cue = [RegExp, number];

const CUES: Record<Intent, Cue[]> = {
  status: [
    [/\bwhere\b/, 2.2], [/\b(status|update|progress|position|location|whereabouts)\b/, 2], [/\bhow far\b/, 2.2], [/\btrack(ing)?\b/, 1.6],
    [/\bwhat is (happening|going on)\b/, 2], [/\b(right now|currently|at the moment)\b/, 0.8], [/\bhow is (it|the shipment|the container|my shipment) (going|doing)\b/, 2.4],
    [/\bsummar(y|ise|ize)|overview|brief me|sitrep|catch me up\b/, 2.4],
  ],
  eta: [
    [/\bwhen\b.{0,40}\b(arrive|reach|deliver|delivered|delivery|land|get (there|to)|be in|dock)\b/, 3], [/\beta\b|\barrival\b|\bdelivery (date|time)\b/, 2.6],
    [/\bhow (long|many (days|hours))\b/, 2.2], [/\b(on time|late|delayed|behind schedule|ahead of schedule)\b/, 1.2], [/\b(days|hours) (left|to go|remaining)\b/, 2.2],
    [/\bwhen (will|does|is) it (sail|leave|depart)\b/, 2.4], [/\bexpected\b/, 0.8], [/\b(when|what time) is (the )?(vessel )?cutoff\b|^what is the cutoff\??$/, 3.2],
  ],
  next: [
    [/\bnext\b/, 1.8], [/\bwho(se)? (turn|move)\b/, 3], [/\b(who|whom) (is|are) we waiting (on|for)\b/, 3.2], [/\bbaton\b/, 3], [/\bwaiting (on|for)\b/, 2],
    [/\b(holding|hold) (it|us|this|things|everything)? ?up\b/, 3], [/\bbottleneck|blocker\b/, 2.6], [/\bwho (has|holds|owns)\b/, 2.2], [/\bwhat now\b/, 1.4],
    [/\bwho (needs|has) to act\b/, 3],
  ],
  milestone: [
    [/\b(has|did|have|is)\b.{0,30}\b(happened|done|complete|completed|cleared|filed|submitted|issued|granted|loaded|departed|sailed|arrived|generated|confirmed)\b/, 2],
    [/\b(gatein|leo|let export order|vgm|loaded|loading|departure|sailed|ebl issued|shippingbill filed|stuffing|stuffed|booking)\b/, 1],
  ],
  tasks: [
    [/\bmy (tasks?|work|jobs?|to ?do|actions?|list)\b/, 3.2], [/\bwhat (do|should|must|can) i (do|need)\b/, 3], [/\bwhat is on my plate\b/, 3], [/\b(tasks?|to ?dos?|assignments?)\b/, 2],
    [/\boverdue|deadlines?|due (today|soon|next)\b/, 2], [/\banything (for|on) me\b/, 3], [/\bassigned to\b/, 2.2], [/\bpending\b/, 1],
  ],
  documents: [
    [/\bdocuments?\b/, 2.4], [/\b(invoice|packinglist|ebl|shippingbill|ewaybill|vgm|certificateoforigin|gatepass)\b/, 1.6], [/\bwhich (papers|documents)\b/, 2.6],
    [/\bcan i (see|open|view|access|download)\b/, 1.6], [/\b(uploaded|missing|signed|ready) documents?\b/, 1.6],
  ],
  mismatch: [
    [/\bmismatch|discrepanc|disagree|do not match|not match|differ(ent|ence)?|inconsisten|conflict(ing)?\b/, 3.2], [/\bweights?\b/, 1.4], [/\bwrong|error|typo|mistake\b/, 1.6],
    [/\bwhy (is|are)\b.{0,30}\b(blocked|held|stuck|on hold)\b/, 2.4], [/\bx-?ray\b/, 2.6], [/\breconcil/, 2.6],
    [/\b(weights?|papers|documents|figures|numbers)\b.{0,20}\b(match|matches|agree|same|line up|tally)\b|\b(match|agree|line up|tally)\b.{0,20}\b(weights?|papers|documents)\b/, 3.4],
  ],
  money: [
    [/\b(pay|paid|payment|payments|payout|money|escrow|funds|fee|fees|cash|owed|owe|earn|receivable|settle|settlement)\b/, 2.6], [/\bhow much\b/, 1.6],
    [/\b(released?|unlock(ed)?)\b/, 1.4], [/\b(lc|proceeds)\b/, 1.6], [/\bwhen (do|will) (i|we) get (paid|my money|mine|ours|my (fee|share|cut))\b/, 3.4], [/\b(my|our) (cut|share)\b/, 2], [/\binvoice value|value of (the )?(goods|cargo|shipment)|worth\b/, 2.6],
    [/\brupees|\$|€|usd|dollars?\b/, 1],
  ],
  quotes: [
    [/\b(quotes?|quotation|bids?|rfq|tender|offers?)\b/, 2.8], [/\b(cheapest|lowest|best price|best offer|best deal|most affordable)\b/, 2.6], [/\bcompare|comparison|versus|vs\b/, 1.6],
    [/\baward(ed)?|won|win|winner|lost\b/, 2], [/\b(service )?requests?\b/, 1.8], [/\b(rate|freight rate|contract rate)\b/, 1.6],
  ],
  risks: [
    [/\b(risks?|risky|threats?|dangers?|worr(y|ied|ies)|concerns?)\b/, 3], [/\bwhat (could|can|might) go wrong\b/, 3.4], [/\b(delay|delays|delayed|late|slip|slipping)\b/, 1.8],
    [/\bcutoff|miss (the )?(vessel|ship|sailing|cutoff)|roll(ed)?\b/, 2.6], [/\b(red sea|suez|houthi|customs exam|examination|congestion|weather|strike|standstill)\b/, 2.2],
    [/\b(problems?|issues?|red flags?|exceptions?)\b/, 2], [/\bany(thing)? (wrong|off|bad)\b/, 2.4], [/\bslack|buffer|margin\b/, 2.2],
  ],
  timeline: [
    [/\b(history|timeline|log|audit trail|chronology)\b/, 3], [/\bwhat (has )?happened\b/, 2.8], [/\b(so far|recent|recently|latest|last few|since)\b/, 1.4], [/\b(events?|record)\b/, 1.6],
    [/\bwhat changed\b/, 2.6],
  ],
  proof: [[/\b(proof|prove|proven|evidence|hash|verify|verified|tamper|authentic|genuine|fake|photo|fastag)\b/, 3], [/\bhow do (i|we) know\b/, 2.6], [/\btrust\b/, 1.4]],
  who: [
    [/\bwho is (the|our|my)\b/, 2.6], [/\bwho are (the|our)\b/, 2.4], [/\b(contacts?|phone|reach out|call)\b/, 2], [/\b(parties|partners|team|companies|stakeholders)\b/, 1.8],
    [/\bwhich (company|firm)\b/, 2.4],
  ],
  define: [[/\bwhat (is|are|does) (an? |the )?[a-z0-9 -]{2,30}( mean| stand for)?\??$/, 1.2], [/\b(define|definition|meaning of|stand for|stands for|explain|what does .* mean)\b/, 2.8]],
  portfolio: [[/\b(all|other|my|our) (shipments|containers|consignments|orders)\b/, 3.2], [/\bportfolio|book of business|how many shipments\b/, 3], [/\bacross (all )?shipments\b/, 3]],
  notices: [[/\b(notifications?|notices?|alerts?|unread|inbox)\b/, 3], [/\bwhat is new|anything new|any news\b/, 2.6]],
  carbon: [[/\b(carbon|co2|co₂|emissions?|cbam|scope 3|footprint|green(er)?)\b/, 3.4]],
  scope: [[/\bwhat (can|can not|cant) i (see|access)\b/, 3.6], [/\b(my access|permissions?|why can not i|hidden from me|restricted|not allowed)\b/, 3]],
  help: [[/\bhelp\b|\bwhat can you (do|answer|tell)\b|\bhow (do|does) (this|you) work\b|\bexamples?\b|\bwhat should i ask\b/, 3]],
  greet: [[/^(hi|hello|hey|hiya|namaste|good (morning|afternoon|evening)|yo)\b/, 2.2]],
  thanks: [[/^(thanks|thank you|thx|ty)\b/, 2.2], [/^(great|perfect|cool|ok|okay|got it|nice|noted|fine)( thanks| thank you)?[.!]*$/, 2.2]],
};

/* --- Entities -------------------------------------------------------------------------- */

const ROLE_CUES: [RegExp, Role | 'driver'][] = [
  [/\bexporter|seller|shipper|deccan\b/, 'exporter'],
  [/\bforwarder|arabian gateway|carrier|shipping line|line\b/, 'forwarder'],
  [/\bcustoms broker|broker|priya\b/, 'broker'],
  [/\btransporter|sahyadri|truck company|dispatcher|sunil\b/, 'transporter'],
  [/\bdriver|ramesh\b/, 'driver'],
];

const DOC_CUES: [RegExp, string][] = [
  [/\binvoice\b(?! value)/, 'ci'],
  [/\bpackinglist\b/, 'pl'],
  [/\bebl\b/, 'ebl'],
  [/\bshippingbill\b/, 'sb'],
  [/\bewaybill\b/, 'ewb'],
  [/\bvgm\b/, 'vgm'],
  [/\bgatepass\b/, 'eir'],
  [/\bcertificateoforigin\b/, 'coo'],
];

const MILESTONE_CUES: [RegExp, string][] = [
  [/\bgatein|at the gate|reached the (port|gate)|entered the port\b/, 'gateIn'],
  [/\bleo\b|let export order|customs (clear|clearance|cleared)|cleared customs\b/, 'leo'],
  [/\bvgm\b/, 'vgm'],
  [/\b(loaded|loading|on board)\b/, 'loaded'],
  [/\b(sail|sailed|sails|depart|departed|departure|leave port)\b/, 'atd'],
  [/\bebl (issued|ready)|bl issued\b/, 'ebl'],
  [/\b(lc|proceeds) (drawn|presented|paid)\b/, 'lc'],
  [/\bsuez|canal\b/, 'transit'],
  [/\b(arrive|arrived|arrival) (in |at )?rotterdam\b/, 'ata'],
  [/\b(delivered|delivery)\b/, 'delivered'],
  [/\bshippingbill (filed|filing)|file the shippingbill\b/, 'shippingBill'],
  [/\bstuff(ed|ing)|sealed\b/, 'stuffing'],
  [/\bbooking (confirmed)?\b/, 'booking'],
  [/\bleft the factory|left chakan|dispatched\b/, 'departFactory'],
];

const PLACE_CUES: [RegExp, Entities['place']][] = [
  [/\bgate ?4|the gate\b/, 'gate'],
  [/\bjnpt|the port\b/, 'port'],
  [/\brotterdam\b/, 'rotterdam'],
  [/\bduisburg|the buyer|consignee|destination|final\b/, 'duisburg'],
  [/\bsuez\b/, 'suez'],
  [/\bfactory|chakan\b/, 'factory'],
];

/** Glossary terms by every way they are written, longest first, so "e-way bill" beats "bill". */
const TERM_INDEX: { re: RegExp; term: GlossaryTerm }[] = GLOSSARY.flatMap((g) => {
  const names = [g.term, ...(g.full ? g.full.split(/[,/;]| or /) : [])].map((n) => n.trim().toLowerCase()).filter((n) => n.length >= 2 && n.length <= 60);
  return names.map((n) => ({ re: new RegExp(`\\b${clean(n, false).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), term: g, len: n.length }));
})
  .sort((a, b) => b.len - a.len)
  .map(({ re, term }) => ({ re, term }));

/** The glossary term a "what is / define / meaning of" question asks about, and whether it names our own instance ("the cut-off"). */
function findTerm(text: string): { term: GlossaryTerm; ours: boolean } | undefined {
  const m = text.match(/(?:what (?:is|are|does)|define|definition of|meaning of|explain|stand for)\s+(.+?)(?:\s+(?:mean|means|stand for|in this|here))?\??$/);
  if (!m) return undefined;
  const target = m[1].trim();
  for (const { re, term } of TERM_INDEX) if (re.test(target)) return { term, ours: /^(the|my|our|this|its)\b/.test(target) };
  return undefined;
}

function sinceOf(text: string): number | undefined {
  const n = text.match(/\b(?:last|past) (\d+) (hours?|days?)\b/);
  if (n) return Number(n[1]) * (n[2].startsWith('day') ? 24 : 1);
  if (/\btoday\b/.test(text)) return 12;
  if (/\byesterday\b/.test(text)) return 36;
  if (/\bthis week\b/.test(text)) return 24 * 7;
  return undefined;
}

/* --- Reading ----------------------------------------------------------------------------- */

const THRESHOLD = 1.6;

export function read(raw: string, prev?: Reading | null): Reading {
  // "ok so when…", "alright, and the broker?": a spoken lead-in, not an acknowledgement.
  const text = clean(raw).replace(/^(?:(?:ok|okay|alright|hmm+|well|cool|right|got it|great)[ ,]+)+(?:so[ ,]+)?(?=\w)/, '');
  const scores: Partial<Record<Intent, number>> = {};
  for (const [intent, cues] of Object.entries(CUES) as [Intent, Cue[]][]) {
    let s = 0;
    for (const [re, w] of cues) if (re.test(text)) s += w;
    if (s > 0) scores[intent] = s;
  }

  const entities: Entities = {};
  for (const [re, r] of ROLE_CUES) if (re.test(text)) { entities.role = r; break; }
  for (const [re, d] of DOC_CUES) if (re.test(text)) { entities.doc = d; break; }
  for (const [re, m] of MILESTONE_CUES) if (re.test(text)) { entities.milestone = m; break; }
  for (const [re, p] of PLACE_CUES) if (re.test(text)) { entities.place = p; break; }
  const ship = text.match(/\bshp[- ]?(\d{4})[- ]?(\d{4})\b/);
  if (ship) entities.shipment = `SHP-${ship[1]}-${ship[2]}`;
  entities.sinceH = sinceOf(text);

  // "What is a VGM?" is a definition; "what is the cut-off?" asks for ours, unless nothing else fits.
  const found = findTerm(text);
  const explicit = /\b(mean|means|meaning|define|definition|stand for|stands for|explain)\b/.test(text);
  const otherStrong = (Object.entries(scores) as [Intent, number][]).some(([k, v]) => k !== 'define' && v >= THRESHOLD);
  const defining = !!found && (explicit || !found.ours || !otherStrong);
  if (defining && found) {
    entities.term = found.term;
    scores.define = (scores.define ?? 0) + 3;
    // "What is LEO and has it happened?" keeps both.
    if (!/\b(and|also|has|did|when)\b/.test(text)) for (const k of ['documents', 'milestone', 'money', 'quotes'] as Intent[]) if (scores[k]) scores[k] = scores[k]! * 0.4;
  } else if (scores.define) {
    scores.define = 0;
  }

  // Milestone questions need a milestone.
  if (!entities.milestone) scores.milestone = 0;
  else if (/\b(has|did|is|was|have|when|yet|already|happened|done|status)\b/.test(text)) scores.milestone = (scores.milestone ?? 0) + 2;
  // "Gate-in" alone points at the milestone, not documents.
  if (entities.milestone && entities.doc === 'vgm' && /\bsubmitted|filed|done\b/.test(text)) scores.documents = (scores.documents ?? 0) * 0.5;
  // Money words inside quote talk ("cheapest rate") belong to quotes.
  if (scores.quotes && scores.money && /\b(quotes?|bids?|rfq|cheapest|lowest)\b/.test(text) && !/\b(paid|escrow|payout|released?)\b/.test(text)) scores.money = scores.money * 0.4;
  // "Where is the invoice?" is about the paper, not the box.
  if (entities.doc && /\bwhere\b/.test(text)) scores.documents = (scores.documents ?? 0) + 1.6;
  // A place with "when" is an ETA.
  if (entities.place && /\bwhen|how long|eta\b/.test(text)) scores.eta = (scores.eta ?? 0) + 1.6;
  // "Is X holding us up?" with a party is about the baton.
  if (entities.role && /\b(holding|waiting|blocking|turn|baton|responsible|fault)\b/.test(text)) scores.next = (scores.next ?? 0) + 1.6;

  const yesNo = /^(is|are|was|were|has|have|had|did|do|does|will|would|can|could|should|am|any)\b/.test(text) || /\b(right|correct|yes or no|isn'?t it|ok)\?*$/.test(text);
  const negated = /\b(not|never|no|nothing|nobody|none|without|yet to)\b/.test(text);
  const superlative = /\bcheapest|lowest|least expensive|most affordable\b/.test(text) ? 'cheapest' : /\bfastest|quickest|shortest transit\b/.test(text) ? 'fastest' : /\bbest\b/.test(text) ? 'best' : /\blatest|most recent|last\b/.test(text) ? 'latest' : undefined;

  const asks = {
    invoiceValue: /\binvoice value|value of (the )?(goods|cargo|shipment|consignment|invoice)|(cargo|shipment|goods|box) (is )?worth|how much is (the )?(cargo|shipment|consignment|box|container)( worth)?|commercial value|unit price|price of (the )?goods\b/.test(text),
    othersMoney: /\b(exporter|forwarder|broker|transporter|everyone|others?|they|their)\b.{0,25}\b(paid|payout|fee|get|earn|receive|making)\b|\bhow much (is|does|do|will) (the )?(exporter|forwarder|broker|transporter|others?)\b/.test(text),
    othersBids: /\b(other|others|competitor|competitors|rival|rivals|their|everyone else'?s?)\b.{0,20}\b(quotes?|bids?|prices?|offers?)\b|\bwho else (quoted|bid)|\bbeat (me|my|our)\b/.test(text),
  };
  if (asks.invoiceValue) scores.money = Math.max(scores.money ?? 0, 3);
  if (asks.othersBids) scores.quotes = Math.max(scores.quotes ?? 0, 3);

  let ranked = (Object.entries(scores) as [Intent, number][]).filter(([, s]) => s >= THRESHOLD).sort((a, b) => b[1] - a[1]);
  // Keep a second or third intent when the question joins asks ("where is it and when do I get paid?").
  const joined = /\b(and|also|plus|as well as|then)\b|[?;].+\?/.test(text);
  const top = ranked[0]?.[1] ?? 0;
  ranked = ranked.filter(([, s], i) => i === 0 || (joined ? s >= Math.max(THRESHOLD, top * 0.35) : s >= top * 0.8)).slice(0, 3);
  let intents = ranked.map(([i]) => i);

  // Follow-ups: "and the broker?", "what about money?", "when?", "why?", "is it late?".
  let followUp = false;
  if (prev) {
    const words = text.split(' ').length;
    const cont = /^(and|what about|how about|and what about|same for|what of|for the|then)\b/.test(text);
    const bare = /^(why|when|how|who|where|how much|how long|really|sure)\??$/.test(text);
    const pronoun = words <= 8 && /\b(it|that|this|they|them|those|there|its)\b/.test(text);
    if (bare) {
      intents = /^why/.test(text) ? (prev.intents.includes('risks') ? ['risks'] : ['next', 'risks']) : /^when/.test(text) ? ['eta'] : /^who/.test(text) ? ['next'] : /^where/.test(text) ? ['status'] : /^how (much|long)/.test(text) ? (text.includes('much') ? ['money'] : ['eta']) : prev.intents;
      followUp = true;
    } else if (!intents.length && (cont || (words <= 4 && (entities.role || entities.doc || entities.milestone || entities.place)))) {
      intents = prev.intents.filter((i) => !['greet', 'thanks', 'help'].includes(i));
      followUp = intents.length > 0;
    } else if (cont || pronoun) {
      followUp = true;
    }
    // Carry the subject over when the new question does not name its own.
    if (followUp) for (const k of ['role', 'doc', 'milestone', 'place'] as const) if (!entities[k] && prev.entities[k] && !(cont && Object.keys(entities).some((x) => x !== 'sinceH' && (entities as Record<string, unknown>)[x]))) (entities as Record<string, unknown>)[k] = prev.entities[k];
  }

  const confidence = intents.length ? Math.min(1, (scores[intents[0]] ?? (followUp ? 2.4 : 0)) / 4) : 0;
  return { raw, text, intents, scores, entities, yesNo, negated, superlative, followUp, confidence, asks };
}
