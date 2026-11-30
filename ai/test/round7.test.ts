import assert from 'node:assert/strict';
import { runLavenderAgent, sanitizeEventTitle } from '../backend/agent';
import { parseEventTime } from '../backend/eventTime';
import { buildSelectiveContext } from '../../client/src/lib/selectiveContext';
const today = '2026-11-29';
const events = [{ id: 'f', title: 'Flight', date: '2027-01-16', time: '06:00' }, { id: 'y', title: 'Yoga session', date: '2026-12-05', time: '07:00' }, { id: 'd', title: 'Dentist appointment', date: '2026-12-10', time: '15:00' }, { id: 'e', title: 'Demo exam', date: '2026-12-19' }];
const base = { today, allEvents: events, allLogs: [{ logDate: today, symptoms: ['headache', 'cramps'] }], allPeriods: [{ startDate: '2026-11-22' }, { startDate: today }] };
// The real composer supplies recent saved health entries even without a pending slip.
const recent: any = { date: today, kind: 'daily_log', flow: null, symptoms: ['headache'], mood: null, energy: null, sleep: null, notes: null, isApproximate: false, landmarkName: null };
for (const phrase of ['add a yoga session Dec 5 at 7 in the morning', 'add a dance class Dec 6 at 6 in the evening', 'record a lecture Dec 7 at 8 at night']) {
  const selected = buildSelectiveContext({ ...base, promptText: phrase, recentEntries: [recent] });
  assert.equal(selected.intent, 'logging');
  const created = await runLavenderAgent(phrase, { ...selected.context, recentEntry: recent });
  assert.ok(created.plannedEvents?.[0]?.time, JSON.stringify(created));
  assert.ok(!created.entry);
}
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
for (const phrase of ['make yoga 8am instead', 'actually yoga at 9am', 'yoga at 10am instead']) {
  const selected = buildSelectiveContext({ ...base, promptText: phrase, recentEntries: [recent], previousAssistantMessage: 'Logged in the previous week: headache.' });
  assert.equal(selected.intent, 'correction');
  const result = await runLavenderAgent(phrase, { ...selected.context, recentEntry: recent });
  assert.equal(result.plannedEvents?.[0]?.id, 'y');
  assert.ok(result.replacesExisting && !result.entry, JSON.stringify(result));
}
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
assert.match(r.message, /Flight.*9am/i); assert.equal(r.plannedEvents?.[0]?.time, '09:00');
const dec = await runLavenderAgent('Show me everything in December', buildSelectiveContext({ ...base, promptText: 'Show me everything in December' }).context);
assert.match(dec.message, /3pm/); assert.match(dec.message, /Demo exam/);
assert.equal(sanitizeEventTitle('dentist appointment on my calendar'), 'dentist appointment');
assert.equal(sanitizeEventTitle('book a dinner'), 'dinner');
for (const question of ['show my plans for April', 'list everything in May', 'show the calendar for June']) {
  const ctx = buildSelectiveContext({ ...base, promptText: question });
  assert.equal(ctx.intent, 'date_question');
  const answer = await runLavenderAgent(question, ctx.context);
  assert.match(answer.message, /Nothing/);
}
for (const title of ['rehearsal', 'pottery workshop', 'volunteer shift']) {
  const question = `what time is my ${title}?`;
  const ctx = buildSelectiveContext({ ...base, allEvents: [{ title, date: '2026-12-08', time: '09:00' }], promptText: question });
  assert.equal(ctx.intent, 'date_question');
  const answer = await runLavenderAgent(question, ctx.context);
  assert.match(answer.message, /9am/); assert.ok(!answer.plannedEvents?.length);
}
console.log('Round 7 integrated routing regressions passed (not live-provider proof).');
