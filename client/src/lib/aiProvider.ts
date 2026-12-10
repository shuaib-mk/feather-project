// Bring Your Own Key (BYOK) provider configuration for Feather.
// Stored strictly on-device in localStorage (zero server database).

export type AiProviderType = "groq" | "gemini" | "openrouter" | "grok" | "openai" | "meta" | "custom";
export type VoiceEngineType = "web_speech" | "cloud";

export interface ProviderPreset {
  name: string;
  baseUrl: string;
  defaultModel: string;
  freeModels?: string[];
  note: string;
  keyHelpUrl: string;
}

export const PROVIDER_PRESETS: Record<AiProviderType, ProviderPreset> = {
  groq: {
    name: "Groq (Free Tier — Ultra-Fast)",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    freeModels: [
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "qwen-2.5-32b",
      "deepseek-r1-distill-llama-70b",
      "gemma2-9b-it",
    ],
    note: "100% Free on Groq. Ultra-fast (~500 tokens/sec) with native tool calling.",
    keyHelpUrl: "https://console.groq.com/keys",
  },
  gemini: {
    name: "Google Gemini (Free Tier)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-1.5-flash",
    freeModels: ["gemini-1.5-flash", "gemini-2.0-flash"],
    note: "100% Free Google AI Studio key (15 RPM / 1M TPM free tool calling).",
    keyHelpUrl: "https://aistudio.google.com/app/apikey",
  },
  openrouter: {
    name: "OpenRouter (Free Models)",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "meta-llama/llama-3.1-8b-instruct:free",
    freeModels: [
      "meta-llama/llama-3.1-8b-instruct:free",
      "google/gemini-2.0-flash-exp:free",
      "deepseek/deepseek-r1:free",
    ],
    note: "Free tier models with zero cost on OpenRouter.",
    keyHelpUrl: "https://openrouter.ai/keys",
  },
  grok: {
    name: "Grok AI (xAI)",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-beta",
    freeModels: ["grok-beta"],
    note: "xAI models with reasoning and tool calling ($25 monthly free credits).",
    keyHelpUrl: "https://console.x.ai/",
  },
  openai: {
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    freeModels: ["gpt-4o-mini"],
    note: "Cost-effective OpenAI mini model for starter credits.",
    keyHelpUrl: "https://platform.openai.com/api-keys",
  },
  meta: {
    name: "Hosted Meta Model (Default)",
    baseUrl: "https://api.meta.ai/v1",
    defaultModel: "muse-spark-1.3",
    freeModels: ["muse-spark-1.3"],
    note: "Feather default cloud endpoint.",
    keyHelpUrl: "https://api.meta.ai/",
  },
  custom: {
    name: "Custom OpenAI-Compatible Endpoint",
    baseUrl: "",
    defaultModel: "",
    freeModels: [],
    note: "HTTPS endpoints must be approved by the server operator through ALLOWED_AI_HOSTS and support /chat/completions with tools.",
    keyHelpUrl: "",
  },
};

export interface UserAiSettings {
  provider: AiProviderType;
  apiKey: string;
  baseUrl: string;
  model: string;
  voiceEngine: VoiceEngineType;
}

const STORAGE_KEYS = {
  provider: "feather_custom_provider",
  apiKey: "feather_custom_api_key",
  baseUrl: "feather_custom_base_url",
  model: "feather_custom_model",
  voiceEngine: "feather_voice_engine",
};

export function loadUserAiSettings(): UserAiSettings {
  if (typeof window === "undefined" || !window.localStorage) {
    return {
      provider: "groq",
      apiKey: "",
      baseUrl: PROVIDER_PRESETS.groq.baseUrl,
      model: PROVIDER_PRESETS.groq.defaultModel,
      voiceEngine: "web_speech",
    };
  }

  try {
    const provider = (localStorage.getItem(STORAGE_KEYS.provider) as AiProviderType) || "groq";
    const apiKey = localStorage.getItem(STORAGE_KEYS.apiKey) || "";
    const preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.groq;
    const baseUrl = localStorage.getItem(STORAGE_KEYS.baseUrl) || preset.baseUrl;
    const model = localStorage.getItem(STORAGE_KEYS.model) || preset.defaultModel;
    const voiceEngine = (localStorage.getItem(STORAGE_KEYS.voiceEngine) as VoiceEngineType) || "web_speech";

    return { provider, apiKey, baseUrl, model, voiceEngine };
  } catch {
    return {
      provider: "groq",
      apiKey: "",
      baseUrl: PROVIDER_PRESETS.groq.baseUrl,
      model: PROVIDER_PRESETS.groq.defaultModel,
      voiceEngine: "web_speech",
    };
  }
}

export function normalizeModelId(model: string | null | undefined): string {
  if (!model) return "";
  return model
    .trim()
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-") // normalize unicode en-dash, em-dash, minus to standard ASCII '-'
    .replace(/\s+/g, ""); // strip accidental internal whitespace
}

export function saveUserAiSettings(settings: UserAiSettings): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const cleanModel = normalizeModelId(settings.model);
    localStorage.setItem(STORAGE_KEYS.provider, settings.provider);
    localStorage.setItem(STORAGE_KEYS.apiKey, settings.apiKey.trim());
    localStorage.setItem(STORAGE_KEYS.baseUrl, settings.baseUrl.trim());
    localStorage.setItem(STORAGE_KEYS.model, cleanModel);
    localStorage.setItem(STORAGE_KEYS.voiceEngine, settings.voiceEngine);
    window.dispatchEvent(new CustomEvent("feather_ai_settings_changed", { detail: { ...settings, model: cleanModel } }));
  } catch {
    // ignore
  }
}

export async function fetchAvailableModels(settings: UserAiSettings): Promise<{ success: boolean; models: string[]; error?: string }> {
  if (!settings.apiKey || !settings.apiKey.trim()) {
    return { success: false, models: [], error: "Please enter an API key first." };
  }
  const preset = PROVIDER_PRESETS[settings.provider] || PROVIDER_PRESETS.groq;
  const baseUrl = (settings.baseUrl || preset.baseUrl).replace(/\/+$/, "");
  const endpoint = `${baseUrl}/models`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(endpoint, {
      method: "GET",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${settings.apiKey.trim()}`,
        ...(settings.provider === "openrouter" ? { "HTTP-Referer": "https://feather.app", "X-Title": "Feather" } : {}),
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { success: false, models: [], error: `Provider returned HTTP ${res.status}. Check the key and endpoint.` };
    }
    const data = await res.json();
    if (data && Array.isArray(data.data)) {
      const ids: string[] = data.data
        .map((m: any) => m.id)
        .filter((id: any) => typeof id === "string" && !id.includes("whisper") && !id.includes("tts") && !id.includes("guard"))
        .sort();
      return { success: true, models: ids };
    }
    return { success: false, models: [], error: "No models returned by API." };
  } catch (err: any) {
    clearTimeout(timer);
    return { success: false, models: [], error: err.name === "AbortError" ? "Request timed out." : err.message || "Failed to fetch models" };
  }
}

export async function testAiConnection(settings: UserAiSettings): Promise<{ success: boolean; message: string }> {
  if (!settings.apiKey) {
    return { success: false, message: "Please enter an API key first." };
  }

  const preset = PROVIDER_PRESETS[settings.provider] || PROVIDER_PRESETS.groq;
  // Use a same-origin proxy for the capability probe: browser CORS policies can
  // differ by deployment domain even when both sites serve the same client bundle.
  try {
    if (settings.provider !== "custom") {
    const proxy = await fetch("/api/test-connection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: settings.apiKey.trim(), baseUrl: (settings.baseUrl || preset.baseUrl).replace(/\/+$/, ""), model: normalizeModelId(settings.model) || preset.defaultModel || "llama-3.3-70b-versatile", provider: settings.provider }),
    });
    if (proxy.status !== 404) {
      const result = await proxy.json().catch(() => ({}));
      return { success: Boolean(result.success), message: result.message || result.error || "Connection test failed." };
    }
    }
  } catch {
    // Local dev servers without the serverless route keep using the browser probe below.
  }
  const endpoint = `${(settings.baseUrl || preset.baseUrl).replace(/\/+$/, "")}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  const modelToUse = normalizeModelId(settings.model) || preset.defaultModel || "llama-3.3-70b-versatile";

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey.trim()}`,
        ...(settings.provider === "openrouter" ? { "HTTP-Referer": "https://feather.app", "X-Title": "Feather" } : {}),
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelToUse,
        messages: [{ role: "user", content: "Call the capability probe tool once." }],
        tools: [{
          type: "function",
          function: {
            name: "feather_capability_probe",
            description: "Verifies that this model supports the tool-calling interface Feather needs.",
            parameters: { type: "object", properties: {}, additionalProperties: false },
          },
        }],
        // "required" is supported consistently across Groq reasoning models
        // and OpenAI-compatible providers. We still verify the returned name,
        // so a different or missing tool call fails this capability check.
        tool_choice: "required",
        temperature: 0,
        max_tokens: 256,
      }),
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json().catch(() => null);
      const calls = data?.choices?.[0]?.message?.tool_calls;
      const supportsTools = Array.isArray(calls) && calls.some((call: any) => call?.function?.name === "feather_capability_probe");
      if (!supportsTools) {
        return { success: false, message: `Connected to ${settings.provider}, but model ${modelToUse} did not return a tool call. Choose a model with OpenAI-compatible function calling.` };
      }
      return { success: true, message: `Connected successfully to ${settings.provider}; ${modelToUse} passed Feather's tool-calling check.` };
    }

    const errText = await res.text().catch(() => "");
    let detail = "";
    try {
      const parsed = JSON.parse(errText);
      detail = parsed?.error?.message || parsed?.error || "";
    } catch {
      detail = errText.slice(0, 100);
    }

    let hint = "";
    if (res.status === 404 && (detail.includes("does not exist") || detail.includes("access"))) {
      hint = ` Model '${modelToUse}' returned 404. You can select one of the supported models below (e.g. ${preset.freeModels?.join(", ") || preset.defaultModel}).`;
    }

    return {
      success: false,
      message: `API returned error ${res.status}: ${detail || res.statusText}.${hint}`,
    };
  } catch (err: any) {
    clearTimeout(timer);
    if (err.name === "AbortError") {
      return { success: false, message: "Connection timed out after 10 seconds." };
    }
    return {
      success: false,
      message: `Network error (check CORS or URL): ${err.message || String(err)}`,
    };
  }
}
