import { startRun } from '@/autopilot/controller';
import { GOLDEN_TEXT } from '@/autopilot/golden';
import { diagnose } from '@/autopilot/advisor';
import { applyAnswers, inferAnswers, localParse } from '@/autopilot/localParser';
import { unlock, useNarration } from '@/autopilot/narrator';
import { SCENARIO_BY_ID } from '@/autopilot/scenarios';
import { useAutopilot, type Speed } from '@/autopilot/store';
import type { Answers } from '@/autopilot/types';
import { useAssistant } from '@/assistant/store';

export const PANEL_W = 380;

/** What the demo answers to the follow-up questions. Fixed, so the demo always replays the same way. */
export const DEMO_ANSWERS: Answers = { cargoForm: 'container', containsExplosives: false, incoterm: 'CIF' };

const SPEEDS: Speed[] = [0.5, 1, 2, 4, 8];

/** `?autopilot=demo`: the golden sentence, parsed offline, played with a fixed seed. */
export function bootDemo(speed?: number) {
  const s = useAutopilot.getState();
  const answers = DEMO_ANSWERS;
  const base = localParse(GOLDEN_TEXT);
  s.setBrief({ text: GOLDEN_TEXT, base, intent: applyAnswers(base, answers), answers, source: 'offline', reason: 'Demo mode uses the offline parser, so it always replays the same way', parsing: false, error: null, scenario: null, diagnosis: null, status: false });
  s.patch({ demo: true, chatOpen: true });
  useAssistant.getState().setTab('plan');
  if (speed && SPEEDS.includes(speed as Speed)) s.setSpeed(speed as Speed);
  // Let the first frame paint before the cursor starts moving.
  setTimeout(() => startRun(), 600);
}

/**
 * Play a prepared scenario: its brief parsed offline (so it replays the same way), its
 * answers, its story. `voice` turns the narrator's voice on; call it from a click so the
 * browser lets the speech start.
 */
export function bootScenario(id: string, opts: { voice?: boolean; speed?: number } = {}) {
  const sc = SCENARIO_BY_ID[id];
  if (!sc) return false;
  const s = useAutopilot.getState();
  const reason = 'Prepared scenario: parsed offline so it always replays the same way';
  if (opts.voice) {
    unlock();
    useNarration.getState().set({ voiceOn: true, captionsOn: true });
  }
  if (sc.kind === 'incident') {
    const dx = diagnose(sc.text);
    if (!dx) return false;
    s.setBrief({ text: sc.text, base: dx.intent, intent: dx.intent, answers: {}, source: 'offline', reason, parsing: false, error: null, scenario: id, diagnosis: dx, status: false });
  } else {
    const answers = { ...inferAnswers(sc.text), ...sc.answers };
    const base = localParse(sc.text);
    s.setBrief({ text: sc.text, base, intent: applyAnswers(base, answers), answers, source: 'offline', reason, parsing: false, error: null, scenario: id, diagnosis: null, status: false });
  }
  s.patch({ demo: true, chatOpen: true });
  useAssistant.getState().setTab('plan');
  if (opts.speed && SPEEDS.includes(opts.speed as Speed)) s.setSpeed(opts.speed as Speed);
  setTimeout(() => startRun(), 600);
  return true;
}
