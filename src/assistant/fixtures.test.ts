/**
 * Each seat's scoped facts, as the local model receives them. Checked here for leaks on
 * every run; written to ollama/fixtures/ for the training and evaluation scripts when
 * ASSISTANT_FIXTURES=1 (npm run assistant:fixtures).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import type { SeatId } from '@/lib/routes';
import { factsText, buildKnowledge, withheldText } from './knowledge';
import { scopeFor } from './scope';
import { takeSnapshot } from './snapshot';

const SEATS: SeatId[] = ['exporter', 'forwarder', 'broker', 'transporter', 'driver'];

describe('scoped facts for the local model', () => {
  const snap = takeSnapshot();
  for (const seat of SEATS) {
    it(`${seat}: holds nothing the seat may not see`, () => {
      const k = buildKnowledge(scopeFor(seat), snap);
      const text = factsText(k);
      for (const s of k.secrets) expect(text, `${seat} facts leak ${s}`).not.toContain(s);
      if (seat !== 'exporter' && seat !== 'broker') expect(text).not.toMatch(/186[,.]?420/);
      if (seat === 'transporter' || seat === 'driver') expect(text).not.toMatch(/e-Bill of Lading \|/);
      if (seat === 'driver') {
        expect(text).not.toMatch(/PAYOUTS|SERVICE REQUESTS/);
        expect(text).not.toContain('₹');
      }
      if (process.env.ASSISTANT_FIXTURES === '1') {
        mkdirSync('ollama/fixtures', { recursive: true });
        writeFileSync(`ollama/fixtures/${seat}.txt`, `${text}\n\nWITHHELD:\n${withheldText(k) || '- nothing'}\n`);
      }
    });
  }
});
