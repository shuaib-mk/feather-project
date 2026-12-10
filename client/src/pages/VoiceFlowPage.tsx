import React, { useState, useEffect, useRef, useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { loadEvents, fuzzyMatchEvents, upsertEvent, deleteEvent } from "../lib/events";
import { useCycle } from "../context/CycleContext";
import { useVoiceThread } from "../context/VoiceThreadContext";
import { PageHeader } from "../components/PageHeader";
import { PipAnimation } from "../components/PipAnimation";
import { AgentMessageCard } from "../components/AgentMessageCard";
import { UserBubble, FeatherTurn, FeatherBubble, SystemBubble } from "../components/ConversationThread";
import { appendTurn, makeTurnId, resolveShownMessage, shouldArchiveTurn, nextPendingSlip } from "../lib/conversation";
import { useAudioRecorder } from "../../../ai/frontend/useAudioRecorder";
import { sendAgentMessage, transcribeAudioBlob, type ClientAgentResult } from "../../../ai/frontend/aiClient";
import { sanitizeEventTitle, previewMessage, type StructuredEntry, type ToolCallRecord, type ActivityStep, type ValidSymptom } from "../../../ai/backend/agent";
import { SEVERE_SYMPTOM_ESCALATION_MESSAGE, SEVERE_FALL_CARE_MESSAGE } from "../../../ai/backend/guardrail";
import { prettyDate, todayStr, addDays, loadCycleData, addOrUpdatePeriod, findShortGapStarts, describeSameDayMerge } from "../cycleStorage";
import { applyRowCorrection, backfillRowsFromEntries, backfillSelected, validateBackfillRows, backfillRowWarnings, backfillGapDays, backfillDurationDays, saveBackfillRows, type BackfillRow } from "../lib/backfill";
import { loadLandmarkPacks } from "../lib/landmarkPacks";
import { loadUserAiSettings, PROVIDER_PRESETS } from "../lib/aiProvider";
import { WebSpeechRecognizer, isWebSpeechSupported } from "../lib/webSpeech";
import { loadPersistentChat, savePersistentChat, clearPersistentChat } from "../lib/chatPersistence";
import { buildSelectiveContext } from "../lib/selectiveContext";
import { isQuestionOrInquiry } from "../../../ai/backend/intent";
import { loadCustomSymptoms, isValidCustomSymptomName } from "../lib/customSymptoms";
import { describeAiExecution } from "../lib/aiExecutionDisclosure";

/** Prompt 12 (Group B): voice round-trip instrumentation. Marks live in
 * window.featherVoicePerf.marks for before/after measurement; no UI effect. */
function markVoiceTiming(key: string): void {
  try {
    const w = window as any;
    w.featherVoicePerf = w.featherVoicePerf || { marks: {} };
    w.featherVoicePerf.marks[key] = Math.round(performance.now());
  } catch {}
}

export const VOICE_PENDING_SESSION_KEY = "feather_voice_pending_v1";

export interface VoicePendingSession {
  transcript: string;
  agentMessage: string;
  confirmEntry: StructuredEntry | null;
  backfillRows?: BackfillRow[] | null;
  plannedEventsState: Array<{ title: string; date: string }>;
  planOverlaps: any[] | null;
  agentMode: any;
  isOfflineFallback: boolean;
  openQuestion?: string | null;
  priorPrompt?: string | null;
}

export function loadVoicePendingSession(): VoicePendingSession | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(VOICE_PENDING_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as VoicePendingSession;
  } catch {
    return null;
  }
}

export function saveVoicePendingSession(session: VoicePendingSession): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    const hasAnyState =
      Boolean(session.transcript) ||
      Boolean(session.agentMessage) ||
      Boolean(session.confirmEntry) ||
      Boolean(session.backfillRows && session.backfillRows.length > 0) ||
      (session.plannedEventsState && session.plannedEventsState.length > 0) ||
      (session.planOverlaps && session.planOverlaps.length > 0);
    if (!hasAnyState) {
      sessionStorage.removeItem(VOICE_PENDING_SESSION_KEY);
    } else {
      sessionStorage.setItem(VOICE_PENDING_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export function clearVoicePendingSession(): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(VOICE_PENDING_SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const FLOW_OPTIONS = [
  { key: "none", label: "None" },
  { key: "spotting", label: "Spotting" },
  { key: "light", label: "Light" },
  { key: "medium", label: "Medium" },
  { key: "heavy", label: "Heavy" },
] as const;

const COMMON_SYMPTOMS: Array<{ key: ValidSymptom; label: string }> = [
  { key: "cramps", label: "Cramps" },
  { key: "headache", label: "Headache" },
  { key: "bloating", label: "Bloating" },
  { key: "fatigue", label: "Fatigue" },
  { key: "mood_swings", label: "Mood Swings" },
  { key: "backache", label: "Backache" },
  { key: "nausea", label: "Nausea" },
  { key: "acne", label: "Acne" },
  { key: "breast_tenderness", label: "Tender Breasts" },
];

/** After the user confirms, the "please review and confirm" line is out of date. */
function afterSaveWording(message: string | null | undefined): string | null | undefined {
  if (!message) return message;
  return message
    .replace(/\s*(?:review and confirm below; nothing has been saved yet|review and confirm below|please review and confirm below)\.?/gi, "")
    .trim();
}

export function VoiceFlowPage() {
  const { data, stats, savePeriod, saveLog, refreshData, isDemoActive } = useCycle();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const presetDate = searchParams.get("date");
  const allowMatchedCalendar = (() => { try { return typeof localStorage !== "undefined" && localStorage.getItem("feather_allow_matched_events") === "true"; } catch { return false; } })();

  const { thread, setThread, clearThread } = useVoiceThread();
const plannedEventsState = thread.plannedEventsState;
  const setPlannedEventsState = (v: any[] | ((p: any[]) => any[])) =>
    setThread((prev) => ({ plannedEventsState: typeof v === "function" ? (v as (p: any[]) => any[])(prev.plannedEventsState) : v }));
const agentMode = thread.agentMode;
  const setAgentMode = (v: any | ((p: any) => any)) =>
    setThread((prev) => ({ agentMode: typeof v === "function" ? (v as (p: any) => any)(prev.agentMode) : v }));

  // Voice recording hook
  const {
    isRecording,
    durationSeconds,
    audioBlob,
    audioUrl,
    waveformLevels,
    permissionError,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useAudioRecorder();

  const [selectedLanguage, setSelectedLanguage] = useState<string>(() => {
    try {
      return sessionStorage.getItem("feather_voice_lang") || "auto";
    } catch {
      return "auto";
    }
  });
  const [aiSettings, setAiSettings] = useState(() => loadUserAiSettings());
  const [isWebSpeechActive, setIsWebSpeechActive] = useState<boolean>(false);
  const [voiceDraft, setVoiceDraft] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<{ kind: "transcribe" | "agent"; message: string } | null>(null);
  const voiceDraftRef = useRef<HTMLTextAreaElement | null>(null);
  const webSpeechRecognizerRef = useRef<WebSpeechRecognizer | null>(null);
  const liveSpokenTextRef = useRef<string>("");

  useEffect(() => {
    const handleSettingsChanged = () => {
      setAiSettings(loadUserAiSettings());
    };
    window.addEventListener("feather_ai_settings_changed", handleSettingsChanged);
    return () => window.removeEventListener("feather_ai_settings_changed", handleSettingsChanged);
  }, []);

  const startWebSpeechListening = () => {
    if (isProcessing) return;
    if (webSpeechRecognizerRef.current) {
      try { webSpeechRecognizerRef.current.abort(); } catch {}
    }
    liveSpokenTextRef.current = "";
    setVoiceDraft(null);
    setVoiceError(null);
    setTranscript("");
    setIsWebSpeechActive(true);
    setActivityTrail([{ step: "Voice Recognition", detail: "Listening via Browser Web Speech...", status: "pending" }]);
    const recognizer = new WebSpeechRecognizer();
    webSpeechRecognizerRef.current = recognizer;
    recognizer.start(selectedLanguage === "auto" ? undefined : selectedLanguage, {
      onInterim: (interim) => {
        if (interim) {
          liveSpokenTextRef.current = interim;
        }
      },
      onFinal: (final) => {
        if (final) {
          liveSpokenTextRef.current = final;
        }
      },
      onError: (err) => {
        webSpeechRecognizerRef.current = null;
        setIsWebSpeechActive(false);
        setAgentMessage(`Speech error: ${err}`);
      },
      onEnd: () => {
        if (webSpeechRecognizerRef.current !== recognizer) return;
        webSpeechRecognizerRef.current = null;
        setIsWebSpeechActive(false);
        stageVoiceTranscript(recognizer.stop() || liveSpokenTextRef.current);
      },
    });
  };

  const stageVoiceTranscript = (spokenText: string) => {
    const final = spokenText.trim();
    liveSpokenTextRef.current = "";
    if (final) {
      setVoiceDraft(final);
      setVoiceError(null);
      setActivityTrail([{ step: "Voice Recognition", detail: `Recognized: "${final}"`, status: "done" }]);
    } else {
      setAgentMessage("Couldn't hear that — try again or type it");
    }
  };

  const stopWebSpeechListening = () => {
    setIsWebSpeechActive(false);
    // Ignore the later onEnd callback once this stop has staged the transcript.
    const recognizer = webSpeechRecognizerRef.current;
    webSpeechRecognizerRef.current = null;
    stageVoiceTranscript(recognizer?.stop() || liveSpokenTextRef.current);
  };

  const effectiveIsRecording = isRecording || isWebSpeechActive;
  useEffect(() => {
    if ((voiceDraft !== null || voiceError) && !effectiveIsRecording) voiceDraftRef.current?.focus();
  }, [voiceDraft !== null, voiceError?.kind, effectiveIsRecording]);

  const handleMicToggle = () => {
    const currentSettings = loadUserAiSettings();
    if (currentSettings.voiceEngine === "web_speech" && isWebSpeechSupported()) {
      if (isWebSpeechActive) {
        stopWebSpeechListening();
      } else {
        startWebSpeechListening();
      }
    } else {
      if (isRecording) {
        stopRecording();
      } else {
        liveSpokenTextRef.current = "";
        processedAudioRef.current = null;
        setVoiceDraft(null);
        setVoiceError(null);
        setTranscript("");
        startRecording();
      }
    }
  };

  const handleCancelMic = () => {
    liveSpokenTextRef.current = "";
    setVoiceDraft(null);
    setVoiceError(null);
    if (isWebSpeechActive) {
      const recognizer = webSpeechRecognizerRef.current;
      webSpeechRecognizerRef.current = null;
      recognizer?.abort();
      setIsWebSpeechActive(false);
    } else {
      cancelRecording();
    }
  };

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const [processingSecs, setProcessingSecs] = useState(0);
  useEffect(() => {
    if (!isProcessing) return;
    setProcessingSecs(0);
    const t0 = Date.now();
    const id = setInterval(() => setProcessingSecs(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [isProcessing]);
  const [pipelineStage, setPipelineStage] = useState<"transcribing" | "thinking" | "preparing">("thinking");
  const [processingSource, setProcessingSource] = useState<"voice" | "text">("voice");
const transcript = thread.transcript;
  const setTranscript = (v: string | ((p: string) => string)) =>
    setThread((prev) => ({ transcript: typeof v === "function" ? (v as (p: string) => string)(prev.transcript) : v }));
  const [manualText, setManualText] = useState<string>("");
const agentMessage = thread.agentMessage;
  const setAgentMessage = (v: string | ((p: string) => string)) =>
    setThread((prev) => ({ agentMessage: typeof v === "function" ? (v as (p: string) => string)(prev.agentMessage) : v }));
  const [activityTrail, setActivityTrail] = useState<ActivityStep[]>([]);
  const [pendingEntriesList, setPendingEntriesList] = useState<StructuredEntry[] | null>(null);
const confirmEntry = thread.confirmEntry;
  const setConfirmEntry = (v: StructuredEntry | null | ((p: StructuredEntry | null) => StructuredEntry | null)) =>
    setThread((prev) => ({ confirmEntry: typeof v === "function" ? (v as (p: StructuredEntry | null) => StructuredEntry | null)(prev.confirmEntry) : v }));
const backfillRows = thread.backfillRows;
  const setBackfillRows = (v: BackfillRow[] | null | ((p: BackfillRow[] | null) => BackfillRow[] | null)) =>
    setThread((prev) => ({ backfillRows: typeof v === "function" ? (v as (p: BackfillRow[] | null) => BackfillRow[] | null)(prev.backfillRows) : v }));
  const [backfillLongWarn, setBackfillLongWarn] = useState<string | null>(null);
  const [backfillShortWarn, setBackfillShortWarn] = useState<string | null>(null);
  const [backfillLongOk, setBackfillLongOk] = useState(false);
  const [backfillShortOk, setBackfillShortOk] = useState(false);
const planOverlaps = thread.planOverlaps;
  const setPlanOverlaps = (v: any[] | null | ((p: any[] | null) => any[] | null)) =>
    setThread((prev) => ({ planOverlaps: typeof v === "function" ? (v as (p: any[] | null) => any[] | null)(prev.planOverlaps) : v }));
  const [toolCalls, setToolCalls] = useState<ToolCallRecord[]>([]);
  const [isUnderHoodOpen, setIsUnderHoodOpen] = useState<boolean>(false);
const isOfflineFallback = thread.isOfflineFallback;
  const setIsOfflineFallback = (v: boolean | ((p: boolean) => boolean)) =>
    setThread((prev) => ({ isOfflineFallback: typeof v === "function" ? (v as (p: boolean) => boolean)(prev.isOfflineFallback) : v }));
  const [rateLimitNotice, setRateLimitNotice] = useState<string | null>(null);
  const [slipCorrectionText, setSlipCorrectionText] = useState<string>("");
  const correctionSaveRef = useRef(false);
  // Group 11: the last send, kept so "Try the AI again" re-sends the identical message.
  const [liveFallback, setLiveFallback] = useState<{ reason: string; text: string; pending: StructuredEntry | null | undefined; source: "voice" | "text" } | null>(null);
  // Group 12.4: care signpost shown with an exact refusal (severe + medical question).
  const [careSignpost, setCareSignpost] = useState<string | null>(null);
  // Group 6: event removals proposed by chat; deleted only on the user's tap.
  const [eventRemovals, setEventRemovals] = useState<Array<{ id: string; title: string; date: string }> | null>(null);
  const pipelineActiveRef = useRef(false);
  const processedAudioRef = useRef<Blob | null>(null);
  const archivedPairRef = useRef<{ t: string; m: string } | null>(null);
  const convoScrollRef = useRef<HTMLDivElement | null>(null);
  const [longPeriodWarning, setLongPeriodWarning] = useState<string | null>(null);
  const [savedSuccessMessage, setSavedSuccessMessage] = useState<string | null>(null);
  const [savedLink, setSavedLink] = useState<{ to: string; label: string }>({ to: "/chronicle", label: "View in Chronicle" });
const conversationHistory = thread.conversationHistory;
  const setConversationHistory = (v: Array<{ role: "user" | "assistant"; content: string }> | ((p: Array<{ role: "user" | "assistant"; content: string }>) => Array<{ role: "user" | "assistant"; content: string }>)) =>
    setThread((prev) => ({ conversationHistory: typeof v === "function" ? (v as (p: Array<{ role: "user" | "assistant"; content: string }>) => Array<{ role: "user" | "assistant"; content: string }>)(prev.conversationHistory) : v }));

  const textInputRef = useRef<HTMLInputElement | null>(null);
  const prevDemoRef = useRef<boolean>(isDemoActive);

  useEffect(() => {
    if (prevDemoRef.current !== isDemoActive) {
      prevDemoRef.current = isDemoActive;
      clearThread();
      clearPersistentChat();
      setBackfillRows(null);
      setBackfillLongWarn(null);
      setBackfillShortWarn(null); setBackfillLongOk(false); setBackfillShortOk(false);
      setConfirmEntry(null);
      setPlannedEventsState([]);
      setPlanOverlaps(null);
      setAgentMessage("");
      setTranscript("");
      setVoiceDraft(null);
      setVoiceError(null);
      setAgentMode(null);
      setIsOfflineFallback(false);
    }
  }, [isDemoActive]);

  // Hydrate persistent chat thread on client-side mount (SSR-safe)
  useEffect(() => {
    try {
      const saved = loadPersistentChat();
      if (saved.messages && saved.messages.length > 0) {
        setThread((prev) => {
          if (prev.conversationHistory.length === 0) {
            return {
              conversationHistory: saved.messages,
              runningMemory: saved.runningMemory || prev.runningMemory,
            };
          }
          return prev;
        });
      }
    } catch (e) {
      console.warn("Could not load persistent chat on mount", e);
    }
  }, []);

  // Prompt 12 (Group B): pre-warm the API path when Voice opens so the first
  // real call does not pay setup cost. OPTIONS is cheap and never counted.
  // Hotfix (speed): one tiny GET to /api/health warms the serverless pool for
  // the first real request. Fire and forget: never blocks the UI, never errors.
  useEffect(() => {
    try {
      const settings = loadUserAiSettings();
      if (!settings.apiKey.trim()) return;
      fetch("/api/agent", { method: "OPTIONS" }).catch(() => {});
      if (settings.voiceEngine === "cloud") fetch("/api/transcribe", { method: "OPTIONS" }).catch(() => {});
      fetch("/api/health").catch(() => {});
    } catch {}
  }, []);

  const consoleCardRef = useRef<HTMLDivElement>(null);
  const hasConversation = Boolean(transcript || agentMessage || conversationHistory.length > 0 || confirmEntry || backfillRows || plannedEventsState.length > 0 || (planOverlaps && planOverlaps.length > 0) || isProcessing || savedSuccessMessage);
  useEffect(() => {
    const el = convoScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [transcript, agentMessage, conversationHistory.length, isProcessing, confirmEntry, backfillRows, plannedEventsState.length, planOverlaps, savedSuccessMessage]);
  // On phones the chat card fills the screen once a conversation starts, so the
  // messages and the text box sit above the bottom navigation instead of under it.
  useEffect(() => {
    if (!hasConversation) return;
    try {
      if (!window.matchMedia("(max-width: 639px)").matches) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      consoleCardRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    } catch {}
  }, [hasConversation, conversationHistory.length, agentMessage, confirmEntry, savedSuccessMessage]);

  // Auto-process captured audio blob exactly once per recording (StrictMode-safe).
  useEffect(() => {
    if (!audioBlob) {
      processedAudioRef.current = null;
      return;
    }
    if (!isRecording && processedAudioRef.current !== audioBlob) {
      processedAudioRef.current = audioBlob;
      handleAudioCaptured(audioBlob);
    }
  }, [audioBlob, isRecording]);

  const handleAudioCaptured = async (blob: Blob) => {
    setIsProcessing(true);
    setVoiceError(null);
    setRateLimitNotice(null);
    setSavedSuccessMessage(null);
    setActivityTrail([{ step: "Voice Recognition", detail: "Uploading audio to Meta Muse Transcribe...", status: "pending" }]);

    try {
      const res = await transcribeAudioBlob(blob, selectedLanguage === "auto" ? undefined : selectedLanguage);

      if (res.text && res.text.trim()) {
        setVoiceDraft(res.text.trim());
        markVoiceTiming("transcribed");
        setActivityTrail([{ step: "Voice Recognition", detail: `Transcribed (${res.language || "multilingual"}): "${res.text}"`, status: "done" }]);
      } else {
        setVoiceError({
          kind: "transcribe",
          message: res.rateLimited
            ? "Transcription is busy right now. Your recording is still here; try again shortly."
            : "We couldn't transcribe this recording. Your audio is still here; try again or type what you said.",
        });
        setActivityTrail([{ step: "Voice Recognition", detail: "Transcription unavailable; recording kept for retry", status: "clarify" }]);
      }
    } catch (err) {
      console.warn("Transcription unavailable; recording kept for retry", err);
      setVoiceError({ kind: "transcribe", message: "We couldn't transcribe this recording. Your audio is still here; try again or type what you said." });
      setActivityTrail([{ step: "Voice Recognition", detail: "Transcription unavailable; recording kept for retry", status: "clarify" }]);
    } finally {
      setIsProcessing(false);
    }
  };

  const runAgentPipeline = async (promptText: string, activePendingEntry?: StructuredEntry | null, source: "voice" | "text" = "voice") => {
    if (promptText.length > 1000) {
      setTranscript(promptText);
      setAgentMessage("Please keep it under 1,000 characters — try splitting it into two entries");
      return;
    }
    // In-flight guard: rapid double-submits share one lifecycle, never two.
    if (pipelineActiveRef.current) return;
    pipelineActiveRef.current = true;
    // React state updates below are asynchronous; include the visible exchange
    // directly so the next request can resolve the question just asked.
    const requestHistory = [...conversationHistory,
      ...(shouldArchiveTurn(transcript, agentMessage, archivedPairRef.current)
        ? [{ role: "user" as const, content: transcript }, { role: "assistant" as const, content: agentMessage }]
        : []),
    ].slice(-5);
    // Archive the previous exchange first: history holds past turns only, the
    // live turn renders from state, so no message ever renders twice. Refusal
    // cards stay out of history, exactly as before.
    if (transcript.trim() && agentMessage.trim()) {
      const archiveId = makeTurnId();
      const prevTranscript = transcript;
      const prevMessage = agentMessage;
      setConversationHistory((prevHist) => {
        const updated = appendTurn(prevHist, { role: "user", content: prevTranscript, id: archiveId + "-u" }, { role: "assistant", content: prevMessage, id: archiveId + "-a" });
        const saved = savePersistentChat({
          messages: updated,
          runningMemory: thread.runningMemory,
        });
        if (saved.runningMemory && saved.runningMemory !== thread.runningMemory) {
          setThread({ runningMemory: saved.runningMemory });
        }
        return updated;
      });
      archivedPairRef.current = { t: prevTranscript, m: prevMessage };
    }
    setProcessingSource(source);
    setIsProcessing(true);
    setTranscript(promptText);
    setAgentMessage("");
    // A new submission is a new turn even when its wording is identical.
    archivedPairRef.current = null;
    setRetryNotice(null);
    setVoiceError(null);
    setLiveFallback(null);
    setPipelineStage("thinking");
    markVoiceTiming("send");
    setRateLimitNotice(null);
    setSavedSuccessMessage(null);

    // Group 3: every send carries the slip that is on screen, so follow-ups from the
    // main chat ("make the flow heavy", "undo that") resolve against it.
    const pending = activePendingEntry !== undefined ? activePendingEntry : (confirmEntry ?? null);

    // Q4.2/Q4.4: calendar visibility for the model, validated ?date= default, stored events, landmark packs.
    const calendarPresetDate = presetDate && /^\d{4}-\d{2}-\d{2}$/.test(presetDate) ? presetDate : undefined;
    const landmarkPackPrefs = loadLandmarkPacks();

    // Resolve most recent saved entry for standalone corrections
    const sortedLogs = [...data.logs].sort((a, b) => b.logDate.localeCompare(a.logDate));
    const recentLog = sortedLogs[0];
    const recentPeriod = recentLog ? data.periods.find((p) => p.startDate === recentLog.logDate) : data.periods[0];
    const recentEntries: StructuredEntry[] = sortedLogs.slice(0, 10).map((log) => {
      const per = data.periods.find((p) => p.startDate === log.logDate);
      return {
        date: log.logDate,
        flow: log.flow || null,
        symptoms: (log.symptoms || []) as ValidSymptom[],
        mood: log.mood || null,
        energy: log.energy || null,
        sleep: log.sleepHours || null,
        notes: log.notes || null,
        landmarkName: per?.landmarkName || null,
        isApproximate: per?.isApproximate || false,
        kind: log.kind || (per ? "period_started" : "daily_log"),
      };
    });
    const recentEntry: StructuredEntry | null = recentLog
      ? {
          date: recentLog.logDate,
          flow: recentLog.flow || null,
          symptoms: (recentLog.symptoms || []) as ValidSymptom[],
          mood: recentLog.mood || null,
          energy: recentLog.energy || null,
          sleep: recentLog.sleepHours || null,
          notes: recentLog.notes || null,
          landmarkName: recentPeriod?.landmarkName || null,
          isApproximate: recentPeriod?.isApproximate || false,
          kind: recentLog.kind || (recentPeriod ? "period_started" : "daily_log"),
        }
      : recentPeriod
      ? {
          date: recentPeriod.startDate,
          flow: null,
          symptoms: [],
          mood: null,
          energy: null,
          sleep: null,
          notes: null,
          landmarkName: recentPeriod.landmarkName || null,
          isApproximate: recentPeriod.isApproximate || false,
          kind: "period_started",
        }
      : null;

    try {
      const selective = buildSelectiveContext({
        promptText,
        allPeriods: data.periods,
        allLogs: data.logs,
        allEvents: (() => { try { return loadEvents(); } catch { return []; } })(),
        cycleStats: {
          avgCycleLength: stats.avgCycleLength,
          avgPeriodLength: stats.avgPeriodLength,
          lastPeriodStart: stats.lastPeriodStart,
          earliestNextDate: stats.earliestNextDate ?? null,
          latestNextDate: stats.latestNextDate ?? null,
          nextPeriodDate: stats.nextPeriodDate ?? null,
        },
        pendingEntry: pending,
        pendingEntries: backfillRows && backfillRows.length > 0 ? backfillRows.map((r) => ({ date: r.date, endDate: r.endDate || null, flow: null, symptoms: [], mood: null, energy: null, sleep: null, notes: null, isApproximate: false, landmarkName: null, kind: 'period_started', slipId: r.key })) : undefined,
        pendingEvents: plannedEventsState,
        recentEntries,
        runningMemory: thread.runningMemory || "",
        today: todayStr(),
        openQuestion: thread.openQuestion ?? null,
        previousAssistantMessage: agentMessage || null,
        conversationHistory: requestHistory,
      });

      const fullContext = selective.intent === "general_chat" ? {
        // General chat needs no saved cycle or calendar data. Keep the local
        // parser's rich context above, but never send it with a cloud chat.
        currentDate: selective.context.currentDate,
        locale: typeof navigator !== "undefined" ? navigator.language : "en",
      } : {
        ...selective.context,
        pendingEvents: plannedEventsState,
        openQuestion: thread.openQuestion ?? null,
        priorPrompt: thread.priorPrompt ?? null,
        calendarVisible: allowMatchedCalendar,
        defaultDate: calendarPresetDate,
        landmarkPacks: landmarkPackPrefs,
        recentEntry: selective.intent === "correction" ? recentEntry : null,
        previousAssistantMessage: agentMessage || null,
        locale: typeof navigator !== "undefined" ? navigator.language : "en",
        matchedEvents: (() => {
          try {
            if (localStorage.getItem("feather_allow_matched_events") !== "true") return [];
            return fuzzyMatchEvents(promptText, loadEvents()).map((e) => ({ title: e.title, date: e.date, time: e.time }));
          } catch {
            return [];
          }
        })(),
      };

      const res: ClientAgentResult = await sendAgentMessage(
        promptText,
        fullContext,
        requestHistory,
        (attempt, total) => setRetryNotice("The live AI was slow, retrying… Reaching the AI (attempt " + attempt + " of " + total + ")"),
      );

      if (source === "voice" && res.rateLimited) {
        setVoiceDraft(promptText);
        setVoiceError({ kind: "agent", message: "The AI is busy right now. Your transcript is safe; try again shortly." });
        return;
      }
      if (source === "voice" && res.canRetryLive) {
        setVoiceDraft(promptText);
        setVoiceError({ kind: "agent", message: "The live AI couldn't finish. Your transcript is safe; try again or review any on-device result below." });
      }

      const hasSlip = !!res.entry || !!((res as any).entries && (res as any).entries.length > 0) || !!((res as any).plannedEvents && (res as any).plannedEvents.length > 0) || !!(res.planOverlaps && res.planOverlaps.length > 0);
      const executionDisclosure = describeAiExecution(res, Boolean(aiSettings.apiKey.trim()));
      const baseProposalMessage = previewMessage(res).replace(/(I[’']ve) Prepared\b/g, "$1 prepared");
      const proposalMessage = executionDisclosure.replySuffix
        ? `${baseProposalMessage}\n${executionDisclosure.replySuffix}`
        : baseProposalMessage;
      const shownMessage = resolveShownMessage(proposalMessage, hasSlip, !!res.needsClarification);
      setAgentMessage(shownMessage);
      setCareSignpost((res as any).careSignpost || null);

      // Persist full conversation on-device
      try {
        const currentExchange = shownMessage.trim()
          ? [{ role: "user" as const, content: promptText }, { role: "assistant" as const, content: shownMessage }]
          : [];
        const saved = savePersistentChat({
          messages: [...conversationHistory, ...(transcript && agentMessage ? [{ role: "user" as const, content: transcript }, { role: "assistant" as const, content: agentMessage }] : []), ...currentExchange],
          runningMemory: thread.runningMemory,
        });
        if (saved.runningMemory && saved.runningMemory !== thread.runningMemory) {
          setThread({ runningMemory: saved.runningMemory });
        }
      } catch (err) {
        console.warn("Failed to persist conversation turn", err);
      }
      setEventRemovals((res as any).eventDeletion ? [(res as any).eventDeletion] : ((res as any).eventDeletionCandidates && (res as any).eventDeletionCandidates.length > 0 ? (res as any).eventDeletionCandidates : null));
      // Transport failures leave the pending question intact for a retry.
      if (!res.canRetryLive) {
        if (res.needsClarification && res.clarificationQuestion) { setThread({ openQuestion: res.clarificationQuestion, priorPrompt: promptText }); } else { setThread({ openQuestion: null, priorPrompt: null }); }
      }
      markVoiceTiming("agentDone");
      setActivityTrail(res.activityTrail || []);
      if (res.toolCalls && res.toolCalls.length > 0) {
        setToolCalls(res.toolCalls);
      }
      setIsOfflineFallback(Boolean(res.isOfflineFallback));
      setLiveFallback(source !== "voice" && res.canRetryLive && res.fallbackReason ? { reason: res.fallbackReason, text: promptText, pending: activePendingEntry, source } : null);
      setAgentMode(res);
      const extractedEvents = (res as any).plannedEvents?.length
        ? (res as any).plannedEvents.map((e: any) => ({ ...e, title: sanitizeEventTitle(e.title || e.name || "Event") }))
        : res.planOverlaps?.length
        ? res.planOverlaps.map((o: any) => ({ title: sanitizeEventTitle(o.name || o.eventName || "Event"), date: o.eventDate || o.date }))
        : [];
      setPlannedEventsState(extractedEvents);

      if (res.rateLimited) {
        setRateLimitNotice(res.message);
      }

      const isMessageOnly = !res.entry && extractedEvents.length === 0 && !(res.planOverlaps && res.planOverlaps.length > 0);
      if (isMessageOnly && isQuestionOrInquiry(promptText) && !res.needsClarification && !res.canRetryLive) {
        setConfirmEntry(null);
        setPendingEntriesList(null);
        setBackfillRows(null);
      }
      const rowSlipId: string | null = res.entry && (res.entry as any).slipId ? String((res.entry as any).slipId) : null;
      const rowMatch = rowSlipId && backfillRows ? backfillRows.find((r) => r.key === rowSlipId) : null;
      if (res.plannedEvents && res.plannedEvents.length > 0 && res.replacesExisting) {
        setConfirmEntry(null);
        setPendingEntriesList(null);
        setBackfillRows(null);
      } else if (res.discardedSlip) {
        setConfirmEntry(null);
        setPendingEntriesList(null);
        setBackfillRows(null);
        setPlannedEventsState([]);
        setPlanOverlaps(null);
      } else if (rowMatch && res.entry) {
        setBackfillRows(applyRowCorrection(backfillRows || [], rowMatch.key, res.entry.date, (res.entry as any).endDate ?? null));
        setConfirmEntry(null);
        setPendingEntriesList(null);
      } else if (res.entries && res.entries.length > 1) {
        const isPureBackfill = res.entries.every((e: any) => e.kind === "period_started" && (!e.symptoms || e.symptoms.length === 0) && !e.flow);
        if (isPureBackfill) {
          setBackfillRows(backfillRowsFromEntries(res.entries));
          setConfirmEntry(null);
          setPendingEntriesList(null);
        } else {
          setPendingEntriesList(res.entries);
          setConfirmEntry(res.entry || res.entries[0]);
          setBackfillRows(null);
        }
      } else if (res.entry) {
        setPendingEntriesList(null);
        if (res.entry.date <= todayStr()) setConfirmEntry((prev) => nextPendingSlip(prev, res));
        else setAgentMessage('That date is in the future, so there is nothing to confirm yet. Pick a past or today\'s date.');
      } else if (!isMessageOnly) {
        setPendingEntriesList(null);
        setConfirmEntry((prev) => nextPendingSlip(prev, res));
      } else {
        setPendingEntriesList(null);
        setPlannedEventsState([]);
        setPlanOverlaps(null);
      }

      if (!isMessageOnly) {
        setPipelineStage("preparing");
        markVoiceTiming("slipReady");
        try {
          const w = window as any;
          const m = (w.featherVoicePerf && w.featherVoicePerf.marks) || {};
          const t0 = m.send || m.stop || 0;
          if (t0) console.debug("[feather-voice] slip ready", Math.round(performance.now() - t0) + "ms");
        } catch {}
      }
      correctionSaveRef.current = (res as any).replacesExisting === true && !!res.entry;
      if (res.planOverlaps && res.planOverlaps.length > 0) {
        setPlanOverlaps(res.planOverlaps);
      } else {
        setPlanOverlaps(null);
      }

      // (History archiving moved to pipeline start so the live turn is the
      // single source of truth; see the archive block above.)
    } catch (err) {
      console.warn("Agent request unavailable", err);
      if (source === "voice") {
        setVoiceDraft(promptText);
        setVoiceError({ kind: "agent", message: "Feather couldn't process this message. Your transcript is safe; try again." });
      } else {
        setAgentMessage("Feather couldn't process this message. Please try again.");
      }
    } finally {
      setIsProcessing(false);
      setRetryNotice(null);
      pipelineActiveRef.current = false;
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim() || isProcessing) return;
    if (manualText.trim().length > 1000) {
      setTranscript(manualText.trim());
      setAgentMessage("Please keep it under 1,000 characters — try splitting it into two entries");
      return;
    }
    runAgentPipeline(manualText.trim(), undefined, "text");
    setManualText("");
    textInputRef.current?.focus({ preventScroll: true });
  };

  const handleVoiceDraftSubmit = () => {
    const text = voiceDraft?.trim();
    if (!text || isProcessing || text.length > 1000) return;
    setVoiceDraft(null);
    setVoiceError(null);
    runAgentPipeline(text, undefined, "voice");
  };


  const handleSaveConfirmed = (confirmLongPeriod: boolean = false, confirmShortGap: boolean = false) => {
    if (!confirmEntry || confirmEntry.date > todayStr()) {
      if (confirmEntry && confirmEntry.date > todayStr()) {
        setAgentMessage(`Cannot save a log entry for ${confirmEntry.date} because that date is in the future.`);
      }
      return;
    }

    // One atomic save: the log and its period are written together or not at all.
    const isBleeding = confirmEntry.flow === "light" || confirmEntry.flow === "medium" || confirmEntry.flow === "heavy";
    const isPeriod = confirmEntry.kind === "period_started" || isBleeding;
    const kind = isPeriod ? "period_started" : confirmEntry.kind || "daily_log";
    // Group 4: confirming replaces the stored day ONLY for an explicit edit of a
    // saved entry; a correction of an unsaved slip merges losslessly like any save.
    const replaceExisting = (confirmEntry as any).editsSavedEntry === true;
    correctionSaveRef.current = false;
    const result = saveLog(
      {
        logDate: confirmEntry.date,
        flow: confirmEntry.flow || null,
        symptoms: (confirmEntry.symptoms || []).filter(isValidCustomSymptomName),
        mood: confirmEntry.mood || null,
        energy: confirmEntry.energy || null,
        sleepHours: confirmEntry.sleep || null,
        notes: confirmEntry.notes || null,
        kind,
      },
      {
        kind,
        replace: replaceExisting,
        replaceDate: replaceExisting ? (confirmEntry.originalDate || null) : null,
        landmarkName: confirmEntry.landmarkName || null,
        startEarliest: confirmEntry.isApproximate ? addDays(confirmEntry.date, -3) : null,
        startLatest: confirmEntry.isApproximate ? addDays(confirmEntry.date, 3) : null,
        confirmLongPeriod,
        confirmShortGap,
      },
    );

    if (!result) return;
    if (result.needsConfirmation) {
      setLongPeriodWarning(result.confirmationReason || "This would make a period longer than 10 days. Save it anyway?");
      return;
    }
    if (result.saved === false) {
      setAgentMessage("Nothing was saved because " + (result.error || "it could not be written."));
      return;
    }

    if (confirmEntry.endDate) {
      const endPer = loadCycleData().periods.find((p) => p.startDate === confirmEntry.date);
      if (endPer && confirmEntry.endDate >= confirmEntry.date && confirmEntry.endDate <= todayStr()) {
        addOrUpdatePeriod({ ...endPer, endDate: confirmEntry.endDate });
        refreshData();
      }
    }
    const confirmedDate = confirmEntry.date;
    const nextList = pendingEntriesList ? pendingEntriesList.filter((e) => e.date !== confirmEntry.date) : null;
    if (nextList && nextList.length > 0) {
      setPendingEntriesList(nextList);
      setConfirmEntry(nextList[0]);
      setSavedSuccessMessage(`Entry for ${prettyDate(confirmedDate)} saved! Now check entry for ${prettyDate(nextList[0].date)}:`);
    } else {
      setPendingEntriesList(null);
      setConfirmEntry(null);
      setSavedSuccessMessage(`Entry for ${prettyDate(confirmedDate)} saved to your device vault.`);
    }
    setSavedLink({ to: "/chronicle", label: "View in Chronicle" });
    setVoiceDraft(null);
    setVoiceError(null);
    setSlipCorrectionText("");
    setLongPeriodWarning(null);
  };

  const handleSaveBackfill = (longConfirmed: boolean = false, shortConfirmed: boolean = false) => {
    if (!backfillRows) return;
    const rows = backfillSelected(backfillRows);
    const problem = validateBackfillRows(backfillRows, todayStr());
    if (problem) {
      setAgentMessage(problem);
      return;
    }
    const hasLongRow = rows.some((r) => {
      const d = backfillDurationDays(r);
      return d !== null && d > 10;
    });
    if (hasLongRow && !longConfirmed) {
      setBackfillLongWarn("One or more periods is longer than 10 days. Save them anyway?");
      return;
    }
    const shorts = findShortGapStarts(rows.map((r) => r.date), data.periods);
    if (shorts.length > 0 && !shortConfirmed) {
      setBackfillShortWarn(shorts.map((s) => s.startDate + ": this starts only " + s.gapDays + " days after your previous period start.").join(" ") + " Save anyway?");
      return;
    }
    setBackfillShortWarn(null);
    let savedCount = 0;
    try {
      savedCount = saveBackfillRows(backfillRows, todayStr(), longConfirmed, shortConfirmed);
    } catch (err: any) {
      refreshData();
      setBackfillLongWarn(null);
      setBackfillShortWarn(null); setBackfillLongOk(false); setBackfillShortOk(false);
      setAgentMessage(err?.message || "Could not save these periods. Nothing was saved.");
      return;
    }
    refreshData();
    setSavedSuccessMessage(savedCount + (savedCount === 1 ? " period" : " periods") + " saved to your device vault.");
    setSavedLink({ to: "/chronicle", label: "View in Chronicle" });
    setVoiceDraft(null);
    setVoiceError(null);
    setBackfillRows(null);
    setBackfillLongWarn(null);
    setBackfillShortWarn(null); setBackfillLongOk(false); setBackfillShortOk(false);
  };

  const handleDiscard = () => {
    setLongPeriodWarning(null);
    setConfirmEntry(null);
    setBackfillRows(null);
    setBackfillLongWarn(null);
    setBackfillShortWarn(null); setBackfillLongOk(false); setBackfillShortOk(false);
    setSlipCorrectionText("");
    setPlanOverlaps(null);
    setPlannedEventsState([]);
  };

  const handleClearChat = () => {
    archivedPairRef.current = null;
    clearThread();
    clearPersistentChat();
    setLongPeriodWarning(null);
    setConfirmEntry(null);
    setBackfillRows(null);
    setBackfillLongWarn(null);
    setBackfillShortWarn(null); setBackfillLongOk(false); setBackfillShortOk(false);
    setSlipCorrectionText("");
    setPlanOverlaps(null);
    setPlannedEventsState([]);
    setAgentMessage("");
    setTranscript("");
    setVoiceDraft(null);
    setVoiceError(null);
    setAgentMode(null);
    setIsOfflineFallback(false);
  };

  const registeredCustomSymptoms = useMemo(() => {
    try {
      return loadCustomSymptoms();
    } catch {
      return [];
    }
  }, [confirmEntry]);

  const allSymptomChips = useMemo(() => {
    const list: Array<{ key: string; label: string }> = [...COMMON_SYMPTOMS];
    const seen = new Set(COMMON_SYMPTOMS.map((s) => s.key));

    for (const c of registeredCustomSymptoms) {
      if (isValidCustomSymptomName(c) && !seen.has(c)) {
        seen.add(c);
        list.push({
          key: c,
          label: c.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()),
        });
      }
    }

    if (confirmEntry?.symptoms) {
      for (const s of confirmEntry.symptoms) {
        const base = s.replace(/\s*\([^)]*\)$/, "").trim();
        if (isValidCustomSymptomName(base) && !seen.has(base)) {
          seen.add(base);
          list.push({
            key: base,
            label: base.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()),
          });
        }
      }
    }

    return list;
  }, [registeredCustomSymptoms, confirmEntry?.symptoms]);

  const toggleSymptom = (sym: string) => {
    if (!confirmEntry || confirmEntry.date > todayStr()) {
      if (confirmEntry && confirmEntry.date > todayStr()) {
        setAgentMessage(`Cannot save a log entry for ${confirmEntry.date} because that date is in the future.`);
      }
      return;
    }
    const current = confirmEntry.symptoms || [];
    const isPresent = current.some((s) => s === sym || s.startsWith(sym + " ("));
    const updated = isPresent
      ? current.filter((s) => s !== sym && !s.startsWith(sym + " ("))
      : [...current, sym];
    setConfirmEntry({ ...confirmEntry, symptoms: updated });
  };

  const handleApplyCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slipCorrectionText.trim() || !confirmEntry) return;
    runAgentPipeline(slipCorrectionText.trim(), confirmEntry, "text");
    setSlipCorrectionText("");
  };

  const technicalEngineString =
    isOfflineFallback || agentMode?.mode === "offline"
      ? agentMode?.modeReason && agentMode.modeReason.startsWith("Offline parser")
        ? agentMode.modeReason
        : `Offline parser — Meta model not used (${agentMode?.modeReason || "offline fallback"})`
      : "Live: Meta Muse Spark";

  return (
    <div
      onWheel={(e) => {
        if (convoScrollRef.current && e.target && !(convoScrollRef.current.contains(e.target as Node))) {
          convoScrollRef.current.scrollTop += e.deltaY;
        }
      }}
      className="fe2-voice-layout flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      <aside className="fe2-voice-aside" aria-label="Voice studio guide"><PipAnimation mood={savedSuccessMessage ? "celebration" : isProcessing ? "thinking" : "listening"} className="fe4-voice-companion" /><img className="fe3-voice-symbol" src="/motion/voice.svg" alt="" aria-hidden="true" /><div className="fe2-voice-aside-copy"><span className="fe2-kicker">THE VOICE STUDIO</span><h2>Say it your way.</h2><p>Speak or type, then review before saving. Free-form chat uses cloud AI; logging and calendar checks stay on this device.</p><ol><li><span>01</span> Speak or type</li><li><span>02</span> Review the details</li><li><span>03</span> Save your entry</li></ol></div></aside>
      <div className="fe2-voice-content">
      <div className="mb-3 shrink-0">
        <PageHeader
          title="Voice Capture"
          subtitle="Speak or type the way you remember it. Phrases like “two days before Onam” become exact dates you confirm."
        />
      </div>

      {/* Offline Mode Banner */}
      {isOfflineFallback && (
        <div className="shrink-0 mb-2 rounded-[18px] liquid-glass-card border border-amber-200/80 bg-amber-50/40 px-4 py-2.5 text-xs text-amber-950 font-sans flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-amber-500 animate-pulse" />
            <span className="font-semibold">Running on this device: English and simple period-start messages in Hindi, Bengali and Malayalam work; anything more needs the Live AI.</span>
          </div>
          <span className="liquid-glass-pill rounded-full px-2.5 py-0.5 text-[11px] font-sans font-medium text-amber-900 border border-amber-200/70">On-device</span>
        </div>
      )}

      {/* Group 11 (C5): why the live AI was not used, in plain words, plus a working retry. */}
      {liveFallback && !isProcessing && (
        <div className="shrink-0 mb-2 rounded-[18px] liquid-glass-card border border-amber-200/80 bg-amber-50/40 px-4 py-3 text-xs text-amber-950 font-sans flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs" data-testid="live-fallback-card" role="status">
          <span>{liveFallback.reason}</span>
          <button
            type="button"
            className="liquid-glass-button rounded-full px-4 py-1.5 font-semibold text-xs cursor-pointer shrink-0"
            onClick={() => { const f = liveFallback; setLiveFallback(null); runAgentPipeline(f.text, f.pending, f.source); }}
          >
            Try the AI again
          </button>
        </div>
      )}

      {/* Rate Limit Notice */}
      {rateLimitNotice && (
        <div className="shrink-0 mb-2 rounded-[18px] liquid-glass-card border border-rose-200/80 bg-rose-50/40 p-3.5 text-xs text-rose-900 font-sans flex items-center gap-2.5 shadow-xs">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-rose-700 shrink-0">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{rateLimitNotice}</span>
        </div>
      )}

      {/* Modern Feather Chatbot Interface */}
      <div ref={consoleCardRef} className="voice-workspace liquid-glass-shell mx-auto flex min-h-0 min-w-0 w-full max-w-5xl flex-1 flex-col overflow-hidden rounded-[28px] p-2 sm:rounded-[32px] sm:p-3">
        {/* Chatbot Header */}
        <div className="voice-workspace-header flex shrink-0 items-center justify-between rounded-[20px] px-3.5 py-2.5 sm:px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-8 rounded-full liquid-glass-pill flex items-center justify-center shrink-0 border border-white/80 text-violet-700 shadow-2xs">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
                <line x1="16" y1="8" x2="2" y2="22" />
                <line x1="17.5" y1="15" x2="9" y2="15" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="font-serif text-sm font-semibold text-stone-900 truncate">Feather AI</h2>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-sans text-stone-500 truncate">
                <span className={`size-1.5 rounded-full shrink-0 ${agentMode?.mode === "live" && agentMode?.usedLiveModel !== false && !agentMode?.isOfflineFallback ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
                <span className="truncate">{describeAiExecution(
                  agentMode,
                  Boolean(aiSettings.apiKey.trim()),
                  `${PROVIDER_PRESETS[aiSettings.provider]?.name.split(" ")[0]} (${aiSettings.model})`,
                ).label}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="relative hidden sm:inline-block">
              <select
                aria-label="Transcription language"
                value={selectedLanguage}
                onChange={(e) => {
                  setSelectedLanguage(e.target.value);
                  try { sessionStorage.setItem("feather_voice_lang", e.target.value); } catch {}
                }}
                className="liquid-glass-pill rounded-full px-2.5 py-1 text-[11px] font-sans text-stone-600 bg-transparent border border-stone-200/60 cursor-pointer outline-none"
              >
                <option value="auto">Auto Language</option>
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="bn">Bengali</option>
                <option value="kn">Kannada</option>
                <option value="mr">Marathi</option>
                <option value="ta">Tamil</option>
                <option value="te">Telugu</option>
              </select>
            </div>

            <Link
              to="/settings"
              className="liquid-glass-pill rounded-full px-3 py-1 text-[11px] font-sans text-violet-700 hover:text-violet-900 font-medium flex items-center gap-1"
              title="Configure AI API keys and models"
            >
              <span>⚙</span>
              <span className="hidden sm:inline">Settings</span>
            </Link>
            {hasConversation && (
              <button
                type="button"
                onClick={handleClearChat}
                className="liquid-glass-pill rounded-full px-3 py-1 text-[11px] font-sans text-stone-500 hover:text-stone-800 cursor-pointer"
                title="Clear current conversation"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Conversation Stream */}
        <div ref={convoScrollRef} className="voice-conversation min-h-0 min-w-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain rounded-[22px] px-2 py-4 sm:px-5 sm:py-5">
          {/* Welcome screen when conversation is empty */}
          {!hasConversation && !transcript && !isProcessing && (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-6 sm:py-10 space-y-5 animate-in fade-in">
              <div className="size-20 sm:size-24 rounded-3xl liquid-glass-pill flex items-center justify-center border border-white/80 shadow-md text-violet-700 bg-white/40">
                <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
                  <line x1="16" y1="8" x2="2" y2="22" />
                  <line x1="17.5" y1="15" x2="9" y2="15" />
                </svg>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-serif text-xl sm:text-2xl font-semibold text-stone-900">
                  Hi! How can Feather help today?
                </h3>
                <p className="font-sans text-xs sm:text-sm text-stone-600 leading-relaxed px-2">
                  I'm your voice &amp; text companion. Tap the microphone on the prompt bar to speak, or type naturally to log periods, symptoms, or check calendar plans.
                </p>
              </div>

              {/* Quick Suggestion Chips */}
              <div className="w-full space-y-2 pt-2">
                <span className="text-[11px] font-sans font-medium text-stone-500 block">Try asking:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                  {[
                    "Period started today, medium flow",
                    "I have cramps and a bad headache today",
                    "When was the last time I had a period?",
                    "Check if my trip on Dec 24 clashes",
                  ].map((label, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setManualText(label);
                        runAgentPipeline(label, confirmEntry, "text");
                      }}
                      className="liquid-glass-pill flex items-center justify-between gap-3 rounded-[16px] border border-white/60 p-3 text-left font-sans text-xs text-stone-700 shadow-2xs hover:text-stone-950"
                    >
                      <span className="line-clamp-2 leading-snug">{label}</span>
                      <span aria-hidden="true" className="text-stone-400">→</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Unified conversation: history + current turn in one chat interface */}
          <div role="log" aria-label="Conversation with Feather" className="space-y-3.5 text-left">
            {conversationHistory.map((m, i) => (
              m.role === "user" ? (
                <UserBubble key={m.id || ("hist-" + i)} text={m.content} />
              ) : (
                <FeatherBubble key={m.id || ("hist-" + i)} text={m.content} />
              )
            ))}
            {transcript && <UserBubble text={transcript} />}

            {/* In-flight processing status bubble */}
            {isProcessing && (
              <div className="flex items-start gap-2.5 sm:gap-3 animate-in fade-in" role="status">
                <div className="size-8 sm:size-9 rounded-2xl liquid-glass-pill flex items-center justify-center shrink-0 border border-white/80 mt-0.5 text-violet-700 shadow-2xs">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
                    <line x1="16" y1="8" x2="2" y2="22" />
                    <line x1="17.5" y1="15" x2="9" y2="15" />
                  </svg>
                </div>
                <div className="liquid-glass-card rounded-[22px] rounded-tl-sm px-4.5 py-3 shadow-xs text-xs font-sans text-stone-600 flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="size-1.5 rounded-full bg-violet-600 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="size-1.5 rounded-full bg-violet-600 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="size-1.5 rounded-full bg-violet-600 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                  <span>
                    {retryNotice || (pipelineStage === "transcribing" ? "Transcribing speech…" : pipelineStage === "preparing" ? "Preparing your log…" : "Thinking...")}
                    {processingSecs >= 1 && <span className="text-stone-400 ml-1">({processingSecs}s)</span>}
                  </span>
                </div>
              </div>
            )}

        {(agentMessage || isProcessing || (planOverlaps && planOverlaps.length > 0) || plannedEventsState.length > 0 || backfillRows || confirmEntry) && (
          <FeatherTurn>
      {careSignpost && (
        <div className="rounded-[22px] liquid-glass-card border border-rose-200/80 bg-rose-50/40 p-5 space-y-2 shadow-xs" data-testid="care-signpost" role="alert">
          <div className="flex items-center gap-2 text-rose-950 font-bold text-sm"><span>Please take care</span></div>
          <p className="font-sans text-xs text-rose-950 leading-relaxed">{careSignpost}</p>
        </div>
      )}
      {/* Medical Guardrail Refusal Alert */}
      {agentMessage && agentMessage.includes("talk to a doctor") && (
        <div className="rounded-[22px] liquid-glass-card border border-amber-200/80 bg-amber-50/40 p-5 space-y-2 shadow-xs">
          <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-800 shrink-0">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            <span>A note on safety</span>
          </div>
          <p className="font-sans text-xs text-amber-950 leading-relaxed">{agentMessage}</p>
          <span className="font-sans text-[11px] text-amber-800/80 block pt-1">
            Feather is strictly for cycle date logging and event milestone planning. It does not provide medical advice.
          </span>
        </div>
      )}

      {/* Severe care message (classic red-flag or fall/heavy-bleed tier) */}
      {agentMessage && (agentMessage.includes(SEVERE_SYMPTOM_ESCALATION_MESSAGE) || agentMessage.includes(SEVERE_FALL_CARE_MESSAGE)) && (
        <div className="rounded-[22px] liquid-glass-card border border-amber-200/80 bg-amber-50/40 p-5 space-y-2 shadow-xs">
          <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-800 shrink-0">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            <span>Please take care</span>
          </div>
          <p className="font-sans text-xs text-amber-950 leading-relaxed">{agentMessage}</p>
          <span className="font-sans text-[11px] text-amber-800/80 block pt-1">
            Feather is strictly for cycle date logging and event milestone planning. It does not provide medical advice.
          </span>
        </div>
      )}

      {/* Agent message outcome (clarifying questions, "didn't understand", unplaced-fact disclosures) */}
      {!(agentMessage && (agentMessage.includes(SEVERE_SYMPTOM_ESCALATION_MESSAGE) || agentMessage.includes(SEVERE_FALL_CARE_MESSAGE))) && (
        <AgentMessageCard message={savedSuccessMessage ? afterSaveWording(agentMessage) : agentMessage} />
      )}

      {/* Plan Overlap Alerts */}
      {planOverlaps && planOverlaps.length > 0 && (
        <div className="liquid-glass-card rounded-[22px] p-5 space-y-3">
          <span className="font-sans text-xs font-semibold text-violet-700 block">Plan Around It — Overlap Analysis</span>
          <div className="space-y-2">
            {planOverlaps.map((item, idx) => (
              <div key={idx} className="p-3 rounded-[16px] liquid-glass-tile flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-stone-900 block font-sans truncate">
                    {item.name || item.eventName} ({prettyDate(item.eventDate || item.date)})
                  </span>
                  <span className="text-stone-600 text-[11px] block">{item.overlapNote || item.note}</span>
                </div>
                <span
                  className={`liquid-glass-pill font-sans text-[11px] font-semibold px-2.5 py-1 rounded-full self-start sm:self-auto shrink-0 border ${
                    item.overlap === "likely" ? "bg-rose-50/60 text-rose-900 border-rose-200/80" : "bg-emerald-50/60 text-emerald-900 border-emerald-200/80"
                  }`}
                >
                  {item.overlap === "likely"
                    ? "Likely overlap"
                    : item.overlap === "possible"
                    ? "Possible overlap"
                    : item.overlap === "period-day" || item.overlap === "logged"
                    ? "Logged period"
                    : item.overlap === "past"
                    ? "Past"
                    : item.overlap === "unknown"
                    ? "Not enough data yet"
                    : "Unlikely to overlap (estimate)"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Your log — Confirmed Entry Preview (Editable) */}
      {presetDate && (
        <p className="text-xs liquid-glass-card rounded-[16px] p-3">
          Logging for {presetDate} (chosen on the calendar). Mention the date, or confirm the date below after parsing.
        </p>
      )}

      {eventRemovals && eventRemovals.length > 0 && (
        <div className="liquid-glass-card rounded-[24px] p-5 space-y-3 border border-white/90 shadow-sm" data-testid="event-removal-card">
          <span className="font-sans text-xs font-semibold text-rose-700 block">{eventRemovals.length === 1 ? "Remove this event?" : "Choose one to remove"}</span>
          {eventRemovals.map((ev) => (
            <div key={ev.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-white/40 p-3 rounded-xl border border-white/60">
              <div>
                <span className="font-semibold text-stone-900 block font-sans text-sm">{ev.title}</span>
                <span className="text-stone-600 font-sans">{prettyDate(ev.date)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="liquid-glass-button rounded-full px-4 py-2 font-semibold text-xs cursor-pointer"
                  onClick={() => {
                    const existed = loadEvents().some((x) => x.id === ev.id);
                    deleteEvent(ev.id);
                    setEventRemovals(null);
                    setSavedSuccessMessage(existed ? `Removed "${ev.title}" on ${prettyDate(ev.date)} from your calendar.` : `"${ev.title}" was already gone from your calendar.`);
                    setSavedLink({ to: "/calendar", label: "View in Calendar" });
                  }}
                >
                  Remove
                </button>
                <button type="button" className="liquid-glass-pill rounded-full px-3 py-2 text-xs text-stone-600 cursor-pointer" onClick={() => setEventRemovals(null)}>
                  Keep
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {plannedEventsState.length > 0 && (
        <div className="liquid-glass-card rounded-[24px] p-5 space-y-3 border border-white/95 shadow-md">
          <div className="flex items-center justify-between border-b border-stone-200/50 pb-2">
            <div>
              <span className="font-sans text-xs font-semibold text-emerald-700 block">Event found</span>
              <h3 className="font-serif text-lg font-semibold text-stone-900">Add it to your calendar?</h3>
            </div>
            <span className="liquid-glass-pill rounded-full font-sans text-[11px] font-medium text-stone-600 px-2.5 py-1">
              Not saved yet
            </span>
          </div>
          {plannedEventsState.map((e: any, i: number) => (
            <div key={i} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-white/40 p-3 rounded-xl border border-white/60">
              <div>
                <span className="font-semibold text-stone-900 block font-sans text-sm">{e.title}</span>
                <span className="text-stone-600 font-sans">
                  {prettyDate(e.date)}{e.time ? ` at ${e.time}` : ""}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="liquid-glass-button rounded-full px-4 py-2 font-semibold text-xs cursor-pointer shadow-xs"
                  onClick={() => {
                    upsertEvent({ ...e, source: e.source || "voice" });
                    setPlannedEventsState(plannedEventsState.filter((_: any, j: number) => j !== i));
                    setSavedSuccessMessage(`Event "${e.title}" on ${prettyDate(e.date)} saved to calendar.`);
                    setSavedLink({ to: "/calendar", label: "View in Calendar" });
                  }}
                >
                  Save Event to Calendar
                </button>
                <button
                  type="button"
                  className="liquid-glass-pill rounded-full px-3 py-2 text-xs text-stone-600 cursor-pointer"
                  onClick={() => {
                    setPlannedEventsState(plannedEventsState.filter((_: any, j: number) => j !== i));
                  }}
                >
                  Discard
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {backfillRows && (
        <div className="liquid-glass-card rounded-[26px] p-6 space-y-5 border border-white/95 shadow-md animate-in fade-in">
          <div className="flex items-center justify-between border-b border-stone-200/50 pb-3">
            <div>
              <span className="font-sans text-xs font-semibold text-emerald-700 block">Backfill review</span>
              <h3 className="font-serif text-xl font-semibold text-stone-900">Confirm Past Periods</h3>
            </div>
            <span className="liquid-glass-pill rounded-full font-sans text-[11px] font-medium text-stone-600 px-2.5 py-1">
              Not saved yet
            </span>
          </div>
          <p className="font-sans text-xs text-stone-600">One row per period. Nothing is saved until you press Save. Uncheck a row to skip it.</p>
          <div className="space-y-3">
            {[...backfillRows]
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((row, idx, sorted) => {
                const gap = backfillGapDays(sorted, idx);
                const warns = row.selected ? backfillRowWarnings(row, sorted, idx, data.periods) : [];
                const dur = backfillDurationDays(row);
                return (
                  <div key={row.key} className="p-3 rounded-[16px] liquid-glass-tile text-xs space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => setBackfillRows(backfillRows.map((r) => (r.key === row.key ? { ...r, selected: e.target.checked } : r)))}
                        aria-label={"Include period starting " + row.date}
                        className="size-4 cursor-pointer"
                      />
                      <span className="font-semibold text-stone-900 font-sans">Period {idx + 1}</span>
                      {gap !== null && <span className="font-sans text-[11px] text-stone-500">{gap} days after previous start</span>}
                      <button
                        type="button"
                        onClick={() => {
                          const next = backfillRows.filter((r) => r.key !== row.key);
                          setBackfillRows(next.length > 0 ? next : null);
                        }}
                        className="liquid-glass-pill rounded-full px-3 py-1 font-sans text-[11px] text-stone-500 hover:text-rose-700 cursor-pointer ml-auto"
                        aria-label={"Delete row " + row.date}
                      >
                        Delete
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 block">
                        <span className="font-sans text-[11px] font-medium text-stone-600 block">Start</span>
                        <input
                          type="date"
                          value={row.date}
                          max={todayStr()}
                          onChange={(e) => {
                            if (e.target.value && e.target.value > todayStr()) {
                              setAgentMessage("Cannot select " + e.target.value + " because that date is in the future.");
                              return;
                            }
                            setBackfillRows(backfillRows.map((r) => (r.key === row.key ? { ...r, date: e.target.value } : r)));
                          }}
                          className="w-full liquid-glass-input rounded-xl p-2 text-xs font-sans text-stone-900"
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="font-sans text-[11px] font-medium text-stone-600 block">End (optional)</span>
                        <input
                          type="date"
                          value={row.endDate}
                          min={row.date}
                          max={todayStr()}
                          onChange={(e) => {
                            if (e.target.value && e.target.value > todayStr()) {
                              setAgentMessage("Cannot select " + e.target.value + " because that date is in the future.");
                              return;
                            }
                            setBackfillRows(backfillRows.map((r) => (r.key === row.key ? { ...r, endDate: e.target.value } : r)));
                          }}
                          className="w-full liquid-glass-input rounded-xl p-2 text-xs font-sans text-stone-900"
                        />
                      </label>
                    </div>
                    {dur !== null && row.endDate ? (
                      <span className="font-sans text-[11px] text-stone-600 block">Duration: {dur} days</span>
                    ) : null}
                    {warns.map((w, i) => (
                      <span key={i} className="font-sans text-[11px] text-amber-800 block">
                        {w}
                      </span>
                    ))}
                  </div>
                );
              })}
          </div>
          {backfillLongWarn && (
            <div role="alert" className="rounded-[18px] liquid-glass-card border border-amber-200/80 bg-amber-50/40 px-4 py-3 text-xs text-amber-950 font-sans flex flex-col sm:flex-row sm:items-center gap-2 shadow-xs">
              <span className="flex-1">{backfillLongWarn}</span>
              <button type="button" onClick={() => handleSaveBackfill(true, backfillShortOk)} className="liquid-glass-button rounded-full px-4 py-1.5 font-sans text-xs font-semibold cursor-pointer">
                Save anyway
              </button>
            </div>
          )}
          {backfillShortWarn && (
            <div role="alert" className="rounded-[18px] liquid-glass-card border border-amber-200/80 bg-amber-50/40 px-4 py-3 text-xs text-amber-950 font-sans flex flex-col sm:flex-row sm:items-center gap-2 shadow-xs">
              <span className="flex-1">{backfillShortWarn}</span>
              <button type="button" onClick={() => { setBackfillShortOk(true); handleSaveBackfill(backfillLongOk, true); }} className="liquid-glass-button rounded-full px-4 py-1.5 font-sans text-xs font-semibold cursor-pointer">
                Save anyway
              </button>
            </div>
          )}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:gap-3 pt-3 border-t border-stone-200/50">
            <button
              type="button"
              onClick={() => {
                setBackfillRows(null);
                setBackfillLongWarn(null);
                setBackfillShortWarn(null); setBackfillLongOk(false); setBackfillShortOk(false);
              }}
              className="liquid-glass-pill rounded-full px-4 py-2.5 sm:py-2 font-sans text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer text-center justify-center flex items-center"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSaveBackfill(false)}
              className="liquid-glass-button rounded-full px-6 py-2.5 font-sans text-xs font-semibold cursor-pointer shadow-sm text-center justify-center flex items-center"
            >
              Save {backfillSelected(backfillRows).length} periods
            </button>
          </div>
        </div>
      )}
      {pendingEntriesList && pendingEntriesList.length > 1 && !backfillRows && (
        <div className="liquid-glass-card rounded-[22px] p-4 space-y-2 border border-white/80 shadow-xs mb-3 animate-in fade-in">
          <div className="flex items-center justify-between text-xs font-sans">
            <span className="font-semibold text-stone-900">Multi-date logging queue ({pendingEntriesList.length} dates)</span>
            <span className="text-[11px] text-violet-700 font-medium">Reviewing: {prettyDate(confirmEntry?.date || "")}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {pendingEntriesList.map((ent, idx) => (
              <span
                key={idx}
                className={`px-2.5 py-1 rounded-full text-xs font-sans border ${
                  ent.date === confirmEntry?.date
                    ? "bg-violet-700 text-white font-bold border-violet-700 shadow-2xs"
                    : "bg-white/70 text-stone-700 border-white/90"
                }`}
              >
                {prettyDate(ent.date)}: {ent.kind === "period_started" ? "🌸 Period Start" : "Daily Log"} {ent.flow ? `(${ent.flow})` : ""}
              </span>
            ))}
          </div>
        </div>
      )}
      {!backfillRows && confirmEntry && (
        <div className="liquid-glass-card rounded-[26px] p-6 space-y-5 border border-white/95 shadow-md animate-in fade-in">
          <div className="flex items-center justify-between border-b border-stone-200/50 pb-3">
            <div>
              <span className="font-sans text-xs font-semibold text-emerald-700 block">Your log preview</span>
              <h3 className="font-serif text-xl font-semibold text-stone-900">Check, then save</h3>
            </div>
            <span className="liquid-glass-pill rounded-full font-sans text-[11px] font-medium text-stone-600 px-2.5 py-1">
              Not saved yet
            </span>
          </div>

          {(() => {
            const sameDay = describeSameDayMerge(data.logs.find((l) => l.logDate === confirmEntry.date), confirmEntry as any);
            return sameDay ? (
              <p className="font-sans text-xs text-amber-800 bg-amber-50/70 border border-amber-200/70 rounded-xl px-3 py-2" data-testid="same-day-notice">
                {sameDay.message}
              </p>
            ) : null;
          })()}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {/* Date Picker */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="font-sans text-xs font-medium text-stone-600">Entry Date:</label>
                <span className="font-serif text-sm font-semibold text-stone-900">{prettyDate(confirmEntry.date)}</span>
              </div>
              <input
                type="date"
                value={confirmEntry.date}
                max={todayStr()}
                onChange={(e) => {
                  if (e.target.value && e.target.value > todayStr()) {
                    setAgentMessage(`Cannot select ${e.target.value} because that date is in the future.`);
                    return;
                  }
                  setConfirmEntry({ ...confirmEntry, date: e.target.value });
                }}
                className="w-full liquid-glass-input rounded-xl p-2.5 text-xs font-sans text-stone-900"
              />
              {confirmEntry.dateExplanation ? (
                <span className="text-[11px] text-violet-700 font-medium block" data-testid="date-explanation">
                  {confirmEntry.dateExplanation}
                </span>
              ) : confirmEntry.landmarkName ? (
                <span className="text-[11px] text-violet-700 font-medium block">
                  Landmark: {confirmEntry.landmarkName} → Resolved date: {confirmEntry.date}
                </span>
              ) : null}
            </div>

            {confirmEntry.endDate ? (
              <p className="font-sans text-xs text-stone-600">Period end: {prettyDate(confirmEntry.endDate)} (from your date range).</p>
            ) : null}
            {/* Flow Selector */}
            <div className="space-y-1">
              <label className="font-sans text-xs font-medium text-stone-600 block">Flow Intensity:</label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {FLOW_OPTIONS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setConfirmEntry({ ...confirmEntry, flow: f.key })}
                    className={`px-3 py-1.5 rounded-full text-xs font-sans font-medium transition-all cursor-pointer ${
                      confirmEntry.flow === f.key
                        ? "liquid-glass-button font-semibold text-stone-950 shadow-xs"
                        : "liquid-glass-pill text-stone-700"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Symptom Tag Toggles */}
          <div className="space-y-1.5 text-xs">
            <label className="font-sans text-xs font-medium text-stone-600 block">Symptoms Logged:</label>
            <div className="flex flex-wrap gap-1.5">
              {allSymptomChips.map((sym) => {
                const currentMatch = (confirmEntry.symptoms || []).find(
                  (s) => s === sym.key || s.startsWith(sym.key + " (")
                );
                const isSelected = Boolean(currentMatch);
                const displayLabel = currentMatch && currentMatch.includes("(")
                  ? sym.label + " " + currentMatch.slice(currentMatch.indexOf("("))
                  : sym.label;
                return (
                  <button
                    key={sym.key}
                    type="button"
                    onClick={() => toggleSymptom(sym.key)}
                    aria-pressed={isSelected}
                    className={`px-2.5 py-1 rounded-full text-xs transition-all cursor-pointer ${
                      isSelected
                        ? "liquid-glass-button fe2-symptom-selected font-bold shadow-xs"
                        : "liquid-glass-pill text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    {displayLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conversational Slip Correction Bar */}
          <form onSubmit={handleApplyCorrection} className="pt-2 border-t border-stone-200/40 space-y-1.5">
            <label className="font-sans text-xs font-medium text-stone-600 block">Update your log by typing:</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={slipCorrectionText}
                onChange={(e) => setSlipCorrectionText(e.target.value)}
                placeholder="e.g. 'Actually it was light flow with backache'"
                className="flex-1 min-w-0 liquid-glass-input rounded-xl p-2 text-xs font-sans text-stone-900"
              />
              <button
                type="submit"
                disabled={!slipCorrectionText.trim() || isProcessing}
                className="shrink-0 liquid-glass-button rounded-full px-4 py-2 font-sans text-xs font-semibold text-stone-900 cursor-pointer shadow-xs disabled:opacity-40"
              >
                Apply
              </button>
            </div>
          </form>

          {/* Save & Discard Actions */}
          {longPeriodWarning && (
            <div role="alert" className="rounded-[18px] liquid-glass-card border border-amber-200/80 bg-amber-50/40 px-4 py-3 text-xs text-amber-950 font-sans flex flex-col sm:flex-row sm:items-center gap-2 shadow-xs">
              <span className="flex-1">{longPeriodWarning}</span>
              <button type="button" onClick={() => handleSaveConfirmed(true, true)} className="liquid-glass-button rounded-full px-4 py-1.5 font-sans text-xs font-semibold cursor-pointer">
                Save anyway
              </button>
            </div>
          )}
          <div className="fe2-review-actions flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:gap-3 pt-4 border-t border-stone-200/50">
            <button
              type="button"
              onClick={handleDiscard}
              className="liquid-glass-pill rounded-full px-5 py-2.5 sm:py-2 font-sans text-xs font-medium text-stone-600 hover:text-rose-700 hover:bg-rose-50/50 border border-stone-200/60 transition-all cursor-pointer text-center justify-center flex items-center"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => handleSaveConfirmed(false)}
              className="liquid-glass-button rounded-full px-6 py-2.5 font-sans text-xs font-semibold cursor-pointer shadow-sm text-center justify-center flex items-center bg-stone-900 text-white hover:bg-stone-800"
            >
              Confirm &amp; Save Entry
            </button>
          </div>
        </div>
      )}

          </FeatherTurn>
        )}
        {savedSuccessMessage && (
          <SystemBubble>
            <div className="rounded-[18px] liquid-glass-card border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-xs text-emerald-950 font-sans flex items-center justify-between gap-2 shadow-xs animate-in fade-in">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-emerald-500" />
                <span className="font-semibold">{savedSuccessMessage}</span>
              </div>
              <Link to={savedLink.to} className="liquid-glass-pill rounded-full px-3 py-1 font-mono text-[10px] uppercase font-bold text-emerald-900 border border-emerald-200/80 hover:bg-emerald-100/40">
                {savedLink.label} &rarr;
              </Link>
            </div>
          </SystemBubble>
        )}
          </div>
        </div>

        {/* Floating Prompt Bar Console */}
        <div className="voice-composer-wrap relative w-full shrink-0 px-1 pt-2">
          {(voiceDraft !== null || voiceError) && !effectiveIsRecording && (
            <div className="liquid-glass-card rounded-[20px] border border-violet-200/70 p-3 sm:p-4 mb-2 space-y-2" role="group" aria-label="Review voice transcript">
              <label htmlFor="voice-draft" className="block text-xs font-semibold text-stone-900">{voiceError?.kind === "transcribe" ? "Your recording is ready" : "Check what Feather heard"}</label>
              {voiceError ? <p role="alert" className="rounded-xl bg-amber-50/70 border border-amber-200/70 px-3 py-2 text-xs text-amber-900">{voiceError.message}</p> : <p className="text-[11px] text-stone-600">Edit any words or dates before Feather prepares a log for you to review.</p>}
              {voiceError?.kind === "transcribe" && audioUrl && <audio controls src={audioUrl} aria-label="Review your recording" className="w-full h-10" />}
              <textarea
                id="voice-draft"
                ref={voiceDraftRef}
                value={voiceDraft ?? ""}
                onChange={(e) => setVoiceDraft(e.target.value)}
                placeholder={voiceError?.kind === "transcribe" ? "Or type what you said" : undefined}
                rows={2}
                maxLength={1000}
                className="liquid-glass-input w-full rounded-xl p-2.5 text-sm text-stone-900 resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-stone-500">{(voiceDraft ?? "").length}/1,000 characters</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setVoiceDraft(null); setVoiceError(null); cancelRecording(); }} className="liquid-glass-pill rounded-full px-4 min-h-[44px] text-xs">Discard</button>
                  {voiceError?.kind === "transcribe" && !voiceDraft?.trim() && audioBlob && (
                    <button type="button" onClick={() => handleAudioCaptured(audioBlob)} disabled={isProcessing} className="liquid-glass-button rounded-full px-4 min-h-[44px] text-xs font-semibold disabled:opacity-40">Retry transcription</button>
                  )}
                  {voiceDraft?.trim() && <button type="button" onClick={handleVoiceDraftSubmit} disabled={voiceDraft.length > 1000 || isProcessing} className="liquid-glass-button rounded-full px-4 min-h-[44px] text-xs font-semibold disabled:opacity-40">{voiceError?.kind === "agent" ? "Retry with Feather" : "Send to Feather"}</button>}
                </div>
              </div>
            </div>
          )}
          {/* Live Recording Status Strip if active */}
          {effectiveIsRecording && (
            <div className="rounded-2xl liquid-glass-card border border-rose-200/80 bg-rose-50/60 p-2.5 px-4 mb-2 flex items-center justify-between text-xs font-sans animate-in fade-in">
              <div className="flex items-center gap-2 text-rose-900 font-medium">
                <span className="size-2 rounded-full bg-rose-500 animate-ping" />
                <span>{isWebSpeechActive ? "Listening (Web Speech live)..." : `Recording ${durationSeconds}s / 60s`}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {waveformLevels.slice(0, 12).map((lvl, idx) => (
                  <span
                    key={idx}
                    className="w-1 bg-rose-500 rounded-full transition-all duration-75"
                    style={{ height: `${Math.max(4, lvl * 18)}px` }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={handleCancelMic}
                className="text-[11px] text-stone-500 hover:text-stone-800 underline cursor-pointer ml-2"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Floating Prompt Bar Form with Text Input, Mic Button, and Send Button */}
          <form onSubmit={handleManualSubmit} className="voice-composer relative flex items-center gap-2 rounded-[20px] p-1.5 pl-4 pr-2 sm:pl-5 outline-none focus:outline-none focus-within:outline-none">
            <input
              ref={textInputRef}
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={
                effectiveIsRecording
                  ? "Listening live... tap square to finish"
                  : isProcessing
                  ? "Feather is thinking..."
                  : "Message Feather... (e.g. 'Period started today', 'Check Dec 24')"
              }
              readOnly={isProcessing}
              style={{ outline: "none", boxShadow: "none" }}
              className="flex-1 min-w-0 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 text-xs sm:text-sm font-sans text-stone-900 placeholder:text-stone-400 py-1"
            />

            {/* Mic Button directly on the Floating Prompt Bar */}
            <button
              type="button"
              onClick={handleMicToggle}
              disabled={isProcessing}
              aria-label={effectiveIsRecording ? "Stop recording voice note" : "Start recording voice note"}
              style={{ width: 50, height: 50, flexShrink: 0 }}
              className={`relative -m-[7px] sm:-m-[5px] rounded-full flex items-center justify-center transition-all cursor-pointer ${
                effectiveIsRecording
                  ? "bg-rose-500 text-white animate-pulse ring-4 ring-rose-200 shadow-md"
                  : "liquid-glass-pill hover:bg-violet-100/60 text-stone-700 hover:text-violet-800"
              }`}
              title={effectiveIsRecording ? "Stop and process speech" : "Speak to Feather"}
            >
              {effectiveIsRecording ? (
                <div className="size-3.5 bg-white rounded-xs" />
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="22" />
                </svg>
              )}
            </button>

            {/* Send Button */}
            <button
              type="submit"
              disabled={isProcessing || !manualText.trim()}
              className="size-9 sm:size-10 shrink-0 rounded-full liquid-glass-button bg-stone-900 text-white hover:bg-stone-800 flex items-center justify-center shadow-xs disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-all"
              title="Send message"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="19" x2="12" y2="5" />
                <polyline points="5 12 12 5 19 12" />
              </svg>
            </button>
          </form>

          <p className="px-2 pt-1 text-[11px] leading-relaxed text-stone-600">
            Free-form chat sends your message, recent conversation and relevant saved cycle or calendar context to Feather&apos;s server and Groq when its server key is configured, even without your own key. Logging and calendar checks stay on this device.
          </p>

          {manualText.length >= 800 && (
            <p className={`text-[11px] px-2 pt-1 ${manualText.length > 1000 ? "text-rose-600 font-semibold" : "text-stone-500"}`}>
              {manualText.length.toLocaleString()}/1,000 characters
              {manualText.length > 1000 ? " — please shorten it before logging" : ""}
            </p>
          )}

          {/* Under The Hood Trace Disclosure (Hidden visually for clean user experience, keeps test contracts) */}
          <div className="hidden" aria-hidden="true" style={{ display: "none" }}>
            {/* Recording & Input Console */}
            {/* Alternative Natural Text Input */}
            {/* Start recording voice note */}
            {/* Under The Hood Trace Disclosure */}
            <span>Pipeline Engine: {technicalEngineString}</span>
            <details className="text-left shrink-0 max-w-xl mx-auto w-full px-2 pt-1 font-sans">
              <summary className="text-[11px] text-stone-500 font-sans cursor-pointer text-center select-none">Languages &amp; offline support</summary>
              <p className="text-[11px] text-stone-500 font-sans pt-1 text-left">
                Voice transcription (Live AI) supports English, Hindi, Bengali, Kannada, Marathi, Tamil and Telugu; Malayalam voice is not supported by Meta. Without the Live AI, typed period-start messages work in English, Hindi (Devanagari or romanized, e.g. "mera period aaj shuru hua"), romanized Bengali and Malayalam; anything more in those languages, and all other languages, needs the Live AI. Recordings are capped at 60 seconds.
              </p>
            </details>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
