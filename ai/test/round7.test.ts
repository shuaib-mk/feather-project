import assert from 'node:assert/strict';
import { runLavenderAgent, sanitizeEventTitle } from '../backend/agent';
import { parseEventTime } from '../backend/eventTime';
import { buildSelectiveContext } from '../../client/src/lib/selectiveContext';
const today = '2026-11-29';
const events = [{ id: 'f', title: 'Flight', date: '2027-01-16', time: '06:00' }, { id: 'y', title: 'Yoga session', date: '2026-12-05', time: '07:00' }, { id: 'd', title: 'Dentist appointment', date: '2026-12-10', time: '15:00' }, { id: 'e', title: 'Demo exam', date: '2026-12-19' }];
const base = { today, allEvents: events, allLogs: [{ logDate: today, symptoms: ['headache', 'cramps'] }], allPeriods: [{ startDate: '2026-11-22' }, { startDate: today }] };
for (const [text, expected] of [['9 in the morning', '09:00'], ['4:30 in the afternoon', '16:30'], ['8 in the evening', '20:00'], ['10 at night', '22:00'], ['morning', null]]) assert.equal(parseEventTime(text!), expected);
for (const phrase of ['schedule a rehearsal Dec 8 at 9 in the morning', 'add a concert Dec 9 at 8 in the evening', 'book a meeting Dec 11 at 4 in the afternoon']) {
  const r = await runLavenderAgent(phrase, { currentDate: today });
  assert.ok(r.plannedEvents?.[0]?.time, JSON.stringify(r));
}
for (const phrase of ['Is swimming okay during a period?', 'May I continue running while on my period?', 'Would it be safe to exercise during my period?']) {
  const r = await runLavenderAgent(phrase, { currentDate: today });
  assert.match(r.message, /active|swimming/); assert.ok(!r.entry && !r.plannedEvents?.length);
}
const pendingQuestion = 'What time should I use for "Flight"?';
for (const phrase of ['what did I record in the past week?', 'show my entries over the previous seven days', 'list my logs for the last week']) {
  const s = buildSelectiveContext({ ...base, promptText: phrase, openQuestion: pendingQuestion });
  assert.equal(s.intent, 'history_question');
  const r = await runLavenderAgent(phrase, { ...s.context, openQuestion: pendingQuestion });
  assert.match(r.message, /Nov 22/); assert.match(r.message, /Nov 29/); assert.match(r.message, /headache/);
}
for (const phrase of ["record fatigue today and tell me what's on tomorrow", 'log cramps today and show me plans for next week', 'note a headache today and what is happening tomorrow?']) {
  const s = buildSelectiveContext({ ...base, promptText: phrase });
  assert.equal(s.intent, 'multi_intent');
  const r = await runLavenderAgent(phrase, s.context);
  assert.equal(r.entry?.date, today); assert.match(r.message, /Also:/); assert.doesNotMatch(r.message, /can't see/);
}
const history = [{ role: 'user', content: 'When is my flight?' }, { role: 'assistant', content: 'Your flight leaves January 16.' }];
const s = buildSelectiveContext({ ...base, promptText: 'shift it to the morning', conversationHistory: history, previousAssistantMessage: history[1].content });
const r = await runLavenderAgent('shift it to the morning', { ...s.context, previousAssistantMessage: history[1].content }, history as any);
assert.match(r.message, /time.*Flight/i); assert.ok(!r.plannedEvents?.length);
const dec = await runLavenderAgent('Show me everything in December', buildSelectiveContext({ ...base, promptText: 'Show me everything in December' }).context);
assert.match(dec.message, /3pm/); assert.match(dec.message, /Demo exam/);
assert.equal(sanitizeEventTitle('dentist appointment on my calendar'), 'dentist appointment');
console.log('Round 7 integrated routing regressions passed (not live-provider proof).');
