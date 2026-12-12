import { describe, expect, it } from 'vitest';
import { advise, classifyProblem, diagnose, oceanDays, roadDistance } from './advisor';
import { buildIncidentScript } from './incident';
import { applyAnswers, inferAnswers, localParse } from './localParser';
import { forSpeech } from './narrator';
import { SCENARIOS } from './scenarios';
import { buildScript, firstUngatedSend, type Script } from './script';
import { ShipmentIntentSchema } from './types';

const shipment = (text: string, extra = {}) => {
  const answers = { ...inferAnswers(text), ...extra };
  return { intent: applyAnswers(localParse(text), answers), answers };
};

const connectorsOf = (s: Script) => s.steps.flatMap((st) => (st.kind === 'connector' ? [st.id] : st.kind === 'sailings' ? ['sailings'] : st.kind === 'portal' ? [`portal:${st.portal}`] : []));

describe('narration text', () => {
  it('speaks written forms as words', () => {
    expect(forSpeech('2 × 20ft from Pune → Hamburg')).toContain('2 twenty-foot containers');
    expect(forSpeech('Pune → Hamburg')).toContain(' to ');
    expect(forSpeech('Kathiawar Haul Co.. This is their own system')).toBe('Kathiawar Haul Co. This is their own system');
    expect(forSpeech('Wait…')).toBe('Wait…');
  });
});

describe('reading a plain-English brief', () => {
  it('answers its own follow-ups when the brief already says so', () => {
    const a = inferAnswers('Ship 18 tonnes of forged crankshafts from Pune to Hamburg by sea in a container, CIF, ready by 20 Jan.');
    expect(a.incoterm).toBe('CIF');
    expect(a.cargoForm).toBe('container');
  });
  it('picks the usual export port for an inland origin, and the right stages for the Incoterm', () => {
    const cif = shipment('Ship 18 tonnes of forged crankshafts from our Pune factory to Hamburg by sea, CIF.').intent;
    expect(cif.exportPort?.locode).toBe('INNSA');
    expect(cif.services).toContain('ocean_freight');
    expect(cif.services).not.toContain('import_customs'); // on CIF the buyer clears import
    const fob = shipment('Send 6 containers of cotton yarn from Tiruppur to Felixstowe, FOB.').intent;
    expect(fob.exportPort?.locode).toBe('INMAA');
    expect(fob.services).not.toContain('ocean_freight'); // on FOB the buyer books the ship
    const ddp = shipment('Export 40 t of pharma APIs from Ahmedabad to Rotterdam by sea, DDP.').intent;
    expect(ddp.exportPort?.locode).toBe('INMUN');
    expect(ddp.services).toContain('import_customs');
  });
});

describe('expert read', () => {
  it('estimates distances and sea transit in plausible ranges', () => {
    const km = roadDistance({ name: 'Rajkot', locode: 'INRAJ' }, { name: 'Nhava Sheva (JNPT)', locode: 'INNSA' });
    expect(roadDistance({ name: 'Lonavala' }, { name: 'Nhava Sheva (JNPT)' })).toBeLessThan(120);
    expect(km).toBeGreaterThan(650);
    expect(km).toBeLessThan(1000);
    expect(oceanDays('INNSA', 'DEHAM')).toEqual([22, 30]);
    expect(oceanDays('INMAA', 'NLRTM')[0]).toBeGreaterThan(oceanDays('INNSA', 'NLRTM')[0]);
  });
  it('gives route, cost, paperwork and risks for every prepared shipment', () => {
    for (const sc of SCENARIOS.filter((s) => s.kind === 'shipment')) {
      const { intent, answers } = shipment(sc.text, sc.answers);
      const read = advise(intent, answers);
      expect(read.legs.length).toBeGreaterThan(1);
      expect(read.days[1]).toBeGreaterThanOrEqual(read.days[0]);
      expect(read.cost && read.cost.high >= read.cost.low && read.cost.low > 0).toBe(true);
      expect(read.checks.length).toBeGreaterThan(5);
    }
  });
  it('flags what matters for the cargo', () => {
    const defence = SCENARIOS[0];
    const d = advise(applyAnswers(localParse(defence.text), defence.answers), defence.answers);
    expect(d.risks[0].title).toMatch(/licence/i);
    expect(d.checks.some((c) => c.state === 'block')).toBe(true);
    const pharma = shipment(SCENARIOS[2].text, SCENARIOS[2].answers);
    const p = advise(pharma.intent, pharma.answers);
    expect(p.risks.map((r) => r.title).join(' ')).toMatch(/warm|EU release/i);
    expect(p.checks.some((c) => /written confirmation/i.test(c.label))).toBe(true);
    const auto = shipment(SCENARIOS[1].text, SCENARIOS[1].answers);
    expect(advise(auto.intent, auto.answers).checks.some((c) => c.state === 'block')).toBe(false);
  });
});

describe('diagnosing a problem', () => {
  it('recognises the common export problems in plain words', () => {
    expect(classifyProblem('our truck broke down near Panvel')).toBe('truck_cutoff');
    expect(classifyProblem('the line rolled our container to next week')).toBe('missed_sailing');
    expect(classifyProblem('Customs raised a query on our shipping bill')).toBe('customs_hold');
    expect(classifyProblem('the e-way bill expired on the highway')).toBe('eway_expired');
    expect(classifyProblem('demurrage is piling up at Mundra')).toBe('demurrage');
    expect(classifyProblem('the weight on the invoice does not match the packing list')).toBe('doc_mismatch');
    expect(classifyProblem('the bank rejected the documents under our letter of credit')).toBe('lc_discrepancy');
    expect(classifyProblem('the buyer has not paid for 60 days')).toBe('payment_delay');
    expect(classifyProblem('Export 20 t of valves from Pune to Hamburg by sea')).toBeNull();
  });
  it('pulls the facts out of the sentence', () => {
    const dx = diagnose(SCENARIOS[3].text)!;
    expect(dx.kind).toBe('truck_cutoff');
    expect(dx.facts.place?.name).toBe('Lonavala');
    expect(dx.facts.port.locode).toBe('INNSA');
    expect(dx.facts.containers).toBe(2);
    expect(dx.facts.deadline).toBe('today at 6 pm');
    expect(dx.options.filter((o) => o.recommended)).toHaveLength(1);
    expect(dx.runnable).toBe(true);
    expect(ShipmentIntentSchema.safeParse(dx.intent).success).toBe(true);
  });
  it('sends problems it cannot run to the right page', () => {
    expect(diagnose('Customs raised a query on our shipping bill at Nhava Sheva')?.openView?.view).toBe('documents');
    expect(diagnose('the buyer has not paid')?.openView?.view).toBe('financials');
  });
});

describe('prepared scenarios', () => {
  it('are four, with stories, and every send waits for an approval', () => {
    expect(SCENARIOS).toHaveLength(4);
    for (const sc of SCENARIOS) {
      const script =
        sc.kind === 'incident' ? buildIncidentScript(diagnose(sc.text)!, sc.story) : buildScript(...(Object.values(shipment(sc.text, sc.answers)) as [never, never]), { story: sc.story });
      expect(firstUngatedSend(script.steps)).toBe(-1);
      expect(script.steps.filter((s) => s.kind === 'narrate').length).toBeGreaterThan(4);
      expect(script.steps.some((s) => s.kind === 'narrate' && s.text === sc.story.understand)).toBe(true);
    }
  });
  it('each put the third-party connectors to work', () => {
    for (const sc of SCENARIOS) {
      const script = sc.kind === 'incident' ? buildIncidentScript(diagnose(sc.text)!, sc.story) : buildScript(shipment(sc.text, sc.answers).intent, shipment(sc.text, sc.answers).answers, { story: sc.story });
      const used = connectorsOf(script);
      expect(used).toContain('road_checks');
      expect(used).toContain('sailings');
      expect(used).toContain('email');
    }
  });
  it('the breakdown plan books a recovery truck, then protects the sailing', () => {
    const s = buildIncidentScript(diagnose(SCENARIOS[3].text)!);
    expect(s.plan.stages.map((x) => x.id)).toEqual(['understand', 'first_mile', 'ocean', 'wrap_up']);
    expect(s.requests.first_mile?.shared.some((f) => /Lonavala/.test(f.value))).toBe(true);
    expect(s.requests.first_mile?.withheld).toContain('Invoice value');
    expect(s.requests.ocean?.title).toMatch(/late gate-in/i);
  });
});
