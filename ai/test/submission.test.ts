import assert from 'node:assert/strict';
import { parseLocally, runLavenderAgent } from '../backend/agent';
import { buildOwnEventsAnswer } from '../backend/eventAnswers';
import { buildOwnDataAnswer } from '../backend/ownDataAnswer';
import { parseEventTime } from '../backend/eventTime';
const today = '2026-11-29';
const events = [
  { id: 'd', title: 'dentist appointment', date: '2026-12-10', time: '15:00' },
  { id: 'y', title: 'yoga class', date: '2026-12-05', time: '07:00' },
  { id: 'f', title: 'flight', date: '2027-01-15', time: '06:00' },
];
for (const [text, date, time] of [
  ['Schedule a violin class for February 17 at 4:30pm', '2027-02-17', '16:30'],
  ['Log a flight for Jan 15 at 6am', '2027-01-15', '06:00'],
  ['Add a dinner on December 21 at 20:45', '2026-12-21', '20:45'],
]) {
  const r = parseLocally(text, today, { currentDate: today });
  assert.equal(r.plannedEvents?.[0]?.date, date, JSON.stringify(r));
  assert.equal(r.plannedEvents?.[0]?.time, time, JSON.stringify(r));
  console.log('PASS event:', text, r.message);
}
for (const [text, id, date, time] of [
  ['Actually move the dentist to Dec 12', 'd', '2026-12-12', '15:00'],
  ['Move my Jan 15 flight to Jan 16', 'f', '2027-01-16', '06:00'],
  ['Change yoga to 8am', 'y', '2026-12-05', '08:00'],
]) {
  const r = await runLavenderAgent(text, { currentDate: today, events });
  assert.equal(r.plannedEvents?.length, 1, JSON.stringify(r));
  assert.equal(r.plannedEvents[0].id, id);
  assert.equal(r.plannedEvents[0].date, date);
  assert.equal(r.plannedEvents[0].time, time);
  assert.ok(!r.entry);
  console.log('PASS correction:', text, r.message);
}
for (const text of ['When is my yoga class?', 'When is my dentist appointment?', 'What do I have in December?', 'What do I have next week?']) {
  const r = buildOwnEventsAnswer(text, { events, today });
  assert.ok(r && /(?:7am|3pm)/.test(r.message), JSON.stringify(r));
  console.log('PASS calendar:', text, r.message);
}
for (const text of ['Can I go swimming while on my period?', 'My cramps are really bad today, what should I do?', 'How can I cope with period pain?']) {
  const r = parseLocally(text, today, {});
  assert.ok(!r.entry && !r.plannedEvents?.length);
  assert.match(r.message, /(?:comfortable|warm|active)/i);
  console.log('PASS wellbeing:', text, r.message);
}
for (const text of ['How was I feeling yesterday?', 'What did I log last week?']) {
  const r = buildOwnDataAnswer(text, { currentDate: today, logs: [{ logDate: '2026-11-28', symptoms: ['cramps', 'headache'] }] });
  assert.match(r?.message || '', /cramps/i);
  assert.match(r?.message || '', /headache/i);
  console.log('PASS history:', text, r?.message);
}
for (const text of ['heyyy', 'heyyy', 'heyyy', 'hmm']) {
  const r = await runLavenderAgent(text, { currentDate: today, events, previousAssistantMessage: 'Your flight is on Jan 16.' });
  assert.ok(r.message && !r.entry && !r.plannedEvents?.length);
  console.log('PASS chat:', text, r.message);
}
const vague = parseLocally('Move that one to the morning', today, { currentDate: today, events, previousAssistantMessage: 'Your flight is on Jan 16.' });
assert.match(vague.message, /flight/i);
assert.ok(vague.needsClarification && !vague.entry);
assert.equal(parseEventTime('at 12am'), '00:00');
assert.equal(parseEventTime('at 12pm'), '12:00');
console.log('Submission regression checks passed. These are automated, not microphone or browser tests.');
