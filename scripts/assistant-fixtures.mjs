#!/usr/bin/env node
/** Writes ollama/fixtures/<seat>.txt: each seat's facts as the app would send them to the model. */
import { execSync } from 'node:child_process';

execSync('npx vitest run src/assistant/fixtures.test.ts', { stdio: 'inherit', env: { ...process.env, ASSISTANT_FIXTURES: '1' } });
