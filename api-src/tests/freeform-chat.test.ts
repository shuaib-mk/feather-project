import assert from "node:assert/strict";
import { handler } from "../agent";
import { sendAgentMessage } from "../../ai/frontend/aiClient";
import { describeAiExecution } from "../../client/src/lib/aiExecutionDisclosure";
import { classifyReasoningIntent } from "../../ai/backend/intent";

const originalFetch = globalThis.fetch;
const originalKey = process.env.GROQ_API_KEY;
const replies = new Map([
  ["hi", "Hi! What would you like to talk about?"],
  ["who is trump?", "Donald Trump is a U.S. political figure."],
  ["explain the luteal phase in plain language", "The luteal phase is the part of the menstrual cycle after ovulation and before the next period."],
  ["Recommend a book about periods", "A general menstrual health guide could be a useful starting point."],
]);

const privateMarker = "private saved cycle or calendar detail";
const populatedContext = {
  currentDate: "2026-12-10",
  recentEntry: { date: "2026-12-09", flow: "heavy", symptoms: [privateMarker], notes: privateMarker },
  recentEntries: [{ date: "2026-12-09", notes: privateMarker }],
  pendingEntry: { date: "2026-12-08", notes: privateMarker },
  pendingEvents: [{ title: privateMarker, date: "2026-12-20" }],
  events: [{ title: privateMarker, date: "2026-12-21" }],
  matchedEvents: [{ title: privateMarker, date: "2026-12-22" }],
  periods: [{ startDate: "2026-12-01", notes: privateMarker }],
  logs: [{ logDate: "2026-12-09", notes: privateMarker }],
  cycleStats: { lastPeriodStart: "2026-12-01" },
  runningMemory: privateMarker,
  retrievedSummary: privateMarker,
  previousAssistantMessage: privateMarker,
  openQuestion: privateMarker,
};
const chatHistory = [
  { role: "user", content: "An older turn", privateField: privateMarker },
  ...Array.from({ length: 5 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `Recent turn ${i}`, privateField: privateMarker })),
];
assert.equal(classifyReasoningIntent("Recommend a book about periods", { hasPendingTarget: true }), "logging");

try {
  process.env.GROQ_API_KEY = "server-test-placeholder";
  let upstreamCalls = 0;
  let routeCalls = 0;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url) === "/api/agent") {
      routeCalls++;
      assert.equal((init?.headers as Record<string, string>)?.["x-custom-api-key"], undefined);
      const browserBody = JSON.parse(String(init?.body));
      if (browserBody.message === "Recommend a book about periods") {
        assert.deepEqual(Object.keys(browserBody).sort(), ["context", "conversationHistory", "message"].sort());
        assert.deepEqual(browserBody.context, { currentDate: "2026-12-10" });
        assert.equal(browserBody.conversationHistory.length, 5);
        assert.ok(browserBody.conversationHistory.every((turn: any) => Object.keys(turn).sort().join() === "content,role"));
        assert.doesNotMatch(JSON.stringify(browserBody), /private saved cycle or calendar detail/);
        for (const field of ["recentEntry", "recentEntries", "pendingEntry", "pendingEvents", "events", "matchedEvents", "periods", "logs", "cycleStats", "runningMemory", "retrievedSummary", "previousAssistantMessage", "openQuestion"])
          assert.equal(Object.hasOwn(browserBody.context, field), false, `${field} must stay on the device`);
      }
      const result = await handler({ httpMethod: "POST", headers: { host: "feather.example", origin: "https://feather.example" }, body: init?.body });
      return new Response(result.body, { status: result.statusCode, headers: result.headers });
    }
    upstreamCalls++;
    assert.equal(String(url), "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(init?.redirect, "error");
    assert.equal((init?.headers as Record<string, string>)?.Authorization, "Bearer server-test-placeholder");
    const request = JSON.parse(String(init?.body));
    assert.equal(request.model, "openai/gpt-oss-20b");
    assert.equal(request.tools, undefined);
    assert.equal(request.messages.at(-1).role, "user");
    assert.equal(request.messages.some((m: any) => JSON.stringify(m).includes("private vault marker")), false);
    const answer = replies.get(request.messages.at(-1).content);
    assert.ok(answer, "expected a free-form prompt at the provider");
    return new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }), { status: 200 });
  }) as typeof fetch;

  for (const [prompt, expected] of replies) {
    const result = await sendAgentMessage(prompt,
      prompt === "Recommend a book about periods" ? populatedContext : { currentDate: "2026-12-10", runningMemory: "private vault marker" },
      prompt === "Recommend a book about periods" ? chatHistory : []);
    assert.equal(result.message, expected);
    assert.equal(result.mode, "live");
    assert.equal(result.modeReason, "Server Groq key");
    assert.equal(describeAiExecution(result, false).label, "Live AI available — server Groq key");
    assert.equal(result.entry, null);
    console.log(`${JSON.stringify(prompt)} => ${JSON.stringify(result.message)}`);
  }
  assert.equal(routeCalls, replies.size);
  assert.equal(upstreamCalls, replies.size);

  // The 429 retry must use the same minimal body, not compactContextForRateRetry.
  const retryBodies: any[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), "/api/agent");
    retryBodies.push(JSON.parse(String(init?.body)));
    return new Response(retryBodies.length === 1
      ? JSON.stringify({ error: "Please retry" })
      : JSON.stringify({ message: "A useful answer", mode: "live" }), { status: retryBodies.length === 1 ? 429 : 200 });
  }) as typeof fetch;
  await sendAgentMessage("Recommend a book about periods", populatedContext, chatHistory);
  assert.equal(retryBodies.length, 2);
  assert.deepEqual(retryBodies[0], retryBodies[1]);
  assert.doesNotMatch(JSON.stringify(retryBodies), /private saved cycle or calendar detail/);

  globalThis.fetch = (async (url: string | URL | Request) => {
    assert.equal(String(url), "/api/agent");
    return new Response(JSON.stringify({ message: "A response", mode: "live" }), { status: 200 });
  }) as typeof fetch;

  const beforeLocal = routeCalls;
  const log = await sendAgentMessage("Period started today, medium flow", { currentDate: "2026-12-10" });
  assert.ok(log.entry || log.entries?.length);
  const customLog = await sendAgentMessage("Record shoulder soreness today", { currentDate: "2026-12-10" });
  assert.ok(customLog.entry || customLog.entries?.length);
  const calendar = await sendAgentMessage("What is on my calendar?", { currentDate: "2026-12-10", events: [] });
  assert.ok(calendar.message);
  assert.equal(routeCalls, beforeLocal, "logging and calendar checks stay on device");
  assert.equal(describeAiExecution(null, false).label, "Chat ready — server checked on send");
} finally {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = originalKey;
}
