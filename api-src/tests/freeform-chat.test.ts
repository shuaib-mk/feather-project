import assert from "node:assert/strict";
import { handler } from "../agent";
import { sendAgentMessage } from "../../ai/frontend/aiClient";
import { describeAiExecution } from "../../client/src/lib/aiExecutionDisclosure";

const originalFetch = globalThis.fetch;
const originalKey = process.env.GROQ_API_KEY;
const replies = new Map([
  ["hi", "Hi! What would you like to talk about?"],
  ["who is trump?", "Donald Trump is a U.S. political figure."],
  ["explain the luteal phase in plain language", "The luteal phase is the part of the menstrual cycle after ovulation and before the next period."],
  ["Recommend a book about periods", "A general menstrual health guide could be a useful starting point."],
]);

try {
  process.env.GROQ_API_KEY = "server-test-placeholder";
  let upstreamCalls = 0;
  let routeCalls = 0;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url) === "/api/agent") {
      routeCalls++;
      assert.equal((init?.headers as Record<string, string>)?.["x-custom-api-key"], undefined);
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
    const result = await sendAgentMessage(prompt, { currentDate: "2026-12-10", runningMemory: "private vault marker" });
    assert.equal(result.message, expected);
    assert.equal(result.mode, "live");
    assert.equal(result.modeReason, "Server Groq key");
    assert.equal(describeAiExecution(result, false).label, "Live AI available — server Groq key");
    assert.equal(result.entry, null);
    console.log(`${JSON.stringify(prompt)} => ${JSON.stringify(result.message)}`);
  }
  assert.equal(routeCalls, replies.size);
  assert.equal(upstreamCalls, replies.size);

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
