import assert from "node:assert/strict";
import { handler as agent } from "../agent";
import { handler as transcribe } from "../transcribe";
import { handler as vision } from "../vision";
import { handler as health } from "../health";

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
  assert.equal(failure.status, 502, "failed model requests must surface as route errors");
  assert.doesNotMatch(JSON.stringify(failure.data), /upstream private detail/);
} finally { globalThis.fetch = fetchBefore; delete process.env.META_API_KEY; }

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
assert.equal((await health(event({}, "POST"))).statusCode, 405);
assert.equal((await health(event({}, "OPTIONS"))).statusCode, 204);
assert.equal((await agent(event({}, "OPTIONS"))).headers["Access-Control-Allow-Origin"], origin);
assert.equal((await agent({ ...event({}, "OPTIONS"), headers: { host: "feather.example", origin: "https://evil.example" } })).headers["Access-Control-Allow-Origin"], undefined);

console.log("API route regressions passed.");
