import assert from "node:assert/strict";
import { handler as agent } from "../agent";
import { handler as transcribe } from "../transcribe";
import { handler as vision } from "../vision";
import { handler as health, healthPayload } from "../health";
import { handler as testConnection } from "../test-connection";
import { sendAgentMessage } from "../../ai/frontend/aiClient";

const origin = "https://feather.example";
const event = (body: unknown, method = "POST") => ({
  httpMethod: method, headers: { host: "feather.example", origin }, body: JSON.stringify(body),
});
const response = async (fn: (req: any, res?: any) => Promise<any>, body: unknown) => {
  const result = await fn(event(body));
  return { status: result.statusCode, data: JSON.parse(result.body), headers: result.headers };
};

assert.equal((await response(agent, { message: 5 })).status, 400);
assert.equal((await response(agent, { message: "" })).status, 400);
assert.equal((await response(agent, { message: "hello", conversationHistory: {} })).status, 400);
assert.equal((await agent({ ...event({}), body: "{invalid" })).statusCode, 400);
assert.equal((await agent({ ...event({ message: "hi" }), body: JSON.stringify({ message: "hi", extra: "x".repeat(52000) }) })).statusCode, 413);
const streamRequest = {
  method: "POST", headers: { host: "feather.example", origin },
  async *[Symbol.asyncIterator]() { yield Buffer.alloc(30000, 120); yield Buffer.alloc(30000, 120); },
};
assert.equal((await agent(streamRequest)).statusCode, 413, "streaming body cap applies without Content-Length");

const fetchBefore = globalThis.fetch;
process.env.META_API_KEY = "test-only";
delete process.env.GROQ_API_KEY;
globalThis.fetch = async () => new Response("upstream private detail", { status: 503 });
try {
  const failure = await response(agent, { message: "Explain quantum entanglement briefly", context: { currentDate: "2026-11-04" } });
  assert.equal(failure.status, 503, "free-form chat requires a configured server Groq key");
  assert.doesNotMatch(JSON.stringify(failure.data), /upstream private detail/);
} finally { globalThis.fetch = fetchBefore; delete process.env.META_API_KEY; }

let groqCalls = 0;
process.env.GROQ_API_KEY = "server-test-placeholder";
globalThis.fetch = async (input, init) => {
  groqCalls++;
  assert.equal(String(input), "https://api.groq.com/openai/v1/chat/completions");
  assert.equal((init?.headers as Record<string, string>)?.Authorization, "Bearer server-test-placeholder");
  assert.equal((init as RequestInit)?.redirect, "error");
  assert.equal(JSON.parse(String(init?.body)).model, "openai/gpt-oss-20b");
  return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Entanglement links measurement outcomes." } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
};
try {
  const keyless = await response(agent, { message: "Explain quantum entanglement briefly", context: { currentDate: "2026-11-04" } });
  assert.equal(keyless.status, 200);
  assert.equal(keyless.data.mode, "live");
  assert.ok(groqCalls > 0, "keyless free-form request reaches the server default Groq provider");
} finally { globalThis.fetch = fetchBefore; delete process.env.GROQ_API_KEY; }
const noServerKey = await response(agent, { message: "Explain quantum entanglement briefly", context: { currentDate: "2026-11-04" } });
assert.equal(noServerKey.status, 503);
assert.equal(noServerKey.data.code, "AI_NOT_CONFIGURED");

let clientCalls = 0;
globalThis.fetch = async (input, init) => {
  clientCalls++;
  assert.equal(String(input), "/api/agent");
  assert.equal((init?.headers as Record<string, string>)?.["x-custom-api-key"], undefined);
  return new Response(JSON.stringify({ message: "A server Groq response", mode: "live", modeReason: "Server Groq key", usedLiveModel: true }), { status: 200, headers: { "Content-Type": "application/json" } });
};
try {
  const keylessClient = await sendAgentMessage("Explain quantum entanglement briefly", { currentDate: "2026-11-04" });
  assert.equal(clientCalls, 1, "no-key chat must reach the server");
  assert.equal(keylessClient.mode, "live");
} finally { globalThis.fetch = fetchBefore; }
let unconfiguredCalls = 0;
globalThis.fetch = async () => {
  unconfiguredCalls++;
  return new Response(JSON.stringify({ error: "No server key", code: "AI_NOT_CONFIGURED" }), { status: 503 });
};
try {
  const unavailable = await sendAgentMessage("Explain quantum entanglement briefly", { currentDate: "2026-11-04" });
  assert.match(unavailable.message, /own API key in Settings/i);
  assert.equal(unavailable.mode, "offline");
  assert.ok(unconfiguredCalls > 0);
} finally { globalThis.fetch = fetchBefore; }

assert.equal((await response(transcribe, { audioBase64: "not base64" })).status, 400);
assert.equal((await response(transcribe, { audioBase64: Buffer.alloc(1100).toString("base64"), mimeType: "audio/wav" })).status, 400);
const wav = Buffer.alloc(1100);
wav.write("RIFF", 0); wav.write("WAVE", 8); wav.writeUInt32LE(32000, 28);
delete process.env.META_API_KEY;
assert.equal((await response(transcribe, { audioBase64: wav.toString("base64"), mimeType: "audio/wav" })).status, 503);

assert.equal((await response(vision, { imageBase64: "invalid!" })).status, 400);
assert.equal((await response(vision, { imageBase64: "aGVsbG8=", mimeType: "application/pdf" })).status, 400);
const unavailable = await response(vision, { imageBase64: "aGVsbG8=", mimeType: "image/jpeg" });
assert.equal(unavailable.status, 503);
assert.equal(unavailable.data.code, "VISION_UNAVAILABLE");

const healthGet = await health(event({}, "GET"));
assert.equal(healthGet.statusCode, 200);
assert.deepEqual(JSON.parse(healthGet.body), { status: "ok" });
assert.equal(healthGet.headers["Cache-Control"], "no-store");
process.env.GROQ_API_KEY = "server-test-placeholder";
assert.equal(healthPayload().groqKeyConfigured, true, "authenticated diagnostics report the configured default chat key");
delete process.env.GROQ_API_KEY;
assert.equal((await health(event({}, "POST"))).statusCode, 405);
assert.equal((await health(event({}, "OPTIONS"))).statusCode, 204);
assert.equal((await agent(event({}, "OPTIONS"))).headers["Access-Control-Allow-Origin"], origin);
assert.equal((await agent({ ...event({}, "OPTIONS"), headers: { host: "feather.example", origin: "https://evil.example" } })).headers["Access-Control-Allow-Origin"], undefined);

const oversizedProbe = await testConnection({ ...event({}), body: JSON.stringify({ apiKey: "x".repeat(13000), model: "test", baseUrl: "https://api.groq.com/openai/v1" }) });
assert.equal(oversizedProbe.statusCode, 413, "connection probe enforces its byte cap without Content-Length");
assert.equal((await testConnection({ ...event({}), body: "{invalid" })).statusCode, 400);
assert.equal((await testConnection(event({ apiKey: "test", model: "test", baseUrl: "http://localhost/v1" }))).statusCode, 400);
assert.equal((await testConnection(event({}, "OPTIONS"))).headers["Access-Control-Allow-Origin"], origin);

console.log("API route regressions passed.");
