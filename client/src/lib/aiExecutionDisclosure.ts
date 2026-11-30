export interface AiExecutionState {
  mode?: string | null;
  usedLiveModel?: boolean;
  isOfflineFallback?: boolean;
  canRetryLive?: boolean;
  modeReason?: string | null;
}

export interface AiExecutionDisclosure {
  label: string;
  replySuffix: string | null;
}

/** Display the execution path that produced the current answer, never the
 * configured provider alone. This keeps a keyless/device reply from looking
 * like a live model response. */
export function describeAiExecution(state: AiExecutionState | null | undefined, hasUserKey: boolean, providerModel = ""): AiExecutionDisclosure {
  const live = state?.mode === "live" && state.usedLiveModel !== false && !state.isOfflineFallback;
  if (live && /server groq key/i.test(state?.modeReason || "")) {
    return { label: "Live AI available — server Groq key", replySuffix: null };
  }
  if (live) return { label: providerModel ? `Active: ${providerModel}` : "Live AI active", replySuffix: null };
  if (state?.isOfflineFallback || state?.canRetryLive || /timed out|couldn't be reached|API error/i.test(state?.modeReason || "")) {
    return { label: "Offline answers — live AI unavailable", replySuffix: "On-device fallback — the live AI could not be reached." };
  }
  if (!hasUserKey || /no API key configured/i.test(state?.modeReason || "")) {
    return { label: "Offline answers — no API key set", replySuffix: "On-device answer — no API key is set." };
  }
  return { label: state ? "On-device answer — live AI not used" : (providerModel ? `Key ready: ${providerModel}` : "AI key not set"), replySuffix: null };
}
