import { hasClearLogStatement, parseLocally, runLavenderAgent, sanitizeConversationHistory } from "../ai/backend/agent";
import { getConfig } from "../ai/backend/config";
import { classifyReasoningIntent, isQuestionOrInquiry } from "../ai/backend/intent";
import { todayLocal } from "../client/src/lib/localDate";
import { safeProviderBaseUrl } from "../ai/backend/providerEndpoint";
import { checkSevereSymptomEscalation } from "../ai/backend/guardrail";
import { checkStatelessProtection, validateTextLength } from "../ai/backend/protection";
import { preflight, readJsonBody, reply, RequestError } from "./_shared/http";

const MAX_BODY_BYTES = 50 * 1024;

/** General conversation has no logging tools and never receives the cycle vault.
 * The application router remains authoritative for logs and calendar actions. */
async function freeFormChat(message: string, history: unknown, customApiKey: unknown, customBaseUrl: unknown, customModel: unknown) {
  const userKey = typeof customApiKey === "string" ? customApiKey.trim() : "";
  const key = userKey || getConfig().groqApiKey;
  if (!key) throw new RequestError(503, "No AI key is configured on the server. You can add your own key in Settings.", "AI_NOT_CONFIGURED");
  const baseUrl = userKey ? safeProviderBaseUrl(customBaseUrl || "https://api.groq.com/openai/v1") : "https://api.groq.com/openai/v1";
  if (!baseUrl) throw new RequestError(400, "The selected AI provider is not allowed.", "INVALID_PROVIDER");
  const model = userKey && typeof customModel === "string" && /^[\w./:-]{1,120}$/.test(customModel.trim())
    ? customModel.trim() : userKey ? "llama-3.3-70b-versatile" : "openai/gpt-oss-20b";
  const recent = sanitizeConversationHistory(history).slice(-6);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const upstream = await fetch(baseUrl + "/chat/completions", {
      method: "POST", redirect: "error", signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model, temperature: 0.2, max_tokens: 512,
        messages: [
          { role: "system", content: "You are Feather, a helpful concise chat companion. Answer greetings, general questions and general menstrual-cycle education. Do not diagnose or provide personalized medical treatment. Do not claim to read, log or change the user's cycle or calendar. For urgent symptoms encourage timely professional care." },
          ...recent,
          { role: "user", content: message },
        ],
      }),
    });
    if (!upstream.ok) throw new RequestError(upstream.status === 429 ? 429 : 502, "The AI service could not answer. Please try again.", "AI_UPSTREAM_FAILED");
    // Bound provider responses even when Content-Length is absent.
    const reader = upstream.body?.getReader();
    if (!reader) throw new Error("Empty AI response");
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 64 * 1024) { await reader.cancel(); throw new Error("AI response too large"); }
      chunks.push(value);
    }
    const data = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) throw new Error("Empty AI answer");
    return {
      message: answer.trim(), entry: null, entries: [], plannedEvents: [],
      needsClarification: false, activityTrail: [], toolCalls: [], mode: "live", usedLiveModel: true,
      modeReason: userKey ? "User AI key" : "Server Groq key",
    };
  } catch (failure: any) {
    if (failure instanceof RequestError) throw failure;
    throw new RequestError(failure?.name === "AbortError" ? 504 : 502,
      failure?.name === "AbortError" ? "The AI service timed out. Please try again." : "The AI service could not answer. Please try again.",
      "AI_UPSTREAM_FAILED");
  } finally { clearTimeout(timer); }
}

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
    const intent = classifyReasoningIntent(message, {
      hasPendingTarget: Boolean(context?.pendingEntry || context?.pendingEvents?.length),
    });
    const potentialChat = (intent === "general_chat" || intent === "logging") && !hasClearLogStatement(message) &&
      !/^(?:please\s+)?(?:log|record|track|save|note|add|schedule|book|plan|put\s+down)\b/i.test(message.trim());
    const local = potentialChat
      ? parseLocally(message, context?.currentDate || todayLocal(), { ...(context || {}), conversationHistory }) : null;
    const generalChat = potentialChat && (isQuestionOrInquiry(message) || !(local?.entry || local?.entries?.length || local?.plannedEvents?.length)) &&
      (intent !== "logging" || !(local?.entry || local?.entries?.length || local?.plannedEvents?.length));
    const severe = checkSevereSymptomEscalation(message);
    const result = generalChat && !severe.isSevere
      ? await freeFormChat(message, conversationHistory || [], customApiKey, customBaseUrl, customModel)
      : await runLavenderAgent(message, agentContext, conversationHistory || []);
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
