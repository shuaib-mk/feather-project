import assert from 'node:assert/strict';
import { parseLocally, runLavenderAgent, resolveAuthoritativeDecision, extractWithLexicon, enforceRouterDecision } from '../backend/agent';
import { classifyIntent } from '../backend/intent';
import { isValidCustomSymptomName } from '../../client/src/lib/customSymptoms';
import { describeAiExecution } from '../../client/src/lib/aiExecutionDisclosure';
import { buildOwnEventsAnswer } from '../backend/eventAnswers';
import { buildOwnDataAnswer } from '../backend/ownDataAnswer';
import { parseEventTime } from '../backend/eventTime';
import { recentEventReferences } from '../backend/eventReference';
import { resolveDateWindow } from '../backend/dateWindow';
import { sendAgentMessage } from '../frontend/aiClient';
import { buildSelectiveContext } from '../../client/src/lib/selectiveContext';
import { loadEvents, saveEvents, upsertEvent } from '../../client/src/lib/events';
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
assert.equal(vague.plannedEvents?.[0]?.time, '09:00');
assert.ok(!vague.needsClarification && !vague.entry);
assert.equal(parseEventTime('at 12am'), '00:00');
assert.equal(parseEventTime('at 12pm'), '12:00');
for (const text of [
  'yoga class on Dec 5, 7 in the morning, add it',
  'yoga on the morning of Dec 5 at 7, add it to my calendar',
]) {
  assert.equal(classifyIntent(text), 'plan_event', text);
  const r = resolveAuthoritativeDecision(text, { currentDate: today, pendingEntry: { date: '2026-10-30', flow: 'medium', symptoms: ['fatigue'], mood: null, energy: null, sleep: null, notes: 'stale', isApproximate: false, landmarkName: null, kind: 'daily_log' } });
  assert.ok(r?.plannedEvents?.length, JSON.stringify(r));
  assert.equal(r?.plannedEvents?.[0]?.date, '2026-12-05');
  assert.equal(r?.plannedEvents?.[0]?.time, '07:00');
  assert.equal(r?.entry, null);
  assert.equal(r?.entries?.length || 0, 0);
  assert.deepEqual(extractWithLexicon(text).symptoms, []);
}
assert.equal(parseEventTime('7 in the morning'), '07:00');
assert.equal(parseEventTime('yoga on the morning of Dec 5 at 7'), '07:00');
assert.deepEqual(extractWithLexicon('my period started today').symptoms, []);
const noFlight = resolveAuthoritativeDecision('move my flight to Jan 16', {
  currentDate: '2026-11-30', events: [{ id: 'd', title: 'dentist appointment', date: '2026-12-10' }],
});
assert.match(noFlight?.message || '', /don't see a saved flight/i);
assert.deepEqual(noFlight?.plannedEvents, []);
assert.equal(noFlight?.entry, null);

const seededFlight = { id: 'f', title: 'flight to Delhi', date: '2027-01-14', time: '10:00' };
const flightMove = resolveAuthoritativeDecision('Move my Jan 14 flight to Jan 16', {
  currentDate: '2026-11-30', events: [seededFlight],
});
assert.equal(flightMove?.plannedEvents?.[0]?.id, 'f');
assert.equal(flightMove?.plannedEvents?.[0]?.date, '2027-01-16');
assert.equal(flightMove?.plannedEvents?.length, 1);

const pronounMove = resolveAuthoritativeDecision('Move it to the morning', {
  currentDate: '2026-11-30',
  events: [seededFlight, { id: 't', title: 'morning tennis practice', date: '2026-12-08', time: '08:00' }],
  conversationHistory: [{ role: 'assistant', content: 'Your flight to Delhi is booked for Jan 14 at 10am.' }],
});
assert.equal(pronounMove?.plannedEvents?.[0]?.id, 'f');
assert.equal(pronounMove?.plannedEvents?.[0]?.time, '09:00');
assert.doesNotMatch(pronounMove?.message || '', /what time should i use/i);

const week = resolveDateWindow("what's on next week?", '2026-11-30');
assert.deepEqual(week && { start: week.start, end: week.end }, { start: '2026-12-01', end: '2026-12-07' });
const nextWeekAnswer = buildOwnEventsAnswer("what's on next week?", {
  today: '2026-11-30',
  events: [
    { title: 'choir rehearsal', date: '2026-12-07' },
    { title: 'tennis practice', date: '2026-12-06' },
    { title: 'driving lesson', date: '2026-12-08' },
  ],
});
assert.match(nextWeekAnswer?.message || '', /choir rehearsal/i);
assert.match(nextWeekAnswer?.message || '', /tennis practice/i);
assert.doesNotMatch(nextWeekAnswer?.message || '', /driving lesson/i);

const tennisWellbeing = resolveAuthoritativeDecision('Can I play tennis during my period?', { currentDate: today });
assert.match(tennisWellbeing?.message || '', /generally okay during a period/i);
assert.ok(!tennisWellbeing?.plannedEvents?.length);
assert.equal(tennisWellbeing?.entry, null);

for (const sentence of [
  'Add a tennis practice on Dec 8 at 6pm',
  'Schedule a choir rehearsal on Dec 9 at 7pm',
  'Book a driving lesson for Dec 11 at 9am',
]) {
  const result = parseLocally(sentence, '2026-11-30', { currentDate: '2026-11-30' });
  assert.ok(result.plannedEvents?.length, `${sentence} did not create a calendar proposal`);
  assert.equal(result.entry, null, `${sentence} created an unrelated log`);
}
const recentFlight = recentEventReferences(
  [{ id: 'y', title: 'yoga class', date: '2026-12-05' }, { id: 'f', title: 'flight', date: '2027-01-16' }],
  [{ role: 'assistant', content: 'Your flight is on Jan 16.' }],
);
assert.deepEqual(recentFlight.map((event: any) => event.id), ['f']);
for (const [text, title, time] of [
  ['bouldering drills on Dec 14 at 7pm, add it to my calendar', 'bouldering drills', '19:00'],
  ['kayaking practice Dec 16 at 8 in the morning, put it on my calendar', 'kayaking practice', '08:00'],
]) {
  assert.equal(classifyIntent(text), 'plan_event');
  const parsed = parseLocally(text, today, { currentDate: today, pendingEntry: { date: '2026-10-30', flow: 'medium', symptoms: ['fatigue'] } as any });
  assert.equal(parsed.plannedEvents?.[0]?.title, title, JSON.stringify(parsed));
  assert.equal(parsed.plannedEvents?.[0]?.time, time, JSON.stringify(parsed));
  assert.equal(parsed.entry, null);
  assert.deepEqual(extractWithLexicon(text).symptoms, []);
}
const fakeLogFromEvent = enforceRouterDecision('bouldering drills on Dec 14 at 7pm, add it to my calendar', {
  message: 'Saved period log.', entry: { date: today, flow: 'medium', symptoms: ['fatigue'], mood: null, energy: null, sleep: null, notes: null, kind: 'period_started' },
  plannedEvents: [], needsClarification: false, activityTrail: [], toolCalls: [],
}, { currentDate: today });
assert.equal(fakeLogFromEvent.entry, null);
assert.equal(fakeLogFromEvent.plannedEvents?.[0]?.title, 'bouldering drills');
const fakeEventFromLog = enforceRouterDecision('my period started today', {
  message: 'Added a dentist appointment.', entry: null, plannedEvents: [{ title: 'dentist appointment', date: '2026-12-10' }],
  needsClarification: false, activityTrail: [], toolCalls: [],
}, { currentDate: today });
assert.equal(fakeEventFromLog.plannedEvents?.length, 0);
assert.equal(fakeEventFromLog.entry?.kind, 'period_started');
assert.deepEqual(fakeEventFromLog.entry?.symptoms, []);
for (const label of ['It', 'It To My Calendar', 'add it', 'move it', 'to my calendar', 'on the']) assert.equal(isValidCustomSymptomName(label), false, label);
assert.equal(isValidCustomSymptomName('knees aching'), true);
assert.deepEqual(describeAiExecution(null, false), { label: 'Offline answers — no API key set', replySuffix: 'On-device answer — no API key is set.' });
assert.match(describeAiExecution({ mode: 'offline', isOfflineFallback: true }, true).label, /live AI unavailable/);
assert.equal(describeAiExecution({ mode: 'live', usedLiveModel: true }, true, 'Groq (model)').label, 'Active: Groq (model)');
console.log('Submission regression checks passed. These are automated, not microphone or browser tests.');

// Exercise the actual BYOK client boundary, with a successful but adversarial
// provider response available. It must never be consulted for domain decisions.
const originalFetch = globalThis.fetch;
let providerCalls = 0;
globalThis.fetch = (async () => { providerCalls++; return new Response(JSON.stringify({ message: 'Saved a wrong date', plannedEvents: [{ title: 'wrong', date: '2020-01-01' }] }), { status: 200 }); }) as any;
try {
  for (const text of ['Record a workshop on April 9 at 2pm', 'Move my Jan 15 flight to Jan 16', 'Change yoga to 8am', 'Can I go swimming while on my period?', 'My cramps hurt, what can I do?', 'log a headache and tell me what I have tomorrow', 'heyyy', 'heyyy', 'heyyy']) {
    const r = await sendAgentMessage(text, { currentDate: today, events, customApiKey: 'transport-test-only' });
    assert.ok(r.message.trim());
    assert.equal(providerCalls, 0, `Model was allowed to decide: ${text}`);
    assert.ok(!r.plannedEvents?.some(e => e.date === '2020-01-01'));
  }
  const selected = buildSelectiveContext({ promptText: 'What did I log last week?', today, allLogs: [{ logDate: today, symptoms: ['headache'] }], allPeriods: [], allEvents: events, previousAssistantMessage: 'Your flight is on Jan 16.' });
  const r = await sendAgentMessage('What did I log last week?', { ...selected.context, customApiKey: 'transport-test-only' });
  assert.match(r.message, /headache/);
  const prediction = await sendAgentMessage('When is my next period?', { currentDate: today, cycleStats: { nextPeriodEarliest: '2026-12-25', nextPeriodLatest: '2027-01-02' }, customApiKey: 'transport-test-only' });
  assert.match(prediction.message, /Dec 25/);
  assert.match(prediction.message, /Jan 2/);
  const forecastContext = buildSelectiveContext({ promptText: 'When is my next period?', today, allLogs: [], allPeriods: [{ startDate: today }], allEvents: events, cycleStats: { avgCycleLength: 30, avgPeriodLength: 5, lastPeriodStart: today, earliestNextDate: '2026-12-25', latestNextDate: '2027-01-02', nextPeriodDate: '2026-12-29' } });
  const forecast = await sendAgentMessage('When is my next period?', { ...forecastContext.context, customApiKey: 'transport-test-only' });
  assert.match(forecast.message, /Dec 29/);
  assert.match(forecast.message, /Dec 25/);
  assert.match(forecast.message, /Jan 2/);
  assert.equal(providerCalls, 0);
  const topic = await sendAgentMessage('Move that one to the morning', { currentDate: today, events, pendingEvents: [events[1]], previousAssistantMessage: 'Your flight is on Jan 15 at 6am.', customApiKey: 'transport-test-only' });
  assert.match(topic.message, /flight/);
  assert.doesNotMatch(topic.message, /yoga/);
  const map = new Map<string, string>();
  const previousStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v), removeItem: (k: string) => map.delete(k) };
  try {
    saveEvents(events.map(e => ({ ...e, source: 'voice' as const })));
    const moved = await sendAgentMessage('Move my Jan 15 flight to Jan 16', { currentDate: today, events: loadEvents(), customApiKey: 'transport-test-only' });
    assert.equal(loadEvents().find(e => e.id === 'f')?.date, '2027-01-15', 'Preview wrote before confirmation');
    upsertEvent({ ...moved.plannedEvents![0], source: 'voice' });
    assert.equal(loadEvents().filter(e => e.title === 'flight').length, 1);
    assert.equal(loadEvents().find(e => e.id === 'f')?.date, '2027-01-16');
    const timed = await sendAgentMessage('Change yoga to 8am', { currentDate: today, events: loadEvents(), customApiKey: 'transport-test-only' });
    upsertEvent({ ...timed.plannedEvents![0], source: 'voice' });
    assert.equal(loadEvents().filter(e => e.title === 'yoga class').length, 1);
    assert.equal(loadEvents().find(e => e.id === 'y')?.time, '08:00');
  } finally { (globalThis as any).localStorage = previousStorage; }
  console.log('BYOK decision-boundary checks passed without a provider call. This is not a real Groq verification.');
} finally { globalThis.fetch = originalFetch; }

// Server Groq defaults only when no user key is supplied; labels disclose the
// server source without suggesting the user configured a key.
const priorGroqKey = process.env.GROQ_API_KEY;
process.env.GROQ_API_KEY = 'server-test-placeholder';
let groqRequest: any = null;
globalThis.fetch = (async (input: any, init: any) => {
  groqRequest = { url: String(input), headers: init?.headers, body: JSON.parse(init?.body || '{}') };
  return new Response(JSON.stringify({ choices: [{ message: { content: 'A concise live reply.' } }] }), { status: 200 });
}) as any;
try {
  const { runModelAgent } = await import('../backend/agent');
  const serverKeyReply = await runModelAgent('Explain a simple way to organize a busy week.', { currentDate: today });
  assert.equal(groqRequest?.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(groqRequest?.headers?.Authorization, 'Bearer server-test-placeholder');
  assert.equal(groqRequest?.body?.model, 'openai/gpt-oss-20b');
  assert.equal(serverKeyReply.mode, 'live');
  assert.equal(serverKeyReply.modeReason, 'Server Groq key');
  assert.equal(describeAiExecution(serverKeyReply, false).label, 'Live AI available — server Groq key');
  assert.equal(describeAiExecution({ mode: 'offline', modeReason: 'Offline parser — Meta API error 503' }, false).label, 'Offline answers — live AI unavailable');

  groqRequest = null;
  const byokReply = await runModelAgent('Explain a simple way to organize a busy week.', {
    currentDate: today, customApiKey: 'user-test-key', customBaseUrl: 'https://byok.example/v1', customModel: 'user-model',
  });
  assert.equal(groqRequest?.url, 'https://byok.example/v1/chat/completions');
  assert.equal(groqRequest?.headers?.Authorization, 'Bearer user-test-key');
  assert.equal(groqRequest?.body?.model, 'user-model');
  assert.equal(byokReply.modeReason, null);
} finally {
  globalThis.fetch = originalFetch;
  if (priorGroqKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = priorGroqKey;
}
