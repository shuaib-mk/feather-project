import { runLavenderAgent } from "../ai/backend/agent";
import { checkStatelessProtection, validateTextLength } from "../ai/backend/protection";
import { preflight, readJsonBody, reply, RequestError } from "./_shared/http";

const MAX_BODY_BYTES = 50 * 1024;

export async function handler(req: any, res?: any) {
  const method = req?.method || req?.httpMethod;
  if (method === "OPTIONS") return preflight(req, res);
  if (method !== "POST") return reply(req, res, 405, { error: "Method not allowed" });
  const protection = checkStatelessProtection(req, { endpointName: "agent", maxBodyBytes: MAX_BODY_BYTES });
  if (!protection.allowed) return reply(req, res, protection.statusCode || 429, { error: protection.error, code: protection.code });

  try {
    const body = await readJsonBody(req, MAX_BODY_BYTES);
    const { message, context, conversationHistory, provider } = body;
    if (typeof message !== "string" || !message.trim()) return reply(req, res, 400, { error: "A nonempty message is required.", code: "INVALID_MESSAGE" });
    const textCheck = validateTextLength(message, 1000);
    if (!textCheck.valid) return reply(req, res, 400, { error: textCheck.error, code: "TEXT_TOO_LONG" });
    if (context != null && (typeof context !== "object" || Array.isArray(context))) return reply(req, res, 400, { error: "Invalid context.", code: "INVALID_CONTEXT" });
    if (conversationHistory != null && !Array.isArray(conversationHistory)) return reply(req, res, 400, { error: "Invalid conversation history.", code: "INVALID_HISTORY" });

    const headers = req.headers || {};
    const customApiKey = headers["x-custom-api-key"] || context?.customApiKey || body.customApiKey;
    const customBaseUrl = headers["x-custom-base-url"] || context?.customBaseUrl || body.customBaseUrl;
    const customModel = headers["x-custom-model"] || context?.customModel || body.customModel;
    const customProvider = headers["x-custom-provider"] || context?.customProvider || body.customProvider;
    const agentContext = {
      ...(context || {}),
      provider: provider || context?.provider,
      ...(customApiKey ? { customApiKey, customBaseUrl, customModel, customProvider } : {}),
    };
    const result = await runLavenderAgent(message, agentContext, conversationHistory || []);
    if (result?.mode === "offline" && /API key not configured/i.test(result.modeReason || "")) {
      return reply(req, res, 503, { error: "No AI key is configured on the server. Add your own key in Settings to use optional chat.", code: "AI_NOT_CONFIGURED" });
    }
    // A failed live provider must be visible as an error. Legitimate on-device
    // answers (including the keyless mode) still return their normal result.
    if (result?.mode === "offline" && /(?:API error|timed out|endpoint is not allowed|request failed|no usable reply|reply was cut off)/i.test(result.modeReason || "")) {
      return reply(req, res, /timed out/i.test(result.modeReason || "") ? 504 : 502,
        { error: "The AI service could not answer. Your entry was not saved.", code: "AI_UPSTREAM_FAILED" });
    }
    return reply(req, res, 200, result);
  } catch (failure: any) {
    if (failure instanceof RequestError) return reply(req, res, failure.status, { error: failure.message, code: failure.code });
    console.error("[agent] request failed");
    return reply(req, res, 500, { error: "The AI service could not answer. Please try again.", code: "AI_REQUEST_FAILED" });
  }
}

export default handler;
