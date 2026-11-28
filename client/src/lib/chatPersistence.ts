// Feather On-Device Persistent Chat & Compaction
// One persistent conversation thread per user stored offline in localStorage.
// Manages recent messages (~10 verbatim) and a compact running memory note (<=300 tokens).

export interface StoredChatMessage {
  role: "user" | "assistant";
  content: string;
  id?: string;
  timestamp?: number;
}

export interface PersistentChatData {
  messages: StoredChatMessage[];
  runningMemory: string; // Compact running memory note (<= 300 tokens / ~1200 chars)
  lastUpdated: number;
}

const STORAGE_KEY = "feather_persistent_chat_v1";
const DEMO_STORAGE_KEY = "feather_demo_chat_v1";
let inMemoryChatFallback: PersistentChatData | null = null;

function isDemoActive(): boolean {
  try {
    return (
      typeof localStorage !== "undefined" &&
      localStorage.getItem("feather_demo_active") === "1"
    );
  } catch {
    return false;
  }
}

export function getChatStorageKey(): string {
  return isDemoActive() ? DEMO_STORAGE_KEY : STORAGE_KEY;
}

/** Approximate token count for text (rough heuristic: ~4 characters per token). */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.trim().length / 4);
}

/**
 * Summarizes older messages into a concise running memory note.
 * Target: facts only (period dates, cycle patterns, active/custom symptoms, open items).
 * Stays strictly under 300 tokens (~1200 characters).
 */
export function summarizeHistoryIntoMemory(
  olderMessages: StoredChatMessage[],
  existingMemory: string = ""
): string {
  if (!olderMessages || olderMessages.length === 0) {
    return existingMemory;
  }

  // General extractive memory: preserve the newest conversational meaning
  // without deciding that particular vocabulary is more important. This makes
  // compaction language- and topic-agnostic and avoids phrase-specific rules.
  const excerpts: string[] = [];
  if (existingMemory.trim()) excerpts.push(existingMemory.trim());
  for (const msg of olderMessages) {
    const clean = String(msg.content || "").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const clipped = clean.length > 180 ? `${clean.slice(0, 177).trimEnd()}…` : clean;
    excerpts.push(`${msg.role === "user" ? "User" : "Feather"}: ${clipped}`);
  }

  const unique = Array.from(new Set(excerpts));
  const kept: string[] = [];
  let chars = 0;
  for (let i = unique.length - 1; i >= 0; i--) {
    const next = unique[i];
    if (chars + next.length + 2 > 1000) break;
    kept.unshift(next);
    chars += next.length + 2;
  }
  return kept.join("; ").trim();
}

/**
 * Compacts conversation history:
 * - Keeps the last 10 messages verbatim.
 * - Compresses messages beyond 10 into the running memory note (<= 300 tokens).
 */
export function compactChatHistory(
  messages: StoredChatMessage[],
  existingMemory: string = "",
  maxVerbatim: number = 10
): { recentMessages: StoredChatMessage[]; runningMemory: string } {
  if (messages.length <= maxVerbatim) {
    return {
      recentMessages: messages,
      runningMemory: existingMemory,
    };
  }

  const cutoff = messages.length - maxVerbatim;
  const older = messages.slice(0, cutoff);
  const recent = messages.slice(cutoff);

  const updatedMemory = summarizeHistoryIntoMemory(older, existingMemory);

  return {
    recentMessages: recent,
    runningMemory: updatedMemory,
  };
}

/** Loads persistent chat from localStorage. Safe against SSR. */
export function loadPersistentChat(): PersistentChatData {
  const fallback: PersistentChatData = inMemoryChatFallback || {
    messages: [],
    runningMemory: "",
    lastUpdated: Date.now(),
  };

  try {
    if (typeof localStorage === "undefined") return fallback;
    const key = getChatStorageKey();
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const data: PersistentChatData = {
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      runningMemory: typeof parsed.runningMemory === "string" ? parsed.runningMemory : "",
      lastUpdated: typeof parsed.lastUpdated === "number" ? parsed.lastUpdated : Date.now(),
    };
    inMemoryChatFallback = data;
    return data;
  } catch {
    return fallback;
  }
}

/** Saves persistent chat to localStorage, applying automatic compaction. */
export function savePersistentChat(chat: {
  messages: StoredChatMessage[];
  runningMemory?: string;
}): PersistentChatData {
  const compacted = compactChatHistory(chat.messages, chat.runningMemory || "");
  const payload: PersistentChatData = {
    messages: compacted.recentMessages,
    runningMemory: compacted.runningMemory,
    lastUpdated: Date.now(),
  };

  inMemoryChatFallback = payload;

  try {
    if (typeof localStorage !== "undefined") {
      const key = getChatStorageKey();
      localStorage.setItem(key, JSON.stringify(payload));
    }
  } catch (err) {
    console.warn("[Feather Chat] Failed to persist chat:", err);
  }

  return payload;
}

/** Clears the persistent chat for the current profile (e.g. demo reset). */
export function clearPersistentChat(): void {
  inMemoryChatFallback = null;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(getChatStorageKey());
    }
  } catch {}
}
