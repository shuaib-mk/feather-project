import { parseLocally, hasClearLogStatement, resolveAuthoritativeDecision, sanitizeConversationHistory } from "../backend/agent";
import type { AgentResult, StructuredEntry } from "../backend/agent";
import { checkMedicalAdviceGuardrail, getGuardrailResponseMessage, checkSevereSymptomEscalation } from "../backend/guardrail";
import type { VisionDiaryResult } from "../backend/vision";
import { todayLocal } from "../../client/src/lib/localDate";
import { loadUserAiSettings } from "../../client/src/lib/aiProvider";
import { classifyReasoningIntent, isQuestionOrInquiry } from "../backend/intent";

export interface TranscribeResponse {
  text: string;
  language?: string;
  error?: string;
  rateLimited?: boolean;
}

export interface ClientAgentResult extends AgentResult {
  isOfflineFallback?: boolean;
  rateLimited?: boolean;
  pipelineStage?: "recording" | "transcribing" | "resolving" | "previewing" | "confirming";
  /** Group 11: plain-words reason the live AI was not used for this send. */
  fallbackReason?: string;
  /** Group 11: the UI offers "Try the AI again" (re-sends the identical message). */
  canRetryLive?: boolean;
  /** Group 11: the whole-send watchdog fired. */
  watchdogFired?: boolean;
}

export const SESSION_API_KEY = "feather_session_api_calls";

export function getSessionApiCalls(): number {
  try {
    if (typeof sessionStorage === "undefined") return 0;
    const val = sessionStorage.getItem(SESSION_API_KEY);
    return val ? parseInt(val, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

export function recordSessionApiCall(): number {
  try {
    if (typeof sessionStorage === "undefined") return 0;
    const next = getSessionApiCalls() + 1;
    sessionStorage.setItem(SESSION_API_KEY, String(next));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("feather_api_call_made", { detail: next }));
    }
    return next;
  } catch {
    return 0;
  }
}

/**
 * Robust fetch wrapper with timeout via AbortController and automatic retries
 * on transient failures. Defaults preserve the legacy behaviour (10s timeout,
 * 1 retry on 502/503/504 only, no retry on timeout); callers opt into more.
 *
 * Hotfix (speed): the live agent call waits longer per attempt (45s) but
 * retries at most ONCE, after 1s, and only on a network failure or a
 * 502/503. Timeouts, aborts and 504s never retry: a retry cannot fix them
 * and could double a save. Worst case is ~46s, not ~90s.
 */
export const AGENT_ATTEMPTS = 2;
export const AGENT_TIMEOUT_MS = 45000;
export const AGENT_RETRY_DELAYS_MS = [1000];
async function fetchWithTimeoutAndRetry(
  url: string,
  options: RequestInit = {},
  timeoutMs = 10000,
  retries = 1,
  retryOptions: {
    retryOnTimeout?: boolean;
    retryOnServerError?: boolean;
    retryStatuses?: number[];
    backoffMs?: number[];
    onRetry?: (nextAttempt: number, totalAttempts: number) => void;
  } = {},
): Promise<Response> {
  if (typeof url === "string" && (url.startsWith("/api/agent") || url.startsWith("/api/transcribe") || url.startsWith("/api/vision"))) {
    recordSessionApiCall();
  }
  const totalAttempts = retries + 1;
  let attempt = 0;
  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timer);

      // Retryable statuses: an explicit list wins; every 5xx when opted in;
      // otherwise the legacy 502/503/504 list.
      const serverRetryable = retryOptions.retryStatuses
        ? retryOptions.retryStatuses.includes(response.status)
        : retryOptions.retryOnServerError
          ? response.status >= 500 && response.status < 600
          : [502, 503, 504].includes(response.status);
      if (!response.ok && serverRetryable && attempt < retries) {
        attempt++;
        try { retryOptions.onRetry?.(attempt + 1, totalAttempts); } catch {}
        await new Promise((r) => setTimeout(r, retryOptions.backoffMs?.[attempt - 1] ?? 600));
        continue;
      }

      return response;
    } catch (err: any) {
      clearTimeout(timer);
      const timeoutRetryable = retryOptions.retryOnTimeout || err.name !== "AbortError";
      if (attempt < retries && timeoutRetryable) {
        attempt++;
        try { retryOptions.onRetry?.(attempt + 1, totalAttempts); } catch {}
        await new Promise((r) => setTimeout(r, retryOptions.backoffMs?.[attempt - 1] ?? 600));
        continue;
      }
      throw err;
    }
  }
}

export async function transcribeAudioBlob(
  blob: Blob,
  languageHint?: string,
): Promise<TranscribeResponse> {
  const reader = new FileReader();
  const base64Promise = new Promise<string>((resolve, reject) => {
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

  const audioBase64 = await base64Promise;

  try {
    // Group E: transcription uploads are large on mobile data. Give /api/transcribe
    // its own 60-second timeout and never retry it - a retry doubles the wait and
    // the upload. (The agent call above keeps its text-sized timeout.)
    const res = await fetchWithTimeoutAndRetry("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64,
        mimeType: blob.type || "audio/webm",
        languageHint,
      }),
    }, 60000, 0);

    if (res.ok) {
      return await res.json();
    }

    const errData = await res.json().catch(() => ({}));
    if (res.status === 413) {
      return { text: "", error: "That recording was too long to upload — try a shorter one, or type your entry instead." };
    }
    if (res.status === 429) {
      return {
        text: "",
        error: errData.error || "Demo limit reached, try again in a minute.",
        rateLimited: true,
      };
    }

    if (errData && errData.error) {
      return { text: "", error: errData.error };
    }
  } catch (err: any) {
    console.warn("Backend /api/transcribe unavailable or timed out, running in client-only mode.");
    if (err.name === "AbortError") {
      return { text: "", error: "That recording took too long to upload — try a shorter one, or type your entry instead." };
    }
  }

  // No fabricated transcript: transcription requires the server endpoint.
  return { text: "", error: "Couldn't hear that — try again or type it" };
}

export const MAX_PROMPT_CHARS = 1000;
export const OVER_LIMIT_MESSAGE = "Please keep it under 1,000 characters — try splitting it into two entries";

/** Group 11: hard ceiling for a whole send (both attempts, the retry pause and
 * reading the reply). If nothing terminal has happened by then, the send lands
 * on the on-device fallback with the real reason and "Try the AI again". */
export const WATCHDOG_MS = AGENT_ATTEMPTS * AGENT_TIMEOUT_MS + AGENT_RETRY_DELAYS_MS.reduce((a, b) => a + b, 0) + 4000;
export const WATCHDOG_COUNTER_KEY = "feather_watchdog_activations";
export function getWatchdogActivations(): number {
  try { return parseInt(localStorage.getItem(WATCHDOG_COUNTER_KEY) || "0", 10) || 0; } catch { return 0; }
}
function recordWatchdogActivation(): void {
  try {
    const next = getWatchdogActivations() + 1;
    localStorage.setItem(WATCHDOG_COUNTER_KEY, String(next));
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("feather_watchdog_fired", { detail: next }));
  } catch {}
}
function onDeviceFallback(message: string, context: any, reason: string, extra: Record<string, any> = {}): ClientAgentResult {
  const today = context?.currentDate || todayLocal();
  const r = parseLocally(message, today, { ...context });
  r.activityTrail = [...(r.activityTrail || []), { step: "On-device fallback", detail: reason, status: "done" }];
  return { ...r, isOfflineFallback: true, fallbackReason: reason, canRetryLive: true, ...extra } as ClientAgentResult;
}

const AI_KEY_REQUIRED_MESSAGE = "No AI key is configured on the server. Add your own API key in Settings to use optional chat; logging and calendar checks still work on this device.";
const AI_TIMEOUT_MESSAGE = "The AI is taking too long. Try again — nothing was logged or changed.";

function isFreeFormChat(message: string, context: any, history: any[]): boolean {
  const intent = classifyReasoningIntent(message, { hasPendingTarget: Boolean(context.pendingEntry || context.pendingEvents?.length) });
  if (intent !== "general_chat" && intent !== "logging") return false;
  if (/^(?:please\s+)?(?:log|record|track|save|note|add|schedule|book|plan|put\s+down)\b/i.test(message.trim())) return false;
  const local = parseLocally(message, context?.currentDate || todayLocal(), { ...context, conversationHistory: history });
  if (!isQuestionOrInquiry(message) && (local.entry || local.entries?.length || local.plannedEvents?.length)) return false;
  if (intent === "logging" && (local.entry || local.entries?.length || local.plannedEvents?.length)) return false;
  return true;
}

function noKeyOnDeviceResult(message: string, context: any, conversationHistory: any[]): ClientAgentResult {
  const today = context?.currentDate || todayLocal();
  const local = parseLocally(message, today, { ...context, conversationHistory });
  const hasStructuredResult = Boolean(
    local.entry ||
    (local.entries && local.entries.length) ||
    (local.plannedEvents && local.plannedEvents.length) ||
    (local.planOverlaps && local.planOverlaps.length) ||
    local.kind === "own_data_answer" ||
    local.responseType === "conversation" ||
    local.responseType === "refusal" ||
    local.careSignpost
  );
  const genericMiss = typeof local.message === "string" && (
    /^I didn't catch anything I can log/i.test(local.message) ||
    /^Did you want to log that as an entry/i.test(local.message)
  );
  if (!hasStructuredResult && genericMiss) {
    return {
      message: AI_KEY_REQUIRED_MESSAGE,
      entry: null,
      entries: [],
      plannedEvents: [],
      planOverlaps: [],
      needsClarification: false,
      activityTrail: [{ step: "On-device mode", detail: "Neither a server AI key nor a user key is configured", status: "done" }],
      toolCalls: [],
      mode: "offline",
      modeReason: "On-device mode — no API key configured",
      isOfflineFallback: false,
      canRetryLive: false,
    } as ClientAgentResult;
  }
  return {
    ...local,
    mode: "offline",
    modeReason: "On-device mode — no API key configured",
    isOfflineFallback: false,
    canRetryLive: false,
  } as ClientAgentResult;
}

function timeoutResult(reason = AI_TIMEOUT_MESSAGE): ClientAgentResult {
  return {
    message: reason,
    entry: null,
    entries: [],
    plannedEvents: [],
    planOverlaps: [],
    needsClarification: false,
    activityTrail: [{ step: "AI timeout", detail: reason, status: "clarify" }],
    toolCalls: [],
    mode: "offline",
    modeReason: "Live AI timed out; no fallback mutation was prepared",
    isOfflineFallback: true,
    fallbackReason: reason,
    canRetryLive: true,
  } as ClientAgentResult;
}

function timeoutOrSafeCorrection(message: string, context: any): ClientAgentResult {
  const local = parseLocally(message, context?.currentDate || todayLocal(), { ...context });
  if ((local as any).replacesExisting && !local.needsClarification) {
    return {
      ...local,
      mode: "offline",
      modeReason: "Live AI timed out; exact correction resolved on device",
      isOfflineFallback: true,
      fallbackReason: "The live AI took too long, so the exact referenced correction was prepared on device.",
      canRetryLive: true,
      activityTrail: [...(local.activityTrail || []), { step: "Safe correction fallback", detail: "Updated only the resolved target preview", status: "done" }],
    } as ClientAgentResult;
  }
  return timeoutResult();
}

/** One smaller retry for provider rate limits. Keep only the active target and
 * narrow data slice; never resend a full vault or a long transcript. */
function compactContextForRateRetry(context: any): any {
  return {
    currentDate: context?.currentDate,
    runningMemory: typeof context?.runningMemory === "string" ? context.runningMemory.slice(0, 1000) : undefined,
    retrievedSummary: typeof context?.retrievedSummary === "string" ? context.retrievedSummary.slice(0, 1000) : undefined,
    cycleStats: context?.cycleStats,
    pendingEntry: context?.pendingEntry ?? null,
    pendingEntries: Array.isArray(context?.pendingEntries) ? context.pendingEntries.slice(0, 2) : undefined,
    pendingEvents: Array.isArray(context?.pendingEvents) ? context.pendingEvents.slice(0, 2) : undefined,
    recentEntries: Array.isArray(context?.recentEntries) ? context.recentEntries.slice(0, 2) : undefined,
    periods: Array.isArray(context?.periods) ? context.periods.slice(0, 2) : undefined,
    events: Array.isArray(context?.events) ? context.events.slice(0, 10) : undefined,
  };
}

export async function sendAgentMessage(
  message: string, context: any = {}, conversationHistory: any[] = [], onRetry?: (attempt: number, totalAttempts: number) => void,
  attemptTimeoutMs: number = AGENT_TIMEOUT_MS, watchdogMs: number = WATCHDOG_MS,
): Promise<ClientAgentResult> {
  const freeForm = isFreeFormChat(message, context, conversationHistory);
  if (!freeForm && message.length <= MAX_PROMPT_CHARS) {
    const decision = resolveAuthoritativeDecision(message, context, conversationHistory);
    if (decision) return { ...decision, isOfflineFallback: false };
  }
  return sendAgentTransport(message, context, conversationHistory, onRetry, attemptTimeoutMs, watchdogMs);
}

/** Transport retries are independently testable without routing a greeting to a provider. */
export async function sendAgentTransport(
  message: string,
  context: any = {},
  conversationHistory: any[] = [],
  onRetry?: (attempt: number, totalAttempts: number) => void,
  attemptTimeoutMs: number = AGENT_TIMEOUT_MS,
  watchdogMs: number = WATCHDOG_MS,
): Promise<ClientAgentResult> {
  if (message.length > MAX_PROMPT_CHARS) {
    return { message: OVER_LIMIT_MESSAGE, entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: OVER_LIMIT_MESSAGE, activityTrail: [{ step: "Input limit", detail: OVER_LIMIT_MESSAGE, status: "clarify" }], toolCalls: [], mode: "offline", modeReason: "Offline parser — input over 1,000 characters", isOfflineFallback: false, canRetryLive: false } as ClientAgentResult;
  }
  const freeForm = isFreeFormChat(message, context, conversationHistory);
  const hasUserKey = Boolean(context?.customApiKey || (typeof window !== "undefined" && loadUserAiSettings()?.apiKey));
  if (!hasUserKey && !freeForm) {
    const local = noKeyOnDeviceResult(message, context, conversationHistory);
    if (local.entry || local.entries?.length || local.plannedEvents?.length || local.planOverlaps?.length ||
        local.kind === "own_data_answer" || local.responseType === "refusal" || local.careSignpost) return local;
  }
  const effectiveAttemptTimeout = attemptTimeoutMs;
  const effectiveWatchdog = watchdogMs;
  let timer: any = null;
  const watchdog = new Promise<ClientAgentResult>((resolve) => {
    timer = setTimeout(() => {
      recordWatchdogActivation();
      resolve({ ...timeoutOrSafeCorrection(message, context), watchdogFired: true });
    }, effectiveWatchdog);
  });
  try {
    return await Promise.race([sendAgentMessageInner(message, context, conversationHistory, freeForm, onRetry, effectiveAttemptTimeout), watchdog]);
  } finally {
    clearTimeout(timer);
  }
}

async function readJsonWithin<T>(res: Response, ms: number): Promise<T> {
  let t: any;
  try {
    return await Promise.race([res.json() as Promise<T>, new Promise<T>((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error("reply body timed out"), { name: "AbortError" })), ms); })]);
  } finally { clearTimeout(t); }
}

async function sendAgentMessageInner(
  message: string,
  context: any = {},
  conversationHistory: any[] = [],
  freeForm = false,
  onRetry?: (attempt: number, totalAttempts: number) => void,
  attemptTimeoutMs: number = AGENT_TIMEOUT_MS,
): Promise<ClientAgentResult> {
  // C3: over-limit input is flagged visibly and never sent as-is.
  if (message.length > MAX_PROMPT_CHARS) {
    return { message: OVER_LIMIT_MESSAGE, needsClarification: true, clarificationQuestion: OVER_LIMIT_MESSAGE, activityTrail: [{ step: "Input limit", detail: OVER_LIMIT_MESSAGE, status: "clarify" }], toolCalls: [], mode: "offline", modeReason: "Offline parser — Meta model not used (input over 1,000 characters)", isOfflineFallback: true } as ClientAgentResult;
  }

  // Pure medical advice check: answer immediately with fixed safety refusal (no network latency or timeout wait)
  const medCheck = checkMedicalAdviceGuardrail(message);
  if (medCheck.isRefusal && !hasClearLogStatement(message) && !isFreeFormChat(message, context, conversationHistory)) {
    const sev = checkSevereSymptomEscalation(message);
    return {
      message: getGuardrailResponseMessage(message),
      needsClarification: false,
      entry: null,
      activityTrail: [{ step: "Safety Guardrail", detail: "Medical advice request intercepted", status: "done" }],
      toolCalls: [],
      isOfflineFallback: false,
      ...(sev.isSevere && sev.escalationMessage ? { careSignpost: sev.escalationMessage } : {}),
    } as ClientAgentResult;
  }
  const userAi = typeof window !== "undefined" ? loadUserAiSettings() : null;
  const customHeaders: Record<string, string> = { "Content-Type": "application/json" };
  const customContext: Record<string, any> = {};

  if (userAi && userAi.apiKey && userAi.apiKey.trim()) {
    customHeaders["x-custom-api-key"] = userAi.apiKey.trim();
    customHeaders["x-custom-base-url"] = userAi.baseUrl;
    customHeaders["x-custom-model"] = userAi.model;
    customHeaders["x-custom-provider"] = userAi.provider;
    customContext.customApiKey = userAi.apiKey.trim();
    customContext.customBaseUrl = userAi.baseUrl;
    customContext.customModel = userAi.model;
    customContext.customProvider = userAi.provider;
  }

  // An explicitly supplied user key also belongs in headers for free-form
  // requests, so the server can use it without receiving the original context.
  if (freeForm && !customHeaders["x-custom-api-key"] && typeof context?.customApiKey === "string" && context.customApiKey.trim()) {
    customHeaders["x-custom-api-key"] = context.customApiKey.trim();
    if (typeof context.customBaseUrl === "string") customHeaders["x-custom-base-url"] = context.customBaseUrl;
    if (typeof context.customModel === "string") customHeaders["x-custom-model"] = context.customModel;
    if (typeof context.customProvider === "string") customHeaders["x-custom-provider"] = context.customProvider;
  }

  const provider =
    context.provider ||
    customContext.customProvider ||
    (typeof window !== "undefined" && window.localStorage.getItem("feather_use_baseten") === "true"
      ? "baseten"
      : "meta");

  // Routing may inspect saved data on-device. Do not serialize that context for
  // free-form chat: the server's Groq request is not the first privacy boundary.
  const freeFormBody = {
    message,
    context: typeof context?.currentDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(context.currentDate)
      ? { currentDate: context.currentDate }
      : {},
    conversationHistory: sanitizeConversationHistory(conversationHistory),
  };

  let failReason = "The live AI couldn't be reached, so this was handled on your device.";
  try {
    // An actual timeout is terminal for this send: retrying it can double the
    // wait and risks acting on a late first response. Network/502 failures may
    // still retry once through fetchWithTimeoutAndRetry.
    const shouldRetryTimeout = false;
    const res = await fetchWithTimeoutAndRetry("/api/agent", {
      method: "POST",
      headers: customHeaders,
      body: JSON.stringify(freeForm ? freeFormBody : {
        message,
        context: { ...context, ...customContext, provider },
        conversationHistory,
        provider,
      }),
    }, attemptTimeoutMs, AGENT_ATTEMPTS - 1, { retryOnTimeout: shouldRetryTimeout, retryStatuses: [502, 503], backoffMs: AGENT_RETRY_DELAYS_MS, onRetry });

    if (res.ok) {
      const data: AgentResult = await readJsonWithin<AgentResult>(res, 15000);
      const hasSlip = !!((data as any).entry) || !!((data as any).entries && (data as any).entries.length) || !!((data as any).plannedEvents && (data as any).plannedEvents.length) || !!((data as any).planOverlaps && (data as any).planOverlaps.length)
      const blankLive = !(data.message || '').trim() && !hasSlip && !(data as any).needsClarification
      if (blankLive) return timeoutResult("The AI returned no usable answer. Try again — nothing was logged or changed.");

      return { ...data, isOfflineFallback: false };
    }

    if (res.status === 503 && !customContext.customApiKey && !context?.customApiKey) {
      const errorData = await res.json().catch(() => ({}));
      if (errorData.code === "AI_NOT_CONFIGURED") return {
        message: AI_KEY_REQUIRED_MESSAGE, entry: null, entries: [], plannedEvents: [], needsClarification: false,
        activityTrail: [], toolCalls: [], mode: "offline", modeReason: "No API key configured on server",
        usedLiveModel: false, isOfflineFallback: false, canRetryLive: false,
      } as ClientAgentResult;
    }

    // Rate Limit / Credit Cap Handler (Friendly UI Notification)
    if (res.status === 429) {
      const errData = await res.json().catch(() => ({}));
      const friendlyMsg = errData.error || "Demo limit reached, try again in a minute.";
      const retryContext = compactContextForRateRetry(context);
      const retry = await fetchWithTimeoutAndRetry("/api/agent", {
        method: "POST",
        headers: customHeaders,
        body: JSON.stringify(freeForm ? freeFormBody : {
          message,
          context: { ...retryContext, ...customContext, provider },
          conversationHistory: conversationHistory.slice(-4),
          provider,
        }),
      }, attemptTimeoutMs, 0);
      if (retry.ok) {
        const data = await readJsonWithin<AgentResult>(retry, 15000);
        return {
          ...data,
          isOfflineFallback: false,
          activityTrail: [
            ...(data.activityTrail || []),
            { step: "Compact retry", detail: "Retried once with less context after a rate limit", status: "done" },
          ],
        };
      }
      return {
        message: `⚠️ ${friendlyMsg}`,
        needsClarification: false,
        activityTrail: [
          { step: "Demo Credit Protection", detail: friendlyMsg, status: "clarify" },
        ],
        rateLimited: true,
        isOfflineFallback: true,
      };
    }
    if (!res.ok) failReason = `The live AI returned an error (${res.status}), so this was handled on your device.`;
  } catch (err: any) {
    console.warn("Backend /api/agent unavailable after " + AGENT_ATTEMPTS + " attempts, running on-device deterministic rules engine.");
    if (err && err.name === "AbortError") return timeoutOrSafeCorrection(message, context);
    failReason = err && err.name === "AbortError"
      ? "The live AI took too long to answer, so this was handled on your device."
      : "The live AI couldn't be reached, so this was handled on your device.";
  }

  // Pure on-device deterministic rules fallback
  if (isFreeFormChat(message, context, conversationHistory)) {
    return {
      message: `${failReason} Please try again.`, entry: null, entries: [], plannedEvents: [], needsClarification: false,
      activityTrail: [], toolCalls: [], mode: "offline", modeReason: "AI server unavailable",
      usedLiveModel: false, isOfflineFallback: true, fallbackReason: failReason, canRetryLive: true,
    } as ClientAgentResult;
  }
  const noKey = !(context?.customApiKey || userAi?.apiKey);
  if (noKey) {
    const local = noKeyOnDeviceResult(message, context, conversationHistory);
    if (local.message === AI_KEY_REQUIRED_MESSAGE) {
      return {
        ...local,
        message: `${failReason} If the server has no default key, you can add your own API key in Settings.`,
        modeReason: "AI server unavailable",
        isOfflineFallback: true,
        fallbackReason: failReason,
        canRetryLive: true,
      };
    }
  }
  const fb = onDeviceFallback(message, { ...context, provider, conversationHistory }, failReason);
  fb.activityTrail = [...(fb.activityTrail || []), { step: "Retry", detail: "Live AI unreachable after " + AGENT_ATTEMPTS + " attempts; using on-device rules", status: "done" }];
  return fb;
}

export async function analyzeDiaryPhoto(
  imageFile: File,
): Promise<VisionDiaryResult> {
  const reader = new FileReader();
  const base64Promise = new Promise<string>((resolve, reject) => {
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(imageFile);
  });

  const imageBase64 = await base64Promise;
  const res = await fetchWithTimeoutAndRetry("/api/vision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64,
      mimeType: imageFile.type || "image/jpeg",
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Vision extraction failed: ${res.status} ${err}`);
  }

  return res.json();
}
