import { checkStatelessProtection, corsAllowOrigin } from "../ai/backend/protection";

const ALLOWED_HOSTS = new Set([
  "api.groq.com",
  "generativelanguage.googleapis.com",
  "openrouter.ai",
  "api.x.ai",
  "api.openai.com",
  "api.meta.ai",
  "bridge.baseten.co",
]);

function write(res: any, req: any, status: number, body: any) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const origin = corsAllowOrigin(req);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (typeof res?.status === "function") return res.status(status).json(body);
  if (typeof res?.writeHead === "function") { res.writeHead(status, headers); return res.end(JSON.stringify(body)); }
  return { statusCode: status, headers, body: JSON.stringify(body) };
}

async function readBody(req: any) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

export async function handler(req: any, res?: any) {
  if ((req.method || req.httpMethod) === "OPTIONS") {
    if (res?.status) return res.status(204).end();
    if (res?.writeHead) { res.writeHead(204); return res.end(); }
    return { statusCode: 204, headers: {}, body: "" };
  }
  const protection = checkStatelessProtection(req, { endpointName: "test-connection", maxBodyBytes: 12 * 1024 });
  if (!protection.allowed) return write(res, req, protection.statusCode || 429, { error: protection.error, code: protection.code });
  if ((req.method || req.httpMethod) !== "POST") return write(res, req, 405, { error: "Method not allowed" });

  try {
    const body = await readBody(req);
    const apiKey = String(body.apiKey || "").trim();
    const model = String(body.model || "").trim();
    const rawBaseUrl = String(body.baseUrl || "").trim().replace(/\/+$/, "");
    if (!apiKey || !model || !rawBaseUrl) return write(res, req, 400, { success: false, message: "API key, model, and endpoint are required." });
    const endpointUrl = new URL(rawBaseUrl);
    if (endpointUrl.protocol !== "https:" || endpointUrl.username || endpointUrl.password || !ALLOWED_HOSTS.has(endpointUrl.hostname.toLowerCase())) {
      return write(res, req, 400, { success: false, message: "Connection tests are supported for Feather's listed HTTPS providers." });
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let upstream: Response;
    try {
      upstream = await fetch(rawBaseUrl + "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey, ...(body.provider === "openrouter" ? { "HTTP-Referer": "https://feather.app", "X-Title": "Feather" } : {}) },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Call the capability probe tool once." }],
          tools: [{ type: "function", function: { name: "feather_capability_probe", description: "Verifies tool calling.", parameters: { type: "object", properties: {}, additionalProperties: false } } }],
          tool_choice: "required",
          temperature: 0,
          max_tokens: 256,
        }),
      });
    } finally { clearTimeout(timeout); }
    if (!upstream.ok) {
      const raw = await upstream.text().catch(() => "");
      let detail = "";
      try { const json = JSON.parse(raw); detail = json?.error?.message || String(json?.error || ""); } catch { detail = raw.slice(0, 160); }
      return write(res, req, 200, { success: false, message: "API returned error " + upstream.status + ": " + (detail || upstream.statusText) });
    }
    const data = await upstream.json().catch(() => null);
    const calls = data?.choices?.[0]?.message?.tool_calls;
    const passed = Array.isArray(calls) && calls.some((call: any) => call?.function?.name === "feather_capability_probe");
    return write(res, req, 200, passed
      ? { success: true, message: "Connected successfully; " + model + " passed Feather's tool-calling check." }
      : { success: false, message: "Connected to provider, but model " + model + " did not return the required tool call." });
  } catch (err: any) {
    const message = err?.name === "AbortError" ? "Connection timed out after 10 seconds." : "Connection test failed. Check the provider settings and try again.";
    return write(res, req, 200, { success: false, message });
  }
}

export default handler;