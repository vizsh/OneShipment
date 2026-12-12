/**
 * The autopilot engine: plays a script against the registered targets.
 *
 *   idle → running ⇄ paused → awaitingApproval → running … → done | stopped | error
 *
 * Rules it enforces itself, whatever the UI does:
 * - It acts only through targets in the registry (waitFor → handlers). Nothing else.
 * - A `send` throws UngatedSendError unless its gate was approved in this run.
 * - Pausing is honoured between every keystroke and every move; Stop aborts mid-step.
 * - A target that does not appear in time pauses the run with Retry / Skip / Stop.
 */
import { extractOffline } from './integrations/booking';
import type { ExtractOutcome } from './integrations/clients';
import { carrierEmailFor, roadChecksFor } from './integrations/connectorData';
import { sailingDay, sampleSailings, type SailingsResult } from './integrations/sailings';
import { Aborted, TargetTimeout, type Registry, type TargetEntry } from './registry';
import { portalFor, type PortalKind } from './portals';
import type { GateRequest, Script, Step } from './script';
import { useAutopilot, type PauseReason, type PortalPhase } from './store';
import { T } from './targets';
import { rng, type RequestTransport } from './transport';
import type { GateId } from './types';

export class UngatedSendError extends Error {
  constructor(public readonly gate: GateId) {
    super(`Refused to send "${gate}": its gate was not approved in this run`);
  }
}

export type Decision = 'approve' | 'skip' | 'edit' | 'stop';

/** The visible side of the run: cursor, ripple, scrolling. Swapped for a no-op in tests. */
export interface Effects {
  reducedMotion(): boolean;
  /** Point the cursor at a target; returns how long the move takes at 1×, in ms. */
  point(entry: TargetEntry, label: string): number;
  click(): void;
  /** Bring the element into view; resolves once scrolling has settled. */
  reveal(el: HTMLElement, signal: AbortSignal): Promise<void>;
  hide(): void;
  /** Optional: resolves once the story told so far (captions, voice) has finished. */
  settle?(signal: AbortSignal): Promise<void>;
  /** Optional: tell a line of the story. Never blocks; `settle` waits for it. */
  say?(text: string): void;
  /** Optional: the heading the next lines are told under. */
  chapter?(title: string): void;
}

export interface EngineOptions {
  registry: Registry;
  transport: RequestTransport;
  effects: Effects;
  /** How long to wait for a target to appear before pausing. */
  timeoutMs?: number;
  seed?: number;
  /** Build the request a gate shows, e.g. from the user's edited selection. */
  liveRequest?: (r: GateRequest) => GateRequest;
  /** The server-backed connectors. Defaults to labelled samples and offline extraction. */
  connectors?: Connectors;
}

/** Calls that reach outside the browser. Neither sends anything to a partner. */
export interface Connectors {
  /** The carrier's published sailings for a lane, or labelled samples. Never rejects. */
  sailings(from: string, to: string): Promise<SailingsResult>;
  /** Read a partner's email into fields. Never rejects. */
  extract(text: string, carrierHint: string | null): Promise<ExtractOutcome>;
}

export const offlineConnectors: Connectors = {
  sailings: async (from, to) => sampleSailings(from, to, Date.now(), 'Sample sailings: live schedules are not used in this run'),
  extract: async (text, hint) => ({ booking: extractOffline(text, hint), source: 'offline', reason: 'Read offline in this run' }),
};

const PORTAL_LINE: Record<PortalKind, string> = {
  road: 'the request lands in their dispatch desk.',
  customs: 'the shipping bill draft lands on their clearance desk.',
  ocean: 'the request lands in their booking portal.',
};

const TYPE_MIN = 25;
const TYPE_MAX = 45;

export class AutopilotEngine {
  private run$ = new AbortController();
  private step$: AbortController | null = null;
  private wake: (() => void)[] = [];
  private decide: ((d: Decision) => void) | null = null;
  /** A gate decision that arrived before the engine was waiting for it. */
  private early: Decision | null = null;
  private skipTo: number | null = null;
  private approvedRequests = new Map<GateId, GateRequest>();
  private rand: () => number;
  private i = 0;

  constructor(
    private script: Script,
    private o: EngineOptions,
  ) {
    this.rand = rng(o.seed ?? 7);
  }

  private get s() {
    return useAutopilot.getState();
  }

  private get speed() {
    return this.s.speed;
  }

  private scaled(ms: number) {
    return ms / this.speed;
  }

  /* --- Controls ------------------------------------------------------------------- */

  pause(reason: PauseReason = { kind: 'user' }) {
    if (this.s.status !== 'running') return;
    this.s.patch({ status: 'paused', pause: reason });
    this.s.log_('warn', reason.kind === 'outside' ? 'Paused: you clicked outside the autopilot.' : reason.kind === 'target' ? `Paused: couldn't find ${reason.label}.` : 'Paused.');
  }

  resume() {
    if (this.s.status !== 'paused') return;
    this.s.patch({ status: 'running', pause: null });
    const w = this.wake;
    this.wake = [];
    w.forEach((f) => f());
  }

  stop() {
    this.early = null;
    if (this.s.status === 'done' || this.s.status === 'stopped' || this.s.status === 'idle') return;
    this.run$.abort();
    this.step$?.abort();
    this.decide?.('stop');
    this.s.patch({ status: 'stopped', gate: null, pause: null });
    this.s.log_('warn', 'Stopped. Nothing else will be sent.');
    this.o.effects.hide();
    const w = this.wake;
    this.wake = [];
    w.forEach((f) => f());
  }

  /** Skip to the next stage. Gates in the skipped part are recorded as skipped, not sent. */
  skipStage() {
    this.early = null;
    const steps = this.script.steps;
    let j = this.i + 1;
    while (j < steps.length && steps[j].kind !== 'chapter') j++;
    this.markSkipped(this.i, j);
    this.skipTo = j;
    if (this.decide) this.decide('skip');
    else this.step$?.abort();
    if (this.s.status === 'paused') this.resume();
  }

  decideGate(d: Decision) {
    // A decision made on the card before the engine reached the gate is kept for it.
    if (this.decide) this.decide(d);
    else this.early = d;
  }

  private markSkipped(from: number, to: number) {
    const gates = new Set<GateId>();
    for (let k = from; k < to; k++) {
      const st = this.script.steps[k];
      if (st.kind === 'send' && !this.s.outbound.some((o) => o.gate === st.gate)) gates.add(st.gate);
    }
    if (gates.size) this.s.patch({ skippedGates: [...new Set([...this.s.skippedGates, ...gates])] });
  }

  /* --- Run loop ------------------------------------------------------------------- */

  async start(): Promise<void> {
    const steps = this.script.steps;
    this.s.patch({ status: 'running', stepIndex: 0, stepCount: steps.length, approved: [], skippedGates: [], gate: null, pause: null, stage: null });
    while (this.i < steps.length) {
      if (this.run$.signal.aborted) return;
      try {
        await this.checkpoint();
        this.step$ = new AbortController();
        const forward = () => this.step$?.abort();
        this.run$.signal.addEventListener('abort', forward, { once: true });
        this.s.patch({ stepIndex: this.i });
        const next = await this.exec(steps[this.i], this.i, this.step$.signal);
        this.run$.signal.removeEventListener('abort', forward);
        if (this.skipTo != null) {
          this.i = this.skipTo;
          this.skipTo = null;
        } else this.i = next ?? this.i + 1;
      } catch (e) {
        if (this.run$.signal.aborted) return;
        if (this.skipTo != null) {
          this.s.log_('warn', 'Stage skipped.');
          this.i = this.skipTo;
          this.skipTo = null;
          this.s.patch({ gate: null, status: 'running', pause: null });
          continue;
        }
        if (e instanceof TargetTimeout) {
          this.s.patch({ status: 'running' });
          this.pause({ kind: 'target', target: e.target, label: labelFor(steps[this.i]) });
          continue; // retried after Resume
        }
        if (e instanceof UngatedSendError) {
          this.s.patch({ status: 'error', pause: { kind: 'error', message: e.message }, gate: null });
          this.s.log_('warn', e.message);
          this.o.effects.hide();
          return;
        }
        this.s.patch({ status: 'error', pause: { kind: 'error', message: String((e as Error)?.message ?? e) } });
        this.s.log_('warn', `Something went wrong: ${(e as Error)?.message ?? e}`);
        this.o.effects.hide();
        return;
      }
    }
    await this.o.effects.settle?.(this.run$.signal);
    if (this.run$.signal.aborted) return;
    this.s.patch({ status: 'done', stepIndex: steps.length, gate: null });
    this.s.log_('done', 'Mission complete.');
    this.o.effects.hide();
  }

  /** Waits while paused. Throws Aborted on stop. */
  private async checkpoint() {
    while (this.s.status === 'paused') {
      await new Promise<void>((resolve) => this.wake.push(resolve));
      if (this.run$.signal.aborted) throw new Aborted();
    }
    if (this.run$.signal.aborted) throw new Aborted();
  }

  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    if (ms <= 0) return signal.aborted ? Promise.reject(new Aborted()) : Promise.resolve();
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(new Aborted());
      const t = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(t);
        reject(new Aborted());
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  private async target(id: string, label: string, signal: AbortSignal): Promise<TargetEntry> {
    const entry = await this.o.registry.waitFor(id, this.o.timeoutMs ?? 8000, signal);
    await this.o.effects.reveal(entry.el, signal);
    await this.checkpoint();
    // The cursor is the demo itself, so it shows and travels even when the system asks
    // for reduced motion; only the page's own decorative animation is switched off.
    const ms = this.o.effects.point(entry, label);
    await this.sleep(this.scaled(ms), signal);
    await this.checkpoint();
    // The element may have been replaced while the cursor travelled.
    return this.o.registry.get(id) ?? entry;
  }

  private async press(_entry: TargetEntry, signal: AbortSignal) {
    this.o.effects.click();
    await this.sleep(this.scaled(140), signal);
  }

  private async exec(step: Step, index: number, signal: AbortSignal): Promise<number | void> {
    const log = this.s.log_;
    switch (step.kind) {
      case 'chapter':
        // The last chapter's story finishes before the next one starts.
        await this.o.effects.settle?.(signal);
        this.s.patch({ stage: step.stage });
        this.o.effects.chapter?.(step.title);
        log('stage', step.title);
        return;
      case 'narrate':
        log('narrate', step.text);
        if (this.o.effects.say) {
          // The cursor carries on while the line is told; the next line waits for this one.
          await this.tell(step.text, signal);
          await this.sleep(this.scaled(250), signal);
        } else await this.sleep(this.scaled(this.o.effects.reducedMotion() ? 300 : 1100), signal);
        return;
      case 'wait':
        await this.sleep(this.scaled(step.ms), signal);
        return;
      case 'navigate': {
        const e = await this.target(step.target, `Open ${step.view}`, signal);
        await this.press(e, signal);
        e.handlers().click?.();
        await this.sleep(this.scaled(450), signal);
        return;
      }
      case 'ensure':
      case 'select': {
        const e = await this.target(step.target, step.kind === 'ensure' ? step.label : `Choose ${step.label}`, signal);
        await this.press(e, signal);
        const h = e.handlers();
        if (!h.select) throw new Error(`${step.target} cannot select`);
        h.select(step.value);
        if (step.kind === 'select') log('action', `Chose ${step.label}`);
        await this.sleep(this.scaled(260), signal);
        return;
      }
      case 'move':
        await this.target(step.target, '', signal);
        return;
      case 'scroll':
        await this.target(step.target, 'Look', signal);
        await this.sleep(this.scaled(400), signal);
        return;
      case 'click':
      case 'internal': {
        const e = await this.target(step.target, step.label, signal);
        await this.press(e, signal);
        const h = e.handlers();
        if (!h.click) throw new Error(`${step.target} cannot be clicked`);
        h.click();
        log('action', step.label);
        await this.sleep(this.scaled(320), signal);
        return;
      }
      case 'type': {
        const e = await this.target(step.target, `Type ${step.label}`, signal);
        const set = e.handlers().setValue;
        if (!set) throw new Error(`${step.target} cannot be typed into`);
        if (this.o.effects.reducedMotion()) set(step.text);
        else {
          set('');
          for (let k = 1; k <= step.text.length; k++) {
            await this.checkpoint();
            (this.o.registry.get(step.target)?.handlers().setValue ?? set)(step.text.slice(0, k));
            await this.sleep(this.scaled(TYPE_MIN + this.rand() * (TYPE_MAX - TYPE_MIN)), signal);
          }
        }
        log('action', `${step.label}: ${step.text}`);
        return;
      }
      case 'approve':
        return this.approve(step.request, index, signal);
      case 'send':
        this.send(step.gate, step.request);
        await this.sleep(this.scaled(700), signal);
        return;
      case 'portal':
        return this.portal(step, signal);
      case 'sailings':
        return this.sailings(step, signal);
      case 'connector':
        return step.id === 'road_checks' ? this.roadChecks(step, signal) : this.email(step, signal);
    }
  }

  /** Tell a line once the one before it has finished. Returns as soon as it starts. */
  private async tell(text: string, signal: AbortSignal) {
    const fx = this.o.effects;
    if (!fx.say) return;
    await fx.settle?.(signal);
    if (signal.aborted) throw new Aborted();
    fx.say(text);
  }

  /** `tell` without waiting for it to start (a stop simply drops it). */
  private tellSoon(text: string, signal: AbortSignal) {
    this.tell(text, signal).catch(() => {});
  }

  /** Resolve with `p`, or reject as soon as the run or step is aborted. */
  private until<V>(p: Promise<V>, signal: AbortSignal): Promise<V> {
    return new Promise<V>((resolve, reject) => {
      if (signal.aborted) return reject(new Aborted());
      const onAbort = () => reject(new Aborted());
      signal.addEventListener('abort', onAbort, { once: true });
      p.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    });
  }

  private get connectors() {
    return this.o.connectors ?? offlineConnectors;
  }

  /** Look up the carrier's sailings for the lane and point at them. Read-only: nothing is booked. */
  private async sailings(step: Extract<Step, { kind: 'sailings' }>, signal: AbortSignal) {
    this.s.setWs({ sailingsLoading: true });
    let result: SailingsResult;
    try {
      result = await this.until(
        this.connectors.sailings(step.from, step.to).catch(() => sampleSailings(step.from, step.to, Date.now(), 'Sample sailings: the schedules lookup failed')),
        signal,
      );
    } finally {
      this.s.setWs({ sailingsLoading: false });
    }
    this.s.setWs({ sailings: result });
    await this.target(T.partners.sailings, 'Sailings', signal);
    const first = result.sailings[0];
    await this.tell(
      result.source === 'live'
        ? `I asked Maersk's schedules service for this lane. ${result.sailings.length} sailing${result.sailings.length === 1 ? '' : 's'} came back${first ? `; the next is ${first.vessel}, sailing ${sailingDay(first.etd)}, about ${first.transitDays} days to discharge` : ''}.`
        : `This is where Maersk's live schedules would appear. There is no carrier key on this machine, so I am showing ${result.sailings.length} sample sailings, clearly labelled, to plan the cut-offs against.`,
      signal,
    );
    const next = first ? `; next ${first.vessel} ${first.voyage}, ETD ${sailingDay(first.etd)}, ${first.transitDays} days` : '';
    this.s.log_(
      'connector',
      result.source === 'live'
        ? `Maersk schedules: ${result.sailings.length} sailing${result.sailings.length === 1 ? '' : 's'} ${step.from} → ${step.to}${next}.`
        : `${result.note}. ${result.sailings.length} sample sailings shown, labelled as samples${next}.`,
    );
    await this.sleep(this.scaled(1600), signal);
  }

  /**
   * Once a transporter accepts: check its trucks (VAHAN, simulated) and draft the e-way
   * bill from the imported invoice. Does nothing if no transporter accepted.
   */
  private async roadChecks(step: Extract<Step, { kind: 'connector' }>, signal: AbortSignal) {
    const out = this.s.outbound.filter((o) => o.gate === step.gate && o.category === 'transporter' && (o.status === 'accepted' || o.status === 'quoted'));
    const record = out.find((o) => o.providerId === this.script.requests[step.gate]?.recipients[0]?.id) ?? out[0];
    if (!record) return;
    const licenceHeld = !!(this.approvedRequests.get(step.gate) ?? this.script.requests[step.gate])?.licenceFlag;
    const { vehicles, eway } = roadChecksFor(record, this.script.intent, this.s.ws.invoice, licenceHeld);
    await this.connectorWindow({ id: 'road_checks', requestId: record.id, licenceHeld }, signal, () => {
      const warns = vehicles.flatMap((v) => v.checks.filter((c) => c.state !== 'ok').map((c) => `${v.plate}: ${c.label} ${c.value.charAt(0).toLowerCase()}${c.value.slice(1)}`));
      this.s.log_('connector', `VAHAN check (simulated) on ${vehicles.length} of ${record.providerName}'s trucks: ${warns.length ? `${warns.length} to watch: ${warns.join('; ')}` : 'all valid'}.`);
      this.s.log_(
        'connector',
        `E-way bill: Part A drafted${this.s.ws.invoice ? ' from the Tally invoice' : ''}${eway.km ? `, ${eway.km} km, valid ${eway.validityDays} day${eway.validityDays === 1 ? '' : 's'}` : ''}. ${eway.heldReason ?? (eway.number ? `Generated ${eway.number} (simulated).` : '')}`.trim(),
      );
      const watch = vehicles.flatMap((v) => v.checks.filter((c) => c.state !== 'ok')).length;
      this.tellSoon(
        `${record.providerName} accepted, so before any truck rolls I check its vehicles against the national register, VAHAN: registration, fitness, permit, insurance and pollution certificate. ${watch ? `${watch} item${watch === 1 ? ' needs' : 's need'} watching, and I have flagged ${watch === 1 ? 'it' : 'them'}.` : 'All valid.'} Then I draft the GST e-way bill from the invoice${eway.km ? `: ${eway.km} kilometres, so it is valid for ${eway.validityDays} day${eway.validityDays === 1 ? '' : 's'}` : ''}. ${eway.heldReason ? 'Part B stays on hold until the export licence is filed.' : 'It is ready to generate.'}`,
        signal,
      );
    });
  }

  /** Read the carrier's space-hold email into booking fields: ref, vessel, cut-offs. */
  private async email(step: Extract<Step, { kind: 'connector' }>, signal: AbortSignal) {
    const record = this.s.outbound.find((o) => o.gate === step.gate && o.category === 'shipping_line' && o.status === 'quoted');
    if (!record) return;
    const request = this.approvedRequests.get(step.gate) ?? this.script.requests[step.gate] ?? null;
    const email = carrierEmailFor(record, request, this.script.intent);
    this.s.setWs({ inbox: { requestId: record.id, email, outcome: null } });
    await this.connectorWindow({ id: 'email', requestId: record.id, licenceHeld: !!request?.licenceFlag }, signal, async () => {
      const outcome = await this.until(
        this.connectors.extract(`Subject: ${email.subject}\nFrom: ${email.from}\n\n${email.body}`, record.providerName).catch(
          (): ExtractOutcome => ({ booking: extractOffline(email.body, record.providerName), source: 'offline', reason: 'The extraction failed' }),
        ),
        signal,
      );
      this.s.setWs({ inbox: { requestId: record.id, email, outcome } });
      const b = outcome.booking;
      this.s.log_(
        'connector',
        `Email from ${record.providerName} read ${outcome.source === 'claude' ? 'by Claude' : 'offline'}: ${b.bookingRef ?? 'no ref'}, ${b.vessel ?? 'vessel to be confirmed'}${b.etd ? `, ETD ${b.etd}` : ''}, ${b.cutoffs.length} cut-off${b.cutoffs.length === 1 ? '' : 's'} added to the plan.`,
      );
      this.tellSoon(
        `${record.providerName} replied by email, the way carriers usually do. ${outcome.source === 'claude' ? 'Claude read it' : 'The offline reader read it, since no Claude key is set'} and pulled out the booking reference, the vessel and ${b.cutoffs.length} cut-off${b.cutoffs.length === 1 ? '' : 's'}, which now sit on the plan. Nobody has to retype an email.`,
        signal,
      );
    });
  }

  /** Show a connector window: working while `work` runs, then the result, then close it. */
  private async connectorWindow(c: { id: 'road_checks' | 'email'; requestId: string; licenceHeld: boolean }, signal: AbortSignal, work: () => void | Promise<void>) {
    this.o.effects.hide();
    try {
      this.s.setConnector({ ...c, phase: 'working', manual: false });
      await this.sleep(this.scaled(1400), signal);
      await this.checkpoint();
      await work();
      this.s.setConnector({ ...c, phase: 'done', manual: false });
      await this.sleep(this.scaled(2800), signal);
      await this.o.effects.settle?.(signal);
    } finally {
      const now = this.s.connector;
      if (now && !now.manual && now.requestId === c.requestId) this.s.setConnector(null);
    }
  }

  /**
   * Cut to the partner's own system while the request lands there: the inbox, the
   * partner opening it, then their reply once the transport delivers it. Nothing is sent
   * here; the reply is the transport's. Does nothing if the gate was skipped.
   */
  private async portal(step: Extract<Step, { kind: 'portal' }>, signal: AbortSignal) {
    const find = () => {
      const out = this.s.outbound.filter((o) => o.gate === step.gate);
      return out.find((o) => o.providerId === step.providerId) ?? out.find((o) => portalFor(o.gate, o.category) === step.portal);
    };
    const record = find();
    if (!record) return;
    const view = (phase: PortalPhase) => this.s.setPortal({ kind: step.portal, requestId: record.id, gate: step.gate, phase, manual: false });
    const who = record.providerName;
    this.o.effects.hide();
    try {
      view('inbox');
      this.s.log_('narrate', `Over to ${who}: ${PORTAL_LINE[step.portal]}`);
      await this.tell(`Over to ${who}. This is their own system: ${PORTAL_LINE[step.portal]}`, signal);
      await this.sleep(this.scaled(1500), signal);
      await this.o.effects.settle?.(signal);
      await this.checkpoint();
      view('detail');
      await this.sleep(this.scaled(1800), signal);
      await this.checkpoint();
      // Wait for their (simulated) reply. Replies take at most 12 s at 1×, before PACE.
      for (let waited = 0; (find()?.status ?? 'sent') === 'sent' && waited < this.scaled(12_000); waited += 150) {
        await this.sleep(150, signal);
        await this.checkpoint();
      }
      view('reply');
      await this.sleep(this.scaled(2600), signal);
      await this.o.effects.settle?.(signal);
    } finally {
      const now = this.s.portal;
      if (now && !now.manual && now.requestId === record.id) this.s.setPortal(null);
    }
  }

  private async approve(scripted: GateRequest, index: number, signal: AbortSignal): Promise<number | void> {
    const request = this.o.liveRequest ? this.o.liveRequest(scripted) : scripted;
    this.o.effects.hide();
    const n = request.recipients.length;
    // Wait for the gate at once, and tell why while waiting: a click on the card must never be lost.
    this.s.patch({ status: 'awaitingApproval', gate: request });
    this.s.log_('gate', `Waiting for your approval: ${request.title}`);
    this.tellSoon(
      `Nothing leaves the platform without you. This request goes to ${n} partner${n === 1 ? '' : 's'}, and you can see exactly what each one gets, and what is held back. Approve it, edit it, or skip it.`,
      signal,
    );
    const early = this.early;
    this.early = null;
    const d =
      early ??
      (await new Promise<Decision>((resolve, reject) => {
        this.decide = resolve;
        signal.addEventListener('abort', () => reject(new Aborted()), { once: true });
      }).finally(() => (this.decide = null)));
    if (d === 'stop') {
      this.stop();
      throw new Aborted();
    }
    if (d === 'skip') {
      this.s.patch({ gate: null, status: 'running', skippedGates: [...this.s.skippedGates, scripted.gate] });
      this.s.setWs({ picks: [], reviewOpen: false });
      this.s.log_('warn', `Skipped: ${request.title}. Nothing was sent.`);
      // Jump past this gate's send.
      const steps = this.script.steps;
      let j = index + 1;
      while (j < steps.length && !(steps[j].kind === 'send' && (steps[j] as { gate: GateId }).gate === scripted.gate)) j++;
      if (this.skipTo != null) return;
      return j + 1;
    }
    if (d === 'edit') {
      this.s.patch({ gate: null, status: 'paused', pause: { kind: 'user' } });
      this.s.log_('warn', 'Paused to edit the request. Resume to review it again.');
      return index;
    }
    this.approvedRequests.set(scripted.gate, request);
    this.s.patch({ gate: null, status: 'running', approved: [...this.s.approved, scripted.gate] });
    this.s.log_('gate', `Approved: ${request.title}`);
  }

  /** The one way anything leaves the platform. Refuses unless approved in this run. */
  private send(gate: GateId, scripted: GateRequest) {
    if (!this.s.approved.includes(gate)) throw new UngatedSendError(gate);
    const request = this.approvedRequests.get(gate) ?? scripted;
    const records = this.o.transport.send(request);
    this.s.addOutbound(records);
    this.s.setWs({ picks: [] });
    this.s.log_('send', `Sent to ${records.length} partner${records.length === 1 ? '' : 's'}: ${records.map((r) => r.providerName).join(', ')}${request.licenceFlag ? ' (subject to export licence)' : ''}`);
  }
}

function labelFor(step: Step): string {
  switch (step.kind) {
    case 'navigate':
      return `the ${step.view} page`;
    case 'type':
    case 'select':
    case 'ensure':
    case 'click':
    case 'internal':
      return step.label;
    default:
      return 'target' in step ? step.target : 'the next control';
  }
}
