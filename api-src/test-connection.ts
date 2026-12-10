import { checkStatelessProtection } from "../ai/backend/protection";
import { safeProviderBaseUrl } from "../ai/backend/providerEndpoint";
import { preflight, readJsonBody, reply, RequestError } from "./_shared/http";

const MAX_BODY_BYTES = 12 * 1024;

export async function handler(req: any, res?: any) {
  if ((req.method || req.httpMethod) === "OPTIONS") {
    return preflight(req, res);
  }
  if ((req.method || req.httpMethod) !== "POST") return reply(req, res, 405, { error: "Method not allowed" });
  const protection = checkStatelessProtection(req, { endpointName: "test-connection", maxBodyBytes: MAX_BODY_BYTES });
  if (!protection.allowed) return reply(req, res, protection.statusCode || 429, { error: protection.error, code: protection.code });

  try {
    const body = await readJsonBody(req, MAX_BODY_BYTES);
    const apiKey = String(body.apiKey || "").trim();
    const model = String(body.model || "").trim();
    const rawBaseUrl = safeProviderBaseUrl(body.baseUrl);
    if (!apiKey || !model) return reply(req, res, 400, { success: false, message: "API key and model are required." });
    if (!rawBaseUrl) {
      return reply(req, res, 400, { success: false, message: "Connection tests are supported for Feather's listed HTTPS providers." });
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const upstream = await fetch(rawBaseUrl + "/chat/completions", {
        method: "POST",
        redirect: "error",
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
      if (!upstream.ok) {
        return reply(req, res, 200, { success: false, message: "API returned status " + upstream.status + ". Check the key, model, and provider settings." });
      }
      const data = await upstream.json().catch(() => null);
      const calls = data?.choices?.[0]?.message?.tool_calls;
      const passed = Array.isArray(calls) && calls.some((call: any) => call?.function?.name === "feather_capability_probe");
      return reply(req, res, 200, passed
        ? { success: true, message: "Connected successfully; " + model + " passed Feather's tool-calling check." }
        : { success: false, message: "Connected to provider, but model " + model + " did not return the required tool call." });
    } finally { clearTimeout(timeout); }
  } catch (failure: any) {
    if (failure instanceof RequestError) return reply(req, res, failure.status, { success: false, message: failure.message, code: failure.code });
    const message = failure?.name === "AbortError" ? "Connection timed out after 10 seconds." : "Connection test failed. Check the provider settings and try again.";
    return reply(req, res, 200, { success: false, message });
  }
}

export default handler;
