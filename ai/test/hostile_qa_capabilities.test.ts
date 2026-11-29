import { parseLocally } from "../backend/agent";
import { resolveUpcomingCalendarDate } from "../backend/dateArithmetic";
import { buildOwnDataAnswer } from "../backend/ownDataAnswer";
import { buildSelectiveContext } from "../../client/src/lib/selectiveContext";
import { saveCycleData, saveLogEntry, loadCycleData } from "../../client/src/cycleStorage";

const TODAY = "2026-11-28";
let passed = 0, failed = 0;
function check(name: string, ok: unknown, detail?: unknown) {
  if (ok) { passed++; console.log(`[PASS] ${name}`); }
  else { failed++; console.error(`[FAIL] ${name}`, detail ?? ""); }
}

const events = [
  { id: "review-1", title: "design review", date: "2026-12-03" },
  { id: "checkup-1", title: "eye checkup", date: "2026-12-10" },
  { id: "class-1", title: "pottery class", date: "2027-01-08" },
];

for (const [phrase, date] of [
  ["Push that back to the fifth", "2026-12-05"],
  ["No, the design review belongs on December 6", "2026-12-06"],
  ["I meant one day earlier", "2026-12-02"],
] as const) {
  const result = parseLocally(phrase, TODAY, { currentDate: TODAY, pendingEvents: [events[0]], events } as any);
  check(`event correction preserves identity: ${phrase}`, result.plannedEvents?.[0]?.id === "review-1" && result.plannedEvents?.[0]?.title === "design review" && result.plannedEvents?.[0]?.date === date && !result.entry, result);
}

for (const question of [
  "When should my next period arrive?",
  "How many days until my next period?",
  "When did my previous period begin?",
]) {
  const result = parseLocally(question, TODAY, { currentDate: TODAY, periods: [{ startDate: "2026-11-02" }, { startDate: "2026-10-05" }], retrievedSummary: "Recent pattern (last 60 days): cramps: 9 days" } as any);
  check(`unrelated question never becomes symptom counts: ${question}`, !/cramps:\s*9/i.test(result.message) && !result.entry, result);
}

const historyLogs = [
  { logDate: "2026-11-24", symptoms: ["fatigue"] },
  { logDate: "2026-11-27", symptoms: ["headache"] },
  { logDate: "2026-10-15", symptoms: ["nausea"] },
];
for (const question of [
  "Show my entries from the previous seven days",
  "What did I record over the past week?",
  "List my logged history for November",
]) {
  const routed = buildSelectiveContext({ promptText: question, allPeriods: [{ startDate: "2026-11-23" }], allLogs: historyLogs, allEvents: events, today: TODAY });
  const result = parseLocally(question, TODAY, { ...routed.context, currentDate: TODAY } as any);
  check(`history window uses real log slice: ${question}`, routed.intent === "history_question" && routed.retrievedAppDataTokens < 2000 && /Nov (?:23|24|27)/.test(result.message) && !result.entry, { routed, result });
}

for (const [phrase, expected] of [
  ["Book a tax appointment for February 2", "2027-02-02"],
  ["Put the alumni dinner on March 19", "2027-03-19"],
  ["Add a workshop for January 7", "2027-01-07"],
] as const) {
  const resolved = resolveUpcomingCalendarDate(phrase, TODAY).date;
  const result = parseLocally(phrase, TODAY, { currentDate: TODAY } as any);
  check(`dateless date is next upcoming: ${phrase}`, resolved === expected && result.plannedEvents?.[0]?.date === expected, { resolved, result });
}

for (const question of [
  "When is the eye checkup?",
  "Do I have anything on December tenth?",
  "Find the pottery class on my calendar",
]) {
  const result = parseLocally(question, TODAY, { currentDate: TODAY, events } as any);
  check(`calendar lookup reads one store: ${question}`, /eye checkup|pottery class/.test(result.message) && !result.entry && !(result.plannedEvents?.length), result);
}

for (const phrase of [
  "Today I felt queasy, bloated, and exhausted",
  "Record sore breasts plus back pain and acne today",
  "I was moody, dizzy, and had cravings today",
]) {
  const result = parseLocally(phrase, TODAY, { currentDate: TODAY } as any);
  check(`multi-symptom extraction keeps every named symptom: ${phrase}`, (result.entry?.symptoms.length || 0) >= 3, result.entry);
}

for (const phrase of [
  "Record queasiness today and remind me to email Maya tomorrow",
  "Note shoulder soreness today, then alert me about groceries on Friday",
  "Track bloating today and notify me to call Lee next week",
]) {
  const result = parseLocally(phrase, TODAY, { currentDate: TODAY } as any);
  check(`supported half succeeds and reminder is disclosed: ${phrase}`, !!result.entry && /can't set reminders/i.test(result.message) && !(result.plannedEvents?.length), result);
}

for (const phrase of [
  "Remind me every Friday to review supplies",
  "Alert me each morning to drink water",
  "Notify me monthly about my backup",
]) {
  const result = parseLocally(phrase, TODAY, { currentDate: TODAY } as any);
  check(`recurring reminder is honestly unsupported: ${phrase}`, /can't set reminders/i.test(result.message) && !result.entry && !(result.plannedEvents?.length) && !result.needsClarification, result);
}

for (const phrase of [
  "Are intense cramps worth talking to someone about?",
  "Would recurring dizziness need attention?",
  "Could persistent nausea be worth getting checked?",
]) {
  const result = parseLocally(phrase, TODAY, { currentDate: TODAY } as any);
  check(`health question never becomes a log: ${phrase}`, /doctor/i.test(result.message) && !result.entry && !(result.plannedEvents?.length), result);
}

for (const phrase of ["hiya friend", "good morning Feather", "yo, you around?"]) {
  const replies = [0, 1, 2].map(() => parseLocally(phrase, TODAY, { currentDate: TODAY } as any));
  check(`greeting answers consistently three times: ${phrase}`, replies.every((r) => r.message === replies[0].message && !r.needsClarification && !r.entry), replies);
}
for (const phrase of ["hmmm", "uhhh", "not sure"]) {
  const result = parseLocally(phrase, TODAY, { currentDate: TODAY, pendingEvents: [events[0]], pendingEntry: { date: TODAY, symptoms: [], flow: null } } as any);
  check(`vague input asks once without stale reconfirmation: ${phrase}`, result.needsClarification && /what would you like help with/i.test(result.message) && !result.entry && !(result.plannedEvents?.length), result);
}

for (const [phrase, id] of [
  ["Take the eye checkup off my calendar", "checkup-1"],
  ["Cancel my pottery class", "class-1"],
  ["Remove the design review plan", "review-1"],
] as const) {
  const result: any = parseLocally(phrase, TODAY, { currentDate: TODAY, events } as any);
  check(`unique event deletion resolves exact object: ${phrase}`, result.eventDeletion?.id === id && !result.entry && !(result.plannedEvents?.length), result);
}

for (const phrase of ["When is my next period?", "Tell me my next period estimate", "My next period date?"]) {
  const answer = buildOwnDataAnswer(phrase, { currentDate: TODAY, periods: [{ startDate: "2026-11-02" }] });
  check(`cycle estimate uses low-trust shared prediction: ${phrase}`, !!answer && /estimated window/i.test(answer.message) && /low-confidence/i.test(answer.message), answer);
}

for (const phrase of [
  "Schedule a planning session for April 12 at 7pm",
  "Book a dental visit on January 9 at 09:30",
  "Add a dinner for March 5 at 8:15 pm",
]) {
  const result = parseLocally(phrase, TODAY, { currentDate: TODAY } as any);
  const expectedTime = /7pm/.test(phrase) ? '19:00' : /09:30/.test(phrase) ? '09:30' : '20:15';
  check(`time is saved exactly: ${phrase}`, result.plannedEvents?.length === 1 && result.plannedEvents[0].time === expectedTime, result);
}

saveCycleData({ periods: [{ id: 1, startDate: "2026-11-20", endDate: null }], logs: [{ id: 2, logDate: "2026-11-20", flow: "heavy", symptoms: ["cramps"], mood: null, energy: null, sleepHours: null, notes: null, kind: "period_started" }] } as any);
saveLogEntry({ logDate: "2026-11-21", flow: "heavy", symptoms: ["cramps"], mood: null, energy: null, sleepHours: null, notes: null, kind: "period_started" }, { kind: "period_started", replace: true, replaceDate: "2026-11-20" });
const moved = loadCycleData();
check("saved log date move is atomic with no duplicate", !moved.logs.some((log) => log.logDate === "2026-11-20") && moved.logs.filter((log) => log.logDate === "2026-11-21").length === 1 && moved.periods.some((period) => period.startDate === "2026-11-21"), moved);

console.log(`Hostile QA capabilities: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
