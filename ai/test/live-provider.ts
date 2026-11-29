// Opt-in provider proof. No fake credentials and no local-parser substitution.
// PowerShell: set GROQ_API_KEY in the process environment, then npm run test:live.
import assert from 'node:assert/strict';
import { runLavenderAgent } from '../backend/agent';
const key = process.env.GROQ_API_KEY;
if (!key || key.length < 30) throw new Error('GROQ_API_KEY is required. Live provider behavior was NOT tested.');
const original = globalThis.fetch;
let calls = 0;
globalThis.fetch = async (input, init) => {
  calls++;
  return original(input, init);
};
try {
  const r = await runLavenderAgent('Explain briefly what makes a useful personal journal.', {
    customApiKey: key,
    customBaseUrl: 'https://api.groq.com/openai/v1',
    customModel: 'openai/gpt-oss-20b',
    customProvider: 'groq',
  });
  assert.ok(calls > 0, 'No provider request occurred');
  assert.equal(r.mode, 'live', 'Provider failed or a parser substitute was returned');
  assert.ok(r.message.trim());
  assert.ok(!r.entry && !r.plannedEvents?.length, 'Conversation created an unsolicited record');
  console.log('LIVE provider PASS:', r.message);
} finally { globalThis.fetch = original; }
