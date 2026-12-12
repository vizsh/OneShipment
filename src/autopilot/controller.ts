/**
 * Starts and owns the current run: builds the script from the brief, creates the
 * transport and the engine, and gives the engine its on-screen effects.
 */
import { PROVIDER_BY_ID, providerCurrency } from '@/data/providers';
import { showUsd } from '@/lib/money';
import { AutopilotEngine, type Connectors, type Effects } from './engine';
import { extractBooking, loadSailings } from './integrations/clients';
import { coverCapacity, scoreProvider } from './matching';
import { useCollab } from '@/store/collab';
import * as narrator from './narrator';
import { registry, type TargetEntry } from './registry';
import { buildIncidentScript } from './incident';
import { SCENARIO_BY_ID } from './scenarios';
import { buildScript, type GateRequest, type Script } from './script';
import { useAutopilot } from './store';
import { SimulatedTransport, type RequestTransport } from './transport';

interface Run {
  engine: AutopilotEngine;
  transport: RequestTransport;
  script: Script;
}

let current: Run | null = null;

export const getEngine = () => current?.engine ?? null;
export const getScript = () => current?.script ?? null;

export const DEMO_SEED = 2026;

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Where the cursor should point inside a target: the centre, or near the left of wide fields. */
function aim(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const x = r.width > 240 ? r.left + 28 : r.left + r.width / 2;
  return { x, y: r.top + Math.min(r.height / 2, 28) };
}

const domEffects: Effects = {
  reducedMotion,
  point(entry: TargetEntry, label: string) {
    const s = useAutopilot.getState();
    const to = aim(entry.el);
    const from = s.cursor.visible ? s.cursor : { x: to.x - 120, y: to.y + 80 };
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const ms = Math.round(Math.min(900, Math.max(350, 350 + dist * 0.55)));
    s.setCursor({ x: to.x, y: to.y, visible: true, label, target: entry.id, moveMs: ms / s.speed });
    return ms;
  },
  click() {
    const s = useAutopilot.getState();
    s.setCursor({ clicks: s.cursor.clicks + 1 });
  },
  reveal(el, signal) {
    const r = el.getBoundingClientRect();
    const panel = useAutopilot.getState().chatOpen && window.innerWidth >= 1100 ? 400 : 0;
    const inView = r.top >= 64 && r.bottom <= window.innerHeight - 64 && r.left >= 0 && r.right <= window.innerWidth - panel;
    if (inView) return Promise.resolve();
    const smooth = !reducedMotion();
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
    if (!smooth) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(t);
        document.removeEventListener('scrollend', done, true);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const t = setTimeout(done, 900);
      document.addEventListener('scrollend', done, { capture: true, once: true });
      signal.addEventListener('abort', done, { once: true });
    });
  },
  hide() {
    useAutopilot.getState().setCursor({ visible: false, target: null });
  },
  say(text) {
    const n = narrator.useNarration.getState();
    if (!n.voiceOn && !n.captionsOn) return;
    narrator.say(text);
  },
  chapter(title) {
    narrator.chapter(title);
  },
  settle(signal) {
    return narrator.settle(signal);
  },
};

/* The story follows the run: pause, resume, speed and stop all reach the narrator. */
narrator.setRateForSpeed(useAutopilot.getState().speed);
useAutopilot.subscribe((s, prev) => {
  if (s.speed !== prev.speed) narrator.setRateForSpeed(s.speed);
  if (s.status === prev.status) return;
  if (s.status === 'paused') narrator.pause();
  else if (prev.status === 'paused' && (s.status === 'running' || s.status === 'awaitingApproval')) narrator.resume();
  else if (s.status === 'stopped' || s.status === 'idle' || s.status === 'error') narrator.silence();
});
narrator.useNarration.subscribe((s, prev) => {
  if (s.voiceOn !== prev.voiceOn || s.voiceURI !== prev.voiceURI) narrator.voiceChanged();
  // Turning both off mid-run must not leave the engine waiting on a caption clock.
  if (!s.voiceOn && !s.captionsOn && (prev.voiceOn || prev.captionsOn)) narrator.silence();
});

/** The server-backed connectors: live where a key is set, labelled fallbacks otherwise. */
const liveConnectors: Connectors = {
  sailings: (from, to) => loadSailings(from, to),
  extract: (text, hint) => extractBooking(text, hint),
};

/** The gate shows what will actually be sent: if the user edited the selection, use it. */
export function liveRequest(scripted: GateRequest): GateRequest {
  // Only providers of the party types this gate is for, whatever else is selected.
  const categories = new Set(scripted.recipients.map((r) => r.category));
  const picks = useAutopilot.getState().ws.picks.filter((id) => PROVIDER_BY_ID[id] && categories.has(PROVIDER_BY_ID[id].category));
  const same = picks.length === scripted.recipients.length && picks.every((id) => scripted.recipients.some((r) => r.id === id));
  if (!picks.length || same) return scripted;
  const trucks = scripted.recipients.reduce((a, r) => a + (r.units ?? 0), 0);
  const providers = picks.map((id) => PROVIDER_BY_ID[id]);
  const units = new Map<string, number>();
  if (trucks) coverCapacity(providers.map((p) => ({ provider: p, score: scoreProvider(p), why: '' })), trucks).allocations.forEach((a) => units.set(a.provider.id, a.units));
  const n = (id: string) => (trucks ? (units.get(id) ?? 0) : 1);
  return {
    ...scripted,
    recipients: providers.filter((p) => !trucks || units.has(p.id)).map((p) => ({ id: p.id, name: p.name, category: p.category, units: trucks ? units.get(p.id) : undefined })),
    costRange: {
      low: providers.reduce((a, p) => a + p.price.low * n(p.id), 0),
      high: providers.reduce((a, p) => a + p.price.high * n(p.id), 0),
      basis: `${scripted.costRange.basis} (your edited selection)`,
    },
  };
}

export function startRun(seed = DEMO_SEED): boolean {
  const s = useAutopilot.getState();
  const intent = s.brief.intent;
  if (!intent) return false;
  stopRun();
  // The autopilot works the exporter's screens; from a partner's seat, take the exporter's.
  const seat = useCollab.getState();
  if (seat.persona !== 'exporter') seat.signIn('exporter');
  s.resetRun();
  const scenario = s.brief.scenario ? SCENARIO_BY_ID[s.brief.scenario] : null;
  const dx = s.brief.diagnosis ?? null;
  seed = scenario?.seed ?? seed;
  // A problem runs its recovery plan; a shipment runs its plan, told with the scenario's story if any.
  const script = dx ? buildIncidentScript(dx, scenario?.story) : buildScript(intent, s.brief.answers, { story: scenario?.story });
  const transport = new SimulatedTransport(seed, () => useAutopilot.getState().speed);
  transport.onReply((id, patch) => {
    const st = useAutopilot.getState();
    st.updateOutbound(id, patch);
    const o = st.outbound.find((x) => x.id === id);
    const per = o && PROVIDER_BY_ID[o.providerId]?.price.per;
    if (o) st.log_('reply', `${o.providerName}: ${patch.status}${patch.reply?.priceUsd ? ` · ${showUsd(patch.reply.priceUsd, providerCurrency(PROVIDER_BY_ID[o.providerId]))} per ${per}` : ''} (simulated)`);
  });
  const engine = new AutopilotEngine(script, { registry, transport, effects: domEffects, seed, liveRequest, connectors: liveConnectors });
  current = { engine, transport, script };
  void engine.start();
  return true;
}

export function stopRun() {
  current?.engine.stop();
  narrator.silence();
}

/** Forget the run entirely (a new brief). Pending simulated replies are cancelled. */
export function disposeRun() {
  narrator.silence();
  current?.engine.stop();
  current?.transport.dispose();
  current = null;
}

/* --- Manual review: the person built a selection in the directory themselves ------------ */

let manual: RequestTransport | null = null;

function manualTransport() {
  if (!manual) {
    manual = new SimulatedTransport(DEMO_SEED + 1, () => 1);
    manual.onReply((id, patch) => useAutopilot.getState().updateOutbound(id, patch));
  }
  return manual;
}

const GATE_FOR: Record<string, GateRequest['gate']> = {
  transporter: 'first_mile',
  customs_broker: 'export_customs',
  forwarder: 'ocean',
  shipping_line: 'ocean',
  barge: 'on_carriage',
  warehouse: 'warehousing',
};

/** A request built from the directory's current selection, for the person's own review. */
export function manualRequest(): GateRequest | null {
  const { ws, brief } = useAutopilot.getState();
  const providers = ws.picks.map((id) => PROVIDER_BY_ID[id]).filter(Boolean);
  if (!providers.length) return null;
  const category = providers[0].category;
  const gate = category === 'customs_broker' && ws.from && /fr|paris|havre/i.test(`${ws.from} ${ws.to}`) ? 'import_customs' : GATE_FOR[category];
  const controlled = brief.intent?.cargoCategory === 'defence_military' || !!brief.answers.containsExplosives;
  const shared = [
    { label: 'From', value: ws.from || 'Not given' },
    { label: 'To', value: ws.to || 'Not given' },
    ...(ws.quantity ? [{ label: 'Quantity', value: ws.quantity }] : []),
    ...(controlled ? [{ label: 'Status', value: 'Subject to export licence' }] : []),
  ];
  return {
    gate,
    stage: gate === 'import_customs' || gate === 'on_carriage' ? 'destination' : gate,
    title: `Request to ${providers.length} selected partner${providers.length === 1 ? '' : 's'}`,
    recipients: providers.map((p) => ({ id: p.id, name: p.name, category: p.category })),
    shared,
    withheld: ['Invoice value', 'Buyer and end user', 'HS code and licence details'],
    rag: controlled ? 'red' : 'amber',
    licenceFlag: controlled,
    costRange: {
      low: providers.reduce((a, p) => a + p.price.low, 0),
      high: providers.reduce((a, p) => a + p.price.high, 0),
      basis: `one ${providers[0].price.per} each, indicative demo range`,
    },
  };
}

/** Send what the person approved in the review dialog. The click on Approve is the approval. */
export function sendManual(request: GateRequest) {
  const s = useAutopilot.getState();
  const records = manualTransport().send(request);
  s.addOutbound(records);
  s.setWs({ picks: [], reviewOpen: false });
  s.log_('send', `You sent ${records.length} request${records.length === 1 ? '' : 's'}: ${records.map((r) => r.providerName).join(', ')}`);
}

export const simulatedActive = () => !!current || !!manual;
