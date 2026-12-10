import React, { useState, useEffect } from "react";
import { useCycle } from "../context/CycleContext";
import { PageHeader } from "../components/PageHeader";
import { PrivacySettings } from "../components/PrivacySettings";
import { getWatchdogActivations } from "../../../ai/frontend/aiClient";
import { loadLandmarkPacks, type LandmarkPackPrefs } from "../lib/landmarkPacks";
import {
  loadUserAiSettings,
  saveUserAiSettings,
  testAiConnection,
  fetchAvailableModels,
  normalizeModelId,
  PROVIDER_PRESETS,
  type AiProviderType,
  type UserAiSettings,
  type VoiceEngineType,
} from "../lib/aiProvider";
import { isWebSpeechSupported } from "../lib/webSpeech";

export function SettingsPage() {
  const { data, stats } = useCycle();

  // BYOK (Bring Your Own Key) Settings State
  const [aiSettings, setAiSettings] = useState<UserAiSettings>(() => loadUserAiSettings());
  const [showApiKey, setShowApiKey] = useState(false);
  const [testResult, setTestResult] = useState<{ testing: boolean; message: string; success?: boolean } | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const [activeDocTab, setActiveDocTab] = useState<"models" | "guardrail" | "landmarks" | "privacy">("models");
  const [landmarkPacks, setLandmarkPacks] = useState<LandmarkPackPrefs>(() => loadLandmarkPacks());
  const toggleLandmarkPack = (pack: "global" | "india", enabled: boolean) => {
    const next = { ...landmarkPacks, [pack]: enabled };
    setLandmarkPacks(next);
    try {
      localStorage.setItem("feather_landmark_packs", JSON.stringify(next));
    } catch {}
  };

  const [fetchedModels, setFetchedModels] = useState<string[] | null>(null);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [fetchModelsMsg, setFetchModelsMsg] = useState<string | null>(null);

  const handleProviderSelect = (p: AiProviderType) => {
    const preset = PROVIDER_PRESETS[p];
    const next: UserAiSettings = {
      ...aiSettings,
      provider: p,
      baseUrl: preset.baseUrl || aiSettings.baseUrl,
      model: preset.defaultModel || aiSettings.model,
    };
    setAiSettings(next);
    saveUserAiSettings(next);
    setTestResult(null);
    setFetchedModels(null);
    setFetchModelsMsg(null);
  };

  const handleSaveSettings = () => {
    const cleaned = { ...aiSettings, model: normalizeModelId(aiSettings.model) };
    setAiSettings(cleaned);
    saveUserAiSettings(cleaned);
    setSaveToast("AI settings saved on this device.");
    setTimeout(() => setSaveToast(null), 3000);
  };

  const handleTestConnection = async () => {
    const cleaned = { ...aiSettings, model: normalizeModelId(aiSettings.model) };
    setAiSettings(cleaned);
    saveUserAiSettings(cleaned);
    setTestResult({ testing: true, message: "Testing connection..." });
    const res = await testAiConnection(cleaned);
    setTestResult({ testing: false, message: res.message, success: res.success });
  };

  const handleFetchModels = async () => {
    if (!aiSettings.apiKey.trim()) {
      setFetchModelsMsg("Please enter your API key first.");
      return;
    }
    setIsFetchingModels(true);
    setFetchModelsMsg(null);
    const res = await fetchAvailableModels(aiSettings);
    setIsFetchingModels(false);
    if (res.success && res.models.length > 0) {
      setFetchedModels(res.models);
      setFetchModelsMsg(`Found ${res.models.length} models for your key:`);
    } else {
      setFetchModelsMsg(res.error || "Could not fetch models. Check key or endpoint.");
    }
  };

  const handleVoiceEngineChange = (engine: VoiceEngineType) => {
    const next = { ...aiSettings, voiceEngine: engine };
    setAiSettings(next);
    saveUserAiSettings(next);
  };

  const webSpeechAvail = isWebSpeechSupported();

  return (
    <div className="fe2-settings-screen space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Optional provider key, Speech Engine, Privacy, and Landmarks."
      />

      {/* Bring Your Own API Key (BYOK) Configuration */}
      <div className="liquid-glass-card rounded-[24px] p-6 space-y-5 shadow-sm">
        <div className="border-b border-stone-200/50 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="font-sans text-xs font-semibold text-violet-700 block">
              AI Intelligence &amp; Model Setup
            </span>
            <h3 className="font-serif text-lg font-semibold text-stone-900">
              Optional: use your own AI key
            </h3>
          </div>
          <span className="text-[11px] font-sans px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/60 inline-flex items-center gap-1.5 self-start sm:self-auto">
            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Keys saved only in this browser
          </span>
        </div>

        <p className="text-xs text-stone-600 leading-relaxed">
          Free-form chat uses Feather&apos;s server Groq key when available; you do not need to enter a key here. If you prefer your own key, select a supported provider below. Logging and calendar checks stay on this device.
        </p>

        {/* Provider Presets */}
        <div className="space-y-2">
          <label className="font-sans text-xs font-semibold text-stone-900 block">
            Select AI Provider
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-sans">
            {(Object.keys(PROVIDER_PRESETS) as AiProviderType[]).map((pKey) => {
              const p = PROVIDER_PRESETS[pKey];
              const isSelected = aiSettings.provider === pKey;
              return (
                <button
                  key={pKey}
                  type="button"
                  onClick={() => handleProviderSelect(pKey)}
                  className={`p-3 rounded-[16px] text-left border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-white/95 border-violet-500 ring-2 ring-violet-200/50 shadow-sm"
                      : "bg-white/50 border-stone-200/70 hover:bg-white/70"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900 block truncate">{p.name.split(" ")[0]}</span>
                    {isSelected && (
                      <span className="text-[10px] bg-violet-100 text-violet-800 font-bold px-2 py-0.5 rounded-full">
                        Active
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-stone-500 block truncate mt-0.5">
                    {isSelected && aiSettings.model ? aiSettings.model : (p.defaultModel || "Custom model")}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-stone-500 italic mt-1">
            {PROVIDER_PRESETS[aiSettings.provider]?.note}
          </p>
        </div>

        {/* API Key Input */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-sans">
            <label htmlFor="feather-api-key" className="font-semibold text-stone-900">
              API Key ({PROVIDER_PRESETS[aiSettings.provider]?.name.split(" ")[0]})
            </label>
            {PROVIDER_PRESETS[aiSettings.provider]?.keyHelpUrl && (
              <a
                href={PROVIDER_PRESETS[aiSettings.provider].keyHelpUrl}
                target="_blank"
                rel="noreferrer"
                className="text-violet-700 hover:text-violet-900 underline text-[11px]"
              >
                Get API key here &rarr;
              </a>
            )}
          </div>
          <div className="relative">
            <input
              id="feather-api-key"
              type={showApiKey ? "text" : "password"}
              value={aiSettings.apiKey}
              onChange={(e) => setAiSettings({ ...aiSettings, apiKey: e.target.value })}
              placeholder={aiSettings.provider === "groq" ? "gsk_..." : aiSettings.provider === "grok" ? "xai-..." : "sk-..."}
              className="w-full font-mono text-xs border border-stone-300 rounded-xl px-3.5 py-2.5 pr-20 bg-white/90 focus:outline-none focus:ring-2 focus:ring-violet-400"
            />
            <button
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-sans font-semibold text-stone-600 px-2 py-1 hover:text-stone-900"
            >
              {showApiKey ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        {/* Advanced Endpoint & Model Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-sans pt-1">
          <div className="space-y-1">
            <label className="font-semibold text-stone-800 text-[11px] block">
              Base URL (OpenAI-Compatible /chat/completions)
            </label>
            <input
              type="text"
              value={aiSettings.baseUrl}
              onChange={(e) => setAiSettings({ ...aiSettings, baseUrl: e.target.value })}
              placeholder="https://api.groq.com/openai/v1"
              className="w-full font-mono text-xs border border-stone-200 rounded-xl px-3 py-2 bg-white/70"
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-stone-800 text-[11px] block">
                Model ID
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleFetchModels}
                  disabled={isFetchingModels || !aiSettings.apiKey.trim()}
                  className="text-[10px] text-violet-700 hover:text-violet-900 font-semibold underline disabled:opacity-40 cursor-pointer"
                >
                  {isFetchingModels ? "Fetching models..." : "Fetch Available Models from Key"}
                </button>
                <span className="text-[10px] text-emerald-700 font-medium">Free Tier Compatible</span>
              </div>
            </div>
            <input
              type="text"
              value={aiSettings.model}
              onChange={(e) => {
                const clean = normalizeModelId(e.target.value);
                const next = { ...aiSettings, model: clean };
                setAiSettings(next);
                saveUserAiSettings(next);
              }}
              placeholder={PROVIDER_PRESETS[aiSettings.provider]?.defaultModel || "llama-3.3-70b-versatile"}
              className="w-full font-mono text-xs border border-stone-200 rounded-xl px-3 py-2 bg-white/70"
            />
            {fetchModelsMsg && (
              <p className="text-[10px] text-stone-600 pt-0.5">{fetchModelsMsg}</p>
            )}
            {/* Fetched models from key */}
            {fetchedModels && fetchedModels.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 max-h-36 overflow-y-auto p-1.5 rounded-xl bg-violet-50/40 border border-violet-100">
                {fetchedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      const clean = normalizeModelId(m);
                      const next = { ...aiSettings, model: clean };
                      setAiSettings(next);
                      saveUserAiSettings(next);
                    }}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono transition-all cursor-pointer ${
                      aiSettings.model === m
                        ? "bg-violet-700 text-white font-bold shadow-2xs"
                        : "bg-white/90 text-stone-700 border border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
            {/* Standard preset free models if no models fetched yet */}
            {(!fetchedModels || fetchedModels.length === 0) && PROVIDER_PRESETS[aiSettings.provider]?.freeModels && PROVIDER_PRESETS[aiSettings.provider].freeModels!.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] text-stone-500">Suggested free models:</span>
                {PROVIDER_PRESETS[aiSettings.provider].freeModels!.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      const clean = normalizeModelId(m);
                      const next = { ...aiSettings, model: clean };
                      setAiSettings(next);
                      saveUserAiSettings(next);
                    }}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono transition-all cursor-pointer ${
                      aiSettings.model === m
                        ? "bg-violet-700 text-white font-bold shadow-2xs"
                        : "bg-white/80 text-stone-700 border border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleSaveSettings}
            className="liquid-glass-button rounded-full px-5 py-2 min-h-[44px] text-xs font-semibold cursor-pointer shadow-sm"
          >
            Save AI Settings
          </button>
          <button
            type="button"
            disabled={testResult?.testing || !aiSettings.apiKey}
            onClick={handleTestConnection}
            className="liquid-glass-pill rounded-full px-4 py-2 min-h-[44px] text-xs font-semibold text-stone-800 disabled:opacity-50 cursor-pointer shadow-2xs"
          >
            {testResult?.testing ? "Testing..." : "Test Connection"}
          </button>
          {aiSettings.apiKey && (
            <button
              type="button"
              onClick={() => {
                const next = { ...aiSettings, apiKey: "" };
                setAiSettings(next);
                saveUserAiSettings(next);
                setTestResult(null);
              }}
              className="text-stone-500 hover:text-rose-600 text-xs px-2 py-1"
            >
              Clear Key
            </button>
          )}
        </div>

        {saveToast && (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            ✓ {saveToast}
          </p>
        )}

        {testResult && (
          <div className={`text-xs rounded-xl p-3 border ${testResult.success ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-rose-50 text-rose-800 border-rose-200"}`}>
            <p className="font-semibold">{testResult.success ? "✓ Connection Successful" : "✗ Connection Failed"}</p>
            <p className="text-[11px] mt-0.5">{testResult.message}</p>
          </div>
        )}
      </div>

      {/* Speech-to-Text Recognition Engine */}
      <div className="liquid-glass-card rounded-[24px] p-6 space-y-4 shadow-sm">
        <div className="border-b border-stone-200/50 pb-3">
          <span className="font-sans text-xs font-semibold text-violet-700 block">
            Speech Recognition Engine
          </span>
          <h3 className="font-serif text-lg font-semibold text-stone-900">
            Voice Transcription Configuration
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-sans">
          {/* Web Speech API */}
          <div
            onClick={() => handleVoiceEngineChange("web_speech")}
            className={`p-4 rounded-[18px] border transition-all cursor-pointer ${
              aiSettings.voiceEngine === "web_speech"
                ? "bg-white/95 border-violet-500 ring-2 ring-violet-200/50 shadow-sm"
                : "bg-white/50 border-stone-200/70 hover:bg-white/70"
            }`}
          >
            <div className="flex items-center justify-between pb-1">
              <span className="font-semibold text-stone-900">Browser Native Web Speech</span>
              {aiSettings.voiceEngine === "web_speech" && (
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                  Recommended
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-600 leading-relaxed">
              100% Free &amp; Instant. Streams speech-to-text in real time on your device with 0ms upload latency. Zero server API calls.
            </p>
            <div className="mt-2 text-[10px] text-stone-500 flex items-center gap-1">
              {webSpeechAvail ? (
                <span className="text-emerald-700 font-medium">✓ Supported in your browser</span>
              ) : (
                <span className="text-amber-700 font-medium">⚠️ Not detected in current browser</span>
              )}
            </div>
          </div>

          {/* Cloud Audio API */}
          <div
            onClick={() => handleVoiceEngineChange("cloud")}
            className={`p-4 rounded-[18px] border transition-all cursor-pointer ${
              aiSettings.voiceEngine === "cloud"
                ? "bg-white/95 border-violet-500 ring-2 ring-violet-200/50 shadow-sm"
                : "bg-white/50 border-stone-200/70 hover:bg-white/70"
            }`}
          >
            <div className="flex items-center justify-between pb-1">
              <span className="font-semibold text-stone-900">Cloud Audio Upload (WAV)</span>
              {aiSettings.voiceEngine === "cloud" && (
                <span className="text-[10px] bg-violet-100 text-violet-800 font-bold px-2 py-0.5 rounded-full">
                  Active
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-600 leading-relaxed">
              Records 24kHz mono PCM WAV and uploads to `/api/transcribe` (Meta Muse Voice Transcribe). Audio leaves device for transcription.
            </p>
          </div>
        </div>
      </div>

      <PrivacySettings />
      <DiagnosticsPanel />
      <DemoModePanel />

      <div className="liquid-glass-card rounded-[24px] p-6 space-y-4 shadow-sm">
        <h3 className="font-serif text-lg font-semibold text-stone-900">Landmark packs</h3>
        <p className="text-xs text-stone-600">Landmarks used for date recall. Also supports live internet searches for any festival or life event worldwide.</p>
        {(["global", "india"] as const).map((pack) => (
          <label key={pack} className="flex items-center justify-between gap-3 text-xs capitalize">
            <span>{pack} landmarks</span>
            <input type="checkbox" checked={landmarkPacks[pack]} onChange={(e) => toggleLandmarkPack(pack, e.target.checked)} className="size-5" />
          </label>
        ))}
      </div>

      <div className="liquid-glass-card rounded-[24px] p-6 space-y-3 shadow-sm">
        <h3 className="font-serif text-lg font-semibold text-stone-900">Calendar assistant consent</h3>
        <label className="flex items-center justify-between gap-3 text-xs">
          <span>Matching event titles are sent to the model only when you mention them. Personal events are stored on this device.</span>
          <input
            type="checkbox"
            className="size-5"
            defaultChecked={typeof localStorage !== "undefined" && localStorage.getItem("feather_allow_matched_events") === "true"}
            onChange={(e) => {
              try {
                localStorage.setItem("feather_allow_matched_events", e.target.checked ? "true" : "false");
              } catch {}
            }}
          />
        </label>
        <button
          type="button"
          className="liquid-glass-button rounded-full px-4 py-2 min-h-[44px] text-xs"
          onClick={async () => {
            const { loadEvents } = await import("../lib/events");
            const { buildCycleCalendarICS } = await import("../lib/ics");
            const blob = new Blob([buildCycleCalendarICS(data.periods, stats, loadEvents(), "Private")], { type: "text/calendar" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "feather-calendar.ics";
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          Download my cycle calendar (.ics)
        </button>
        <p className="text-[11px] text-stone-500">Warning: calendar apps may sync these titles to other people or devices. Default title is “Private”.</p>
      </div>

      {/* Developer Architecture & System Docs (Tabs) */}
      <div className="liquid-glass-card rounded-[24px] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-stone-200/50 pb-3 gap-3">
          <div>
            <span className="font-sans text-xs font-semibold text-violet-700 block">
              Technical Documentation
            </span>
            <h3 className="font-serif text-lg font-semibold text-stone-900">
              System Architecture &amp; Capabilities
            </h3>
          </div>

          <div className="w-full sm:w-auto overflow-x-auto no-scrollbar py-0.5">
            <div className="inline-flex rounded-full liquid-glass-pill p-1 gap-1 min-w-max">
              {[
                { id: "models", label: "Pipeline" },
                { id: "guardrail", label: "Guardrails" },
                { id: "landmarks", label: "Landmark Engine" },
                { id: "privacy", label: "Privacy" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveDocTab(tab.id as any)}
                  className={`px-3 py-1 rounded-full text-xs font-sans font-semibold cursor-pointer transition-all whitespace-nowrap ${
                    activeDocTab === tab.id
                      ? "liquid-glass-button text-stone-900 shadow-xs font-bold"
                      : "text-stone-600 hover:text-stone-950"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tab Content */}
        <div className="text-xs font-sans text-stone-700 space-y-3 pt-1">
          {activeDocTab === "models" && (
            <div className="space-y-2">
              <h4 className="font-bold text-stone-900">Multi-Model &amp; Autonomous Pipeline:</h4>
              <ol className="list-decimal list-inside space-y-1 pl-1 text-[11px] leading-relaxed">
                <li><strong>Voice Processing:</strong> Real-time on-device Web Speech API or Cloud ASR.</li>
                <li><strong>Agentic Tools:</strong> Connects to Groq, Grok, OpenAI, Gemini, or Meta with tools: <code>milestone_lookup</code>, <code>search_internet_landmark</code>, <code>manage_calendar_events</code>, <code>query_chronicle</code>, and <code>log_entry</code>.</li>
                <li><strong>Zero-Cloud Deterministic Fallback:</strong> Always runs on-device rules engine if API is unreachable.</li>
              </ol>
            </div>
          )}

          {activeDocTab === "guardrail" && (
            <div className="space-y-2">
              <h4 className="font-bold text-stone-900">Two-Layer Medical Safety Defense:</h4>
              <p className="text-[11px] leading-relaxed">
                Whenever a user seeks diagnosis, medical advice, medication suitability, or delay causes, Feather intercepts the query with the fixed refusal:
              </p>
              <blockquote className="border-l-2 border-violet-500 pl-3 py-1 italic bg-stone-50 rounded-r-lg text-stone-800 text-[11px]">
                "I can only help with logging and planning. For health questions, please talk to a doctor."
              </blockquote>
            </div>
          )}

          {activeDocTab === "landmarks" && (
            <div className="space-y-2">
              <h4 className="font-bold text-stone-900">Deterministic Landmark Arithmetic + Web Discovery:</h4>
              <p className="text-[11px] leading-relaxed">
                Universal calendar milestones (New Year's, Valentine's Day, International Women's Day, Diwali, Onam, Vishu) are resolved with exact date arithmetic, while any unlisted event is resolved via live web landmark search.
              </p>
            </div>
          )}

          {activeDocTab === "privacy" && (
            <div className="space-y-2">
              <h4 className="font-bold text-stone-900">On-Device Vault:</h4>
              <p className="text-[11px] leading-relaxed">
                All cycle entries, notes, and symptoms live strictly in your browser's local storage. Zero database, zero tracking.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DiagnosticsPanel() {
  const [health, setHealth] = useState<any>(null);
  const [test, setTest] = useState<string>("");
  const buildId = typeof window !== "undefined" ? (window as any).__FEATHER_BUILD_ID__ : null;
  const load = async () => {
    try {
      const r = await fetch("/api/health");
      setHealth(await r.json());
    } catch {
      setHealth({ error: "No network or API unavailable" });
    }
  };
  const [sessionCalls, setSessionCalls] = useState(() => {
    try {
      return typeof sessionStorage !== "undefined"
        ? parseInt(sessionStorage.getItem("feather_session_api_calls") || "0", 10) || 0
        : 0;
    } catch {
      return 0;
    }
  });
  const MAX_TEST_CALLS = 500;

  useEffect(() => {
    const handler = () => {
      try {
        const val =
          typeof sessionStorage !== "undefined"
            ? parseInt(sessionStorage.getItem("feather_session_api_calls") || "0", 10) || 0
            : 0;
        setSessionCalls(val);
      } catch {}
    };
    window.addEventListener("feather_api_call_made", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("feather_api_call_made", handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  const testMeta = async () => {
    if (sessionCalls >= MAX_TEST_CALLS) {
      setTest(`API call cap reached (${MAX_TEST_CALLS} this session). Click Reset count below or close tab.`);
      return;
    }
    const t0 = performance.now();
    setTest("Testing...");
    try {
      try {
        const next = sessionCalls + 1;
        sessionStorage.setItem("feather_session_api_calls", String(next));
        window.dispatchEvent(new CustomEvent("feather_api_call_made", { detail: next }));
      } catch {}
      const r = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "hello", context: { currentDate: new Date().toLocaleDateString("en-CA") } }),
      });
      setTest(
        r.ok
          ? `Success (${Math.round(performance.now() - t0)} ms)`
          : r.status === 429
          ? "Rate limit (429) — try again later"
          : `Error ${r.status} (${Math.round(performance.now() - t0)} ms)`,
      );
    } catch {
      setTest("No network — check your connection and try again");
    }
  };

  const handleResetSessionCalls = () => {
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.removeItem("feather_session_api_calls");
      }
      setSessionCalls(0);
      window.dispatchEvent(new CustomEvent("feather_api_call_made", { detail: 0 }));
    } catch {}
  };

  return (
    <div className="liquid-glass-card rounded-[24px] p-6 space-y-3 shadow-sm">
      <h3 className="font-serif text-lg font-semibold">Diagnostics</h3>
      <p className="text-[11px] text-stone-500">Build: {buildId ?? "local"}</p>
      <button type="button" onClick={load} className="liquid-glass-button rounded-full px-4 min-h-[44px] text-xs">
        Check /api/health
      </button>
      {health && <pre className="text-[11px] whitespace-pre-wrap">{JSON.stringify(health, null, 2)}</pre>}
      <button type="button" onClick={testMeta} className="liquid-glass-pill rounded-full px-4 min-h-[44px] text-xs">
        Test connection
      </button>
      {test && <p role="status" className="text-xs">{test}</p>}
      <div className="flex items-center gap-3">
        <p className="text-[11px] text-stone-500">
          API calls made this session: {sessionCalls} / {MAX_TEST_CALLS}
        </p>
        {sessionCalls > 0 && (
          <button
            type="button"
            onClick={handleResetSessionCalls}
            className="text-[11px] text-violet-700 hover:text-violet-900 underline font-medium cursor-pointer"
          >
            Reset count
          </button>
        )}
      </div>
      <p className="text-[11px] text-stone-500" data-testid="watchdog-count">
        Send watchdog activations: {getWatchdogActivations()}
      </p>
    </div>
  );
}

function DemoModePanel() {
  const { isDemoActive, loadDemo, clearDemo } = useCycle();
  return (
    <div className="liquid-glass-card rounded-[24px] p-6 space-y-3 shadow-sm">
      <h3 className="font-serif text-lg font-semibold">Demo Mode</h3>
      <p className="text-xs text-stone-600">
        Uses a separate fictional data namespace (feather_demo_v1). Your real vault is untouched.
      </p>
      {isDemoActive ? (
        <button type="button" onClick={clearDemo} className="liquid-glass-button rounded-full px-4 min-h-[44px] text-xs">
          Exit demo
        </button>
      ) : (
        <button type="button" onClick={loadDemo} className="liquid-glass-button rounded-full px-4 min-h-[44px] text-xs">
          Try Demo
        </button>
      )}
    </div>
  );
}
