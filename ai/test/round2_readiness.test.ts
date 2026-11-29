const memoryStorage = () => {
  const values: Record<string, string> = {};
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => { values[key] = String(value); },
    removeItem: (key: string) => { delete values[key]; },
    clear: () => { for (const key of Object.keys(values)) delete values[key]; },
  };
};
(globalThis as any).localStorage = memoryStorage();
(globalThis as any).sessionStorage = memoryStorage();

import { parseLocally, runLavenderAgent } from "../backend/agent";
import { resolveUpcomingCalendarDate } from "../backend/dateArithmetic";
import { sendAgentMessage } from "../frontend/aiClient";
import { buildSelectiveContext } from "../../client/src/lib/selectiveContext";
import { testAiConnection } from "../../client/src/lib/aiProvider";
import { classifyReasoningIntent } from "../backend/intent";

const TODAY = "2026-11-27";
let passed = 0;
let failed = 0;
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) { console.log(`[PASS] ${name}`); passed++; }
  else { console.error(`[FAIL] ${name}`, detail ?? ""); failed++; }
}

async function main() {
  const staleLogPrompts = [
    "March 25 was heavy and I had a headache",
    "Back on March 25 my flow was heavy with headache",
    "I had heavy flow plus a headache on the 25th of March",
  ];
  const confirmations = ["yes", "that's correct", "go ahead"];
  for (let i = 0; i < staleLogPrompts.length; i++) {
    const first = parseLocally(staleLogPrompts[i], TODAY, {});
    const confirmed = parseLocally(confirmations[i], TODAY, {
      openQuestion: first.clarificationQuestion,
      priorPrompt: staleLogPrompts[i],
    });
    check(
      `stale date confirmation keeps the original log: ${confirmations[i]}`,
      confirmed.entry?.date === "2026-03-25" && confirmed.entry?.flow === "heavy" && confirmed.entry?.symptoms?.includes("headache") && !confirmed.needsClarification,
      confirmed,
    );
  }

  const calendar = {
    currentDate: TODAY,
    events: [{ id: "dentist-1", title: "dentist appointment", date: "2026-12-03" }],
  };

  for (const prompt of [
    "Anything scheduled for December 3rd?",
    "Will I be busy on Dec 3?",
    "What is going on 3 December?",
  ]) {
    const result = parseLocally(prompt, TODAY, calendar as any);
    check(`calendar read: ${prompt}`, /dentist appointment/i.test(result.message) && !result.entry && !(result.plannedEvents?.length), result);
  }
  const naturalCalendar = {
    currentDate: TODAY,
    events: [
      { id: "demo-exam", title: "demo exam", date: "2026-12-17" },
      { id: "demo-trip", title: "demo trip", date: "2027-01-11" },
    ],
  };
  const lands = parseLocally("What lands on January 11?", TODAY, naturalCalendar as any);
  check("novel temporal verb reads the named day", /demo trip/i.test(lands.message) && !lands.entry && !(lands.plannedEvents?.length), lands);
  const comingThursday = parseLocally("Is my schedule clear this coming Thursday?", TODAY, naturalCalendar as any);
  check("this-coming weekday uses one future-day slice", /Nothing on Dec 3/i.test(comingThursday.message) && !/demo exam|demo trip/i.test(comingThursday.message), comingThursday);
  const januaryFollowup = parseLocally("How about January?", TODAY, { ...naturalCalendar, hasCalendarContext: true } as any);
  check("calendar topic survives a short month follow-up", /demo trip/i.test(januaryFollowup.message) && !januaryFollowup.entry, januaryFollowup);
  const februaryFollowup = parseLocally("And February?", TODAY, { ...naturalCalendar, hasCalendarContext: true } as any);
  check("calendar topic survives an abbreviated follow-up", /Nothing in Feb/i.test(februaryFollowup.message) && !februaryFollowup.entry, februaryFollowup);
  const nestedWindow = parseLocally("Anything in the first week?", TODAY, {
    ...naturalCalendar,
    hasCalendarContext: true,
    previousAssistantMessage: "Nothing in Feb 2027 in your calendar.",
  } as any);
  check("a nested follow-up inherits only the prior month scope", /Nothing in the first week of Feb 2027/i.test(nestedWindow.message) && !/demo exam|demo trip/i.test(nestedWindow.message), nestedWindow);

  const pendingEvent = { id: "train-1", title: "train", date: "2026-12-28" };
  const corrections = [
    ["Shift that one day earlier", "2026-12-27"],
    ["Move the train to December 27", "2026-12-27"],
    ["I meant the 26th, not the 28th", "2026-12-26"],
  ] as const;
  for (const [prompt, expected] of corrections) {
    const result = parseLocally(prompt, TODAY, {
      currentDate: TODAY,
      pendingEvents: [pendingEvent],
      events: [pendingEvent],
      previousAssistantMessage: "Prepared train for Dec 28.",
    } as any);
    const event = result.plannedEvents?.[0];
    check(`event correction: ${prompt}`, event?.id === pendingEvent.id && event?.title === pendingEvent.title && event?.date === expected && !result.entry, result);
  }
  const newEventBesidePending = parseLocally("Add a workshop on December 29", TODAY, {
    currentDate: TODAY,
    pendingEvents: [pendingEvent],
    events: [pendingEvent],
  } as any);
  check("a create command never edits the pending event", newEventBesidePending.plannedEvents?.[0]?.title === "workshop" && newEventBesidePending.plannedEvents?.[0]?.date === "2026-12-29", newEventBesidePending);

  for (const [prompt, expected] of [
    ["Add a workshop on February 14", "2027-02-14"],
    ["Put mom's birthday down for March 8", "2027-03-08"],
    ["Schedule a call on January ninth", "2027-01-09"],
  ] as const) {
    const date = resolveUpcomingCalendarDate(prompt, TODAY).date;
    const result = parseLocally(prompt, TODAY, { currentDate: TODAY } as any);
    check(`future date resolver: ${prompt}`, date === expected && result.plannedEvents?.[0]?.date === expected, { date, result });
  }

  for (const prompt of [
    "yo what's up fam",
    "bro wsg with you?",
    "hey dude, how's it going?",
    "hey hey, you good?",
  ]) {
    const first = parseLocally(prompt, TODAY, { currentDate: TODAY } as any);
    const second = parseLocally(prompt, TODAY, { currentDate: TODAY } as any);
    check(`deterministic greeting: ${prompt}`, first.message === second.message && !first.needsClarification && !first.entry && !(first.plannedEvents?.length), { first, second });
  }

  const originalFetch = globalThis.fetch;
  try {
    let fetchCalls = 0;
    globalThis.fetch = (async () => { fetchCalls++; throw new Error("should not fetch without a key"); }) as any;
    const localLog = await sendAgentMessage("Record shoulder soreness today", { currentDate: TODAY }, []);
    check("no-key logging stays on device", fetchCalls === 0 && localLog.entry?.date === TODAY && localLog.entry?.symptoms.includes("shoulder soreness") && !(localLog.plannedEvents?.length), localLog);

    const optionalChat = await sendAgentMessage("Explain quantum entanglement", { currentDate: TODAY }, []);
    check("no-key optional chat asks for user's key", /own API key/i.test(optionalChat.message) && !optionalChat.entry && !(optionalChat.plannedEvents?.length), optionalChat);

    globalThis.fetch = (() => new Promise(() => {})) as any;
    const timeout = await sendAgentMessage("Move the train to December 27", {
      currentDate: TODAY,
      customApiKey: "test-only-placeholder",
      pendingEvents: [pendingEvent],
    }, [], undefined, 60000, 40);
    check("exact correction resolves before the live timeout and needs no retry", timeout.plannedEvents?.[0]?.id === pendingEvent.id && timeout.plannedEvents?.[0]?.date === "2026-12-27" && (timeout as any).replacesExisting === true && !timeout.canRetryLive, timeout);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const routed = buildSelectiveContext({
    promptText: "What pattern do my recent symptoms show?",
    allPeriods: [{ startDate: "2026-10-20" }],
    allLogs: [
      { logDate: "2026-11-01", symptoms: ["cramps", "fatigue"] },
      { logDate: "2026-10-20", symptoms: ["cramps"] },
    ],
    allEvents: calendar.events,
    cycleStats: { avgCycleLength: 28, avgPeriodLength: 5, lastPeriodStart: "2026-10-20" },
    today: TODAY,
  });
  check("dynamic history routing sends a compact aggregate", routed.intent === "pattern_question" && /cramps: 2 days/i.test(routed.context.retrievedSummary || "") && !(routed.context.logs?.length), routed);
  const patternAnswer = await runLavenderAgent("Which symptoms keep recurring in my recent logs?", routed.context);
  check("own symptom-pattern retrieval is descriptive, not blocked as medical advice", /cramps: 2 days/i.test(patternAnswer.message) && !/talk to a doctor/i.test(patternAnswer.message) && !patternAnswer.entry, patternAnswer);

  for (const prompt of [
    "Lunch with Priya next Thursday",
    "Put down a design review for January 12",
    "My physio thing is March 4",
  ]) {
    check(`semantic router treats event creation as logging: ${prompt}`, classifyReasoningIntent(prompt) === "logging", classifyReasoningIntent(prompt));
  }
  for (const prompt of [
    "Is there room in my schedule this Sunday?",
    "Which plans land in the second week of January?",
    "Could I squeeze something in tomorrow afternoon?",
  ]) {
    check(`semantic router treats calendar inquiry as a question: ${prompt}`, classifyReasoningIntent(prompt) === "date_question", classifyReasoningIntent(prompt));
  }
  const calendarSlice = buildSelectiveContext({
    promptText: "Is there room in my schedule this Sunday?",
    allPeriods: [{ startDate: "2026-10-20" }],
    allLogs: [{ logDate: "2026-11-01", symptoms: ["cramps"] }],
    allEvents: calendar.events,
    cycleStats: { avgCycleLength: 28, avgPeriodLength: 5, lastPeriodStart: "2026-10-20" },
    today: TODAY,
  });
  check("plain calendar question fetches one narrow source", calendarSlice.intent === "date_question" && calendarSlice.dataFetchCount === 1 && !calendarSlice.context.cycleStats && calendarSlice.retrievedAppDataTokens < 2000, calendarSlice);
  const namedEventCorrection = buildSelectiveContext({
    promptText: "Move the demo trip to January 12",
    allPeriods: [],
    allLogs: [],
    allEvents: [{ id: "trip-2", title: "demo trip", date: "2027-01-11" }],
    pendingEntry: { date: TODAY, flow: null, symptoms: [], mood: null, energy: null, sleep: null, notes: "stale", isApproximate: false, landmarkName: null, kind: "daily_log" },
    today: TODAY,
  });
  const correctedNamedEvent = parseLocally("Move the demo trip to January 12", TODAY, namedEventCorrection.context);
  check("named stored-event correction outranks a stale cycle slip", namedEventCorrection.intent === "correction" && !namedEventCorrection.context.pendingEntry && correctedNamedEvent.plannedEvents?.[0]?.id === "trip-2" && correctedNamedEvent.plannedEvents?.[0]?.date === "2027-01-12" && !correctedNamedEvent.entry, { namedEventCorrection, correctedNamedEvent });
  const terseCorrection = buildSelectiveContext({
    promptText: "No, use the 10th and keep the title",
    allPeriods: [], allLogs: [],
    allEvents: [{ id: "trip-2", title: "demo trip", date: "2027-01-11" }],
    pendingEvents: [{ id: "trip-2", title: "demo trip", date: "2027-01-11" }],
    today: TODAY,
  });
  check("terse slot correction still fetches exactly the target source", terseCorrection.intent === "correction" && terseCorrection.dataFetchCount === 1 && terseCorrection.retrievedAppDataTokens > 0 && terseCorrection.retrievedAppDataTokens < 2000, terseCorrection);

  const connectionFetch = globalThis.fetch;
  try {
    let sentBody: any = null;
    globalThis.fetch = (async (_url: any, init: any) => {
      sentBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { tool_calls: [{ function: { name: "feather_capability_probe", arguments: "{}" } }] } }] }),
      } as any;
    }) as any;
    const probe = await testAiConnection({ provider: "custom", apiKey: "test-placeholder", baseUrl: "https://example.invalid/v1", model: "tool-model", voiceEngine: "web_speech" });
    check("AI connection test verifies tool calling", probe.success && sentBody?.tools?.[0]?.function?.name === "feather_capability_probe" && sentBody?.tool_choice === "required", { probe, sentBody });

    globalThis.fetch = (async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "Hello" } }] }) })) as any;
    const textOnly = await testAiConnection({ provider: "custom", apiKey: "test-placeholder", baseUrl: "https://example.invalid/v1", model: "text-only", voiceEngine: "web_speech" });
    check("text-only model is rejected for dynamic AI", !textOnly.success && /did not return a tool call/i.test(textOnly.message), textOnly);
  } finally {
    globalThis.fetch = connectionFetch;
  }

  console.log(`\nRound 2 readiness: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
}

main().catch((error) => { console.error(error); process.exit(1); });
