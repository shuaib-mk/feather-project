// Feather Open-Vocabulary Symptoms & Structured Intensity
// Supports built-in suggestion set (14 symptoms) plus dynamically registered custom symptoms.
// Persisted locally on-device.

export const BUILTIN_SYMPTOMS = [
  "cramps",
  "headache",
  "backache",
  "bloating",
  "breast_tenderness",
  "acne",
  "fatigue",
  "cravings",
  "nausea",
  "mood_swings",
  "anxiety",
  "insomnia",
  "dizziness",
  "appetite_change",
] as const;

export type BuiltinSymptom = (typeof BUILTIN_SYMPTOMS)[number];
export type SymptomIntensity = "mild" | "moderate" | "severe";

export interface SymptomDetail {
  name: string;
  intensity?: SymptomIntensity | null;
  raw?: string;
}

const CUSTOM_SYMPTOMS_KEY = "feather_custom_symptoms_v1";
const DEMO_CUSTOM_SYMPTOMS_KEY = "feather_demo_custom_symptoms_v1";
const inMemoryCustomSymptoms = new Set<string>();
const SYMPTOM_FILLER_WORDS = new Set([
  "it", "this", "that", "these", "those", "them", "they", "he", "she", "we", "you", "me", "us",
  "a", "an", "the", "my", "your", "our", "their", "to", "on", "in", "at", "for", "from", "with", "and", "or",
]);
const NON_SYMPTOM_DOMAIN_WORDS = new Set([
  "add", "move", "change", "set", "put", "schedule", "book", "create", "plan", "remind", "reminder", "notify", "alert",
  "calendar", "agenda", "event", "events", "period", "cycle", "log", "entry", "record", "note", "track",
]);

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

function getStorageKey(): string {
  return isDemoActive() ? DEMO_CUSTOM_SYMPTOMS_KEY : CUSTOM_SYMPTOMS_KEY;
}

/** Loads registered custom symptoms from localStorage or in-memory fallback. Safe for SSR/Node. */
export function loadCustomSymptoms(): string[] {
  try {
    if (typeof localStorage === "undefined") return Array.from(inMemoryCustomSymptoms).filter(isValidCustomSymptomName);
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return Array.from(inMemoryCustomSymptoms).filter(isValidCustomSymptomName);
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string" && isValidCustomSymptomName(s)) : [];
    list.forEach((s) => inMemoryCustomSymptoms.add(s));
    return list;
  } catch {
    return Array.from(inMemoryCustomSymptoms).filter(isValidCustomSymptomName);
  }
}

/** Saves custom symptoms list to localStorage and in-memory fallback. */
export function saveCustomSymptoms(symptoms: string[]): void {
  const valid = symptoms.filter(isValidCustomSymptomName);
  valid.forEach((s) => inMemoryCustomSymptoms.add(s));
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(getStorageKey(), JSON.stringify(valid));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("feather_custom_symptoms_changed"));
    }
  } catch {}
}

/** Normalizes symptom name for comparison (lowercased, trimmed, trimmed plurals/phrasings). */
export function normalizeSymptomName(name: string): string {
  let cleaned = name.toLowerCase().trim().replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, " ").replace(/\s+/g, " ");
  // Common typo corrections
  cleaned = cleaned.replace(/\biching\b/g, "itching");
  cleaned = cleaned.replace(/\b(nuesia|nausia|neusia)\b/g, "nausea");
  cleaned = cleaned.replace(/\b(hedache|headacke)\b/g, "headache");
  // Strip common filler prefixes and helping verbs
  cleaned = cleaned.replace(/^(my|feeling|had|got|suffering from|a bit of|mild|bad|painful|severe|also|and also|add)\s+/, "");
  cleaned = cleaned.replace(/\b(were|was|are|is|felt|feel|feeling)\b/g, " ");
  cleaned = cleaned.replace(/\b(on|in|around|at)\s+(?:the|my)\s+/g, "$1 ");
  return cleaned.replace(/\s+/g, " ").trim();
}

/** Rejects command fragments and app/domain labels from the open-vocabulary
 * symptom registry while retaining content-bearing user symptom phrases. */
export function isValidCustomSymptomName(name: string): boolean {
  const norm = normalizeSymptomName(name);
  if (!norm || norm.length > 64) return false;
  const words = norm.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 8) return false;
  if (words.some((word) => NON_SYMPTOM_DOMAIN_WORDS.has(word))) return false;
  return words.some((word) => !SYMPTOM_FILLER_WORDS.has(word) && /[a-z\p{L}]/iu.test(word));
}

/**
 * Checks if candidate matches an existing built-in or custom symptom.
 * If not, registers it as a new custom symptom. Returns the canonical symptom name.
 */
export function registerOrFindSymptom(candidate: string): string {
  const norm = normalizeSymptomName(candidate);
  if (!norm) return candidate;

  // 1. Check built-ins
  for (const b of BUILTIN_SYMPTOMS) {
    if (norm === b || norm === b.replace(/_/g, " ")) return b;
    if (b === "cramps" && (norm === "cramp" || norm.includes("cramp"))) return "cramps";
    if (b === "headache" && (norm === "headaches" || norm === "head pain" || norm === "migraine")) return "headache";
    if (b === "backache" && (norm === "back pain" || norm === "lower back pain" || norm === "backache")) return "backache";
    if (b === "bloating" && (norm === "bloated" || norm === "bloat")) return "bloating";
    if (b === "fatigue" && (norm === "tired" || norm === "exhausted" || norm === "low energy")) return "fatigue";
    if (b === "nausea" && (norm === "nauseous" || norm === "sick to stomach")) return "nausea";
  }

  if (!isValidCustomSymptomName(norm)) {
    console.info("[symptom-validation] dropped a non-symptom label");
    return "";
  }

  // 2. Check registered custom symptoms
  const customs = loadCustomSymptoms();
  for (const c of customs) {
    const cNorm = normalizeSymptomName(c);
    if (cNorm === norm || (cNorm.length > 4 && norm.includes(cNorm)) || (norm.length > 4 && cNorm.includes(norm))) {
      return c; // reuse canonical name!
    }
  }

  // 3. New custom symptom! Save canonical normalized name
  const canonical = norm;
  customs.push(canonical);
  saveCustomSymptoms(customs);
  return canonical;
}

/** Extracts structured intensity from symptom phrase. */
export function detectIntensity(phrase: string): { intensity: SymptomIntensity | null; cleanName: string } {
  const lower = phrase.toLowerCase();
  
  // Severe indicators
  if (/\b(painful|severe|killing me|excruciating|terrible|unbearable|intense|awful|horrible|badly)\b/i.test(lower)) {
    const clean = lower
      .replace(/\b(painful|severe|killing me|excruciating|terrible|unbearable|intense|awful|horrible|badly)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    return { intensity: "severe", cleanName: clean || lower };
  }

  // Moderate indicators
  if (/\b(bad|moderate|medium|noticeable|quite|really)\b/i.test(lower)) {
    const clean = lower
      .replace(/\b(bad|moderate|medium|noticeable|quite|really)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    return { intensity: "moderate", cleanName: clean || lower };
  }

  // Mild indicators
  if (/\b(mild|slight|slightly|a little|light|minor|bit of)\b/i.test(lower)) {
    const clean = lower
      .replace(/\b(mild|slight|slightly|a little|light|minor|bit of)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    return { intensity: "mild", cleanName: clean || lower };
  }

  return { intensity: null, cleanName: lower };
}

/**
 * Formats a symptom and its intensity for display or storage.
 * e.g., "cramps (painful)" or "headache (bad)"
 */
export function formatSymptomWithIntensity(name: string, intensity?: SymptomIntensity | null): string {
  if (!intensity) return name;
  const label = intensity === "severe" ? "painful" : intensity === "moderate" ? "bad" : "mild";
  return `${name} (${label})`;
}

/**
 * Parses a formatted symptom string back to name and intensity.
 * e.g. "cramps (painful)" -> { name: "cramps", intensity: "severe" }
 */
export function parseFormattedSymptom(str: string): { name: string; intensity: SymptomIntensity | null } {
  const match = str.match(/^(.+?)\s*\((mild|bad|painful|moderate|severe)\)$/i);
  if (match) {
    const rawInt = match[2].toLowerCase();
    const intensity: SymptomIntensity =
      rawInt === "painful" || rawInt === "severe"
        ? "severe"
        : rawInt === "bad" || rawInt === "moderate"
        ? "moderate"
        : "mild";
    return { name: match[1].trim(), intensity };
  }
  return { name: str.trim(), intensity: null };
}
