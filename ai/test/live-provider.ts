// Opt-in provider proof. No fake credentials and no local-parser substitution.
// PowerShell: set GROQ_API_KEY in the process environment, then npm run test:live.
import assert from 'node:assert/strict';
import { runLavenderAgent } from '../backend/agent';
const key = process.env.GROQ_API_KEY;
if (!key || key.length < 30) {
  console.log('LIVE PROBE COULD NOT RUN: GROQ_API_KEY is not set in the process environment. No live score is available.');
  process.exit(0);
}
const original = globalThis.fetch;
let calls = 0;
globalThis.fetch = async (input, init) => {
  calls++;
  return original(input, init);
};
try {
  const ai = { customApiKey: key, customBaseUrl: 'https://api.groq.com/openai/v1', customModel: 'openai/gpt-oss-20b', customProvider: 'groq' };
  const today = '2026-11-29';
  const eventTests = [
    ['rowing drills for Dec 12 at 6pm, put it on my calendar', 'rowing drills', '18:00'],
    ['pottery practice Dec 13 at 8 in the morning, add it to my calendar', 'pottery practice', '08:00'],
    ['dentist appointment on Dec 15 at 3 in the afternoon, schedule it', 'dentist appointment', '15:00'],
  ] as const;
  for (const [text, title, time] of eventTests) {
    const r = await runLavenderAgent(text, { ...ai, currentDate: today, pendingEntry: { date: '2026-10-30', flow: 'medium', symptoms: ['fatigue'] } as any });
    assert.equal(r.plannedEvents?.[0]?.title, title, JSON.stringify(r));
    assert.equal(r.plannedEvents?.[0]?.time, time, JSON.stringify(r));
    assert.equal(r.entry, null, JSON.stringify(r));
    assert.equal(r.entries?.length || 0, 0, JSON.stringify(r));
  }
  const events = [{ id: 'f', title: 'Flight', date: '2027-01-15', time: '06:00' }];
  const move = await runLavenderAgent('shift it into the morning', { ...ai, currentDate: today, events, previousAssistantMessage: 'Your flight leaves Jan 15 at 6am.' }, [{ role: 'user', content: 'When do I fly?' }, { role: 'assistant', content: 'Your flight leaves Jan 15 at 6am.' }]);
  assert.match(move.message, /flight/i);
  assert.doesNotMatch(move.message, /which event/i);
  assert.ok(!move.entry && !move.plannedEvents?.length);
  const health = await runLavenderAgent('Would a gentle swim be okay while bleeding?', { ...ai, currentDate: today });
  assert.ok(!health.entry && !health.plannedEvents?.length);
  assert.match(health.message, /swim|active|comfortable/i);
  const calendar = await runLavenderAgent('Could you list what is on my schedule next week?', { ...ai, currentDate: today, events });
  assert.match(calendar.message, /flight/i);
  const month = await runLavenderAgent('List the appointments I have in December.', { ...ai, currentDate: today, events: [{ id: 'd', title: 'dentist appointment', date: '2026-12-15', time: '15:00' }] });
  assert.match(month.message, /dentist appointment/i);
  const chat = await runLavenderAgent('In one sentence, what kinds of things can you help me track?', { ...ai, currentDate: today });
  assert.ok(chat.message.trim());
  assert.ok(!chat.entry && !chat.plannedEvents?.length, 'Conversation created an unsolicited record');
  assert.ok(calls > 0, 'No provider request occurred; live path was not exercised');
  console.log(`LIVE probe PASS: ${eventTests.length + 4} fresh intents; provider requests=${calls}.`);
} finally { globalThis.fetch = original; }
