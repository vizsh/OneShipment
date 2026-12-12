import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_SEED, liveRequest } from './controller';
import { AutopilotEngine, offlineConnectors, type Connectors, type Effects } from './engine';
import { diagnose } from './advisor';
import { GOLDEN_INTENT } from './golden';
import { buildIncidentScript } from './incident';
import { applyAnswers, inferAnswers, localParse } from './localParser';
import { SCENARIOS } from './scenarios';
import { extractOffline } from './integrations/booking';
import { sampleSailings } from './integrations/sailings';
import { TargetTimeout, type Registry, type TargetEntry, type TargetHandlers } from './registry';
import { buildScript, type Script, type Step } from './script';
import { useAutopilot } from './store';
import { T } from './targets';
import { SimulatedTransport } from './transport';

const effects: Effects = { reducedMotion: () => false, point: () => 400, click: () => {}, reveal: async () => {}, hide: () => {} };

/** A registry where every id exists, except those listed as missing. Records every call. */
function fakeRegistry(missing: string[] = []) {
  const calls: { id: string; op: string; v?: string }[] = [];
  const entry = (id: string): TargetEntry => ({
    id,
    el: {} as HTMLElement,
    handlers: (): TargetHandlers => ({
      click: () => calls.push({ id, op: 'click' }),
      setValue: (v) => calls.push({ id, op: 'set', v }),
      select: (v) => calls.push({ id, op: 'select', v }),
    }),
  });
  const reg: Registry = {
    get: (id) => (missing.includes(id) ? undefined : entry(id)),
    ids: () => [],
    register: () => () => {},
    waitFor: (id, ms) => (missing.includes(id) ? new Promise((_, rej) => setTimeout(() => rej(new TargetTimeout(id)), ms)) : Promise.resolve(entry(id))),
  };
  return { reg, calls };
}

function engine(script: Script, missing: string[] = [], live = false, connectors?: Connectors, transportSeed = 42) {
  const { reg, calls } = fakeRegistry(missing);
  const transport = new SimulatedTransport(transportSeed, () => useAutopilot.getState().speed);
  const e = new AutopilotEngine(script, { registry: reg, transport, effects, timeoutMs: 1000, seed: 1, liveRequest: live ? liveRequest : undefined, connectors });
  return { e, calls, transport };
}

/** Advance time, answering each gate with `decide(gate)`, until the run settles. */
async function drive(e: AutopilotEngine, decide: (gate: string) => 'approve' | 'skip' = () => 'approve', limit = 2000) {
  for (let n = 0; n < limit; n++) {
    const s = useAutopilot.getState();
    if (s.status === 'done' || s.status === 'stopped' || s.status === 'error') return;
    if (s.status === 'awaitingApproval' && s.gate) e.decideGate(decide(s.gate.gate));
    await vi.advanceTimersByTimeAsync(250);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  useAutopilot.getState().resetRun();
  useAutopilot.getState().setSpeed(8);
});
afterEach(() => vi.useRealTimers());

describe('engine', () => {
  it('runs the golden script end to end when every gate is approved', async () => {
    const { e } = engine(buildScript(GOLDEN_INTENT));
    const run = e.start();
    await drive(e);
    await run;
    const s = useAutopilot.getState();
    expect(s.status).toBe('done');
    expect(s.approved).toEqual(['first_mile', 'export_customs', 'ocean', 'import_customs', 'on_carriage', 'warehousing']);
    expect(new Set(s.outbound.map((o) => o.gate)).size).toBe(6);
    expect(s.outbound.every((o) => o.simulated)).toBe(true);
  });

  it('holds an approval that arrives before the engine reaches the gate, and Skip stage drops it', async () => {
    const script = buildIncidentScript(diagnose(SCENARIOS[3].text)!);
    const { e } = engine(script);
    const run = e.start();
    e.decideGate('approve'); // early: no gate is open yet
    for (let n = 0; n < 400 && !useAutopilot.getState().approved.includes('first_mile'); n++) await vi.advanceTimersByTimeAsync(250);
    expect(useAutopilot.getState().approved).toContain('first_mile');
    // An early decision does not survive a skip: the next gate waits for its own.
    e.decideGate('approve');
    e.skipStage();
    for (let n = 0; n < 400 && useAutopilot.getState().status !== 'awaitingApproval' && useAutopilot.getState().status !== 'done'; n++) await vi.advanceTimersByTimeAsync(250);
    expect(useAutopilot.getState().status).toBe('awaitingApproval');
    expect(useAutopilot.getState().approved).not.toContain('ocean');
    await drive(e);
    await run;
    expect(useAutopilot.getState().status).toBe('done');
  });

  it('plays all four prepared scenarios to the end with every gate approved', async () => {
    for (const sc of SCENARIOS) {
      useAutopilot.getState().resetRun();
      const answers = { ...inferAnswers(sc.text), ...sc.answers };
      const script = sc.kind === 'incident' ? buildIncidentScript(diagnose(sc.text)!, sc.story) : buildScript(applyAnswers(localParse(sc.text), answers), answers, { story: sc.story });
      const { e } = engine(script, [], false, offlineConnectors);
      const run = e.start();
      await drive(e);
      await run;
      expect(useAutopilot.getState().status, sc.id).toBe('done');
      expect(useAutopilot.getState().outbound.every((o) => o.simulated)).toBe(true);
    }
  });

  it('opens each partner portal after its send, walks it through its phases and closes it', async () => {
    const seen: string[] = [];
    const unsub = useAutopilot.subscribe((st, prev) => {
      if (st.portal && (st.portal.phase !== prev.portal?.phase || st.portal.requestId !== prev.portal?.requestId)) seen.push(`${st.portal.kind}:${st.portal.phase}`);
    });
    const { e } = engine(buildScript(GOLDEN_INTENT));
    const run = e.start();
    await drive(e);
    await run;
    unsub();
    expect(seen).toEqual(['road:inbox', 'road:detail', 'road:reply', 'customs:inbox', 'customs:detail', 'customs:reply', 'ocean:inbox', 'ocean:detail', 'ocean:reply']);
    expect(useAutopilot.getState().portal).toBeNull();
    // The portal sends nothing: still one batch per gate.
    expect(useAutopilot.getState().outbound.filter((o) => o.gate === 'first_mile')).toHaveLength(3);
  });

  it('shows no partner portal for a gate the user skips', async () => {
    const kinds = new Set<string>();
    const unsub = useAutopilot.subscribe((st) => st.portal && kinds.add(st.portal.kind));
    const { e } = engine(buildScript(GOLDEN_INTENT));
    const run = e.start();
    await drive(e, (g) => (g === 'first_mile' ? 'skip' : 'approve'));
    await run;
    unsub();
    expect([...kinds]).toEqual(['customs', 'ocean']);
  });

  it('shows the sailings, checks the trucks and reads the carrier’s email, then closes each window', async () => {
    const seen: string[] = [];
    const unsub = useAutopilot.subscribe((st, prev) => {
      if (st.connector && (st.connector.phase !== prev.connector?.phase || st.connector.id !== prev.connector?.id)) seen.push(`${st.connector.id}:${st.connector.phase}`);
    });
    const lanes: string[] = [];
    const connectors: Connectors = {
      sailings: async (from, to) => (lanes.push(`${from}-${to}`), sampleSailings(from, to, Date.UTC(2026, 11, 12), 'Sample sailings: test')),
      extract: async (text, hint) => ({ booking: extractOffline(text, hint), source: 'offline', reason: 'test' }),
    };
    // The demo's own seed, under which the featured transporter and Orion both reply.
    const { e, calls, transport } = engine(buildScript(GOLDEN_INTENT), [], false, connectors, DEMO_SEED);
    // As the controller does: replies update the records the connectors read.
    transport.onReply((id, p) => useAutopilot.getState().updateOutbound(id, p));
    const run = e.start();
    await drive(e);
    await run;
    unsub();
    const s = useAutopilot.getState();
    expect(lanes).toEqual(['INNSA-FRLEH']);
    expect(s.ws.sailings?.source).toBe('sample');
    expect(calls.some((c) => c.id === T.compliance.tally && c.op === 'click')).toBe(true);
    expect(seen).toEqual(['road_checks:working', 'road_checks:done', 'email:working', 'email:done']);
    expect(s.connector).toBeNull();
    expect(s.ws.inbox?.outcome?.booking.cutoffs).toHaveLength(3);
    expect(s.ws.inbox?.email.body).toMatch(/simulated email from a fictional company/);
    const lines = s.log.filter((l) => l.kind === 'connector').map((l) => l.text);
    expect(lines.some((t) => /^VAHAN check \(simulated\)/.test(t))).toBe(true);
    expect(lines.some((t) => /^E-way bill: Part A drafted/.test(t) && /waits for the export licence/.test(t))).toBe(true);
    expect(lines.some((t) => /: PUC expires in 6 days/.test(t))).toBe(true);
    expect(lines.some((t) => /^Email from Orion Meridional Line read offline/.test(t))).toBe(true);
  });

  it('skips the truck checks and the email when their gates are skipped', async () => {
    const ids = new Set<string>();
    const unsub = useAutopilot.subscribe((st) => st.connector && ids.add(st.connector.id));
    const { e } = engine(buildScript(GOLDEN_INTENT));
    const run = e.start();
    await drive(e, (g) => (g === 'first_mile' || g === 'ocean' ? 'skip' : 'approve'));
    await run;
    unsub();
    expect([...ids]).toEqual([]);
    expect(useAutopilot.getState().ws.inbox).toBeNull();
  });

  it('sends nothing for a gate the user skips', async () => {
    const { e } = engine(buildScript(GOLDEN_INTENT));
    const run = e.start();
    await drive(e, (g) => (g === 'first_mile' ? 'skip' : 'approve'));
    await run;
    const s = useAutopilot.getState();
    expect(s.status).toBe('done');
    expect(s.outbound.filter((o) => o.gate === 'first_mile')).toHaveLength(0);
    expect(s.skippedGates).toContain('first_mile');
    expect(s.outbound.some((o) => o.gate === 'export_customs')).toBe(true);
  });

  it('refuses a send whose gate was not approved in this run', async () => {
    const script = buildScript(GOLDEN_INTENT);
    const steps = script.steps.filter((x) => !(x.kind === 'approve' && x.gate === 'first_mile'));
    const { e } = engine({ ...script, steps });
    const run = e.start();
    await drive(e);
    await run;
    const s = useAutopilot.getState();
    expect(s.status).toBe('error');
    expect(s.pause).toMatchObject({ kind: 'error' });
    expect(s.outbound).toHaveLength(0);
  });

  it('does not carry approvals over from an earlier run', async () => {
    useAutopilot.getState().patch({ approved: ['first_mile'] });
    const script = buildScript(GOLDEN_INTENT);
    const steps = script.steps.filter((x) => !(x.kind === 'approve' && x.gate === 'first_mile'));
    const { e } = engine({ ...script, steps });
    const run = e.start();
    await drive(e);
    await run;
    expect(useAutopilot.getState().outbound).toHaveLength(0);
  });

  it('stops mid-type and types nothing after', async () => {
    useAutopilot.getState().setSpeed(1);
    const text = 'a fairly long commodity description';
    const steps: Step[] = [{ kind: 'type', target: 'x', text, label: 'X' }];
    const { e, calls } = engine({ intent: GOLDEN_INTENT, plan: buildScript(GOLDEN_INTENT).plan, steps, requests: {} });
    const run = e.start();
    await vi.advanceTimersByTimeAsync(400 + 6 * 45);
    e.stop();
    const typed = calls.filter((c) => c.op === 'set').length;
    await vi.advanceTimersByTimeAsync(5000);
    await run;
    expect(useAutopilot.getState().status).toBe('stopped');
    expect(typed).toBeGreaterThan(0);
    expect(typed).toBeLessThan(text.length);
    expect(calls.filter((c) => c.op === 'set').length).toBe(typed);
  });

  it('pauses when a target never appears, and Skip stage moves on', async () => {
    const steps: Step[] = [
      { kind: 'chapter', stage: 'consignment', title: 'A' },
      { kind: 'click', target: 'missing.button', label: 'Missing button' },
      { kind: 'chapter', stage: 'compliance', title: 'B' },
      { kind: 'click', target: 'there', label: 'There' },
    ];
    const { e, calls } = engine({ intent: GOLDEN_INTENT, plan: buildScript(GOLDEN_INTENT).plan, steps, requests: {} }, ['missing.button']);
    const run = e.start();
    await vi.advanceTimersByTimeAsync(1500);
    const s = useAutopilot.getState();
    expect(s.status).toBe('paused');
    expect(s.pause).toEqual({ kind: 'target', target: 'missing.button', label: 'Missing button' });
    e.skipStage();
    await drive(e);
    await run;
    expect(useAutopilot.getState().status).toBe('done');
    expect(calls.some((c) => c.id === 'there' && c.op === 'click')).toBe(true);
  });

  it('holds still while paused', async () => {
    useAutopilot.getState().setSpeed(1);
    const steps: Step[] = [{ kind: 'type', target: 'x', text: 'abcdefghijklmnop', label: 'X' }];
    const { e, calls } = engine({ intent: GOLDEN_INTENT, plan: buildScript(GOLDEN_INTENT).plan, steps, requests: {} });
    const run = e.start();
    await vi.advanceTimersByTimeAsync(500);
    e.pause();
    const before = calls.length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(calls.length).toBeLessThanOrEqual(before + 1);
    e.resume();
    await drive(e);
    await run;
    expect(calls.filter((c) => c.op === 'set').at(-1)?.v).toBe('abcdefghijklmnop');
  });

  it('labels every simulated reply', async () => {
    const { e } = engine(buildScript(GOLDEN_INTENT));
    const { transport } = { transport: (e as unknown as { o: { transport: SimulatedTransport } }).o.transport };
    const replies: string[] = [];
    transport.onReply((_, p) => replies.push(p.reply?.note ?? ''));
    const run = e.start();
    await drive(e);
    await run;
    await vi.advanceTimersByTimeAsync(20000);
    expect(replies.length).toBeGreaterThan(0);
    expect(replies.every((r) => r.startsWith('Simulated partner response'))).toBe(true);
  });

  it('clears the selection when a gate is skipped, so it cannot leak into the next request', async () => {
    const { e } = engine(buildScript(GOLDEN_INTENT), [], true);
    const run = e.start();
    await drive(e, (g) => {
      if (g === 'first_mile') {
        useAutopilot.getState().setWs({ picks: ['tr-kathiawar', 'tr-girline'] });
        return 'skip';
      }
      return 'approve';
    });
    await run;
    const s = useAutopilot.getState();
    expect(s.outbound.filter((o) => o.category === 'transporter')).toHaveLength(0);
    expect(s.outbound.filter((o) => o.gate === 'export_customs').every((o) => o.category === 'customs_broker')).toBe(true);
  });

  it('a gate only ever shows providers of its own party type', () => {
    const request = buildScript(GOLDEN_INTENT).requests.export_customs!;
    useAutopilot.getState().setWs({ picks: ['tr-kathiawar', 'cb-arvind'] });
    const live = liveRequest(request);
    expect(live.recipients.map((r) => r.id)).toEqual(['cb-arvind']);
  });
});
