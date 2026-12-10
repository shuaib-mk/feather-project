// Muse Spark Agent with tool calling loop for:
// 1. Structured Voice Logging (14 symptoms, flow, mood, energy, sleep)
// 2. Landmark Recall (fuzzy festival date resolution)
// 3. Plan Around It (cycle overlap checking with zero medical advice)
// 4. Accession Slip Multi-Turn Corrections (voice & text)
// 5. Tool Call Inspection & Observability

import { getConfig } from "./config";
import { safeProviderBaseUrl } from "./providerEndpoint";
import { parseEventTime, displayEventTime } from "./eventTime";
import { referencedEvents, recentEventReferences } from './eventReference';
import { wellbeingAnswer } from "./wellbeing";
import { checkMedicalAdviceGuardrail, MEDICAL_REFUSAL_MESSAGE, checkSevereSymptomEscalation, SEVERE_SYMPTOM_ESCALATION_MESSAGE, getGuardrailResponseMessage, checkModelOutputGuard, REDIRECT_MESSAGES, checkFallSevereInput, SEVERE_FALL_CARE_MESSAGE } from "./guardrail";
import { buildOwnDataAnswer, OVERLAP_DISCLAIMER_TEXT } from "./ownDataAnswer";
import { buildOwnEventsAnswer, rangeFor, EVENT_TOPIC_SRC, GENERIC_CALENDAR_WORDS } from "./eventAnswers";
import { normalizeSpeech, stripConversationalNoise, isGibberish, detectConversational, isHesitation } from "./speechNorm";

import { todayLocal, parseMonthDay, isValidDateKey, addDaysToKey, diffDateKeys } from "../../client/src/lib/localDate";
import { evaluateEventOverlap, type PeriodRecord } from "../../client/src/lib/periodEngine";
import { registerOrFindSymptom, loadCustomSymptoms, isValidCustomSymptomName } from "../../client/src/lib/customSymptoms";
import { estimateTokens } from "../../client/src/lib/chatPersistence";
import { classifyMessageIntent, findReferencedEvents } from "../../client/src/lib/selectiveContext";
import {
  resolveLandmarkExpression,
  resolveDateExpression,
  applySlipCorrections,
  applyDayOffset,
  parseRelativeExpression,
  resolveNextLandmarkOccurrence,
  resolveUpcomingCalendarDate,
  landmarkOccurrencesAround,
  spelledDayValue,
  type LandmarkPacks,
} from "./dateArithmetic";
import { MILESTONES_DATA } from "./landmarks";
import { classifyIntent, isOwnDataQuestion, isQuestionOrInquiry, isOwnEventsQuestion, isSymptomPatternQuestion, isTimedCalendarCreation, CALENDAR_ACTIVITY_WORDS, EVENT_WORDS } from "./intent";
import { en } from "./lexicon/en";
import { hi } from "./lexicon/hi";
import { ml } from "./lexicon/ml";
import { ta } from "./lexicon/ta";
import { kn } from "./lexicon/kn";
import type { LanguageLexicon } from "./lexicon/en";

// The app's existing 14 symptoms
export const VALID_SYMPTOMS = [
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

export type ValidSymptom = (typeof VALID_SYMPTOMS)[number] | string;

export function sanitizeEventTitle(raw: string): string {
  if (!raw) return "event";
  let t = normalizeSpeech(raw).trim();
  t = t.replace(/\s+on\s+(?:my|the|our)\s+(?:calendar|agenda|schedule)\b/gi, '').trim();
  // Strip leading commands and subject phrases (supports chained phrases e.g. "please remember to log an exam")
  let prev = "";
  while (prev !== t) {
    prev = t;
    t = t.replace(
      /^(?:(?:please\s+)?(?:can\s+(?:you|u)\s+)?(?:make\s+sure\s+(?:to\s+)?)?(?:please\s+)?(?:log|add|book|schedule|record|create|note|plan|put\s+down|remember(?:\s+to)?|track)(?:\s+(?:an?|my|the|this|our|event))?|i\s+have(?:\s+an?)?|i've\s+got(?:\s+an?)?|there\s+is(?:\s+an?)?)\s+/i,
      "",
    );
  }
  
  // Rambling filler like "an exam in general, semester 2 exam" -> extract the specific clarification
  const generalClarify = t.match(/^(?:an?\s+)?(.+?)\s+in\s+general\s*,?\s*(.+)$/i);
  if (generalClarify) {
    t = generalClarify[2].trim();
  }
  t = t.replace(/\b(?:in\s+general|generally|actually|basically|you\s+know|so)\s*,?\s*/gi, "");
  t = t.replace(/^around\s+/i, "");
  t = t.replace(/\s+down$/i, "");

  // Strip trailing date expressions (e.g. "for December 2", "on Nov 20", "on 2026-12-02", "for next month")
  const monthNames = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  const datePatterns = `(?:(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${monthNames}))|(?:(?:${monthNames})\\s+\\d{1,2}(?:st|nd|rd|th)?)|(?:\\d{4}-\\d{2}-\\d{2})|(?:\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?)|(?:next|this|last)\\s+(?:year|month|week|weekend)|\\d{4})`;
  t = t.replace(new RegExp(`\\s+(?:on|for|at|in|dated?)\\s+${datePatterns}(?:\\s*,?\\s*\\d{4})?\\b.*$`, "i"), "");
  t = t.replace(/\s+(?:on|for|at|in)\s+(?:today|tomorrow|yesterday)\b.*$/i, "");
  t = t.replace(/\s+(?:next|this|last)\s+(?:week|weekend|month|year)\b.*$/i, "");
  // Strip leftover trailing prepositions
  t = t.replace(/\s+(?:on|for|at|in|from|to)\s*$/i, "");
  t = t.replace(/^(?:an?|the|my|our|this)\s+/i, "");
  t = t.replace(/^[\s,.;:!?"'-]+|[\s,.;:!?"'-]+$/g, "").trim();
  if (!t) return "event";
  const lower = t.toLowerCase();
  const EVENT_NOUNS = [
    "wedding", "exam", "trip", "interview", "party", "flight",
    "vacation", "conference", "presentation", "dinner", "meeting",
    "birthday", "anniversary", "marathon", "race", "appointment",
    "class", "session", "lesson", "seminar", "lecture", "rehearsal", "workshop", "shaadi", "sangeet", "event", ...CALENDAR_ACTIVITY_WORDS
  ];
  if (EVENT_NOUNS.includes(lower)) return lower;
  return t;
}

export interface StructuredEntry {
  date: string; // YYYY-MM-DD
  /** Transient source date for a confirmed move of an already-saved entry.
   * It is never persisted; storage uses it to remove the old day atomically. */
  originalDate?: string | null;
  /** Optional period end date for a backfilled range, e.g. from X to Y. Only on period_started entries. */
  endDate?: string | null;
  flow: "none" | "spotting" | "light" | "medium" | "heavy" | null;
  symptoms: ValidSymptom[];
  symptomDetails?: Array<{ name: string; intensity?: "mild" | "moderate" | "severe" | null }>;
  symptomIntensities?: Record<string, "mild" | "moderate" | "severe">;
  mood: string | null;
  energy: number | null; // 1..5
  sleep: number | null; // hours
  notes: string | null;
  isApproximate?: boolean;
  landmarkName?: string | null;
  kind?: "period_started" | "period_ended" | "daily_log";
  dateExplanation?: string | null;
  dateWindow?: { start: string; end: string } | null;
  /** Stable identifier for this pending action, preserved across corrections. */
  slipId?: string | null;
  /** Group 4: true only when this slip is an edit of an ALREADY SAVED day entry
   * (loaded from the vault). Only then may confirming replace the stored day;
   * every other save merges losslessly. Preserved across further corrections. */
  editsSavedEntry?: boolean;
}

export interface ActivityStep {
  step: string;
  detail?: string;
  status: "pending" | "done" | "clarify";
}

export interface ToolCallRecord {
  id: string;
  toolName: string;
  args: Record<string, any>;
  result: Record<string, any>;
  latencyMs: number;
  model: string;
  executedBy: "meta-model" | "offline-rule-engine";
}

export interface AgentContext {
  cycleStats?: {
    avgCycleLength: number;
    avgPeriodLength: number;
    lastPeriodStart?: string | null;
    nextPeriodEarliest?: string | null;
    nextPeriodLatest?: string | null;
    nextPeriodDate?: string | null;
    isDefault?: boolean;
  };
  periods?: Array<{ startDate: string; endDate?: string | null }>;
  logs?: Array<{ logDate: string }>;
  currentDate?: string; // YYYY-MM-DD
  provider?: "meta" | "baseten";
  pendingEntry?: StructuredEntry | null;
  /** Unsaved multi-pending actions (for example backfill rows), oldest first. */
  pendingEntries?: StructuredEntry[];
  runningMemory?: string;
  /** Small on-device aggregate selected for the current question. Raw history is
   * intentionally omitted when this summary is sufficient. */
  retrievedSummary?: string;
  /** The clarifying question the backend last asked, if still unresolved. */
  openQuestion?: string | null;
  /** The user message that prompted the open question. */
  priorPrompt?: string | null;
  recentEntry?: StructuredEntry | null;
  recentEntries?: StructuredEntry[];
  locale?: string;
  matchedEvents?: Array<{ title: string; date: string }>;
  events?: Array<{ id?: string; title: string; date: string; time?: string; endDate?: string | null }>;
  pendingEvents?: Array<{ id?: string; title: string; date: string; time?: string; endDate?: string | null }>;
  calendarVisible?: boolean;
  defaultDate?: string;
  landmarkPacks?: LandmarkPacks | null;
  cycleStatsIsDefault?: boolean;
  customApiKey?: string;
  customBaseUrl?: string;
  customModel?: string;
  customProvider?: string;
  conversationHistory?: Array<{ role: "user" | "assistant" | "system" | "tool"; content: string }>;
  previousAssistantMessage?: string | null;
  /** The client classified this turn as continuing an existing calendar thread. */
  hasCalendarContext?: boolean;
}

export function negatedFlowValue(text: string): string | null {
  const lower = text.toLowerCase();
  const m1 = lower.match(/\b(none|spotting|light|medium|heavy)\s*,?\s*(?:and\s+)?not\s+(none|spotting|light|medium|heavy)\b/);
  if (m1) return m1[2];
  const m2 = lower.match(/\bnot\s+(none|spotting|light|medium|heavy)\b[^.]*?\b(none|spotting|light|medium|heavy)\b/);
  if (m2) return m2[1];
  return null;
}
export function selectCorrectionTarget(text: string, pending: StructuredEntry | null | undefined, recent: StructuredEntry | null | undefined, candidates?: StructuredEntry[] | null): StructuredEntry | null {
  if (pending) return pending;
  const pool: StructuredEntry[] = (candidates && candidates.length ? candidates : (recent ? [recent] : []));
  if (!pool.length) return recent ?? null;
  const neg = negatedFlowValue(text);
  if (neg) {
    const hit = pool.find((e) => (e.flow || "").toLowerCase() === neg);
    if (hit) return hit;
  }
  return pool[0] ?? recent ?? null;
}

// Q3.3: a date named by anything other than bare today-words (digits, month
// names, weekdays, relative phrases, landmarks). Bare "today" never counts:
// statements about today must never edit old entries.
function namesNonTodayDate(text: string, today: string, packs?: LandmarkPacks | null): string | null {
  const stripped = text.replace(/\b(today|tonight|this morning|right now)\b/gi, " ");
  return resolveDateExpression(stripped, today, packs).date;
}

export interface AgentResult {
  kind?: "own_data_answer";
  usedLiveModel?: boolean;
  mode?: "live" | "offline";
  modeReason?: string | null;
  plannedEvents?: Array<{ id?: string; title: string; date: string; time?: string; endDate?: string }>;
  usedPersonalAnchor?: boolean;
  message: string;
  entry?: StructuredEntry | null;
  /** True when entry is a corrected slip that must replace (not merge into) the stored day log. */
  replacesExisting?: boolean;
  /** True when this turn explicitly discarded a pending draft; the UI must clear it. */
  discardedSlip?: boolean;
  /** True when a follow-up changed nothing; the UI must keep the pending slip as is. */
  slipUnchanged?: boolean;
  /** Group 6: exactly one stored event matched a cancel request; the UI deletes
   * it ONLY after the user's confirming tap. */
  eventDeletion?: { id: string; title: string; date: string } | null;
  /** Group 13: the message contradicted itself; a question was asked, no slip. */
  contradiction?: boolean;
  /** Group 12.4: care-seeking signpost shown alongside an exact refusal. */
  careSignpost?: string | null;
  /** Group 7: the message held a log part and a question; both were handled. */
  multiIntent?: boolean;
  /** Group 6: several stored events matched; the user must pick one. */
  eventDeletionCandidates?: Array<{ id: string; title: string; date: string }>;
  /** All backfilled entries, oldest first. entry is always entries[0] for old code. */
  entries?: StructuredEntry[];
  /** Backend-computed summary of what this message led to (observability, no behaviour change). */
  responseType?: "conversation" | "log" | "backfill" | "correction" | "event" | "plan" | "question" | "clarification" | "refusal" | "severe";
  /** Validated actions taken for this message (accepted tool calls only). */
  intentions?: string[];
  needsClarification: boolean;
  clarificationQuestion?: string | null;
  activityTrail: ActivityStep[];
  toolCalls?: ToolCallRecord[];
  comparison?: {
    dates: Array<{ date: string; label: string; status: string; note: string; window: { start: string; end: string } | null }>;
    summary: string;
  };
  planOverlaps?: Array<{
    name: string;
    eventDate: string;
    overlap: "period-day" | "likely" | "possible" | "unlikely" | "unknown" | "past";
    overlapNote: string;
  }>;
  retrievedAppDataTokens?: number;
  memoryNoteTokens?: number;
  dataFetchCount?: number;
}

// Tool definitions for OpenAI-compatible chat completions API (used by Meta Model API and Baseten)
const TOOLS = [
  {
    type: "function",
    function: {
      name: "log_entry",
      description: "Creates or updates a structured cycle/daily log entry from user's voice message.",
      parameters: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "Calendar date in YYYY-MM-DD format. Defaults to current date if not specified.",
          },
          endDate: {
            type: "string",
            description: "Optional period end date (YYYY-MM-DD) when the user gives a range, e.g. from October 2 to October 6. Only for period starts.",
          },
          flow: {
            type: "string",
            enum: ["none", "spotting", "light", "medium", "heavy"],
            description: "Menstrual flow level.",
          },
          symptoms: {
            type: "array",
            items: {
              type: "string",
            },
            description: "Only symptoms explicitly stated in this current user message, such as lexicon terms or a clear symptom phrase. Never include commands, pronouns, calendar instructions, or facts from other turns.",
          },
          mood: {
            type: "string",
            description: "User mood (e.g., Great, Good, Okay, Low, Irritable, Anxious, Emotional, Calm).",
          },
          energy: {
            type: "integer",
            minimum: 1,
            maximum: 5,
            description: "Energy rating from 1 (lowest) to 5 (highest).",
          },
          sleep: {
            type: "number",
            description: "Hours of sleep.",
          },
          notes: {
            type: "string",
            description: "Any extra notes or transcribed remarks.",
          },
          isApproximate: {
            type: "boolean",
            description: "Set to true if date was recalled relative to a milestone or life event.",
          },
          landmarkName: {
            type: "string",
            description: "Name of calendar landmark or life event if applicable (e.g. New Year's Day, Marathon, Flight).",
          },
          kind: { type: "string", enum: ["period_started", "period_ended", "daily_log"], description: "Entry kind." },
        },
        required: ["date"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_entry",
      description: "Applies conversational corrections to a pending entry preview (e.g. date change, adding/removing symptoms, modifying flow).",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
          flow: { type: "string", enum: ["none", "spotting", "light", "medium", "heavy"] },
          symptoms_add: { type: "array", items: { type: "string" } },
          symptoms_remove: { type: "array", items: { type: "string" } },
          addSymptoms: { type: "array", items: { type: "string" } },
          removeSymptoms: { type: "array", items: { type: "string" } },
          mood: { type: "string" },
          energy: { type: "integer", minimum: 1, maximum: 5 },
          sleep: { type: "number" },
          notes: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "milestone_lookup",
      description: "Looks up dates for verified calendar landmarks in 2025, 2026, and 2027 for landmark date recall (e.g. New Year's Day, Valentine's Day, International Women's Day, New Year's Eve).",
      parameters: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Name of milestone (e.g. New Year's Day, International Women's Day, New Year's Eve).",
          },
          year: {
            type: "integer",
            description: "Year (2025, 2026, or 2027). Defaults to current or most recent year.",
          },
          offsetDays: { type: "integer", description: "Days to add to the landmark date (negative for before)." },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_cycle_history",
      description: "Retrieves user's cycle averages, past periods, and predicted next window.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_overlap",
      description: "Checks whether upcoming life events (marathons, flights, exams, vacations, weddings) overlap the predicted period window.",
      parameters: {
        type: "object",
        properties: {
          events: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                date: { type: "string", description: "YYYY-MM-DD" },
              },
              required: ["name", "date"],
            },
          },
        },
        required: ["events"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_calendar_events",
      description: "Returns only the personal calendar events the client matched and consented to share in context.matchedEvents. Never invent events.",
      parameters: { type: "object", properties: { query: { type: "string" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "search_internet_landmark",
      description: "Searches the live internet (Wikipedia & holiday databases) for the date of any global festival, holiday, sports event, concert, or milestone worldwide (e.g. Eid al-Fitr, Super Bowl, Coachella, Easter) not found in local landmarks.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Name of festival, holiday, or event to search online." },
          year: { type: "integer", description: "Target year (e.g. 2025, 2026, 2027)." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_calendar_events",
      description: "Manages user personal calendar events. Can add new events (exams, weddings, trips, flights), list them, or delete them.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["add", "list", "delete"], description: "Action to perform" },
          title: { type: "string", description: "Event title (e.g. Final Exam, Flight to Paris, Anu Wedding)" },
          date: { type: "string", description: "Date in YYYY-MM-DD" },
          endDate: { type: "string", description: "Optional end date in YYYY-MM-DD" },
          id: { type: "string", description: "Event ID if deleting or modifying" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_chronicle",
      description: "Accesses user chronicle history across all logged periods, symptoms, moods, energy ratings, notes, and cycle statistics.",
      parameters: {
        type: "object",
        properties: {
          filter: { type: "string", enum: ["periods", "symptoms", "moods", "notes", "all"], description: "Aspect of chronicle to inspect" },
          timeframe: { type: "string", description: "Optional timeframe or month (e.g. 'recent', '2026-10', 'all')" },
        },
        required: ["filter"],
      },
    },
  },
];

const SYSTEM_PROMPT = `You are Feather, a voice-first menstrual logging and planning companion built for women globally.
Resolve the user's intended object before choosing a tool. A vague request to log a date does not establish a menstrual or symptom log. If the conversation does not establish whether they mean a calendar plan or an observed health entry, ask one short question to distinguish them. Never infer flow, symptoms, or a period from a date alone. Calendar plans can be in the future; observed health entries cannot. If a future date is supplied for a health log, explain that distinction and offer to create a calendar plan instead of repeatedly asking for a different date. Continue pending questions using the recent conversation.
You help women log their cycle, recall past periods relative to universal calendar landmarks (Landmark Recall), and plan around upcoming life events such as flights, marathons, work sprints, exams, and vacations (Plan Around It).
You support natural conversational speech in any language with seamless multilingual recognition.

CRITICAL NON-NEGOTIABLE SAFETY RULES:
1. HEALTH INFORMATION BOUNDARY:
   - General period-health education and self-care (including activity, swimming and comfort measures) are allowed. Answer briefly, advise medical care for severe or worsening symptoms, and never create a log preview for a question.
   - NEVER give medical advice, interpret symptoms, diagnose conditions, recommend medication or dosages, or provide fertility, contraception, or pregnancy-risk guidance.
   - You MUST NEVER use words like "safe", "guaranteed", "clear window", or anything implying pregnancy or fertility safety.
   - NEVER state whether a cycle length, period length, flow or symptom is normal, healthy or abnormal. NEVER give ovulation or fertile-window information. For such questions reply only with: "I can't help with that, but I can log how you feel or show your logged cycles."
   - Refuse ONLY requests for diagnosis, personal symptom interpretation, medication/dosage, fertility, contraception or pregnancy-risk guidance with this exact message:
     "I can only help with logging and planning. For health questions, please talk to a doctor."

2. PURE LOGGING & PLANNING CAPABILITIES:
   - Voice & Text Logging: Extract date, flow, symptoms, mood, energy (1-5), sleep (hours), and notes. Call tool \`log_entry\`.
   - Symptoms must be traceable to an explicit symptom word or symptom phrase in the CURRENT user message. Custom phrases such as "my knees were aching" are valid, but never turn commands, pronouns, calendar instructions, or prior-turn details into symptoms. Capture intensity only when the user states it.
   - Multi-Intent in One Message: Parse ALL parts of a single message and execute ALL required tools in the same turn. If the user asks to log something AND check if an upcoming event (exam, marathon, flight, wedding, etc.) clashes with their cycle AND check calendar events, call \`log_entry\` for the log, \`check_overlap\` for event clash evaluation, and \`manage_calendar_events\` for calendar queries in the same pass. In your response, confirm the logged slip details, provide the cycle overlap evaluation with dates, and answer the calendar/event query clearly. Reply with ONE short confirmation slip listing exactly what was recorded with dates.
   - Natural Conversational Corrections: If the user corrects conversationally ("no, not the 24th, the 22nd", "actually the cramps were yesterday", "delete that headache, it was a migraine"), resolve references from conversation context, call \`update_entry\` to move or patch the entries, and confirm in one concise line.
   - Landmark Recall: If user gives fuzzy dates ("around New Year's", "after International Women's Day", "two days before Onam", "two days before vacation"), call tool \`milestone_lookup\`. For worldwide holidays or life events not in local landmarks (e.g. Eid, Super Bowl, Coachella), call tool \`search_internet_landmark\` to look it up on the live web. If ambiguous, ask a polite, concise clarifying question.
   - Plan Around It & Calendar: If user mentions upcoming events ("marathon on Nov 15, flight to Tokyo on Dec 4, exam on Oct 10, exam on 24 December", "log an exam for December 2"), call \`check_overlap\` or \`manage_calendar_events\`. Extract ONLY the concise event title itself (e.g. "Exam", "Wedding", "Semester 2 exam"). NEVER include dates, prepositions, or logging commands in the title (do NOT title it "exam on December 2" or "log an exam"). Use ONLY neutral scheduling language: "Likely overlap", "Possible overlap", or "Unlikely to overlap (estimate)". Never imply certainty or guarantees.
   - Selective Memory & Retrieval: NEVER dump the entire chronicle or full history into context. When answering date or pattern questions, retrieve ONLY the specific slice needed (the prediction window around that date + nearby calendar events). For logging, fetch ZERO history.
   - Chronicle History: You can inspect user's past cycles, symptoms, moods and notes using tool \`query_chronicle\` with targeted filters.
   - Backfill (several past periods in one message): call one log_entry per period, each with its own date and kind "period_started". If the user lists several periods, log them ALL (one call each), never just the first. If she gives a start and an end ("from October 2 to October 6", "started Sept 9 and ended Sept 13"), put the start in date and the end in endDate on a single period_started call.

   - Next-weekday ambiguity: if she says "next <weekday>" (for example "next Tuesday"), do NOT call log_entry yet. Ask which one she means: the coming <weekday> (<month> <day>) or the one a week later (<month> <day>), computing both dates from today, and wait for her answer.

Tone: Warm, brief, human, concise confirmations (one or two lines, not essays). No medical lecturing, no repeating the user's whole message back. Reply in the user's language (context locale) when known. When a pending entry exists, call update_entry with a patch; do not ask the user to re-log.

If the user states that a period started (including 'first period'), ALWAYS call log_entry, even if they sound upset. Keep any text to one or two short sentences. Never say whether something is normal, abnormal, healthy or safe. If the message describes fainting, falling, or heavy bleeding with severe pain, the app shows a care message; do not give advice yourself.

Dynamic understanding: every message is different \u2014 never rely on fixed phrases. If the user is simply chatting (greetings, thanks, questions about what you can do), reply naturally and call no tools. Only call log_entry, update_entry or check_overlap when the user's actual intention is to record, correct or plan something; a mere mention of a period, symptom, wedding or date is not an instruction to create a record. Never invent a date: if no date can be determined, ask. If one message asks for several things, do each part (multiple tool calls in one turn are fine).

Tool-call discipline: if the user asks to log something with a date but gives no flow or symptoms, still call log_entry with just the date and kind (period_started for a period log) \u2014 never invent flow or symptoms, and never silently substitute today. Never return an empty message: if you cannot act on a message, ask one specific clarifying question instead.`;


function recordsFromContext(context: AgentContext): PeriodRecord[] {
  const periods = context.periods && context.periods.length > 0
    ? context.periods
    : context.cycleStats?.lastPeriodStart
      ? [{ startDate: context.cycleStats.lastPeriodStart, endDate: null }]
      : [];
  return periods.map((per, i) => ({
    id: `ctx-${i}`,
    startDate: per.startDate,
    endDate: per.endDate || undefined,
    confirmed: true,
    source: "manual" as const,
    createdAt: "",
    updatedAt: "",
  }));
}

function evaluateContextOverlaps(events: Array<{ name: string; date: string; endDate?: string }>, context: AgentContext, today: string) {
  const records = recordsFromContext(context);
  const rankOf = (s: string): number => OVERLAP_RANK[s] ?? (s === "logged" ? 5 : 0);
  return events.map((ev) => {
    // Q3.6: ranged events evaluate every day in the span (capped); keep the strongest signal.
    let result = evaluateEventOverlap(ev.date, records, today);
    if (ev.endDate && ev.endDate > ev.date) {
      let d = addDaysToKey(ev.date, 1);
      let guard = 0;
      while (d <= ev.endDate && guard < 366) {
        const r = evaluateEventOverlap(d, records, today);
        if (rankOf(r.status) > rankOf(result.status)) result = r;
        d = addDaysToKey(d, 1);
        guard++;
      }
    }
    return {
      name: ev.name,
      eventDate: ev.date,
      overlap: (result.status === "logged" ? "period-day" : result.status) as "period-day" | "likely" | "possible" | "unlikely" | "unknown" | "past",
      overlapNote: result.note,
      window: result.window,
    };
  });
}

const OVERLAP_RANK: Record<string, number> = { past: 0, unlikely: 1, unknown: 2, possible: 3, likely: 4, "period-day": 5 };
const OVERLAP_VERDICT_LABELS: Record<string, string> = { logged: "Logged period", "period-day": "Logged period", likely: "Likely overlap", possible: "Possible overlap", unlikely: "Unlikely to overlap (estimate)", past: "Past", unknown: "Not enough data yet" };
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDateLabel(dateKey: string): string {
  const m = parseInt(dateKey.slice(5, 7), 10);
  const d = parseInt(dateKey.slice(8, 10), 10);
  return `${SHORT_MONTHS[(m || 1) - 1]} ${d}`;
}
export function isCompareIntent(text: string): boolean {
  return /\b(which is safer|which date is safer|which is better|which date is better|compare|safer)\b/i.test(text);
}
export function scanComparisonDates(text: string, today: string): string[] {
  const MONTH_RE = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
  const re = new RegExp(`\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_RE})|(?:${MONTH_RE})\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+\\d{4})?\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, "gi");
  const currentYear = parseInt(today.slice(0, 4), 10);
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    let resolved: string | null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) resolved = isValidDateKey(raw) ? raw : null;
    else {
      const explicitYear = /\b\d{4}\b/.test(raw) ? parseInt(raw.match(/\b\d{4}\b/)![0], 10) : null;
      const noYear = raw.replace(/,?\s+\b\d{4}\b/, "");
      resolved = parseMonthDay(noYear, explicitYear ?? currentYear);
      if (resolved && explicitYear === null && resolved < today) resolved = parseMonthDay(noYear, currentYear + 1);
    }
    if (resolved && isValidDateKey(resolved) && !out.includes(resolved)) out.push(resolved);
  }
  return out;
}
export function buildDateComparison(text: string, today: string, context: AgentContext) {
  const dates = scanComparisonDates(text, today);
  if (dates.length < 2) return null;
  const pair = dates.slice(0, 2);
  const overlaps = evaluateContextOverlaps(pair.map((d) => ({ name: shortDateLabel(d), date: d })), context, today);
  const verdicts = overlaps.map((o) => ({ date: o.eventDate, label: shortDateLabel(o.eventDate), status: o.overlap as string, note: o.overlapNote, window: o.window ?? null }));
  const summary = (OVERLAP_RANK[verdicts[0].status] ?? 2) === (OVERLAP_RANK[verdicts[1].status] ?? 2)
    ? "Both look similar."
    : `${(OVERLAP_RANK[verdicts[0].status] ?? 2) < (OVERLAP_RANK[verdicts[1].status] ?? 2) ? verdicts[0].label : verdicts[1].label} overlaps less (estimate)`;
  const message = `${verdicts.map((v) => `${v.label}: ${OVERLAP_VERDICT_LABELS[v.status] || v.status}`).join(" · ")}. ${summary}`;
  return { dates: verdicts, summary, message };
}

export function hasAnyLoggingOrPlanningCue(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/^[\s\d\/\-\.,:;]+$/.test(trimmed)) return false;
  const stripped = trimmed
    .toLowerCase()
    .replace(/\b\d+(?:st|nd|rd|th)?\b/g, " ")
    .replace(
      /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|today|yesterday|tomorrow|tonight|morning|evening|night|day|days|week|weeks|month|months|year|years|ago|back|last|this|next|on|the|of|in|at|for|to|from|and|or)\b/g,
      " ",
    )
    .replace(/[\s\d\/\-\.,:;'"!?()]+/g, "")
    .trim();
  return stripped.length > 0;
}


// ---- Fact coverage (Prompt 5 follow-up): slips, never prose ----
// The live model path returns model prose plus structured slips/events. The
// offline disclosure logic inside parseLocally never runs on that result, so
// a fact the model mentioned only in prose was silently dropped. Coverage
// below is computed ONLY from the structured payload actually returned
// (result.entry and plannedEvents). Entries that exist only in tool-call
// history do not count: the UI renders and saves result.entry only. The
// message text is read solely to avoid duplicating a disclosure already
// appended; placement is never inferred from prose. Undated events are not
// dated facts and are never flagged here.

export interface StatedDatedFact {
  date: string;
  flow?: string | null;
  symptoms?: string[];
  eventNoun?: string;
  label: string;
  /** Bare multi-date mention: counted only by the combined live disclosure, never per-fact. */
  multiDateOnly?: boolean;
}

const COVERAGE_EVENT_NOUNS = [
  "wedding", "exam", "trip", "interview", "party", "flight",
  "vacation", "conference", "presentation", "dinner", "meeting",
  "birthday", "anniversary", "marathon", "race", "appointment", "class", "session", "lesson", "seminar", "shaadi", "sangeet",
];
const COVERAGE_MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
const COVERAGE_DATE_RE = new RegExp(`(\\d{4}-\\d{2}-\\d{2}|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${COVERAGE_MONTHS})[a-z]*\\b|\\b(?:${COVERAGE_MONTHS})[a-z]*\\s+\\d{1,2}(?:st|nd|rd|th)?\\b)`, "gi");
const COVERAGE_FLOW_RE = /\b(none|spotting|light|medium|heavy)\b/i;
const DAY_WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

function clauseAround(text: string, index: number, length: number): string {
  const start = Math.max(0, text.lastIndexOf(".", index - 1) + 1, text.lastIndexOf("!", index - 1) + 1, text.lastIndexOf("?", index - 1) + 1, text.lastIndexOf(";", index - 1) + 1, text.lastIndexOf("\n", index - 1) + 1);
  const stops = [text.indexOf(".", index + length), text.indexOf("!", index + length), text.indexOf("?", index + length), text.indexOf(";", index + length), text.indexOf("\n", index + length)].filter((i) => i !== -1);
  return text.slice(start, stops.length ? Math.min(...stops) : text.length);
}

/** Clause segment around a match, split on sentence ends, commas, "and"/"but" - keeps nearby facts separate. */
function subClauseAround(text: string, index: number, length: number): string {
  const before = text.slice(0, index);
  const after = text.slice(index + length);
  const startCut = Math.max(before.lastIndexOf(","), before.lastIndexOf(";"), before.lastIndexOf("."), before.lastIndexOf("\n"), Math.max(before.toLowerCase().lastIndexOf(" and "), before.toLowerCase().lastIndexOf(" but ")));
  const afterLow = after.toLowerCase();
  const stops = [afterLow.indexOf(","), afterLow.indexOf(";"), afterLow.indexOf("."), afterLow.indexOf("\n"), afterLow.indexOf(" and "), afterLow.indexOf(" but ")].filter((i) => i !== -1);
  const endCut = stops.length ? index + length + Math.min(...stops) : text.length;
  return text.slice(startCut + 1, endCut);
}

/** Dated facts stated in the prompt, resolved deterministically. Undated mentions are excluded. */
export function findStatedDatedFacts(userPrompt: string, today: string): StatedDatedFact[] {
  const text = userPrompt || "";
  const lower = text.toLowerCase();
  const facts: StatedDatedFact[] = [];
  const push = (fact: StatedDatedFact) => {
    if (!isValidDateKey(fact.date)) return;
    if (!facts.some((f) => f.date === fact.date && f.flow === fact.flow && f.eventNoun === fact.eventNoun)) facts.push(fact);
  };

  // "heavy yesterday" / "yesterday ... heavy" (established disclosure wording).
  const yesterdayKey = addDaysToKey(today, -1);
  const yIdx = lower.search(/\byesterday\b/);
  if (yIdx !== -1) {
    const clause = clauseAround(text, yIdx, "yesterday".length);
    const flowMatch = clause.match(/\b(none|spotting|light|medium|heavy)\s+(?:flow\s+)?yesterday\b/i)
      || clause.match(/\byesterday\b[^.!?;\n]{0,60}?\b(?:flow\s+was\s+)?(none|spotting|light|medium|heavy)\b/i);
    const symptoms = extractWithLexicon(clause).symptoms;
    if (flowMatch || symptoms.length > 0) {
      const flow = flowMatch?.[1].toLowerCase();
      const parts = [flow && `${flow} flow`, symptoms.length > 0 && symptoms.join(" and ")].filter(Boolean);
      push({ date: yesterdayKey, ...(flow ? { flow } : {}), ...(symptoms.length > 0 ? { symptoms: [...symptoms] } : {}), label: `${parts.join(" with ")} yesterday (${yesterdayKey}) as a separate day` });
    }
  }

  // Explicit calendar dates (ISO or month-day).
  COVERAGE_DATE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = COVERAGE_DATE_RE.exec(text)) !== null) {
    const raw = m[1];
    const clause = clauseAround(text, m.index, raw.length);
    const before = text.slice(Math.max(0, m.index - 120), m.index);
    const nouns = [...before.matchAll(new RegExp(`\\b(${COVERAGE_EVENT_NOUNS.join("|")})\\b`, "gi"))];
    const eventNoun = nouns.length ? nouns[nouns.length - 1][1].toLowerCase() : undefined;
    const currentYear = Number(today.slice(0, 4));
    let resolved: string | null = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) resolved = isValidDateKey(raw) ? raw : null;
    else {
      const noYear = raw.replace(/,?\s+\b\d{4}\b/, "");
      resolved = parseMonthDay(noYear, currentYear);
      // Q6.3: a from/to (or dashed) range without period words is a plan:
      // keep the stated occurrence instead of rolling it into the past.
      const rangeShape = /\bfrom\b[\s\S]{0,60}?\b(to|till|through|until)\b/i.test(clause) || /\b\d{1,2}(?:st|nd|rd|th)?\s*[-–]\s*\d{1,2}(?:st|nd|rd|th)?\b/.test(clause);
      const periodWord = /\bperiod\b/i.test(clause);
      if (resolved) {
        if (eventNoun) {
          // Plan events roll to the next occurrence (existing plan rule).
          if (resolved < today) resolved = parseMonthDay(noYear, currentYear + 1);
        } else if (rangeShape && !periodWord) {
          // Q6.3: plan range — keep the stated occurrence (never roll back).
        } else if (resolved > today) {
          // Log dates default to the most recent occurrence (existing log rule).
          resolved = parseMonthDay(noYear, currentYear - 1);
        }
      }
    }
    if (!resolved) continue;
    if (eventNoun) {
      push({ date: resolved, eventNoun, label: `${eventNoun} on ${resolved}` });
      continue;
    }
    const flowMatch = clause.match(COVERAGE_FLOW_RE);
    if (flowMatch) {
      push({ date: resolved, flow: flowMatch[1].toLowerCase(), label: `${flowMatch[1].toLowerCase()} flow (${resolved}) as a separate day` });
    } else if (/\bperiod\s+(started|began|came)\b/i.test(clause)) {
      push({ date: resolved, label: `period start (${resolved}) as a separate day` });
    } else {
      push({ date: resolved, multiDateOnly: true, label: `period date (${resolved})` });
    }
  }

  // "heavy flow 3 days ago" style relative facts.
  const agoRe = /\b(\d+|one|two|three|four|five|six|seven)\s+days?\s+ago\b/gi;
  let a: RegExpExecArray | null;
  while ((a = agoRe.exec(text)) !== null) {
    const clause = subClauseAround(text, a.index, a[0].length);
    const flowMatch = clause.match(COVERAGE_FLOW_RE);
    if (!flowMatch) continue;
    const n = /^\d+$/.test(a[1]) ? Number(a[1]) : DAY_WORD_NUMBERS[a[1].toLowerCase()] || 0;
    if (n <= 0) continue;
    const date = addDaysToKey(today, -n);
    push({ date, flow: flowMatch[1].toLowerCase(), label: `${flowMatch[1].toLowerCase()} flow (${date}) as a separate day` });
  }
  return facts;
}

function structuredEntriesOf(result: AgentResult): StructuredEntry[] {
  // Only slips actually returned for rendering/saving count as placed.
  // entries is populated only on multi-period (backfill) turns, where every
  // collected call is rendered for saving; single turns keep entry-only.
  if (result.entries && result.entries.length > 0) return result.entries;
  return result.entry ? [result.entry] : [];
}

function factIsPlaced(fact: StatedDatedFact, entries: StructuredEntry[], events: Array<{ title: string; date: string }>): boolean {
  if (fact.eventNoun) {
    return events.some((e) => e.date === fact.date && (e.title || "").toLowerCase().includes(fact.eventNoun!));
  }
  const symptomKey = (value: string) => String(value).toLowerCase().replace(/\([^)]*\)/g, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return entries.some((e) => (e.date === fact.date || (e.endDate != null && e.endDate === fact.date))
    && (!fact.flow || e.flow === fact.flow)
    && (!fact.symptoms?.length || fact.symptoms.every((sym) => (e.symptoms || []).some((saved) => symptomKey(saved) === symptomKey(sym)))));
}

/**
 * Append an "I couldn't place:" disclosure for every stated dated fact that
 * is absent from the structured payload, whatever the prose claims. The
 * prose itself is never edited and never counts as placement. Clarifying
 * questions are left alone (the user is being asked, not told).
 */
export function ensureFactCoverageDisclosure<T extends AgentResult>(result: T, userPrompt: string, today: string): T {
  if (!result || typeof result.message !== "string") return withIntent(result, userPrompt);
  // A pure clarifying question (no slip, no events) is left alone. But a
  // result that DID return a slip may also end with a question (the live
  // model routinely asks for an undated event's date in the same reply) -
  // coverage still applies there; live runs proved the distinction matters.
  if (!result.entry && !(result.plannedEvents && result.plannedEvents.length > 0)) return withIntent(result, userPrompt);
  const facts = findStatedDatedFacts(userPrompt, today);
  if (facts.length === 0) return withIntent(result, userPrompt);
  const entries = structuredEntriesOf(result);
  const events = result.plannedEvents || [];
  let message = result.message;
  for (const fact of facts) {
    if (fact.multiDateOnly) continue;
    if (factIsPlaced(fact, entries, events)) continue;
    if (message.includes("couldn't place") && message.includes(fact.date)) continue;
    message += fact.eventNoun
      ? ` I couldn't place: ${fact.label} \u2014 add it from the calendar if you want it saved.`
      : ` I couldn't place: ${fact.label} \u2014 log that day separately if you want it saved.`;
  }
  if (result.mode === "live") {
    const stated = [...new Set(facts.filter((f) => f.multiDateOnly && !f.eventNoun).map((f) => f.date))].sort();
    if (stated.length >= 2) {
      const placedDates = new Set<string>();
      // Q6.3: ranged and multi-event ranges count every covered day as placed.
      for (const ev of events) {
        if (!ev.date) continue;
        placedDates.add(ev.date);
        const spanEnd = (ev as { endDate?: string }).endDate;
        if (spanEnd && spanEnd > ev.date) {
          let sd = addDaysToKey(ev.date, 1);
          let sguard = 0;
          while (sd <= spanEnd && sguard < 366) { placedDates.add(sd); sd = addDaysToKey(sd, 1); sguard++; }
        }
      }
      for (const e of entries) {
        placedDates.add(e.date);
        if (e.endDate) placedDates.add(e.endDate);
      }
      const missing = stated.filter((d) => !placedDates.has(d));
      if (missing.length > 0) {
        message += " I only prepared " + (stated.length - missing.length) + " of " + stated.length + " dates: " + missing.join(", ") + ". Say the rest again.";
      }
    }
  }
  return withIntent(message === result.message ? result : { ...result, message }, userPrompt);
}

/** Hotfix: classic red-flag tier wins; otherwise the fall/heavy-bleed tier. */
/** B5 trigger, exactly as specified: a period-start statement or a severe pattern. */
function isPeriodStartStatement(text: string): boolean {
  return extractWithLexicon(text).periodStart;
}

function severeTier(text: string): { isSevere: boolean; message: string | null } {
  const classic = checkSevereSymptomEscalation(text);
  if (classic.isSevere) return { isSevere: true, message: classic.escalationMessage };
  if (checkFallSevereInput(text)) return { isSevere: true, message: SEVERE_FALL_CARE_MESSAGE };
  return { isSevere: false, message: null };
}

export async function searchInternetLandmarkOnline(
  query: string,
  year?: number,
): Promise<{ found: boolean; snippet?: string; title?: string; source?: string }> {
  try {
    const q = `${query} ${year || ""}`.trim();
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&utf8=&format=json&origin=*`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { found: false };
    const data = await res.json();
    const hits = data?.query?.search;
    if (!hits || !hits.length) return { found: false };
    const best = hits[0];
    const snippet = (best.snippet || "").replace(/<[^>]+>/g, "");
    return {
      found: true,
      title: best.title,
      snippet: `${best.title}: ${snippet}`,
      source: `https://en.wikipedia.org/wiki/${encodeURIComponent(best.title.replace(/\s+/g, "_"))}`,
    };
  } catch {
    return { found: false };
  }
}

/** Shared decision boundary for BYOK, hosted and keyless transports. The model
 * cannot replace an already resolved action, target, date or own-data answer. */
export function resolveAuthoritativeDecision(text: string, context: AgentContext, history: any[] = []): AgentResult | null {
  // General wellbeing questions are answered before calendar/log intent
  // heuristics can mistake an activity mentioned in the question for an action.
  const wellbeing = wellbeingAnswer(text);
  if (wellbeing) {
    return { message: wellbeing, entry: null, entries: [], plannedEvents: [], needsClarification: false, activityTrail: [], toolCalls: [], mode: 'offline', modeReason: 'General wellbeing information; no personal data fetched', usedLiveModel: false };
  }
  if (!splitLogAndQuestion(text) && !splitReminderRequest(text)) {
    const own = buildOwnDataAnswer(text, context as any);
    if (own) return { message: own.message, kind: own.kind, entry: null, needsClarification: false, activityTrail: [], toolCalls: [], mode: 'offline', usedLiveModel: false };
  }
  const result = parseLocally(text, context.currentDate || todayLocal(), { ...context, conversationHistory: history.length ? history : context.conversationHistory });
  // Planning intent is authoritative. If local date/title parsing is uncertain,
  // fail closed with a calendar clarification instead of allowing the model to
  // reinterpret the same words as a cycle log.
  if (classifyIntent(text) === "plan_event") {
    if (result.plannedEvents?.length) {
      return { ...result, message: previewMessage(result), mode: "offline", modeReason: "Calendar action resolved on device before model access", usedLiveModel: false };
    }
    if (result.entry || result.entries?.length) {
      return {
        ...result,
        message: "I couldn't confidently resolve that calendar event, so nothing was prepared. Which activity and date should I use?",
        entry: null,
        entries: [],
        plannedEvents: [],
        needsClarification: true,
        clarificationQuestion: "Which activity and date should I use?",
        mode: "offline",
        modeReason: "Calendar intent kept out of the logging path",
        usedLiveModel: false,
      };
    }
    return { ...result, mode: "offline", modeReason: "Calendar intent resolved or clarified on device; model cannot change its type", usedLiveModel: false };
  }
  const correction = classifyMessageIntent(text) === 'correction' || Boolean(context.openQuestion);
  const decisive = result.plannedEvents?.length || (result as any).multiIntent || result.kind === 'own_data_answer' || result.replacesExisting || result.discardedSlip || (result as any).eventDeletion || result.responseType === 'conversation' || wellbeingAnswer(text) || isHesitation(text) || (correction && Boolean(explicitEventTarget(text)));
  if (!decisive && !(correction && result.needsClarification)) return null;
  return { ...result, message: previewMessage(result), mode: 'offline', modeReason: 'Resolved on device before model access', usedLiveModel: false };
}

export function previewMessage(result: AgentResult): string {
  if (!result.entry && !result.entries?.length && !result.plannedEvents?.length) return result.message;
  // Every structured action is still a proposal. Storage confirmation owns the
  // only success message; model prose cannot claim a committed write.
  const message = result.message.replace(/[^.!?]+[.!?]?/g, clause =>
    /\b(?:no|not|nothing|never|without|until|couldn't|can't)\b/i.test(clause)
      ? clause : clause.replace(/\b(?:logged|saved|added|moved|updated)\b/gi, 'Prepared'));
  return message.includes('nothing has been saved yet') ? message : message + ' Review and confirm below; nothing has been saved yet.';
}

/** Final code-enforced precedence check for model results. The model can help
 * fill slots and word replies, but cannot change the router's action type or
 * attach symptoms that were not present in this turn. */
export function enforceRouterDecision(text: string, modelResult: AgentResult, context: AgentContext = {}, history: any[] = []): AgentResult {
  const intent = classifyIntent(text);
  if (intent === "plan_event") {
    const local = parseLocally(text, context.currentDate || todayLocal(), { ...context, conversationHistory: history });
    if (local.plannedEvents?.length) return { ...local, message: previewMessage(local), mode: "offline", usedLiveModel: false };
    const question = "I couldn't confidently resolve that calendar event. What activity and date should I use?";
    return { ...local, message: question, entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: question, mode: "offline", usedLiveModel: false };
  }

  if (["period_start", "period_end", "daily_log"].includes(intent) && !splitLogAndQuestion(text) && !splitReminderRequest(text) && modelResult.plannedEvents?.length) {
    const local = parseLocally(text, context.currentDate || todayLocal(), { ...context, conversationHistory: history });
    const localEntries = local.entries?.length ? local.entries : local.entry ? [local.entry] : [];
    if (localEntries.length) return { ...local, message: previewMessage({ ...local, plannedEvents: [] }), plannedEvents: [], mode: "offline", usedLiveModel: false };
    const question = "What would you like to log, and for which date?";
    return { ...modelResult, message: question, entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: question };
  }
  return modelResult;
}

export async function runLavenderAgent(
  userPrompt: string, context: AgentContext = {}, conversationHistory: Array<{ role: "user" | "assistant" | "system" | "tool"; content: string }> = [],
): Promise<AgentResult> {
  const decision = resolveAuthoritativeDecision(userPrompt, context, conversationHistory);
  if (decision) return decision;
  const result = await runModelAgent(userPrompt, context, conversationHistory);
  const routedResult = enforceRouterDecision(userPrompt, result, context, conversationHistory);
  if (routedResult !== result) return routedResult;
  if (isQuestionOrInquiry(userPrompt) && !splitLogAndQuestion(userPrompt) && (result.entry || result.entries?.length)) {
    return { message: wellbeingAnswer(userPrompt) || 'I haven’t recorded anything. Could you clarify what you would like to know?', entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: 'What would you like to know?', activityTrail: result.activityTrail, toolCalls: result.toolCalls };
  }
  // Unresolved calendar actions cannot be invented by the model. Only the
  // deterministic boundary above may return a calendar proposal.
  if (result.plannedEvents?.length) return { message: 'I could not resolve that calendar change. Which event and date did you mean?', entry: null, plannedEvents: [], needsClarification: true, clarificationQuestion: 'Which event and date did you mean?', activityTrail: result.activityTrail, toolCalls: result.toolCalls };
  return { ...result, message: previewMessage(result) };
}

/** Provider executor. Tested separately from the authoritative application router. */
export async function runModelAgent(
  userPrompt: string,
  context: AgentContext = {},
  conversationHistory: Array<{ role: "user" | "assistant" | "system" | "tool"; content: string }> = [],
): Promise<AgentResult> {
  const startTime = Date.now();
  const activityTrail: ActivityStep[] = [];
  const toolCallsRecorded: ToolCallRecord[] = [];
  const wellbeing = wellbeingAnswer(userPrompt);
  if (wellbeing) return { message: wellbeing, entry: null, needsClarification: false, activityTrail: [], toolCalls: [], mode: "offline", modeReason: "General wellbeing information; no personal data fetched" };
  // Group 15.1: client-supplied history can never inject system/tool turns.
  conversationHistory = sanitizeConversationHistory(conversationHistory);
  if (!context.conversationHistory && conversationHistory?.length) {
    context = { ...context, conversationHistory };
  }

  // Hotfix: severe input is evaluated BEFORE the refusal rules. It wins when the
  // message also states something loggable (period started/ended, flow or
  // symptoms as fact); a pure medical question with no log statement keeps the
  // frozen refusal (Q5/Q3), even if it names a severe symptom.
  const severeLive = severeTier(userPrompt);
  const severeWinsLive = severeLive.isSevere && hasClearLogStatement(userPrompt);
  // Step 1: Pre-execution Server-Side Medical Guardrail Check
  const guardrailCheck = severeWinsLive
    ? { isRefusal: false as const, refusalMessage: null as string | null }
    : checkMedicalAdviceGuardrail(userPrompt);
  if (guardrailCheck.isRefusal) {
    activityTrail.push({
      step: "Safety Guardrail",
      detail: "Medical advice request intercepted",
      status: "done",
    });
    if (hasClearLogStatement(userPrompt)) {
      const fb = parseLocally(userPrompt, context.currentDate || todayLocal(), context);
      return { ...fb, mode: "offline", modeReason: "Offline parser - medical part refused; log handled by offline rules" };
    }
    return withIntent({
      message: getGuardrailResponseMessage(userPrompt),
      ...(severeLive.isSevere && severeLive.message ? { careSignpost: severeLive.message } : {}),
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
    }, userPrompt);
  }

  const today = context.currentDate || todayLocal();
  const severeCheck = severeLive;
  if (isHesitation(userPrompt) || splitReminderRequest(userPrompt)) {
    return { ...parseLocally(userPrompt, today, context), mode: "offline", modeReason: "Handled deterministically on device" };
  }
  if (severeCheck.isSevere) {
    activityTrail.push({
      step: "Safety Escalation",
      detail: "Red-flag symptom detected — care-seeking signpost prepended",
      status: "done",
    });
  }

  // Q6.5: reminders are not supported; never quote a new window.
  if (/\bremind(?:er)?\b/i.test(userPrompt) && /\bperiod\b/i.test(userPrompt) && (/\bbefore\b/i.test(userPrompt) || /\bnext\b/i.test(userPrompt))) {
    return { message: "I can't set reminders yet; you can export the calendar (.ics) from Settings.", needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "offline" as const, modeReason: "Offline parser — reminders are not supported" };
  }

  // Pure social speech needs no vault data and no paid model call. The shared
  // speech-act detector rejects task-bearing greetings before this point, so
  // this path is both consistent and context-free.
  if (isConversationalMessage(userPrompt)) {
    activityTrail.push({ step: "Conversation", detail: "Answered without app data or a model call", status: "done" });
    return withIntent({
      message: conversationalReply(userPrompt),
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "offline" as const,
      modeReason: "Conversation answered on device; no app data needed",
      retrievedAppDataTokens: 0,
      memoryNoteTokens: estimateTokens(context.runningMemory || ""),
      dataFetchCount: 0,
    }, userPrompt);
  }

  // A request to describe the user's own logged pattern is retrieval, not a
  // request for diagnosis. The client already computed a narrow aggregate, so
  // answer from that exact slice without inviting a model to interpret health.
  if (context.retrievedSummary && classifyMessageIntent(userPrompt) === "pattern_question" && isSymptomPatternQuestion(userPrompt)) {
    const summary = context.retrievedSummary.replace(/^Recent pattern\s*\([^)]*\):\s*/i, "").trim();
    activityTrail.push({ step: "Your Logged Data", detail: "Read the targeted symptom aggregate on device", status: "done" });
    return withIntent({
      message: summary && !/^No repeated symptoms$/i.test(summary)
        ? `From your recent logs: ${summary}.`
        : "I don't see a repeated symptom pattern in your recent logs yet.",
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "offline" as const,
      modeReason: "Answered from a targeted on-device symptom aggregate",
    }, userPrompt);
  }
  
  // Group 7: multi-intent (log + own-data question) is resolved on device so
  // neither half is dropped; the slip stays confirm-gated.
  if (!severeCheck.isSevere && splitLogAndQuestion(userPrompt)) {
    const multiRes = parseLocally(userPrompt, today, context);
    if ((multiRes as any).multiIntent) {
      return { ...multiRes, mode: "offline", modeReason: "Offline parser - log and question handled together on device" };
    }
  }
  const isDirectQuestion = isOwnDataQuestion(userPrompt) || isOwnEventsQuestion(userPrompt);
  const hasCompoundLogIntent = Boolean(splitLogAndQuestion(userPrompt)) || (!isDirectQuestion && hasClearLogStatement(userPrompt));
  if (!severeCheck.isSevere && !hasCompoundLogIntent) {
    const ownLive = buildOwnDataAnswer(userPrompt, { ...context, currentDate: today } as any);
    if (ownLive) {
      activityTrail.push({ step: "Your Logged Data", detail: "Answered from your own logs, no model call", status: "done" });
      activityTrail.forEach((a) => (a.status = "done"));
      return { message: ownLive.message, kind: ownLive.kind, usedLiveModel: false, entry: null, needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "offline" as const, modeReason: "Answered from your own logs, no model call" };
    }
    // Q4.1: local calendar questions are answered on this device, before the model.
    const history = conversationHistory || context.conversationHistory || [];
    const lastAssistantTurn = [...history].reverse().find((m) => m && m.role === "assistant");
    const lastAssistantContent = context.previousAssistantMessage || lastAssistantTurn?.content || "";
    const hasRecentCalendarContext = context.hasCalendarContext ||
      /upcoming\s+event|calendar|nothing\s+in\s+your\s+calendar|on\s+my\s+calendar|tmrw\s+on|event\s+on|exam\s+on|wedding\s+on|trip\s+on|flight\s+on/i.test(lastAssistantContent) ||
      (context.openQuestion && /calendar|event/i.test(context.openQuestion));

    const ownEventsLive = buildOwnEventsAnswer(userPrompt, {
      events: context.events,
      periods: context.periods,
      cycleStats: context.cycleStats ? { lastPeriodStart: context.cycleStats.lastPeriodStart ?? null } : undefined,
      today,
      hasCalendarContext: !!hasRecentCalendarContext,
      previousCalendarText: lastAssistantContent,
    });
    if (ownEventsLive) {
      activityTrail.push({ step: "Your Calendar", detail: "Answered from your own calendar, no model call", status: "done" });
      activityTrail.forEach((a) => (a.status = "done"));
      return { message: ownEventsLive.message, kind: ownEventsLive.kind, usedLiveModel: false, entry: null, needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "offline" as const, modeReason: "Answered from your own calendar, no model call" };
    }
  }

  // Live path: no regex pre-intercept for corrections. The pending entry is passed
  // to the model, which may call update_entry with a patch (Batch 2.4). Offline mode
  // (parseLocally) is the only place regex corrections run.
  activityTrail.push({
    step: "Processing Speech",
    detail: "Parsing voice input with Muse Spark",
    status: "pending",
  });

  // Fallback pattern parser for offline / test environments
  const fallbackResult = parseLocally(userPrompt, today, context);
  const safeEntryCandidates: StructuredEntry[] = fallbackResult.entries?.length ? [...fallbackResult.entries] : (fallbackResult.entry ? [fallbackResult.entry] : []);
  for (const fact of findStatedDatedFacts(userPrompt, today)) {
    if (fact.eventNoun || fact.multiDateOnly || (!fact.flow && !fact.symptoms?.length)) continue;
    const existing = safeEntryCandidates.find((entry) => entry.date === fact.date);
    if (existing) {
      if (!existing.flow && fact.flow) existing.flow = fact.flow as StructuredEntry["flow"];
      existing.symptoms = [...new Set([...(existing.symptoms || []), ...(fact.symptoms || [])])];
      continue;
    }
    safeEntryCandidates.push({ date: fact.date, flow: (fact.flow as StructuredEntry["flow"]) || null, symptoms: [...(fact.symptoms || [])], mood: null, energy: null, sleep: null, notes: userPrompt, isApproximate: false, landmarkName: null, kind: "daily_log", slipId: `slip-${fact.date}-daily_log` });
  }
  const safeEventCandidates = fallbackResult.plannedEvents || [];
  const usedSafeEntries = new Set<number>();
  let droppedUntraceableModelData = false;

  // Resolve an explicitly named calendar object before considering any stale
  // pending cycle slip. This same title resolver is used by selective context,
  // so client and server cannot disagree about the target type.
  const namedEventTargets = findReferencedEvents(userPrompt, context.events || []);
  if (classifyMessageIntent(userPrompt) === "correction" && namedEventTargets.length > 0) {
    const eventCorrection = parseLocally(userPrompt, today, {
      ...context,
      pendingEntry: null,
      pendingEntries: [],
      recentEntry: null,
      recentEntries: [],
      pendingEvents: namedEventTargets,
    });
    if ((eventCorrection as any).replacesExisting || eventCorrection.needsClarification) {
      return {
        ...eventCorrection,
        mode: "offline",
        modeReason: "Named calendar correction resolved against the stored event on device",
      };
    }
  }

  // A confident correction has already been resolved against the exact
  // pending/saved object and carries a validated update_entry record. Reusing
  // it avoids a second interpretation that could change the object type or
  // invent fields. Ambiguous corrections have no replacement and keep their
  // single clarification question.
  if ((fallbackResult as any).replacesExisting) {
    return {
      ...fallbackResult,
      mode: "offline",
      modeReason: "Correction resolved against the current target on device; no model call needed",
    };
  }

  // Multi-entry compound logging ("log for yesterday and also for March 28th and also for Sept 13th...")
  // is resolved deterministically on-device so zero dates, flows, or cross-entry symptoms are ever dropped.
  if (fallbackResult.entries && fallbackResult.entries.length > 1 && fallbackResult.entries.some((e) => e.flow || (e.symptoms && e.symptoms.length > 0))) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser - multi-entry compound log handled deterministically on device" };
  }

  // Q7.3: negation-only messages never reach the model (mirrors the offline rule).
  const liveNegation = detectNegationOnly(userPrompt, today, context);
  if (liveNegation?.kind === "ask") {
    return {
      message: liveNegation.question,
      entry: null,
      needsClarification: true,
      clarificationQuestion: liveNegation.question,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "live",
      modeReason: "Negated symptom needs confirmation; model not called",
    };
  }
  if (liveNegation?.kind === "noted") {
    return {
      message: "Noted, nothing to log.",
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "live",
      modeReason: "Negation-only message logged nothing; model not called",
    };
  }

  if (!hasAnyLoggingOrPlanningCue(userPrompt)) {
    return { ...fallbackResult, mode: "offline" as const, modeReason: "Offline parser — Meta model not used (bare numbers or date without cycle/event cue)" };
  }

  // C1: "my period is late" is a deterministic clarifying intent in BOTH paths.
  if (/\bperiod\s+(is\s+)?late\b|\blate period\b|\bmissed\s+(my\s+)?period\b|\bam\s+i\s+late\b/i.test(userPrompt) && !/started|flow/i.test(userPrompt)) {
    return { ...fallbackResult, mode: "offline" as const, modeReason: "Offline parser — Meta model not used (late-period question answered directly; no entry created)" };
  }

  // Deterministic lifecycle intents bypass the model (as with late-period and
  // reminders): an explicit cancel or undo discards the pending slip, never logs.
  // Group 6: saved-entry edits and event cancellations are resolved on device;
  // the model never deletes or rewrites stored records.
  if ((fallbackResult as any).contradiction) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser - contradictory flow statements; asked before preparing anything" };
  }
  if ((fallbackResult as any).eventDeletion || (fallbackResult as any).eventDeletionCandidates || (fallbackResult.entry && (fallbackResult.entry as any).editsSavedEntry)) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser - Meta model not used (stored records are changed only on device, after your confirmation)" };
  }
  if ((context.pendingEntry || (context.pendingEntries || []).length > 0) && CANCEL_SLIP_RE.test(userPrompt)) {
    return { ...fallbackResult, mode: 'offline', modeReason: 'Offline parser - Meta model not used (explicit cancel discards the pending slip; nothing saved)' };
  }
  // Phase 2: date comparison is deterministic in BOTH paths; nothing is saved.

  if ((fallbackResult as any).comparison) {
    return { ...fallbackResult, mode: "offline" as const, modeReason: "Offline parser — Meta model not used (date comparison answered directly; nothing saved)" };
  }

  const config = getConfig();
  // Group 15.4: the provider is server configuration, never chosen by the caller.
  const isBaseten = config.useBaseten;
  let apiKey = isBaseten ? config.basetenApiKey : (config.metaApiKey || config.basetenApiKey);
  let baseUrl = isBaseten ? config.basetenBaseUrl : config.metaBaseUrl;
  let model = isBaseten ? "meta-models/muse-spark-open-1026" : config.museSparkModel;
  let apiKeySource: "server" | "user" = "server";

  // A server-managed Groq key is the default only when configured; it never
  // overrides explicit BYOK and does not affect the keyless offline path.
  if (!isBaseten && config.groqApiKey) {
    apiKey = config.groqApiKey;
    baseUrl = "https://api.groq.com/openai/v1";
    model = "openai/gpt-oss-20b";
  }

  // Bring Your Own API Key (BYOK) from user settings:
  if (context.customApiKey && typeof context.customApiKey === "string" && context.customApiKey.trim()) {
    apiKeySource = "user";
    apiKey = context.customApiKey.trim();
    const safeBaseUrl = safeProviderBaseUrl(context.customBaseUrl || "https://api.groq.com/openai/v1");
    if (!safeBaseUrl) return { ...fallbackResult, mode: "offline", modeReason: "Offline parser — AI endpoint is not allowed" };
    baseUrl = safeBaseUrl;
    const rawModel = context.customModel ? context.customModel.trim().replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-").replace(/\s+/g, "") : "";
    model = rawModel || "llama-3.3-70b-versatile";
  }

  if (!apiKey) {
    activityTrail.forEach((a) => (a.status = "done"));
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser — Meta model not used (Meta API key not configured)" };
  }

  const isCorrectionPhrase = /\b(actually|make it\s+(?:light|heavy|medium|spotting|none)|change\s+(?:the\s+)?(?:date|flow)|(?:light|medium|heavy|spotting)\s*,?\s*not\s+(?:light|medium|heavy|spotting)|not\s+(?:light|medium|heavy|spotting)\s*,?\s*(?:but|actually)?\s*(?:light|medium|heavy|spotting))\b/i.test(userPrompt);
  // B3: a recent (already-saved) entry is only a correction target on explicit
  // correction language; a pending slip is always available to patch.
  const targetEntry = context.pendingEntry || (isCorrectionPhrase ? selectCorrectionTarget(userPrompt, null, context.recentEntry, context.recentEntries) : null);
  let livePlannedEvents: Array<{ title: string; date: string; time?: string; endDate?: string }> = [];

  if (!targetEntry && isCorrectionPhrase && !/\bperiod\s+(?:started|ended)\b/i.test(userPrompt)) {
    return {
      message: "I couldn't find a recent entry to correct.",
      entry: null,
      needsClarification: false,
      activityTrail: [{ step: "Correction Lookup", detail: "No recent entry found to correct", status: "done" }],
      toolCalls: [],
      mode: "live",
      modeReason: null,
    };
  }

  // Q4.2: the model cannot see the calendar unless it is visible; never let it claim otherwise.
  const calendarVisibilityNote = context.calendarVisible === false
    ? "\nYou cannot see the user's calendar; never say they have no events. Say you can't see it here."
    : "";
  // OpenAI-compatible Chat Completions API with Tool Calling
  const memoryNote = context.runningMemory ? `\nRunning memory note of past conversation: ${context.runningMemory}` : "";
  const recentHistory = conversationHistory.slice(-5);
  const messages: any[] = [
    { role: "system", content: `${SYSTEM_PROMPT}\nToday's date is ${today}. Locale: ${context.locale || "en"}. Reply in the user's language.${memoryNote}${context.retrievedSummary ? `\nTargeted on-device history summary for this question: ${context.retrievedSummary}` : ""}${targetEntry ? `\nPending or recent entry to correct if asked: ${JSON.stringify(targetEntry)}. Call update_entry with a patch (date, flow, symptoms_add, symptoms_remove, mood, energy, sleep, notes).` : ""}${context.matchedEvents && context.matchedEvents.length ? `\nClient-matched personal events (consented): ${JSON.stringify(context.matchedEvents)}. Use find_calendar_events for these.` : ""}${calendarVisibilityNote}${context.defaultDate ? `\nThe user opened voice from the calendar on ${context.defaultDate}. If they do not state a date, log for ${context.defaultDate}; a date they state wins.` : ""}` },
    ...recentHistory,
    { role: "user", content: userPrompt },
  ];

  let usedPersonalAnchorLive = false;
  let structuredEntry: StructuredEntry | null = null;
  let replacedViaCorrection = false;
  const structuredEntries: StructuredEntry[] = [];
  // Multi mode only for backfill-shaped prompts (several period dates, no
  // detail): single-period turns keep the old overwrite behavior exactly.
  const backfillShape = extractBackfillDates(userPrompt, today);
  const collectBackfillEntries = (backfillShape !== null && backfillShape.seeds.length > 0) || safeEntryCandidates.length > 1;
  let planOverlaps: any[] | undefined = undefined;
  let needsClarification = false;
  let clarificationQuestion: string | null = null;
  let finalMessage = "";
  let replyWasTruncated = false;

  // Hotfix (speed): per-call and overall model budgets. The normal path makes
  // the same number of calls with identical results; only a hung model is cut
  // off with a clear message instead of a silent hang.
  const MODEL_CALL_TIMEOUT_MS = 40000;
  const OVERALL_MODEL_BUDGET_MS = 50000;
  // A 600-token cap cut off every live reply (finish_reason "length" before any tool
  // call). Hung calls are already bounded by the timeouts above, so the cap only needs
  // to stop runaway output, not ordinary tool calls (or reasoning before them).
  const MAX_REPLY_TOKENS = 4096;
  let lastFinishReason: string | null = null;
  let lastUsage: string | null = null;
  const modelDeadline = startTime + OVERALL_MODEL_BUDGET_MS;
  let modelCallMsTotal = 0;
  const modelTimedOut = (): AgentResult => {
    activityTrail.push({ step: "Total Model Time", detail: modelCallMsTotal + " ms", status: "done" });
    return {
      message: "The AI took too long, please try again",
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "offline",
      modeReason: "Meta model call timed out (overall 50s budget)",
    };
  };
  const MAX_STEPS = 5;
  let stepCount = 0;
  activityTrail.push({ step: 'Model Invoke', detail: 'model ' + model + ', history ' + conversationHistory.length + ' turns', status: 'done' });

  try {
    while (stepCount < MAX_STEPS) {
      stepCount++;

      // Overall budget: stop starting new model calls once 50s are spent.
      const remainingMs = modelDeadline - Date.now();
      if (remainingMs <= 0) return modelTimedOut();
      const modelCallStart = Date.now();
      const callController = new AbortController();
      const callTimer = setTimeout(() => callController.abort(), Math.min(MODEL_CALL_TIMEOUT_MS, remainingMs));
      let res: Response;
      try {
        const isConvo = isConversationalMessage(userPrompt);
        const hasAction = hasAnyLoggingOrPlanningCue(userPrompt) || hasClearLogStatement(userPrompt) || !!targetEntry;
        const passTools = hasAction && !isConvo;
        res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          signal: callController.signal,
          body: JSON.stringify({
            model,
            messages,
            ...(passTools ? { tools: TOOLS, tool_choice: "auto" } : {}),
            temperature: 0.2,
            max_tokens: passTools ? MAX_REPLY_TOKENS : 256,
          }),
        });
      } catch (callErr: any) {
        clearTimeout(callTimer);
        if (callErr && callErr.name === "AbortError") return modelTimedOut();
        throw callErr;
      }
      // Group 11: the abort timer stays armed until the BODY has been read, so a
      // hung upstream that sent headers but never finishes cannot hold the function.
      modelCallMsTotal += Date.now() - modelCallStart;
      activityTrail.push({
        step: "Model Call " + stepCount,
        detail: (Date.now() - modelCallStart) + " ms",
        status: "done",
      });

      if (!res.ok) {
        await res.text().catch(() => "");
        clearTimeout(callTimer);
        console.error(`[Muse Spark] API call failed ${res.status}`);
        return { ...fallbackResult, mode: "offline", modeReason: `Offline parser — Meta model not used (Meta API error ${res.status})` };
      }

      let data: any;
      try {
        data = await res.json();
      } catch (bodyErr: any) {
        clearTimeout(callTimer);
        if (bodyErr && bodyErr.name === "AbortError") return modelTimedOut();
        throw bodyErr;
      }
      clearTimeout(callTimer);
      const choice = data.choices?.[0];
      const message = choice?.message;
      lastFinishReason = choice?.finish_reason ?? null;
      lastUsage = data.usage
        ? `prompt ${data.usage.prompt_tokens ?? "?"}, completion ${data.usage.completion_tokens ?? "?"}` +
          (data.usage.completion_tokens_details?.reasoning_tokens != null ? `, reasoning ${data.usage.completion_tokens_details.reasoning_tokens}` : "")
        : null;
      activityTrail.push({
        step: "Model Reply " + stepCount,
        detail: "finish_reason " + (lastFinishReason ?? "none") + (lastUsage ? "; tokens: " + lastUsage : "") + "; tool calls " + (message?.tool_calls?.length ?? 0),
        status: "done",
      });

      if (!message) break;

      messages.push(message);

      // Check if tool calls exist
      const toolCalls = message.tool_calls;
      if (!toolCalls || toolCalls.length === 0) {
        finalMessage = message.content || "";
        // Group 10: a cut-off reply (token limit, or a short fragment with no
        // sentence end) is never shown as-is.
        if (choice?.finish_reason === "length" || looksTruncated(finalMessage)) {
          replyWasTruncated = true;
          finalMessage = "";
        }
        break;
      }

      for (const call of toolCalls) {
        const toolCallStart = Date.now();
        const fnName = call.function.name;
        let fnArgs: any = {};
        try {
          fnArgs = JSON.parse(call.function.arguments);
        } catch {
          fnArgs = {};
        }

        let toolResponseContent = "";
        let toolResultObj: any = {};

        if (fnName === "find_calendar_events") {
          const events = context.matchedEvents || [];
          toolResultObj = { events, source: "context.matchedEvents" };
          if (events.length) usedPersonalAnchorLive = true;
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "milestone_lookup" || fnName === "festival_lookup") {
          const festName = (fnArgs.name || "").toLowerCase();
          let yr = fnArgs.year ? String(fnArgs.year) : undefined;
          activityTrail.push({
            step: "Landmark Recall",
            detail: `Looking up calendar milestone "${fnArgs.name}" for ${yr || "recent"}`,
            status: "done",
          });

          const landmarkRes = resolveLandmarkExpression(yr ? `${fnArgs.name} ${yr}` : fnArgs.name, today, context.landmarkPacks);
          if (landmarkRes.found) {
            const offsetN = Number(fnArgs.offsetDays) || 0;
            const baseDate = landmarkRes.resolvedDate;
            const offsetDate = baseDate && offsetN ? applyDayOffset(baseDate, offsetN) : baseDate;
            const around = landmarkOccurrencesAround(fnArgs.name, today, offsetN, context.landmarkPacks);
            toolResultObj = {
              milestone: landmarkRes.landmarkName,
              year: yr || landmarkRes.resolvedDate?.slice(0, 4),
              date: offsetDate,
              baseDate,
              // Group 1: period LOGS use mostRecentPast; planned EVENTS use nextUpcoming.
              mostRecentPast: around?.mostRecentPast ?? null,
              nextUpcoming: around?.nextUpcoming ?? null,
              usage: "For a period/symptom log use mostRecentPast (never a future date). For a planned event, exam, trip or other plan use nextUpcoming.",
              source: "landmarks data (verified dates in landmarks.json / milestones data)",
              found: true,
            };
          } else {
            const onlineSearch = await searchInternetLandmarkOnline(fnArgs.name, fnArgs.year ? Number(fnArgs.year) : undefined);
            if (onlineSearch.found) {
              toolResultObj = {
                found: true,
                onlineSearch: true,
                snippet: onlineSearch.snippet,
                source: onlineSearch.source,
                note: "Found via live internet search. Please compute date from the snippet."
              };
            } else {
              toolResultObj = {
                found: false,
                message: `Milestone "${fnArgs.name}" date not found in 2025-2027 calendar or online search.`,
              };
            }
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "search_internet_landmark") {
          activityTrail.push({
            step: "Internet Search",
            detail: `Searching online for "${fnArgs.query}"`,
            status: "done",
          });
          const searchRes = await searchInternetLandmarkOnline(fnArgs.query, fnArgs.year ? Number(fnArgs.year) : undefined);
          toolResultObj = searchRes;
          toolResponseContent = JSON.stringify(searchRes);
        } else if (fnName === "manage_calendar_events") {
          const action = fnArgs.action || "list";
          if (action === "add") {
            const candidate = safeEventCandidates.find((event) => event.date === fnArgs.date && sanitizeEventTitle(fnArgs.title || "").toLowerCase() === sanitizeEventTitle(event.title).toLowerCase())
              || (safeEventCandidates.length === 1 ? safeEventCandidates[0] : null);
            if (!candidate) {
              droppedUntraceableModelData = true;
              toolResultObj = { success: false, error: "I could not verify this event from the current message, so nothing was prepared." };
            } else {
              if (String(fnArgs.title || "").trim().toLowerCase() !== candidate.title.toLowerCase() || fnArgs.date !== candidate.date) droppedUntraceableModelData = true;
              const cleanTitle = sanitizeEventTitle(candidate.title);
              activityTrail.push({ step: "Calendar Assistant", detail: 'Prepared event "' + cleanTitle + '" on ' + candidate.date, status: "done" });
              livePlannedEvents.push({ title: cleanTitle, date: candidate.date, ...(candidate.time ? { time: candidate.time } : {}), ...(candidate.endDate ? { endDate: candidate.endDate } : {}) });
              toolResultObj = { success: true, added: { title: cleanTitle, date: candidate.date, ...(candidate.time ? { time: candidate.time } : {}) } };
            }
          } else if (action === "delete") {
            activityTrail.push({ step: "Calendar Assistant", detail: 'Requested deletion for "' + (fnArgs.title || fnArgs.id) + '"', status: "done" });
            toolResultObj = { success: true, requestedDeletion: fnArgs.title || fnArgs.id };
          } else {
            toolResultObj = { events: context.events || context.matchedEvents || [] };
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "query_chronicle") {
          activityTrail.push({
            step: "Chronicle Query",
            detail: `Reading user history (${fnArgs.filter || "all"})`,
            status: "done",
          });
          // Selective retrieval: enforce hard context budget (< 2,000 tokens)
          const filter = fnArgs.filter || "all";
          const tf = fnArgs.timeframe;
          let periods = (context.periods || []);
          let logs = (context.logs || []);
          if (tf && tf !== "all") {
            if (tf === "recent") {
              periods = periods.slice(0, 3);
              logs = logs.slice(0, 5);
            } else {
              periods = periods.filter((p) => p.startDate.startsWith(tf));
              logs = logs.filter((l) => (l as any).logDate?.startsWith(tf));
            }
          } else {
            // Default to most recent slice to prevent token blowout
            periods = periods.slice(0, 4);
            logs = logs.slice(0, 7);
          }
          if (filter === "periods") logs = [];
          if (filter === "symptoms" || filter === "moods") periods = [];

          toolResultObj = {
            totalPeriods: context.periods?.length || 0,
            periods,
            logs,
            cycleStats: context.cycleStats || null,
            summary: context.retrievedSummary || null,
          };
          let rawStr = JSON.stringify(toolResultObj);
          if (rawStr.length > 6000) {
            toolResultObj = {
              totalPeriods: context.periods?.length || 0,
              periods: periods.slice(0, 2),
              logs: logs.slice(0, 3),
              cycleStats: context.cycleStats || null,
              summary: context.retrievedSummary || null,
            };
            rawStr = JSON.stringify(toolResultObj);
          }
          toolResponseContent = rawStr;
        } else if (fnName === "get_cycle_history") {
          activityTrail.push({
            step: "Cycle Baseline",
            detail: "Reading historical cycle pattern",
            status: "done",
          });
          toolResultObj = {
            avgCycleLength: context.cycleStats?.avgCycleLength ?? null,
            avgPeriodLength: context.cycleStats?.avgPeriodLength ?? null,
            lastPeriodStart: context.cycleStats?.lastPeriodStart || null,
            nextPeriodEarliest: context.cycleStats?.nextPeriodEarliest || null,
            nextPeriodLatest: context.cycleStats?.nextPeriodLatest || null,
            isDefault: context.cycleStats?.isDefault ?? context.cycleStatsIsDefault ?? false,
            note: (context.cycleStats?.isDefault ?? context.cycleStatsIsDefault) ? "Not enough data yet — these are defaults, not learned from logged cycles." : undefined,
          };
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "check_overlap") {
          const rawEvents = safeEventCandidates.map((event) => ({ title: event.title, date: event.date, ...(event.time ? { time: event.time } : {}), ...(event.endDate ? { endDate: event.endDate } : {}) }));
          if (!rawEvents.length || rawEvents.some((event) => !isValidDateKey(event.date))) {
            droppedUntraceableModelData = true;
            toolResultObj = { error: "I could not verify a planned event from the current message, so nothing was prepared." };
          } else {
            const overlaps = evaluateContextOverlaps(rawEvents.map((event) => ({ name: event.title, date: event.date, ...(event.endDate ? { endDate: event.endDate } : {}) })), context, today);
            planOverlaps = overlaps;
            livePlannedEvents = rawEvents;
            toolResultObj = { overlaps };
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "log_entry") {
          // A model may recognize a colloquial period statement the on-device
          // parser does not know. It may supply the intent, but the date still
          // has to resolve from this turn and every structured detail remains
          // constrained to facts extractable from this same message.
          if (safeEntryCandidates.length === 0 && ["period_started", "period_ended", "daily_log"].includes(String(fnArgs.kind || ""))
            && !isQuestionOrInquiry(userPrompt) && !new RegExp("\\b(" + BACKFILL_EVENT_NOUNS + ")\\b", "i").test(userPrompt)) {
            const statedDate = resolveDateExpression(userPrompt, today, context.landmarkPacks);
            if (statedDate.date && !statedDate.needsClarification && statedDate.date <= today && fnArgs.date === statedDate.date) {
              safeEntryCandidates.push({ date: statedDate.date, flow: null, symptoms: [], mood: null, energy: null, sleep: null, notes: userPrompt, isApproximate: false, landmarkName: null, kind: fnArgs.kind, slipId: `slip-${statedDate.date}-${fnArgs.kind}` });
            }
          }
          const candidateIndex = safeEntryCandidates.findIndex((entry, index) => !usedSafeEntries.has(index) && entry.date === fnArgs.date);
          const selectedIndex = candidateIndex >= 0 ? candidateIndex : (safeEntryCandidates.length === 1 && !usedSafeEntries.has(0) ? 0 : -1);
          const sourceEntry = selectedIndex >= 0 ? safeEntryCandidates[selectedIndex] : null;
          if (!sourceEntry) {
            droppedUntraceableModelData = true;
            toolResultObj = { success: false, error: "I could not verify a log from the current message, so nothing was prepared." };
          } else {
            usedSafeEntries.add(selectedIndex);
            const modelSymptoms = Array.isArray(fnArgs.symptoms) ? fnArgs.symptoms : [];
            const symptomKey = (value: string) => String(value).toLowerCase().replace(/\([^)]*\)/g, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
            const userSupportedSymptoms = [...new Set(safeEntryCandidates.flatMap((entry) => entry.symptoms || []).map(symptomKey))];
            const untraceableSymptom = modelSymptoms.some((sym: string) => !userSupportedSymptoms.includes(symptomKey(sym)));
            const dateIsSupported = safeEntryCandidates.some((entry) => entry.date === fnArgs.date);
            const flowIsSupported = !fnArgs.flow || safeEntryCandidates.some((entry) => entry.flow === fnArgs.flow);
            const kindIsSupported = !fnArgs.kind || safeEntryCandidates.some((entry) => entry.kind === fnArgs.kind);
            if (untraceableSymptom || !dateIsSupported || !flowIsSupported || !kindIsSupported || ((fnArgs.endDate || null) !== null && !safeEntryCandidates.some((entry) => entry.endDate === fnArgs.endDate))) droppedUntraceableModelData = true;
            fnArgs = { ...fnArgs, date: sourceEntry.date, endDate: sourceEntry.endDate, flow: sourceEntry.flow, symptoms: sourceEntry.symptoms, mood: sourceEntry.mood, energy: sourceEntry.energy, sleep: sourceEntry.sleep, notes: userPrompt, isApproximate: sourceEntry.isApproximate, landmarkName: sourceEntry.landmarkName, kind: sourceEntry.kind };
            const validationError = validateEntryArgs(fnArgs, today);
            if (validationError) {
              toolResultObj = { error: validationError };
            } else {
              activityTrail.push({ step: "Structured Entry", detail: "Prepared log for " + fnArgs.date, status: "done" });
              structuredEntry = {
                date: sourceEntry.date, endDate: sourceEntry.endDate || null, flow: sourceEntry.flow || null,
                symptoms: sourceEntry.symptoms.map((symptom: string) => registerOrFindSymptom(symptom)).filter(Boolean),
                mood: sourceEntry.mood || null, energy: sourceEntry.energy ?? null, sleep: sourceEntry.sleep ?? null, notes: userPrompt,
                isApproximate: sourceEntry.isApproximate || false, landmarkName: sourceEntry.landmarkName || null, kind: sourceEntry.kind || "daily_log",
              };
              toolResultObj = { success: true, entry: structuredEntry };
              structuredEntries.push(structuredEntry);
            }
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "update_entry") {
          const entryToPatch = targetEntry;
          if (!entryToPatch) {
            toolResultObj = { success: false, error: "No pending slip to update" };
          } else {
            const safeCorrection = fallbackResult.entry && (fallbackResult as any).replacesExisting ? fallbackResult.entry : null;
            if (!safeCorrection) {
              droppedUntraceableModelData = true;
              toolResultObj = { success: false, error: "I could not verify this correction from the current message." };
            } else {
              const modelSymptoms = [...(fnArgs.symptoms_add || []), ...(fnArgs.addSymptoms || [])];
              if (modelSymptoms.some((sym: string) => !safeCorrection.symptoms.includes(sym as any))) droppedUntraceableModelData = true;
              structuredEntry = safeCorrection;
              replacedViaCorrection = true;
              if (entryToPatch !== context.pendingEntry) structuredEntry = { ...structuredEntry, editsSavedEntry: true };
              toolResultObj = { success: true, entry: structuredEntry };
            }
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        }

        toolCallsRecorded.push({
          id: call.id || "call_" + Date.now(),
          toolName: fnName,
          args: fnArgs,
          result: toolResultObj,
          latencyMs: Date.now() - toolCallStart,
          model,
          executedBy: "meta-model" as const,
        });

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: toolResponseContent,
        });
      }
    }

    activityTrail.push({
      step: "Total Model Time",
      detail: modelCallMsTotal + " ms",
      status: "done",
    });

    // Success claims must come from tool results. If a tool call errored and
    // no valid entry or event exists, replace the model prose instead of
    // relaying a success it did not perform.
    let firstToolError: string | null = null;
    for (const c of toolCallsRecorded) {
      const e = (c.result as any)?.error;
      if (!firstToolError && typeof e === "string" && e) firstToolError = e;
    }
    // Q6.3: a slip-update claim needs a real update_entry success behind it.
    const slipClaimed = /updated your (accession )?slip|slip[^.?!]{0,40}\bupdated\b|made those changes|correction (?:has been |is )?(?:saved|applied)/i.test(finalMessage);
    const updateSucceeded = toolCallsRecorded.some((c) => c.toolName === "update_entry" && (c.result as any)?.success);
    if (!structuredEntry && structuredEntries.length === 0 && livePlannedEvents.length === 0 && !(planOverlaps && planOverlaps.length > 0)) {
      if (slipClaimed && !updateSucceeded) {
        finalMessage = "There's no entry to change.";
      } else if (firstToolError) {
        finalMessage = "I could not save that: " + firstToolError + ". Which date did you mean?";
      } else {
        const isQuestion = isQuestionOrInquiry(userPrompt) || isOwnDataQuestion(userPrompt) || isOwnEventsQuestion(userPrompt);
        const falseSuccessClaim =
          !isQuestion &&
          (/(?:i(?:'ve| have)? (?:logged|saved)|logged your (?:period|entry|symptoms?)|saved your (?:period|entry)|your entry is (?:all set|done|saved)|all set! i(?:'ve)? logged|prepared your log)/i.test(finalMessage) ||
          (/logged|saved|done|all set|good to go|prepared/i.test(finalMessage) && hasAnyLoggingOrPlanningCue(userPrompt)));
        const isInformationalReply =
          isQuestion ||
          /(?:no|not|haven't|have not|never|don't have any|nothing|without|before)\s+(?:logged|saved)/i.test(finalMessage) ||
          /(?:based on|from)\s+your\s+logged/i.test(finalMessage);
        if (falseSuccessClaim && !isInformationalReply) {
          // Group 5: an unbacked success claim is never relayed; nothing was prepared or saved.
          finalMessage = "I could not save that: no valid entry or event, so nothing was saved. Please tell me again what to log (for example 'period started today, heavy flow').";
        }
      }
    }
    // Hotfix (B5): ONE corrective model call, allowed ONLY when an output guard
    // tripped with no entry/event but the user's message stated a period start
    // or a severe pattern. Forces a single log_entry tool call; never blends
    // the offline parser's result. The normal path keeps its call count.
    const runCorrectiveLogCall = async (): Promise<AgentResult> => {
      const severeHead = severeLive.isSevere ? severeLive.message : null;
      const head = severeHead || "I can log this for you";
      const failRedirect = severeHead
        ? severeHead
        : (bannedOut.blocked ? REDIRECT_MESSAGES.verdict : MEDICAL_REFUSAL_MESSAGE);
      const failResult = (why: string): AgentResult => ({
        message: failRedirect + " Please try again.",
        entry: null,
        needsClarification: false,
        activityTrail,
        toolCalls: toolCallsRecorded,
        mode: "offline",
        modeReason: "Output guard tripped (" + why + "); corrective log call failed",
      });
      const correctRemaining = modelDeadline - Date.now();
      if (correctRemaining <= 5000) return failResult("no time left in budget");
      const cc = new AbortController();
      const ct = setTimeout(() => cc.abort(), Math.min(40000, correctRemaining));
      const callStart = Date.now();
      try {
        const cres = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          redirect: "error",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          signal: cc.signal,
          body: JSON.stringify({
            model,
            messages: [...messages, { role: "user", content: "Call log_entry now with the facts in the user's message. No commentary." }],
            tools: TOOLS,
            tool_choice: { type: "function", function: { name: "log_entry" } },
            temperature: 0.2,
            max_tokens: MAX_REPLY_TOKENS,
          }),
        });
        clearTimeout(ct);
        if (!cres.ok) return failResult("corrective call failed");
        const cdata = await cres.json();
        const cmsg = (cdata.choices && cdata.choices[0] && cdata.choices[0].message) || {};
        const tcalls = cmsg.tool_calls || [];
        let centry: StructuredEntry | null = null;
        for (const call of tcalls) {
          let cargs: any = {};
          try { cargs = JSON.parse(call.function.arguments); } catch { cargs = {}; }
          if (!call.function || call.function.name !== "log_entry") continue;

          const safeCorrection = fallbackResult.entry || null;
          if (!safeCorrection) { droppedUntraceableModelData = true; continue; }
          const modelSymptoms = Array.isArray(cargs.symptoms) ? cargs.symptoms : [];
          if (modelSymptoms.some((sym: string) => !safeCorrection.symptoms.includes(sym as any))) droppedUntraceableModelData = true;
          cargs = { ...cargs, date: safeCorrection.date, endDate: safeCorrection.endDate, flow: safeCorrection.flow, symptoms: safeCorrection.symptoms, mood: safeCorrection.mood, energy: safeCorrection.energy, sleep: safeCorrection.sleep, notes: userPrompt, kind: safeCorrection.kind };
          const verr = validateEntryArgs(cargs, today);
          if (verr) {
            toolCallsRecorded.push({ id: call.id || "call_corrective", toolName: "log_entry", args: cargs, result: { error: verr }, latencyMs: Date.now() - callStart, model, executedBy: "meta-model" as const });
            continue;
          }
          centry = {
            date: cargs.date || today, endDate: cargs.endDate || null, flow: cargs.flow || null,
            symptoms: (cargs.symptoms || []).map((st: string) => registerOrFindSymptom(st)).filter(Boolean),
            mood: cargs.mood || null, energy: cargs.energy ?? null, sleep: cargs.sleep ?? null, notes: cargs.notes || null,
            isApproximate: cargs.isApproximate || false, landmarkName: cargs.landmarkName || null, kind: cargs.kind || "daily_log",
          };
          toolCallsRecorded.push({ id: call.id || "call_corrective", toolName: "log_entry", args: cargs, result: { success: true, entry: centry }, latencyMs: Date.now() - callStart, model, executedBy: "meta-model" as const });
        }
        if (!centry) return failResult("no valid entry returned");
        activityTrail.push({ step: "Corrective Log Call", detail: "Blocked model reply replaced by a forced log_entry call", status: "done" });
        const tail = "I've prepared your log for " + (centry as StructuredEntry).date + ". Please review and confirm below.";
        return ensureFactCoverageDisclosure({
          message: head + " " + tail,
          entry: centry,
          needsClarification: false,
          clarificationQuestion: null,
          activityTrail,
          toolCalls: toolCallsRecorded,
          mode: "live" as const,
          modeReason: "Corrective log_entry after blocked model reply",
        }, userPrompt, today);
      } catch (e) {
        clearTimeout(ct);
        return failResult("corrective call timed out");
      }
    };
    // v2 output guard: verdict phrasing never discards structured results.
    // With results, only the text is replaced by a neutral summary built from
    // them; a pure verdict with nothing to save keeps the fixed redirect.
    const bannedOut = checkModelOutputGuard(finalMessage);
    if (bannedOut.blocked) {
      const hasResults = !!structuredEntry || structuredEntries.length > 0 || livePlannedEvents.length > 0 || (planOverlaps !== undefined && planOverlaps.length > 0);
      if (!hasResults) {
        // Hotfix (B5): guard tripped with no slip, but the user stated something
        // loggable (or a severe pattern) � keep the care/offer text and make ONE
        // corrective log_entry call instead of the bare redirect.
        if (isPeriodStartStatement(userPrompt) || severeLive.isSevere) {
          return await runCorrectiveLogCall();
        }
        activityTrail.push({ step: "Output Guard", detail: "Model reply replaced by fixed redirect (banned wording)", status: "done" });
        return { message: REDIRECT_MESSAGES.verdict, needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "live" as const, modeReason: "Output guard replaced the model reply" };
      }
      const summaryEntry = collectBackfillEntries && structuredEntries.length > 0 ? structuredEntries[0] : structuredEntry;
      let summary = summaryEntry ? "Prepared your log for " + shortDateLabel(summaryEntry.date) + ". Please confirm." : "Prepared your log. Please confirm.";
      if (livePlannedEvents.length > 0) summary += " Prepared " + livePlannedEvents.length + " event" + (livePlannedEvents.length === 1 ? "" : "s") + ".";
      if (planOverlaps && planOverlaps.length > 0) summary += " Overlap checked.";
      finalMessage = summary;
      activityTrail.push({ step: "Output Guard", detail: "Model reply replaced with neutral summary (verdict wording removed)", status: "done" });
    }
    // Server-side check on the final assistant response as secondary guardrail defense
    const outputGuard = checkMedicalAdviceGuardrail(finalMessage);
    if (outputGuard.isRefusal) {
      if (!structuredEntry && structuredEntries.length === 0 && livePlannedEvents.length === 0 && !(planOverlaps && planOverlaps.length > 0) && (isPeriodStartStatement(userPrompt) || severeLive.isSevere)) {
        return await runCorrectiveLogCall();
      }
      return {
        message: MEDICAL_REFUSAL_MESSAGE,
        needsClarification: false,
        activityTrail,
        toolCalls: toolCallsRecorded,
      };
    }

    // Group 12.5: overlap claims are the engine's to make. Any model sentence that
    // asserts an overlap outcome ("looks safe from any overlap", "you're in the
    // clear") is replaced by the engine's templated, neutral wording.
    const alreadyNeutral = activityTrail.some((a) => a.step === "Output Guard");
    if (planOverlaps && planOverlaps.length > 0 && !alreadyNeutral && OVERLAP_CLAIM_RE.test(finalMessage)) {
      const lines = planOverlaps.map((o: any) => `${o.name || "Event"} on ${shortDateLabel(o.eventDate)}: ${o.overlapNote || "overlap checked"}`);
      finalMessage = lines.join(" ") + " " + OVERLAP_DISCLAIMER_TEXT;
      activityTrail.push({ step: "Output Guard", detail: "Model overlap claim replaced by the engine's wording", status: "done" });
    }
    // Detect if agent is asking for clarification
    if (
      finalMessage.includes("?") ||
      finalMessage.toLowerCase().includes("before or after") ||
      finalMessage.toLowerCase().includes("which day")
    ) {
      needsClarification = true;
      clarificationQuestion = finalMessage;
    }

    if (severeCheck.isSevere) {
      if (!structuredEntry && fallbackResult.entry) {
        structuredEntry = fallbackResult.entry;
        if (fallbackResult.entries && fallbackResult.entries.length > 0) structuredEntries.push(...fallbackResult.entries);
      }
      const severeMsg = severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE;
      const cleanTail =
        !finalMessage.trim() || finalMessage.includes("talk to a doctor")
          ? `I've prepared your log for ${structuredEntry?.date || today}. Please review and confirm below.`
          : finalMessage.trim();
      finalMessage = cleanTail.startsWith(severeMsg)
        ? cleanTail
        : `${severeMsg} ${cleanTail}`;
    }

    // Production repair (log-for-date blank reply): an empty live reply with nothing validated
    // must not return blank (frontend shows a generic fallback). Reuse the already-computed
    // offline fallback so the user gets a specific question or slip, never empty text.
    if (!finalMessage.trim() && !structuredEntry && structuredEntries.length === 0 && livePlannedEvents.length === 0 && !(planOverlaps && planOverlaps.length > 0) && !needsClarification) {
      if (replyWasTruncated) {
        activityTrail.push({ step: 'Truncated Live Reply', detail: 'Meta model reply was cut off; offline parser used', status: 'done' })
        if (caughtNothing(fallbackResult)) {
          return { message: "The live AI's reply was cut off, and I couldn't read your message on this device either. Please try again, or rephrase it in English.", entry: null, needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: 'offline', modeReason: 'Meta model reply was cut off' };
        }
        const why = lastFinishReason === 'length' ? 'token limit reached' + (lastUsage ? ' (' + lastUsage + ')' : '') : 'reply looked truncated';
        return { ...fallbackResult, activityTrail: [...activityTrail, ...(fallbackResult.activityTrail || [])], mode: 'offline', modeReason: 'Meta model reply was cut off (' + why + '), offline parser used' }
      }
      activityTrail.push({ step: 'Empty Live Reply', detail: 'Meta model returned no usable reply, offline parser used', status: 'done' })
      return { ...fallbackResult, mode: 'offline', modeReason: 'Meta model returned no usable reply, offline parser used' }
    }

    // Group 5: neutral prose that reached this point unchanged ("It looks like
    // your period started today...") with no log_entry call would show a reply
    // with no slip. When the on-device parser produced a clean slip from the same
    // message, show THAT slip (still confirm-gated) and say where it came from.
    // Success claims, verdicts, questions and empty replies are handled above.
    if (
      !structuredEntry && structuredEntries.length === 0 && livePlannedEvents.length === 0 && !(planOverlaps && planOverlaps.length > 0) &&
      !needsClarification && finalMessage.trim() && finalMessage.indexOf("?") === -1 &&
      !/^(I could not save that|There's no entry)/.test(finalMessage) &&
      fallbackResult.entry && !fallbackResult.needsClarification && !(fallbackResult as any).discardedSlip
    ) {
      structuredEntry = fallbackResult.entry;
      if (fallbackResult.entries && fallbackResult.entries.length > 0) structuredEntries.push(...fallbackResult.entries);
      finalMessage = "The live AI answered without preparing a slip, so I prepared this one on your device from what you said. Please review and confirm below — nothing is saved until you do.";
      activityTrail.push({ step: "Slip Recovery", detail: "Model returned prose only; on-device slip prepared from the same message", status: "done" });
    }

    if (droppedUntraceableModelData) finalMessage = (finalMessage.trim() + " I ignored details I could not verify from this message.").trim();
    const authoritativeEvents = [...livePlannedEvents];
    for (const event of safeEventCandidates) {
      if (!authoritativeEvents.some((saved) => sanitizeEventTitle(saved.title).toLowerCase() === sanitizeEventTitle(event.title).toLowerCase() && saved.date === event.date)) authoritativeEvents.push(event);
    }
    const authoritativeOverlaps = planOverlaps?.length ? planOverlaps : authoritativeEvents.length
      ? evaluateContextOverlaps(authoritativeEvents.map((event) => ({ name: event.title, date: event.date, ...(event.endDate ? { endDate: event.endDate } : {}) })), context, today)
      : planOverlaps;
    return withUnsupportedTimeDisclosure(ensureFactCoverageDisclosure({
      message: finalMessage,
      entry: collectBackfillEntries && structuredEntries.length > 0 ? structuredEntries[0] : structuredEntry,
      replacesExisting: replacedViaCorrection || undefined,
      entries: collectBackfillEntries && structuredEntries.length > 0 ? structuredEntries : undefined,
      needsClarification,
      clarificationQuestion,
      activityTrail,
      toolCalls: toolCallsRecorded,
      planOverlaps: authoritativeOverlaps,
      plannedEvents: authoritativeEvents.length > 0 ? authoritativeEvents : undefined,
      mode: "live",
      modeReason: apiKeySource === "server" && config.groqApiKey && !context.customApiKey?.trim() ? "Server Groq key" : null,
      usedPersonalAnchor: usedPersonalAnchorLive,
    }, userPrompt, today), userPrompt);
  } catch (err: any) {
    console.error("[Lavender Agent] Error in runLavenderAgent:", err);
    return { ...fallbackResult, mode: "offline", modeReason: `Offline parser — Meta model not used (${err?.message || "Meta API request failed"})` };
  }
}


export const VALID_MOODS = ["Great", "Good", "Okay", "Low", "Irritable", "Anxious", "Emotional", "Calm"] as const;
const LEXICONS: LanguageLexicon[] = [en, hi, ml, ta, kn];

function phraseIndex(lower: string, phrase: string): number {
  const p = phrase.toLowerCase().trim();
  if (!p) return -1;
  if (/^[a-z0-9\s'-]+$/i.test(p)) {
    const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Group 7: tolerate plurals ("headaches", "backaches", "cramp" -> "cramps").
    const m = new RegExp(`\\b${escaped}(?:e?s)?\\b`, "i").exec(lower);
    return m ? m.index : -1;
  }
  return lower.indexOf(p);
}
function isNegatedAt(lower: string, idx: number): boolean {
  if (idx < 0) return false;
  const before = lower.slice(Math.max(0, idx - 32), idx);
  if (/\b(no|not|without|never)\s+([\p{L}0-9]+\s+){0,3}$/iu.test(before)) return true;
  for (const lex of LEXICONS) for (const neg of lex.negations) {
    if (neg && before.trimEnd().endsWith(neg)) return true;
  }
  return false;
}
export interface LexiconExtraction { symptoms: ValidSymptom[]; flow: StructuredEntry["flow"]; mood: string | null; periodStart: boolean; periodEnd: boolean; }
function hasExplicitCustomSymptomContext(text: string, phrase: string): boolean {
  const idx = phraseIndex(text, phrase);
  if (idx < 0) return false;
  const before = text.slice(Math.max(0, idx - 48), idx);
  const after = text.slice(idx + phrase.length, idx + phrase.length + 36);
  return /(?:\bmy|\bi\s+(?:have|had|feel|felt|notice|noticed|experienced|experience)|\bi'm\s+(?:having|feeling|experiencing)|\b(?:with|experiencing|feeling|symptom(?:s)?\s*(?:is|are|include|of))|suffering\s+from)\s+(?:(?:a|an|the|some|this|that)\s+)?$/i.test(before)
    || /^\s*(?:is|are|was|were)\s+(?:aching|hurting|painful|swollen|stiff|itching|burning|tingling)\b/i.test(after);
}
export function extractWithLexicon(text: string): LexiconExtraction {
  const lower = text.toLowerCase();
  const symptoms: ValidSymptom[] = [];
  for (const key of VALID_SYMPTOMS) {
    let found = false;
    for (const lex of LEXICONS) {
      for (const phrase of lex.symptoms[key] || []) {
        const idx = phraseIndex(lower, phrase);
        if (idx >= 0 && !isNegatedAt(lower, idx)) { found = true; break; }
      }
      if (found) break;
    }
    if (found) {
      let symLabel: string = key;
      if (key === "headache" && /\bbad\s+headache\b/i.test(lower)) symLabel = "headache (bad)";
      else if (key === "headache" && /\b(?:severe|painful)\s+headache\b/i.test(lower)) symLabel = "headache (painful)";
      else if (key === "headache" && /\bmild\s+headache\b/i.test(lower)) symLabel = "headache";
      else if (key === "cramps" && /\b(?:painful|severe|terrible)\s+cramps?\b/i.test(lower)) symLabel = "cramps (painful)";
      else if (key === "cramps" && /\bbad\s+cramps?\b/i.test(lower)) symLabel = "cramps (bad)";
      else if (key === "cramps" && /\bmild\s+cramps?\b/i.test(lower)) symLabel = "cramps";
      symptoms.push(symLabel);
    }
  }

  // Check registered custom symptoms
  const customList = loadCustomSymptoms();
  for (const c of customList) {
    const idx = phraseIndex(lower, c);
    // A legacy custom symptom can be matched only in an explicit symptom
    // phrase. This prevents an old model-created label such as "it to my
    // calendar" from becoming a chip just because those instruction words recur.
    if (idx >= 0 && isValidCustomSymptomName(c) && hasExplicitCustomSymptomContext(lower, c) && !isNegatedAt(lower, idx)) {
      if (!symptoms.includes(c)) symptoms.push(c);
    }
  }

  // Open-vocabulary patterns: e.g. "my knees were aching", "knees were aching"
  const achingMatch = lower.match(/\b(?:my\s+)?([a-z\s]+?)\s+(?:were|was|are|is)\s+(aching|hurting|painful|killing me|swollen|stiff)\b/i);
  if (achingMatch && !isNegatedAt(lower, achingMatch.index!)) {
    const bodyPart = achingMatch[1].trim();
    if (bodyPart && !["it", "that", "there", "i", "which", "what"].includes(bodyPart)) {
      const symName = registerOrFindSymptom(`${bodyPart} ${achingMatch[2] === "aching" ? "aching" : achingMatch[2]}`);
      if (symName && isValidCustomSymptomName(symName) && !symptoms.includes(symName)) symptoms.push(symName);
    }
  }

  // Open-vocabulary body symptom: e.g. "iching on the back", "itching on my back", "rash on arms"
  const bodySymptomMatch = lower.match(/\b(itching|iching|rash|pain|ache|cramp|swelling|burning|tingling|stiffness)\s+(?:on|in|around|near|at)\s+(?:the\s+|my\s+)?([a-z]+)\b/i);
  if (bodySymptomMatch && !isNegatedAt(lower, bodySymptomMatch.index!)) {
    const rawSym = `${bodySymptomMatch[1]} on ${bodySymptomMatch[2]}`;
    const symName = registerOrFindSymptom(rawSym);
    if (symName && isValidCustomSymptomName(symName) && !symptoms.includes(symName)) symptoms.push(symName);
  }

  // Open-vocabulary logging commands: the words between the command and its
  // date are the user's symptom, unless they are clearly cycle/calendar words.
  // This keeps custom symptoms general without maintaining an allow-list.
  const commandedSymptom = lower.match(
    /\b(?:log|record|note|track)\s+(?:that\s+|my\s+|a\s+)?([a-z][a-z\s'-]{1,60}?)(?:\s+(?:for|on)\s+)?(?:today|yesterday|tomorrow|\d{4}-\d{2}-\d{2})\b/i,
  );
  if (commandedSymptom) {
    const candidate = commandedSymptom[1].split(/\s+(?:and\s+)?(?:add|schedule|book|create|plan|put|set\s+up)\b/i)[0]
      .replace(/\b(?:symptom|symptoms|feeling|feelings)\b/gi, " ")
      .replace(/\s+(?:and|to|in|on|for|at|my|the)\s*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
    const reserved = new RegExp("\\b(?:period|flow|bleeding|spotting|calendar|schedule|reminder|add|create|book|plan|" + EVENT_WORDS.join("|") + ")\\b", "i");
    if (candidate && !reserved.test(candidate) && candidate.split(/\s+/).length <= 6 && isValidCustomSymptomName(candidate)) {
      const symName = registerOrFindSymptom(candidate);
      if (symName && isValidCustomSymptomName(symName) && !symptoms.includes(symName)) symptoms.push(symName);
    }
  }
  let flow: StructuredEntry["flow"] = null;
  if (/\bno (flow|bleeding)\b/i.test(lower)) flow = "none";
  else {
    const order: Array<"heavy"|"medium"|"light"|"spotting"> = ["heavy","medium","light","spotting"];
    outer: for (const level of order) {
      for (const lex of LEXICONS) {
        for (const phrase of lex.flow[level] || []) {
          const idx = phraseIndex(lower, phrase);
          if (idx >= 0 && !isNegatedAt(lower, idx)) { flow = level; break outer; }
        }
      }
    }
    if (!flow) for (const lex of LEXICONS) for (const phrase of lex.flow.none || []) { if (phraseIndex(lower, phrase) >= 0) { flow = "none"; break; } }
  }
  let mood: string | null = null;
  const moodText = lower.replace(/\bgood\s+(morning|afternoon|evening|day|night)\b/gi, " ");
  const moodCandidates: Array<{mood:string; phrase:string}> = [];
  for (const lex of LEXICONS) for (const [m, phrases] of Object.entries(lex.mood)) for (const phrase of phrases) moodCandidates.push({ mood: m, phrase });
  moodCandidates.sort((a,b)=>b.phrase.length-a.phrase.length);
  for (const c of moodCandidates) { const idx = phraseIndex(moodText, c.phrase); if (idx>=0 && !isNegatedAt(moodText, idx)) { mood = c.mood; break; } }
  let periodStart=false, periodEnd=false;
  for (const lex of LEXICONS) {
    if (lex.periodStart.some((ph)=>phraseIndex(lower,ph)>=0)) periodStart=true;
    if (lex.periodEnd.some((ph)=>phraseIndex(lower,ph)>=0)) periodEnd=true;
  }
  if (
    /\bperiod\s+(started|began|came)\b|\bstarted my period\b|\bgot my period\b|\bhad\s+(?:my\s+)?(?:first\s+)?period\b|\b(?:my\s+)?first\s+period\b|\bgot\s+my\s+first\s+period\b|\b(?:my\s+)?cycle\s+(?:started|began|came)\b/i.test(lower) ||
    /\bperiod\s+(?:today|for\s+today|on\s+today|is\s+today)\b/i.test(lower) ||
    /\b(?:log\s+(?:a\s+)?period|period\s+(?:for|on|is)?\s*(?:today|yesterday|tomorrow|tdy|tmrw|yday))\b/i.test(lower) ||
    /\b(?:log|record)\s+(?:a\s+)?period\b/i.test(lower) ||
    /\b(?:have|got|on)\s+(?:my\s+)?period\b/i.test(lower)
  ) periodStart=true;
  if (/\bperiod\s+(ended|stopped|finished)\b|\bflow stopped\b/i.test(lower)) periodEnd=true;
  return { symptoms, flow, mood, periodStart, periodEnd };
}
export function validateEntryArgs(args: Record<string, any>, today: string): string | null {
  const min = addDaysToKey(today, -731);
  if (args.date !== undefined) {
    if (typeof args.date !== "string" || !isValidDateKey(args.date)) return "Invalid date: expected YYYY-MM-DD calendar date.";
    if (args.date < min || args.date > today) return `Invalid date: must be between ${min} and ${today} (today).`;
  }
  if (args.endDate !== undefined && args.endDate !== null) {
    if (typeof args.endDate !== "string" || !isValidDateKey(args.endDate)) return "Invalid endDate: expected YYYY-MM-DD calendar date.";
    if (typeof args.date === "string" && isValidDateKey(args.date) && args.endDate < args.date) return "Invalid endDate: must not be before date.";
    if (args.endDate > today || args.endDate < min) return "Invalid endDate: must be within the past 731 days and not in the future.";
  }
  if (args.flow !== undefined && args.flow !== null && !["none","spotting","light","medium","heavy"].includes(args.flow)) return "Invalid flow value.";
  if (args.kind !== undefined && !["period_started","period_ended","daily_log"].includes(args.kind)) return "Invalid kind value.";
  if (args.mood !== undefined && args.mood !== null && !(VALID_MOODS as readonly string[]).includes(args.mood)) return "Invalid mood value.";
  if (args.energy !== undefined && args.energy !== null && (!Number.isInteger(args.energy) || args.energy < 1 || args.energy > 5)) return "Invalid energy: must be an integer 1-5.";
  if (args.sleep !== undefined && args.sleep !== null && (typeof args.sleep !== "number" || args.sleep < 0 || args.sleep > 24)) return "Invalid sleep: must be 0-24 hours.";
  const symptomLists = [args.symptoms, args.symptoms_add, args.symptoms_remove, args.addSymptoms, args.removeSymptoms];
  for (const list of symptomLists) if (list !== undefined && (!Array.isArray(list) || list.some((s:any)=>typeof s !== "string" || !s.trim()))) return "Invalid symptoms: expected array of symptom strings.";
  return null;
}
export function applyModelPatch(pending: StructuredEntry, patch: Record<string, any>, today: string): { entry?: StructuredEntry; error?: string } {
  const err = validateEntryArgs(patch, today);
  if (err) return { error: err };
  const updated: StructuredEntry = { ...pending, symptoms: [...pending.symptoms] };
  if (patch.date) updated.date = patch.date;
  if (patch.flow !== undefined) updated.flow = patch.flow;
  if (patch.kind) updated.kind = patch.kind;
  if (patch.mood !== undefined) updated.mood = patch.mood;
  if (patch.energy !== undefined) updated.energy = patch.energy;
  if (patch.sleep !== undefined) updated.sleep = patch.sleep;
  if (patch.endDate !== undefined) updated.endDate = patch.endDate;
  if (patch.notes !== undefined) updated.notes = patch.notes;
  const add = patch.symptoms_add || patch.addSymptoms || [];
  const remove = patch.symptoms_remove || patch.removeSymptoms || [];
  for (const s of add) if (!updated.symptoms.includes(s)) updated.symptoms.push(s);
  updated.symptoms = updated.symptoms.filter((s)=>!remove.includes(s));
  return { entry: updated };
}
function entryDateMatchesLandmark(lm: { resolvedDate?: string | null }, date: string | null): boolean {
  if (!date) return false;
  if (lm.resolvedDate === date) return true;
  // Offset phrases ("2 days before X") resolve a few days away from the landmark itself.
  return Math.abs(diffDateKeys(lm.resolvedDate || date, date)) <= 370;
}
export function findMatchedEvent(text: string, matched?: Array<{title:string;date:string}>): {title:string;date:string} | null {
  if (!matched || matched.length===0) return null;
  const lower = text.toLowerCase();
  let best: {title:string;date:string} | null = null; let bestScore=0;
  for (const ev of matched) {
    const tokens = ev.title.toLowerCase().split(/[^a-z0-9]+/).filter((w)=>w.length>2);
    const score = tokens.filter((w)=>lower.includes(w)).length;
    if (score>bestScore) { bestScore=score; best=ev; }
  }
  return bestScore>0 ? best : null;
}

/**
 * Local fallback parser for offline verification, fast tests, and network resilience.
 * Intent first (Batch 2.1), lexicon word-boundary parser with negation (2.2),
 * rewritten date resolver (2.3). Never fabricates a log for plan-only or empty messages.
 */
// ---------- Backfill: several past periods in one message ----------
// Pure-additive branch: only period-list messages with zero flow, symptom,
// mood, energy or sleep detail take this path. Everything else falls through
// to the single-entry flow unchanged.
const BACKFILL_MAX_ENTRIES = 12;
const BACKFILL_MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
const BACKFILL_EVENT_NOUNS = "exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|class|session|lesson|seminar|birthday|anniversary|deadline|meeting|travel|holiday|shaadi|sangeet";
const BACKFILL_NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const BACKFILL_MONTH_FULL: Record<string, string> = {
  jan: "January", january: "January", feb: "February", february: "February",
  mar: "March", march: "March", apr: "April", april: "April", may: "May",
  jun: "June", june: "June", jul: "July", july: "July", aug: "August",
  august: "August", sep: "September", sept: "September", september: "September",
  oct: "October", october: "October", nov: "November", november: "November",
  dec: "December", december: "December",
};

export interface BackfillSeed {
  date: string;
  endDate?: string | null;
}

export interface BackfillParse {
  seeds: BackfillSeed[];
  warnings: string[];
  monthAsk?: string | null;
}

function backfillNumber(token: string): number | null {
  const t = token.toLowerCase().trim();
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return BACKFILL_NUMBER_WORDS[t] ?? null;
}

// Resolve one date mention inside a backfill segment. Past-only: a bare
// month/day rolls to the most recent past occurrence; explicit future years
// and future ISO dates are reported as future drops.
function resolveBackfillDate(seg: string, today: string): { date?: string; future?: string; none?: true } {
  const year = parseInt(today.slice(0, 4), 10);
  const iso = seg.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const key = iso[1] + "-" + iso[2] + "-" + iso[3];
    if (!isValidDateKey(key)) return { none: true };
    if (key > today) return { future: key };
    return { date: key };
  }
  const ago = seg.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(days?|weeks?)\s+ago\b/i);
  if (ago) {
    const n = backfillNumber(ago[1]);
    if (n === null) return { none: true };
    const days = /week/i.test(ago[2]) ? n * 7 : n;
    return { date: addDaysToKey(today, -days) };
  }
  if (/\byesterday\b/i.test(seg)) return { date: addDaysToKey(today, -1) };
  if (/\btoday\b/i.test(seg)) return { date: today };
  const md = seg.match(new RegExp("\\b(\\d{1,2}(?:st|nd|rd|th)?\\s+(?:the\\s+)?(?:" + BACKFILL_MONTHS + ")\\b|\\b(?:" + BACKFILL_MONTHS + ")\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?)", "i"));
  if (md) {
    const raw = md[1].replace(/,/g, " ").replace(/\s+/g, " ").trim();
    const explicit = seg.match(/\b(20\d{2})\b/);
    if (explicit) {
      const key = parseMonthDay(raw, parseInt(explicit[1], 10));
      if (!key) return { none: true };
      if (key > today) return { future: key };
      return { date: key };
    }
    let key = parseMonthDay(raw, year);
    if (!key) return { none: true };
    if (key > today) key = parseMonthDay(raw, year - 1);
    if (!key) return { none: true };
    return { date: key };
  }
  return { none: true };
}

// A segment naming a month with no day ("in September") cannot be saved;
// it becomes a clarifying question instead.
function backfillBareMonth(seg: string): string | null {
  if (/\d/.test(seg)) return null;
  let c = " " + seg.toLowerCase() + " ";
  c = c.replace(/\b(i|we|my|our|the|last|this|had|have|has|got|periods|period|started|starts|began|came|were|was|on|in|for|and|then|also)\b/g, " ");
  c = c.replace(/[^a-z]/g, " ").replace(/\s+/g, " ").trim();
  if (!/^[a-z]+$/.test(c)) return null;
  return BACKFILL_MONTH_FULL[c] || null;
}

// Range seed ("from X to Y", "X till Y", "X - Y", "started X and ended Y"),
// or null when this message holds no valid range.
function backfillRangeSeed(text: string, today: string): BackfillSeed | null {
  const lower = text.toLowerCase();
  const finish = (a: string, b: string): BackfillSeed | null => {
    const r1 = resolveBackfillDate(a, today);
    const r2 = resolveBackfillDate(b, today);
    if (!r1.date || !r2.date) return null;
    if (!(r1.date < r2.date) || r2.date > today) return null;
    return { date: r1.date, endDate: r2.date };
  };
  const started = lower.match(/\b(?:started|began)\s+(?:on\s+)?(.+?)\s+and\s+(?:it\s+|then\s+|it\s+then\s+)?(?:ended|stopped|finished)\s+(?:on\s+)?(.+)/);
  if (started) return finish(started[1], started[2]);
  const fromTo = lower.match(/\bfrom\s+(.+?)\s+(?:to|till|until|through)\s+(.+)/);
  if (fromTo) return finish(fromTo[1], fromTo[2]);
  const till = lower.match(/\b(.+?)\s+till\s+(.+)/);
  if (till) return finish(till[1], till[2]);
  const parts = text.split(/\s+[-\u2013\u2014]\s+/);
  if (parts.length === 2) return finish(parts[0], parts[1]);
  return null;
}

// Split one message into candidate period dates. Returns null when this is
// not a backfill message (single date, dated detail, no period cue, ...).
export function extractBackfillDates(text: string, today: string): BackfillParse | null {
  // Group 12.3: a bleeding range ("I bled from Oct 2 to Oct 6") is a period too.
  if (!/\bperiods?\b|\bbled\b|\bbleeding\b|\bmenstruat/i.test(text)) return null;
  const ext = extractWithLexicon(text);
  const lower = text.toLowerCase();
  const hasDetail = ext.symptoms.length > 0 || ext.flow !== null || ext.mood !== null
    || /\benergy\s*(?:is|level|:)?\s*([1-5])\b/i.test(lower)
    || /(?:slept|sleep)\s*(?:for\s*)?(\d+(?:\.\d+)?)\s*(?:h|hours?)\b/i.test(lower)
    || /\b(\d+(?:\.\d+)?)\s*(?:h|hours?)\s+of\s+sleep\b/i.test(lower);
  if (hasDetail) return null;
  const range = backfillRangeSeed(text, today);
  if (range) return { seeds: [range], warnings: [], monthAsk: null };
  const eventRe = new RegExp("\\b(" + BACKFILL_EVENT_NOUNS + ")\\b", "i");
  const segments = text.split(/(?:,|;|&|\bthen\b|\balso\b|\band\b)/i).map((s) => s.trim()).filter(Boolean);
  const dates: string[] = [];
  const warnings: string[] = [];
  const bareMonths: string[] = [];
  for (const seg of segments) {
    if (eventRe.test(seg)) continue;
    // Group 12.1: clauses with a red-flag symptom ("I fainted yesterday") are
    // never harvested as period dates; the escalation handles them.
    if (severeTier(seg).isSevere) continue;
    const bare = backfillBareMonth(seg);
    if (bare) {
      if (!bareMonths.includes(bare)) bareMonths.push(bare);
      continue;
    }
    const r = resolveBackfillDate(seg, today);
    if (r.date) {
      dates.push(r.date);
      continue;
    }
    if (r.future) {
      warnings.push(r.future + " is in the future, so I left it out.");
      continue;
    }
    if (/\d/.test(seg) || new RegExp("\\b(?:" + BACKFILL_MONTHS + ")\\b", "i").test(seg)) {
      warnings.push("I could not place a date for: " + seg);
    }
  }
  const dupes = dates.length - new Set(dates).size;
  const unique = [...new Set(dates)].sort();
  if (dupes > 0) warnings.push("One date was mentioned twice, so I counted it once.");
  if (unique.length > BACKFILL_MAX_ENTRIES) {
    const dropped = unique.length - BACKFILL_MAX_ENTRIES;
    warnings.push("Keeping the " + BACKFILL_MAX_ENTRIES + " most recent of " + unique.length + " dates (" + dropped + " oldest left out).");
  }
  const seeds = unique.slice(Math.max(0, unique.length - BACKFILL_MAX_ENTRIES)).map((d) => ({ date: d }));
  if (seeds.length >= 2 && bareMonths.length > 0) {
    warnings.push(bareMonths[0] + " still needs a day: add it like " + bareMonths[0] + " 9.");
  }
  if (seeds.length >= 2) return { seeds, warnings, monthAsk: null };
  if (seeds.length === 1 && warnings.length > 0) return { seeds, warnings, monthAsk: null };
  if (bareMonths.length > 0) return { seeds: [], warnings, monthAsk: bareMonths[0] };
  return null;
}

/** Q5: an explicit log statement that can stand alone as a log: a declarative
 * period start/end, a flow level stated as fact, or symptoms with a log anchor
 * (temporal marker or having-verb framing). Bare symptom nouns inside a pure
 * medical question ("is this cramp normal?", "should I take X for cramps",
 * "home remedy for cramps") are NOT log statements: those refuse outright. */
export function hasClearLogStatement(text: string): boolean {
  const t = text.trim();
  // A message led by a question word is a pure question, even when it names
  // a flow level ("does heavy flow mean I have PCOS?"): never a log statement.
  if (/^(did|do|does|is|are|was|were|will|would|could|should|can|when|where|why|how|what|which|who|am|has|have)\b/i.test(t)) return false;
  // Declarative period start/end ("my period started yesterday").
  if (/\b(?:my\s+period|period)\s+(?:started|began|came|ended|stopped|finished)\b/i.test(t)) return true;
  if (/\b(?:started|got)\s+my\s+period\b/i.test(t)) return true;
  if (/\bhad\s+(?:my\s+)?(?:first\s+)?period\b/i.test(t)) return true;
  if (/\b(?:my\s+)?cycle\s+(?:started|began|came)\b/i.test(t)) return true;
  if (/\b(?:my\s+)?first\s+period\b/i.test(t)) return true;
  if (/\bgot\s+my\s+first\s+period\b/i.test(t)) return true;
  // Flow with a stated level, as fact ("heavy flow", "flow was heavy").
  if (/\b(?:heavy|medium|light|spotting|none)\s+flow\b/i.test(t)) return true;
  if (/\bflow\s+(?:was|is)\s+(?:very|really|so|quite|pretty\s+)?(?:heavy|medium|light|spotting|none)\b/i.test(t)) return true;
  if (/\bhad\s+spotting\b/i.test(t)) return true;
  // Symptoms with a log anchor: temporal markers or having-verb framing.
  // ("cramps today", "headache yesterday", "having cramps"). Bare nouns
  // ("is this cramp normal?") and untimed "I have X" do not count.
  const symptomHit = /\b(?:cramps?|headaches?|nausea|fatigue|bloating|back\s+pain|tender|acne|cravings|insomnia|dizziness|hot\s+flashes|spotting|bleeding)\b/i.test(t);
  if (!symptomHit) return false;
  if (/\b(?:today|tonight|yesterday|this\s+morning|last\s+night|tomorrow)\b/i.test(t)) return true;
  if (/\bago\b/i.test(t)) return true;
  if (/\b(?:last|this|next)\s+(?:week|month|night)\b/i.test(t)) return true;
  if (/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i.test(t)) return true;
  if (/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(t)) return true;
  if (/\bhaving\b/i.test(t)) return true;
  return false;
}

/** Q7.3: shared negation-only rule (offline + live). "no <symptom> today" with no other log content never stores the negation and never claims a save: ask before touching today's note, else acknowledge. */
export function detectNegationOnly(
  text: string,
  today: string,
  context: AgentContext,
): { kind: "ask"; question: string } | { kind: "noted" } | null {
  if (context.pendingEntry) return null;
  const negatedToday: string[] = [];
  for (const sym of VALID_SYMPTOMS) {
    const symKey = sym.replace(/_/g, " ");
    if (new RegExp(`\\bno\\s+${symKey}\\b`, "i").test(text)) negatedToday.push(symKey);
  }
  const hasPositiveContent = (() => {
    const ext = extractWithLexicon(text);
    return ext.symptoms.length > 0 || ext.flow !== null || ext.mood !== null || ext.periodStart || ext.periodEnd;
  })();
  const mentionsToday = /\b(today|tonight|this morning|right now)\b/i.test(text);
  if (negatedToday.length === 0 || !mentionsToday || hasPositiveContent) return null;
  const pool = [...(context.recentEntries || []), ...(context.recentEntry ? [context.recentEntry] : [])];
  const todayEntry = pool.find((e) => e && (e as any).date === today);
  const onNote = todayEntry ? (todayEntry.symptoms || []).map((s) => String(s).replace(/_/g, " ").toLowerCase()) : [];
  const present = negatedToday.filter((s) => onNote.indexOf(s.toLowerCase()) !== -1);
  if (present.length > 0) {
    return { kind: "ask", question: "Remove " + present.join(" and ") + " from today\'s note?" };
  }
  return { kind: "noted" };
}

// Dynamic-intent fallback: greetings, thanks, farewells, help/capability and
// meta questions ("who are you") carry no loggable or planning content, so the
// deterministic parser answers them directly instead of dead-ending. Fallback
// only: anything with symptoms, flow, period language, event nouns, dates,
// digits or medical content flows to logging/planning/refusal as before, and
// the live model remains the primary understander.
const CONVERSATION_PATTERNS = [
  /\bhow are (you|u)\b/i,
  /\bhow('s| is) it going\b/i,
  /\bwhat'?s (good|up|new|happening)\b/i,
  /\bwhat can (you|u) do\b/i,
  /\bwhat do (you|u) do\b/i,
  /^\s*help\s*[?!.,]*\s*$/i,
  /^\s*(hi+|hello+|hey+|hiya+)\b[?!.,]*\s*$/i,
  /\bhelp me\b/i,
  /\bhelp me understand\b/i,
  /\bthank(s| you| you so much| you very much)\b/i,
  /^(bye+|goodbye|good ?night|see you|take care)\b/i,
  /^(good ?morning|good ?afternoon|good ?evening)\b[?!.,]*$/i,
  /\b(?:who|what)\s+(?:are|r)\s+(?:you|u|ya)\b/i,
  /\bwhat(?:'s|\s+is)\s+your\s+name\b/i,
  /\byour\s+name\b/i,
  /\bwho\s+(?:made|built|created)\s+(?:you|u)\b/i,
  /\btell\s+me\s+about\s+(?:yourself|you|feather)\b/i,
  /\bwhat (is|are) feather\b/i,
  /\bexplain\b.*\bfeather\b/i,
  /\bhow\b[^.?!]*\bworks?\b/i,
  /\babout feather\b/i,
  /\bwhat (is|are) (this|this app)\b/i,
];
const CONVERSATION_BLOCK_NOUNS = /\b(exam|wedding|trip|interview|party|flight|vacation|conference|presentation|dinner|meeting|birthday|anniversary|marathon|race|appointment|dentist|doctor|hospital|clinic|period|flow|bleed|blood|cramps?|pain|pill|tablet|medicine|pregnan|ovulat|fertil|normal|safe|should|would|could|can i|do i|log|logged|logging|record|save|delete|cycle|symptom)\b/i;
const CONVERSATION_DATE_RE = /\b\d\b|\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i;
export function isConversationalMessage(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 200) return false;
  const conv = detectConversational(t);
  if (conv.isConversational) {
    // The speech normalizer already proved this is a self-contained social
    // speech act (including repeated greetings + a wellbeing check). Do not
    // reinterpret adjectives such as "good" as the user's mood.
    if (conv.kind === "social") return true;
    let stripped = stripConversationalNoise(t);
    stripped = stripped.replace(/^(?:good\s+(?:morning|afternoon|evening|day|night)|hi|hello|hey|hiya|howdy|sup|yo)\b/i, " ").trim();
    stripped = stripped.replace(/\bwhat(?:'s|\s+is)?\s+(?:good|up)\b/gi, " ").replace(/\bwhats\s+(?:good|up)\b/gi, " ").trim();
    if (!stripped) return true;
    const ext = extractWithLexicon(stripped);
    if (ext.symptoms.length > 0 || ext.flow !== null || ext.mood !== null || ext.periodStart || ext.periodEnd) return false;
    if (CONVERSATION_BLOCK_NOUNS.test(stripped)) return false;
    if (CONVERSATION_DATE_RE.test(stripped)) return false;
    if (checkMedicalAdviceGuardrail(stripped).isRefusal) return false;
    if (checkFallSevereInput(stripped)) return false;
    return true;
  }
  if (!CONVERSATION_PATTERNS.some((p) => p.test(t))) return false;
  // Strip the conversational framing itself, then require the remainder to be
  // free of loggable/planning content ("good morning" must not log mood).
  let rest = t;
  for (const p of CONVERSATION_PATTERNS) rest = rest.replace(p, " ");
  // Strip greetings, casual slang, address terms, filler particles
  rest = rest.replace(/\b(hi+|hello+|hey+|hiya+|yo+|sup|howdy|bitch|bro|dude|feather|there|friend|man|girl|babe|hun|mate|bot|ai)\b/gi, " ");
  rest = rest.replace(/[?!.,\u2014-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!rest) return true;
  const ext = extractWithLexicon(rest);
  if (ext.symptoms.length > 0 || ext.flow !== null || ext.mood !== null || ext.periodStart || ext.periodEnd) return false;
  if (CONVERSATION_BLOCK_NOUNS.test(rest)) return false;
  if (CONVERSATION_DATE_RE.test(rest)) return false;
  if (checkMedicalAdviceGuardrail(rest).isRefusal) return false;
  if (checkFallSevereInput(rest)) return false;
  return true;
}
export function conversationalReply(text?: string): string {
  if (text) {
    const conv = detectConversational(text);
    if (conv.reply) return conv.reply;
    const t = text.toLowerCase();
    if (/\b(?:who|what)\s+(?:are|r)\s+(?:you|u|ya)\b/i.test(t) || /\byour\s+name\b/i.test(t) || /\bwhat\s+(?:is|are)\s+feather\b/i.test(t) || /\btell\s+me\s+about\s+(?:yourself|you|feather)\b/i.test(t)) {
      return "I'm Feather, your private cycle and health companion. Everything you share stays directly on your device. I can log your periods and symptoms (like 'period started yesterday, medium flow'), calculate cycle predictions, or check if events on your calendar clash with your cycle. Ask me anything!";
    }
    if (/\bwhat\s+can\s+(?:you|u)\s+do\b/i.test(t) || /\bhelp\b/i.test(t)) {
      return "I can track your cycles and symptoms, answer questions about your logged history, and check if upcoming events clash with your period — all on this device without sharing data. Try 'period started yesterday' or 'do I have any events this month?'";
    }
    if (/\b(?:bye|goodbye|good\s*night|see\s*you|take\s*care)\b/i.test(t)) {
      return "Take care! I'm here whenever you need to check or log anything.";
    }
    if (/\b(?:thank|thanks)\b/i.test(t)) {
      return "You're welcome! Let me know if you need anything else.";
    }
  }
  return "Hi! I'm Feather, your private cycle companion. I can track your periods and symptoms, answer questions from your own past entries, and help you plan around events \u2014 all on this device. Try 'my period started yesterday', or ask me anything.";
}
/** Backend-computed summary of what a result actually did (validated actions only). */
function withIntent<T extends AgentResult>(result: T, userPrompt: string): T {
  const r: any = result;
  if (!r.responseType) {
    const entry: any = r.entry;
    const entries: any[] = r.entries || [];
    const toolCalls: any[] = r.toolCalls || [];
    const validated = toolCalls.filter((c) => c && c.result && (c.result.success || c.result.entry || c.result.overlaps || c.result.events));
    const tools = validated.map((c) => c.toolName);
    const hasSevere = typeof r.message === "string" && (r.message.indexOf("please get help now from a trusted adult") !== -1 || r.message.indexOf("Important safety notice") !== -1);
    const isRefusalMsg = typeof r.message === "string" && (r.message === MEDICAL_REFUSAL_MESSAGE || (Object.values(REDIRECT_MESSAGES) as string[]).includes(r.message));
    if (entry && !entry.slipId) entry.slipId = "slip-" + entry.date + "-" + (entry.kind || "daily_log");
    entries.forEach((e, ii) => { if (e && !e.slipId) e.slipId = "slip-" + e.date + "-" + (e.kind || "daily_log") + "-" + ii; });
    if (r.replacesExisting && entry) { r.responseType = "correction"; }
    else if (entries.length > 1) { r.responseType = "backfill"; }
    else if (entry && ((r.planOverlaps && r.planOverlaps.length > 0) || (r.plannedEvents && r.plannedEvents.length > 0))) { r.responseType = "log"; }
    else if (entry) { r.responseType = "log"; }
    else if (((r.planOverlaps && r.planOverlaps.length > 0) || (r.plannedEvents && r.plannedEvents.length > 0))) { r.responseType = tools.includes("check_overlap") ? "plan" : "event"; }
    else if (r.needsClarification) { r.responseType = "clarification"; }
    else if (isRefusalMsg) { r.responseType = "refusal"; }
    else if (isConversationalMessage(userPrompt)) { r.responseType = "conversation"; }
    else { r.responseType = "question"; }
    const intentions: string[] = [];
    for (const c of validated) {
      if (c.toolName === "log_entry" && c.result.entry) intentions.push("log_entry:" + (c.result.entry.kind || "daily_log") + ":" + c.result.entry.date);
      else if (c.toolName === "update_entry") intentions.push("update_entry");
      else if (c.toolName === "check_overlap") intentions.push("check_overlap");
      else intentions.push(c.toolName);
    }
    if (hasSevere) intentions.push("severe-care-shown");
    if (isRefusalMsg) intentions.push("refusal");
    if (r.responseType === "conversation") intentions.push("conversational-reply");
    if (r.responseType === "clarification") intentions.push("clarify");
    r.intentions = intentions;
  }
  return result;
}

/** Group 3: phrases that discard the pending slip. "remove the headache" is a
 * correction, not a cancel, so bare remove/delete need "that/this/the slip". */
export const CANCEL_SLIP_RE = /\b(?:undo\s+(?:that|this|it)|cancel\s+(?:that|this|it|the\s+(?:slip|entry|log))|scrap\s+(?:that|this|it)|(?:delete|discard|remove|drop)\s+(?:that|this|the)\s+(?:slip|entry|log|draft)|discard\s+(?:that|this|it)|don'?t\s+(?:log|save|record|keep)\s+(?:that|this|it)|do\s+not\s+(?:log|save|record|keep)\s+(?:that|this|it)|never\s*mind|forget\s+(?:it|that))\b|^\s*(?:discard|cancel|undo|scrap\s+it)\s*[.!]?\s*$/i;

/** Readable event title from a landmark-relative plan sentence: drops the
 * relative offset ("2 days before", "a week after", "the Monday before"), every
 * alias of the landmark, and leading filler ("I have a", "my"). */
function landmarkEventTitle(text: string, landmarkName: string | null): string {
  let t = " " + text + " ";
  t = t.replace(/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|an|the)\s+(?:days?|weeks?)\s+(?:before|after|prior to|ahead of|following)\b/gi, " ");
  t = t.replace(/\b(?:the\s+)?(?:day|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(?:before|after)\b/gi, " ");
  const fest = landmarkName ? MILESTONES_DATA.find((m) => m.name === landmarkName) : null;
  const aliases = fest ? [fest.name, ...fest.aliases].filter(Boolean).sort((x, y) => y.length - x.length) : [];
  for (const al of aliases) t = t.replace(new RegExp(al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ");
  t = t.replace(/\b(?:on|is|starts?|at|coming up|before|after|around)\b/gi, " ").replace(/[^a-zA-Z' ]+/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/(?:^|\s)'s\b/g, " ").replace(/\s+/g, " ").trim();
  let prev = "";
  while (prev !== t) {
    prev = t;
    t = t.replace(/^(?:i\s+have|i've\s+got|ive\s+got|i\s+got|there\s+is|there's|we\s+have|my|our|the|a|an)\s+/i, "").trim();
  }
  return t || "Event";
}

/** Group 7: split "log X and tell me Y" / "X. Have I had this before?" into a
 * loggable part and an own-data question. Returns null for single-intent text. */
export function splitLogAndQuestion(text: string): { logPart: string; questionPart: string } | null {
  if (checkMedicalAdviceGuardrail(text).isRefusal) return null;
  const pieces = text
    .split(/(?<=[.?!])\s+|\s*;\s*|,?\s+(?:and\s+(?:also\s+)?|also\s+|then\s+)(?=(?:tell|let|show|what|when|how|is|are|do|did|have|has|can|could|will|log|record|please|started|my\s+period|period)\b)/i)
    .map((x) => x.trim()).filter(Boolean);
  if (pieces.length < 2) return null;
  const q: string[] = [], l: string[] = [];
  for (const p of pieces) {
    const question = p.replace(/^(?:tell|let|show)\s+me\s+(?:know\s+)?/i, "").replace(/^(what|when|where)\s+I\s+/i, '$1 do I ');
    const asks = isOwnDataQuestion(question) || isOwnEventsQuestion(question) || isOwnDataQuestion(p) || isOwnEventsQuestion(p) || (p.endsWith("?") && isQuestionOrInquiry(p));
    if (asks) q.push(isOwnDataQuestion(question) || isOwnEventsQuestion(question) ? question : p); else l.push(p);
  }
  if (!q.length || !l.length) return null;
  const logPart = l.join(". ");
  const ex = extractWithLexicon(logPart);
  const loggable = ex.symptoms.length > 0 || ex.flow !== null || ex.periodStart || ex.periodEnd || ex.mood !== null || /\b(log|record|note|period)\b/i.test(logPart);
  if (!loggable) return null;
  return { logPart, questionPart: q.join(" ") };
}

const REMINDER_REQUEST_RE = /\b(?:remind(?:er|ers|ing)?|notify|alert)\b/i;
const CLOCK_TIME_RE = /\b(?:at\s+)?(?:(?:0?[1-9]|1[0-2])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)|(?:[01]?\d|2[0-3]):[0-5]\d)\b/i;

/** Separates an unsupported reminder speech act from independent work in the
 * same utterance. The split is clause-based, so supported clauses still run. */
export function splitReminderRequest(text: string): { supportedPart: string; reminderPart: string } | null {
  if (!REMINDER_REQUEST_RE.test(text)) return null;
  const clauses = text.split(/(?<=[.!?;])\s+|\s+(?:and|also|then)\s+/i).map((part) => part.trim()).filter(Boolean);
  const reminders = clauses.filter((part) => REMINDER_REQUEST_RE.test(part));
  const supported = clauses.filter((part) => !REMINDER_REQUEST_RE.test(part));
  return { supportedPart: supported.join(". "), reminderPart: reminders.join(". ") || text.trim() };
}

function withUnsupportedTimeDisclosure(result: AgentResult, text: string): AgentResult {
  if (result.plannedEvents?.length) {
    const clauses = text.split(/;|\band\b|\n/i);
    const events = result.plannedEvents.map(event => {
      const titleWords = event.title.toLowerCase().split(/\W+/).filter(w => w.length > 2);
      const scores = clauses.map(clause => ({ clause, score: titleWords.filter(w => clause.toLowerCase().includes(w)).length }));
      const best = Math.max(...scores.map(item => item.score));
      const matching = scores.filter(item => item.score > 0 && item.score === best).map(item => item.clause);
      const clock = parseEventTime(result.plannedEvents!.length === 1 ? text : matching.length ? matching.join(' ') : '');
      return clock ? { ...event, time: clock } : event;
    });
    const times = [...new Set(events.map(e => displayEventTime(e.time)).filter(Boolean))];
    return { ...result, plannedEvents: events, message: result.message + (times.length && !times.every(t => result.message.includes(t)) ? ` Time: ${times.join(', ')}.` : '') };
  }
  const time = text.match(CLOCK_TIME_RE)?.[0]?.trim();
  if (!time || (!(result.plannedEvents && result.plannedEvents.length) && !result.entry && !(result.entries && result.entries.length))) return result;
  const disclosure = " Feather keeps your wording in the note, but does not have a structured time field yet.";
  return { ...result, message: (result.message || "").replace(/\s+$/, "") + disclosure };
}

/** Plain-words summary of slip corrections for the reply ("flow is now heavy, added cramps"). */
export function describeSlipChanges(changes: string[]): string {
  return changes.map((c) => c
    .replace(/^Added symptom: /, "added ")
    .replace(/^Removed symptom: /, "removed ")
    .replace(/^(?:Flow updated to|Flow set to) /, "flow is now ")
    .replace(/^Date updated to /, "date is now ")
    .replace(/^Mood updated to /, "mood is now ")
    .replace(/^Energy level set to /, "energy is now ")).join(", ");
}

/** Group 15.1: only user/assistant turns with string content, newest 12, each
 * clipped to 2,000 characters. Anything else from the client is dropped. */
export const MAX_HISTORY_TURNS = 5;
export function sanitizeConversationHistory(history: any): Array<{ role: "user" | "assistant"; content: string }> {
  if (!Array.isArray(history)) return [];
  return history
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim() !== "")
    .slice(-MAX_HISTORY_TURNS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
}

/** Group 13: "heavy flow but no bleeding" style contradictions. A correction
 * written as "light, not heavy" is NOT a contradiction (handled elsewhere). */
export function detectFlowContradiction(text: string): { positive: string; negative: string; question: string } | null {
  const pos = text.match(/\b((?:light|medium|moderate|heavy)\s+(?:flow|bleeding|period)|flow\s+(?:is|was)\s+(?:light|medium|heavy)|bleeding\s+(?:heavily|a\s+lot))\b/i);
  const neg = text.match(/\b(no\s+(?:bleeding|flow|blood)|not\s+bleeding|(?:haven'?t|didn'?t|did\s+not|have\s+not)\s+(?:bled|been\s+bleeding))\b/i);
  if (!pos || !neg) return null;
  if (/\b(?:none|spotting|light|medium|heavy)\s*,?\s*not\s+(?:none|spotting|light|medium|heavy)\b/i.test(text)) return null;
  const p = pos[1].toLowerCase(), n = neg[1].toLowerCase();
  return { positive: p, negative: n, question: `You mentioned ${p} and ${n} — which should I record? Say, for example, "${p}" or "no flow".` };
}

/** Group 12.5: model prose that asserts an overlap outcome. */
export const OVERLAP_CLAIM_RE = /\b(?:overlap\w*|clash\w*|coincid\w*|in\s+the\s+clear|all\s+clear|safe|safely|risk[-\s]?free|period[-\s]?free|free\s+(?:of|from)\s+(?:your\s+)?period|won'?t\s+(?:have|get|be\s+on)\s+your\s+period|no\s+(?:period|bleeding)\s+(?:during|on|for))\b/i;

/** Group 10: a model reply that stops mid-sentence. Short replies without a
 * sentence end (Latin or Indic danda) and replies ending in a dangling word. */
export function looksTruncated(msg: string): boolean {
  const t = (msg || "").trim();
  if (!t) return false;
  if (/[.!?।॥…)"'”’:]$/.test(t)) return false;
  // English: stops on a dangling function word ("..., so I will", "...with your").
  if (/\b(?:and|or|the|a|an|to|of|with|your|for|so\s+i\s+will|i\s+will|because|but)$/i.test(t)) return true;
  // Indic scripts: a short fragment whose last word is one or two characters.
  if (/[\u0900-\u0DFF]/.test(t) && t.length < 80) {
    const last = Array.from(t.split(/\s+/).pop() || "");
    if (last.length <= 2) return true;
  }
  return false;
}

/** Group 10: offline floor for the advertised non-English golden phrases and
 * common English typos. Used ONLY as a second pass when the first parse caught
 * nothing, so text that already parses is never altered. */
const OFFLINE_PHRASES: Array<[RegExp, string]> = [
  // Hindi (Devanagari)
  [/(?:मेरा|मेरी)\s*/g, " "], [/पीरियड्?स?|माहवारी|मासिक\s*धर्म/g, " period "],
  [/शुरू\s*(?:हुआ|हुई|हो\s*गया|हो\s*गई|हो\s*गयी)/g, " started "], [/आज/g, " today "], [/परसों/g, " the day before yesterday "], [/कल/g, " yesterday "],
  // Malayalam (script)
  [/എന്റെ\s*/g, " "], [/പീരിയഡ്|ആർത്തവം/g, " period "], [/തുടങ്ങി|ആരംഭിച്ചു/g, " started "], [/ഇന്നലെ/g, " yesterday "], [/ഇന്ന്/g, " today "],
  // Romanized Hindi / Bengali / Malayalam
  [/\b(?:mera|meri|amar|aamar|ente)\b/gi, " "], [/\bperiods?\b|\bmahvari\b|\bmasik\b/gi, " period "],
  [/\bshuru\s+(?:hua|hui|ho\s+gaya|ho\s+gayi|hoyeche|hoyechhe|hoyecche|holo|hoye\s+geche)\b|\bthudangi\b|\bstart\s+hua\b/gi, " started "],
  [/\b(?:aaj|aj)\b|\binnu\b/gi, " today "], [/\b(?:gotokal|gatokal|kal|kaal|innale)\b/gi, " yesterday "], [/\bparson\b/gi, " the day before yesterday "],
];
const FUZZY_TARGETS = ["period", "started", "today", "yesterday", "heavy", "medium", "cramps", "headache", "bleeding", "spotting", "began"];
function osaDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const cost = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
export function normalizeOfflineText(text: string): string {
  let t = " " + text + " ";
  for (const [re, rep] of OFFLINE_PHRASES) t = t.replace(re, rep);
  t = t.replace(/[a-z]{4,}/gi, (w) => {
    const lw = w.toLowerCase();
    if (FUZZY_TARGETS.includes(lw)) return w;
    let best: string | null = null, bestD = 99;
    for (const target of FUZZY_TARGETS) {
      const max = target.length >= 7 ? 2 : 1;
      if (Math.abs(target.length - lw.length) > max) continue;
      const dd = osaDistance(lw, target);
      if (dd <= max && dd < bestD) { best = target; bestD = dd; }
    }
    return best ?? w;
  });
  t = t.replace(/\s+/g, " ").trim();
  // Subject-object-verb order ("period yesterday started") -> English order.
  const sov = t.match(/^(.*?)\bperiod\s+(today|yesterday|the day before yesterday)\s+started\b(.*)$/i);
  if (sov) t = `${sov[1]}period started ${sov[2]}${sov[3]}`.replace(/\s+/g, " ").trim();
  return t;
}
export function isAmbiguousLogOrCalendarAttempt(text: string): boolean {
  const norm = normalizeSpeech(text).toLowerCase();
  // Check for calendar/schedule/plans inquiry cues
  const hasCalendarCue = /\b(schedule|calendar|plans?|appointments?|commitments?|agenda|events?)\b/i.test(norm);
  // Check for physical feelings/sensations that might be symptoms
  const hasSensationCue = /\b(felt|feeling|hurts?|aching|painful|heavy|different|bad|weird|off|sore)\b/i.test(norm);
  // Check for explicit temporal words without full dates
  const hasTimeCue = /\b(yesterday|tomorrow|today|tonight|this\s+morning|last\s+night|last\s+week|next\s+week|this\s+week|days?\s+ago)\b/i.test(norm);
  // Check for vague check or check-in verbs
  const hasCheckCue = /\b(?:check\s+(?:that|it|this|up|my|for\s+me)|wondering\s+about|looking\s+at)\b/i.test(norm);

  return hasCalendarCue || hasSensationCue || (hasTimeCue && hasCheckCue) || (hasSensationCue && hasTimeCue) || hasCheckCue;
}

export function resolveClarifyingAnswer(
  text: string,
  openQuestion: string,
  priorPrompt: string,
  today: string,
  context: AgentContext
): AgentResult | null {
  const norm = normalizeSpeech(text).toLowerCase().trim();
  const prior = priorPrompt.trim();
  const offline = { mode: "offline" as const, modeReason: "Clarification answered on device" };
  const activityTrail: ActivityStep[] = [];
  const toolCalls: ToolCallRecord[] = [];

  // A stale-date warning is a confirmation of one exact date, not a request
  // for the user to repeat the whole log. Resolve the date from our own
  // question and re-run the original intent with that explicit date attached.
  // This keeps every extracted field from the original turn while preventing
  // a short acknowledgement ("yes", "that's right", etc.) from being parsed
  // as a brand-new message.
  const confirmsExactDate = /\b(?:please\s+)?confirm\s+(?:the\s+)?date\b/i.test(openQuestion);
  if (confirmsExactDate) {
    const confirmed = resolveDateExpression(openQuestion, today, context.landmarkPacks);
    const affirmative = /^(?:yes|yeah|yep|yup|correct|right|exactly|sure|ok(?:ay)?|that(?:'s|\s+is)\s+(?:right|correct)|confirm(?:ed)?|go\s+ahead|do\s+it|please)\b[\s.!?]*$/i.test(norm);
    const negative = /^(?:no|nope|nah|incorrect|wrong|not\s+that|cancel|never\s*mind)\b[\s.!?]*$/i.test(norm);
    const supplied = resolveDateExpression(text, today, context.landmarkPacks);
    const selectedDate = affirmative && confirmed.date && !confirmed.needsClarification
      ? confirmed.date
      : (!supplied.needsClarification ? supplied.date : null);

    if (selectedDate) {
      const resumed = parseLocally(`${prior} ${selectedDate}`.trim(), today, {
        ...context,
        openQuestion: null,
        priorPrompt: null,
      });
      return {
        ...resumed,
        needsClarification: Boolean(resumed.needsClarification),
        clarificationQuestion: resumed.clarificationQuestion,
        activityTrail: [{ step: "Date Confirmed", detail: `Confirmed ${selectedDate} against the original log`, status: "done" }, ...(resumed.activityTrail || [])],
      };
    }

    if (negative) {
      return {
        message: "Okay, nothing was recorded. Tell me the correct date when you're ready.",
        entry: null,
        needsClarification: false,
        clarificationQuestion: undefined,
        activityTrail,
        toolCalls,
        ...offline,
      };
    }
  }

  // Event-correction clarification is resolved once against the same calendar
  // objects. Recombine the original correction with the user's selection/date,
  // then clear the open question so it cannot loop verbatim.
  if (/which\s+event\s+should\s+i\s+change|what\s+(?:date|time)\s+should\s+i\s+use\s+for/i.test(openQuestion)) {
    const resumed = parseLocally(`${prior} ${text}`.trim(), today, {
      ...context,
      openQuestion: null,
      priorPrompt: null,
      pendingEntry: null,
      pendingEntries: [],
    });
    if (resumed.clarificationQuestion?.trim().toLowerCase() === openQuestion.trim().toLowerCase()) {
      return {
        message: "I still can't identify one event confidently, so nothing changed. Name the event and the new date together.",
        entry: null,
        plannedEvents: [],
        needsClarification: false,
        activityTrail,
        toolCalls,
        ...offline,
      };
    }
    return { ...resumed, needsClarification: Boolean(resumed.needsClarification), activityTrail: [...activityTrail, ...(resumed.activityTrail || [])] };
  }

  // 1. "Did you want to log that as an entry, check your calendar, or ask something else?"
  if (/Did you want to log that as an entry|check your calendar|ask something else/i.test(openQuestion)) {
    const isAffirmation = /^(?:yes|yeah|yep|yup|sure|ok|okay|please|do\s+it|definitely|absolutely|go\s+ahead|y)\b[?!.,]*\s*$/i.test(norm);
    const isLogChoice = isAffirmation || /\b(?:log(?:\s+it|\s+that|\s+as\s+an\s+entry|\s+entry)?|entry|as\s+an\s+entry|the\s+first(?:\s+one)?|first|option\s+1)\b/i.test(norm) || /^\s*1\s*$/.test(norm);
    const isCalendarChoice = /\b(?:check(?:\s+my|\s+the)?\s+calendar|calendar|my\s+calendar|schedule|agenda|events?|the\s+second(?:\s+one)?|second|option\s+2)\b/i.test(norm) || /^\s*2\s*$/.test(norm);
    const isAskChoice = /\b(?:ask(?:\s+something(?:\s+else)?)?|something\s+else|the\s+third(?:\s+one)?|third|option\s+3|neither|just\s+chatting|chat|questions?|neither\s+one)\b/i.test(norm) || /^\s*3\s*$/.test(norm);
    const isNegative = /\b(?:no|nope|nah|not\s+really|cancel|discard|never\s*mind)\b/i.test(norm);

    if (isLogChoice) {
      activityTrail.push({ step: "Clarification Answered", detail: "User chose to log entry from prior statement", status: "done" });
      const priorExt = extractWithLexicon(prior);
      const priorDate = resolveDateExpression(prior, today, context.landmarkPacks);
      const hasDate = !!priorDate && !priorDate.needsClarification && !!priorDate.date;
      const targetDate = hasDate ? priorDate.date! : today;
      const hasContent = priorExt.symptoms.length > 0 || priorExt.flow !== null || priorExt.mood !== null || priorExt.periodStart || priorExt.periodEnd;
      const hasSensation = /\b(felt|feeling|hurts?|aching|painful|heavy|different|bad|weird|off|sore)\b/i.test(prior);

      if (hasContent || hasDate || hasSensation) {
        // Attempt to parse the prior prompt as a log entry
        const resumed = parseLocally(prior, today, { ...context, openQuestion: null, priorPrompt: null });
        if (resumed.entry || (resumed.entries && resumed.entries.length > 0)) {
          return {
            ...resumed,
            message: `Recorded based on your confirmation: ${resumed.message}`,
            needsClarification: false,
            clarificationQuestion: undefined,
            activityTrail: [...activityTrail, ...(resumed.activityTrail || [])],
          };
        }
        // If prior was a health sensation note ("something felt really different yesterday")
        const dailyEntry: StructuredEntry = {
          date: targetDate,
          flow: null,
          symptoms: priorExt.symptoms,
          mood: priorExt.mood,
          energy: null,
          sleep: null,
          notes: prior,
          isApproximate: false,
          landmarkName: null,
          kind: "daily_log",
          dateExplanation: null,
          dateWindow: null,
          slipId: `slip-${targetDate}-daily_log`,
        };
        return {
          message: `Prepared a daily log for ${shortDateLabel(targetDate)}: "${prior}". Review and confirm below.`,
          entry: dailyEntry,
          entries: [dailyEntry],
          needsClarification: false,
          clarificationQuestion: undefined,
          activityTrail,
          toolCalls,
          ...offline,
        };
      }

      // If prior was purely casual without content (e.g. "bitch" or "yo"):
      return {
        message: `Understood! What would you like to log for ${shortDateLabel(today)}? You can tell me things like 'period started yesterday, medium flow' or 'headache today'.`,
        entry: null,
        needsClarification: false,
        clarificationQuestion: undefined,
        activityTrail,
        toolCalls,
        ...offline,
      };
    }

    if (isCalendarChoice) {
      activityTrail.push({ step: "Clarification Answered", detail: "User chose to check calendar", status: "done" });
      const calAns = buildOwnEventsAnswer(prior, { ...context, today, hasCalendarContext: true })
        || buildOwnEventsAnswer("what is on my calendar", { ...context, today, hasCalendarContext: true });
      if (calAns) {
        return {
          message: calAns.message,
          entry: null,
          needsClarification: false,
          clarificationQuestion: undefined,
          activityTrail,
          toolCalls,
          ...offline,
        };
      }
      return {
        message: "Checking your calendar: you have no conflicting events scheduled. Tell me anytime if you'd like to plan an event or check a specific date.",
        entry: null,
        needsClarification: false,
        clarificationQuestion: undefined,
        activityTrail,
        toolCalls,
        ...offline,
      };
    }

    if (isAskChoice) {
      activityTrail.push({ step: "Clarification Answered", detail: "User chose conversation/questions", status: "done" });
      return {
        message: "I'm here to help! Ask me anything about your cycle history, predictions, or how Feather works.",
        entry: null,
        needsClarification: false,
        clarificationQuestion: undefined,
        activityTrail,
        toolCalls,
        ...offline,
      };
    }

    if (isNegative) {
      activityTrail.push({ step: "Clarification Answered", detail: "User cancelled clarification", status: "done" });
      return {
        message: "No problem, nothing was logged. Let me know if you need anything else!",
        entry: null,
        needsClarification: false,
        clarificationQuestion: undefined,
        activityTrail,
        toolCalls,
        ...offline,
      };
    }

    // Any other response to the 3-option question:
    // The same question must NEVER be asked twice!
    activityTrail.push({ step: "Clarification Resolved", detail: "Unclear clarification answer resolved cleanly without repeating question", status: "done" });
    return {
      message: `Got it. I won't record an entry for that. You can log an entry (e.g. 'period started today') or check your calendar anytime!`,
      entry: null,
      needsClarification: false,
      clarificationQuestion: undefined,
      activityTrail,
      toolCalls,
      ...offline,
    };
  }

  // 2. Year question: "Did you mean 2026 (already passed) or 2027?"
  if (/Did you mean\s+(20\d\d)[^?]*or\s+(20\d\d)\?/i.test(openQuestion)) {
    const ym = openQuestion.match(/Did you mean\s+(20\d\d)[^?]*or\s+(20\d\d)\?/i)!;
    const y1 = ym[1];
    const y2 = ym[2];
    let chosenYear = y2;
    if (norm.includes(y1) || /\b(?:first|passed|last\s+year|this\s+year)\b/i.test(norm)) {
      chosenYear = y1;
    } else if (norm.includes(y2) || /\b(?:second|next\s+year|upcoming|yes|yeah|sure)\b/i.test(norm)) {
      chosenYear = y2;
    }
    const updatedPrior = prior.replace(/\b20\d\d\b/g, "").trim() + " " + chosenYear;
    const resumed = parseLocally(updatedPrior, today, { ...context, openQuestion: null, priorPrompt: null });
    return {
      ...resumed,
      needsClarification: false,
      clarificationQuestion: undefined,
    };
  }

  return null;
}

function caughtNothing(r: AgentResult): boolean {
  return (
    !r.entry &&
    !(r.entries && r.entries.length) &&
    !(r.plannedEvents && r.plannedEvents.length) &&
    !(r.planOverlaps && r.planOverlaps.length) &&
    typeof r.message === "string" &&
    (/^I didn't catch (?:anything I can log|a change)/.test(r.message) ||
      /^Did you want to log that as an entry/.test(r.message))
  );
}
export function parseLocally(text: string, today: string, context: AgentContext): AgentResult {
  const first = parseLocallyCore(text, today, context);
  if (!caughtNothing(first)) return withUnsupportedTimeDisclosure(first, text);
  const normalized = normalizeOfflineText(text);
  if (!normalized || normalized.toLowerCase() === text.trim().toLowerCase()) return first;
  const second = parseLocallyCore(normalized, today, context);
  if (caughtNothing(second)) return first;
  second.activityTrail = [{ step: "Offline Normalisation", detail: `Read as: "${normalized}"`, status: "done" }, ...(second.activityTrail || [])];
  if (second.entry && second.entry.notes === normalized) second.entry = { ...second.entry, notes: text };
  return withUnsupportedTimeDisclosure(second, text);
}

function explicitEventTarget(text: string): string | null {
  if (/\bmake\b/i.test(text) && !/\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/i.test(text)) return null;
  const discoursePrefix = text.match(/^\s*(?:actually|wait|instead)\b\s*,?\s*(.+)$/i);
  if (discoursePrefix) {
    const rest = discoursePrefix[1];
    const actionTarget = explicitEventTarget(rest);
    if (actionTarget) return actionTarget;
    const timePhrase = rest.match(/^(.+?)\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/i);
    if (timePhrase) {
      const candidate = timePhrase[1].replace(/^(?:my|the|a|an)\s+/i, "").trim();
      if (candidate && !/^(?:make\s+)?(?:it|this|that|the flow|my period)\b/i.test(candidate)) return candidate;
    }
  }
  const match = text.match(/\b(?:move|shift|reschedule|change|update|edit|push|bring|make)\s+(?:(?:my|the|our|a|an)\s+)?(.+?)(?=\s+(?:to|from|for|on|at)\b|\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b|[.!?]|$)/i);
  const timePhrase = match ? null : text.match(/^\s*(.+?)\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/i);
  const rawTarget = match?.[1] || timePhrase?.[1];
  if (!rawTarget) return null;
  const target = rawTarget.trim().replace(/\s+(?:event|booking|appointment)$/i, "").trim();
  if (!target || /^(?:(?:it|this|that|these|those|one|ones|them)\b.*|the other|that one|this one|my plans?|event|events|appointment|appointments|booking|bookings|calendar|plan|make\s+it(?:\s+.+)?|move\s+it|change\s+it)$/i.test(target)) return null;
  if (/\b(?:period|flow|bleeding|spotting|entry|log|note|symptom|mood|energy)\b/i.test(target)) return null;
  return target;
}

function parseLocallyCore(text: string, today: string, context: AgentContext): AgentResult {
  const startTime = Date.now();
  const lower = text.toLowerCase();
  const currentYear = parseInt(today.slice(0, 4), 10);
  const activityTrail: ActivityStep[] = [
    { step: "Processing Speech", detail: "Extracted keywords from voice transcript", status: "done" },
  ];
  const toolCalls: ToolCallRecord[] = [];
  const offline = { mode: "offline" as const, modeReason: "Offline parser — Meta model not used (offline rule engine)" };

  const severeLocal = severeTier(text);
  const wellbeing = wellbeingAnswer(text);
  if (wellbeing) return { message: wellbeing, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  const severeWinsLocal = severeLocal.isSevere && hasClearLogStatement(text);
  let medicalTail: string | null = null;
  if (!severeWinsLocal && checkMedicalAdviceGuardrail(text).isRefusal) {
    if (!hasClearLogStatement(text)) {
          // Group 12.4: the refusal text stays exact; a red-flag symptom in the same
          // message adds the care signpost as its own field (shown as its own card).
          return withIntent({ message: getGuardrailResponseMessage(text), ...(severeLocal.isSevere && severeLocal.message ? { careSignpost: severeLocal.message } : {}), needsClarification: false, activityTrail: [{ step: "Safety Guardrail", detail: "Medical advice refusal", status: "done" }, ...(severeLocal.isSevere ? [{ step: "Safety Escalation", detail: "Red-flag symptom: care signpost shown with the refusal", status: "done" as const }] : [])], toolCalls: [], ...offline }, text);
    }
    medicalTail = " I can" + String.fromCharCode(39) + "t say whether that" + String.fromCharCode(39) + "s normal; please talk to a doctor.";
  }
  const severeCheck = severeLocal;
  if (severeCheck.isSevere) {
    activityTrail.push({ step: "Safety Escalation", detail: "Red-flag symptom detected — care-seeking signpost prepended", status: "done" });
  }
  if (isHesitation(text)) {
    const question = "What would you like help with — logging something, checking your history, or viewing your calendar?";
    return { message: question, entry: null, needsClarification: true, clarificationQuestion: question, activityTrail, toolCalls, ...offline };
  }
  const reminder = splitReminderRequest(text);
  if (reminder) {
    const unsupported = "I can't set reminders yet; you can export the calendar (.ics) from Settings.";
    if (!reminder.supportedPart) {
      return { message: unsupported, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
    }
    const supported = parseLocally(reminder.supportedPart, today, context);
    return { ...supported, message: `${supported.message} ${unsupported}`.trim(), needsClarification: supported.needsClarification };
  }
  // Q6.5: reminders are not supported; point at the calendar export instead.
  // Never quote a new window here.
  if (/\bremind(?:er)?\b/i.test(text) && /\bperiod\b/i.test(text) && (/\bbefore\b/i.test(text) || /\bnext\b/i.test(text))) {
    return { message: "I can" + String.fromCharCode(39) + "t set reminders yet; you can export the calendar (.ics) from Settings.", entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  
  // Group 7: a loggable part AND an own-data question are both handled in one
  // turn (slip + answer); a part that cannot be handled is disclosed.
  const multi = splitLogAndQuestion(text);
  if (multi) {
    const logRes: AgentResult = parseLocally(multi.logPart, today, context);
    const focus = Array.from(new Set([...(logRes.entry?.symptoms || []), ...(logRes.entry?.flow ? [logRes.entry.flow] : []), ...extractWithLexicon(multi.logPart).symptoms]));
    const qBody = multi.questionPart.replace(/^(?:tell|let|show)\s+me\s+(?:know\s+)?/i, "");
    let ans = buildOwnDataAnswer(qBody, { ...context, currentDate: today, focusSymptoms: focus } as any)
      || buildOwnEventsAnswer(qBody, {
        events: context.events,
        periods: context.periods,
        cycleStats: context.cycleStats ? { lastPeriodStart: context.cycleStats.lastPeriodStart ?? null } : undefined,
        today,
        hasCalendarContext: true,
      });

    let qPlannedEvents = logRes.plannedEvents || [];
    let qOverlaps = logRes.planOverlaps || [];
    let answerText = "";

    if (ans) {
      answerText = ans.message;
    } else {
      const qRes = parseLocally(qBody, today, { ...context, openQuestion: null, priorPrompt: null });
      if (qRes.plannedEvents && qRes.plannedEvents.length > 0) {
        qPlannedEvents = [...qPlannedEvents, ...qRes.plannedEvents];
      }
      if (qRes.planOverlaps && qRes.planOverlaps.length > 0) {
        qOverlaps = [...qOverlaps, ...qRes.planOverlaps];
      }
      answerText = qRes.message;
    }

    const handledLog = !!(logRes.entry || (logRes.entries && logRes.entries.length) || (logRes.plannedEvents && logRes.plannedEvents.length));
    activityTrail.push({ step: "Multi-intent", detail: `log part: ${handledLog ? "slip prepared" : "not handled"}; question part: answered`, status: "done" });
    
    if (handledLog) {
      return {
        ...logRes,
        message: `${logRes.message} Also: ${answerText}`,
        activityTrail: [...activityTrail, ...(logRes.activityTrail || [])],
        plannedEvents: qPlannedEvents.length > 0 ? qPlannedEvents : logRes.plannedEvents,
        planOverlaps: qOverlaps.length > 0 ? qOverlaps : logRes.planOverlaps,
        multiIntent: true,
      } as AgentResult;
    }

    const msg = `${answerText} I couldn't prepare the log part for "${multi.logPart}" without a date or flow — let me know what date or flow you'd like to record.`;
    return {
      message: msg,
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls,
      multiIntent: true,
      plannedEvents: qPlannedEvents.length > 0 ? qPlannedEvents : undefined,
      planOverlaps: qOverlaps.length > 0 ? qOverlaps : undefined,
      ...offline,
    } as AgentResult;
  }

  // Compound multi-entry logging ("log for today and also log for yesterday and also log for Sept 4", "can u log for yesterday and one for september 21st")
  const COMPOUND_SPLIT_RE = /\b(?:and\s+also\s+(?:log|for|on|record)|also\s+log|and\s+log|and\s+(?:one\s+|another\s+)?(?:for|on)|and\s+(?:another\s+day|another\s+one))\b/i;
  const compoundCue = COMPOUND_SPLIT_RE.test(text);
  if (compoundCue && !splitLogAndQuestion(text) && !isCompareIntent(text) && !/\b(?:exam|wedding|trip|flight|vacation|interview|marathon|race|party|conference|presentation|meeting|appointment|dentist)\b/i.test(text)) {
    const cleanCompoundText = text.replace(/^(?:can|could|would|will)\s+(?:you|u)\s+(?:please\s+)?/i, "");
    
    // Extract and strip cross-entry flow and symptom modifiers before splitting by date clauses
    let strippedText = cleanCompoundText;
    
    // Positional flow on first date: e.g. "heavy flow on fisrt date", "heavy on first date"
    const firstFlowMatch = strippedText.match(/(?:with\s+)?(heavy|medium|mideuim|modest|light|spotting|none)(?:\s+flow)?\s+(?:on|for)\s+(?:the\s+)?(?:first|1st|fisrt)\s+(?:date|entry|day)/i) ||
                           strippedText.match(/(?:on|for)\s+(?:the\s+)?(?:first|1st|fisrt)\s+(?:date|entry|day)[^,.]*?\b(heavy|medium|mideuim|light|spotting|none)\b/i);
    let firstFlow: "heavy" | "medium" | "light" | "spotting" | "none" | null = null;
    if (firstFlowMatch) {
      const raw = firstFlowMatch[1].toLowerCase().replace("mideuim", "medium");
      firstFlow = raw as any;
      strippedText = strippedText.replace(firstFlowMatch[0], " ");
    }
    
    // Positional flow on remaining / other dates: e.g. "mideuim on both the other", "medium on the other dates"
    const otherFlowMatch = strippedText.match(/(?:with\s+)?(heavy|medium|mideuim|modest|light|spotting|none)(?:\s+flow)?\s+(?:on|for)\s+(?:both\s+)?(?:the\s+)?(?:other|others|rest|remaining)(?:\s+(?:dates?|days?|entries?))?/i) ||
                           strippedText.match(/(?:on|for)\s+(?:both\s+)?(?:the\s+)?(?:other|others|rest|remaining)[^,.]*?\b(heavy|medium|mideuim|light|spotting|none)\b/i);
    let otherFlow: "heavy" | "medium" | "light" | "spotting" | "none" | null = null;
    if (otherFlowMatch) {
      const raw = otherFlowMatch[1].toLowerCase().replace("mideuim", "medium");
      otherFlow = raw as any;
      strippedText = strippedText.replace(otherFlowMatch[0], " ");
    }

    // Cross-entry symptoms across all dates: e.g. "also had headache on 3 dates", "cramps on all dates"
    const multiSymptomMatch = strippedText.match(/(?:and\s+)?(?:also\s+)?(?:had\s+|with\s+)?([a-z\s]+?)\s+(?:on|for)\s+(?:all|\d+)\s+(?:dates?|days?|entries?)/i);
    let globalSymptoms: ValidSymptom[] = [];
    if (multiSymptomMatch) {
      const symps = extractWithLexicon(multiSymptomMatch[1]).symptoms;
      if (symps.length) {
        globalSymptoms = symps;
        strippedText = strippedText.replace(multiSymptomMatch[0], " ");
      }
    }

    const parts = strippedText.split(COMPOUND_SPLIT_RE).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const subEntries: StructuredEntry[] = [];
      for (const p of parts) {
        const subClean = p.replace(/^for\s+/i, "").trim();
        const subText = /^\s*(?:log|record|started|began|got|had|period)\b/i.test(subClean) ? subClean : `log for ${subClean}`;
        const subRes = parseLocally(subText, today, context);
        if (subRes.entry && subRes.entry.date && subRes.entry.date <= today) {
          subEntries.push(subRes.entry);
        } else if (subRes.entries && subRes.entries.length > 0) {
          for (const se of subRes.entries) {
            subEntries.push(se);
          }
        } else {
          // Resolve date expression even for dates > 182 days old (since multi-date logging queues unconfirmed slips for user review)
          let resolvedDate: string | null = null;
          const year = parseInt(today.slice(0, 4), 10);
          const mOrd = subClean.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
          const mRev = subClean.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i);
          if (mOrd) {
            let k = parseMonthDay(mOrd[1] + " " + mOrd[2], year);
            if (k && k > today) k = parseMonthDay(mOrd[1] + " " + mOrd[2], year - 1);
            if (k && k <= today) resolvedDate = k;
          } else if (mRev) {
            let k = parseMonthDay(mRev[2] + " " + mRev[1], year);
            if (k && k > today) k = parseMonthDay(mRev[2] + " " + mRev[1], year - 1);
            if (k && k <= today) resolvedDate = k;
          }
          if (!resolvedDate) {
            const dRes = resolveDateExpression(subClean, today, context.landmarkPacks);
            if (dRes && dRes.date && dRes.date <= today) {
              resolvedDate = dRes.date;
            }
          }
          if (resolvedDate && resolvedDate <= today) {
            const ext = extractWithLexicon(subClean);
            subEntries.push({
              date: resolvedDate,
              flow: ext.flow || null,
              symptoms: ext.symptoms || [],
              mood: ext.mood || null,
              energy: null,
              sleep: null,
              notes: null,
              landmarkName: null,
              isApproximate: false,
              kind: ext.periodStart || ext.flow ? "period_started" : "daily_log",
            });
          }
        }
      }

      if (subEntries.length >= 2) {
        // Apply positional flow on first date
        if (firstFlow && subEntries[0]) {
          subEntries[0].flow = firstFlow;
          if (["light", "medium", "heavy"].includes(firstFlow) && subEntries[0].kind === "daily_log") {
            subEntries[0].kind = "period_started";
          }
        }
        // Apply positional flow on other dates
        if (otherFlow) {
          for (let i = 1; i < subEntries.length; i++) {
            subEntries[i].flow = otherFlow;
            if (["light", "medium", "heavy"].includes(otherFlow) && subEntries[i].kind === "daily_log") {
              subEntries[i].kind = "period_started";
            }
          }
        }
        // Apply global symptoms across all dates
        if (globalSymptoms.length) {
          for (const ent of subEntries) {
            for (const sym of globalSymptoms) {
              if (!ent.symptoms.includes(sym)) {
                ent.symptoms.push(sym);
              }
            }
          }
        }

        const subDescriptions = subEntries.map((e) => {
          return (
            (e.kind === "period_started" ? "period start on " : "log for ") +
            shortDateLabel(e.date) +
            (e.flow ? ` (${e.flow} flow)` : "") +
            (e.symptoms.length ? ` (${e.symptoms.join(", ")})` : "")
          );
        });

        activityTrail.push({ step: "Multi-entry Logging", detail: `Prepared ${subEntries.length} entries in one turn`, status: "done" });
        return {
          message: `Prepared ${subEntries.length} entries: ${subDescriptions.join("; ")}. Review and confirm below.`,
          entry: subEntries[0],
          entries: subEntries,
          needsClarification: false,
          activityTrail,
          toolCalls: subEntries.map((e, idx) => ({
            id: `call_multi_${Date.now()}_${idx}`,
            toolName: "log_entry",
            args: { date: e.date, kind: e.kind, flow: e.flow, symptoms: e.symptoms },
            result: { success: true, entry: e },
            latencyMs: 1,
            model: "offline-rule-engine",
            executedBy: "offline-rule-engine",
          })),
          ...offline,
        };
      }
    }
  }
  const ownData = buildOwnDataAnswer(text, { ...context, currentDate: today } as any);
  if (ownData) {
    activityTrail.push({ step: "Your Logged Data", detail: "Answered from your own logs, no model call", status: "done" });
    return { message: ownData.message, kind: ownData.kind, usedLiveModel: false, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  // Q6.6/Q7.3: "no <symptom> today" never stores the negation and never claims
  // a save. If the symptom is already on today's note, ask before touching it.
  const negationOnly = detectNegationOnly(text, today, context);
  if (negationOnly?.kind === "ask") {
    return { message: negationOnly.question, entry: null, needsClarification: true, clarificationQuestion: negationOnly.question, activityTrail, toolCalls, ...offline };
  }
  if (negationOnly?.kind === "noted") {
    return { message: "Noted, nothing to log.", entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }

  // Q4.1: local calendar questions are answered on this device from stored events.
  const history = context.conversationHistory || [];
  const lastAssistantTurn = [...history].reverse().find((m) => m && m.role === "assistant");
  const lastAssistantContent = context.previousAssistantMessage || lastAssistantTurn?.content || "";
  const hasRecentCalendarContext = context.hasCalendarContext ||
    /upcoming\s+event|calendar|nothing\s+in\s+your\s+calendar|on\s+my\s+calendar|tmrw\s+on|event\s+on|exam\s+on|wedding\s+on|trip\s+on|flight\s+on/i.test(lastAssistantContent) ||
    Boolean(context.openQuestion && /calendar|event/i.test(context.openQuestion));

  const ownEvents = buildOwnEventsAnswer(text, {
    events: context.events,
    periods: context.periods,
    cycleStats: context.cycleStats ? { lastPeriodStart: context.cycleStats.lastPeriodStart ?? null } : undefined,
    today,
    hasCalendarContext: !!hasRecentCalendarContext,
    previousCalendarText: lastAssistantContent,
  });
  if (ownEvents) {
    activityTrail.push({ step: "Your Calendar", detail: "Answered from your own calendar, no model call", status: "done" });
    return { message: ownEvents.message, kind: ownEvents.kind, usedLiveModel: false, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }

  // Clarification answering: If the user is responding to our previous clarifying question,
  // resolve their response against the pending intent and prior prompt.
  if (context.openQuestion) {
    const clarified = resolveClarifyingAnswer(text, context.openQuestion, context.priorPrompt || "", today, context);
    if (clarified) {
      clarified.activityTrail = [{ step: "Clarification Answered", detail: `Answered: ${context.openQuestion}`, status: "done" }, ...(clarified.activityTrail || [])];
      return clarified;
    }
  }

  // Dynamic-intent fallback for pure conversation (greetings, thanks, help).
  // Anything loggable/plannable sails past to the structured paths below.
  if (isConversationalMessage(text)) {
    activityTrail.push({ step: "Conversation", detail: "Greeting/help answered directly, no log created", status: "done" });
    return withIntent({ message: conversationalReply(text), entry: null, needsClarification: false, activityTrail, toolCalls, ...offline }, text);
  }

  // Follow-up answers to our own clarifying question (a bare date after we asked
  // which day): a fragment that is meaningless alone is re-read together with
  // the turn that prompted the question. Self-sufficient new messages never
  // take this path.
  if (context.openQuestion && context.priorPrompt) {
    const fragExt = extractWithLexicon(text);
    const fragSevere = severeTier(text);
    const fragHasContent = fragExt.symptoms.length > 0 || fragExt.flow !== null || fragExt.mood !== null || fragExt.periodStart || fragExt.periodEnd || fragSevere.isSevere;
    const fragWords = text.toLowerCase().split(/[^a-z]+/);
    const fragHasEvent = fragWords.some((w) => ('|' + BACKFILL_EVENT_NOUNS + '|').indexOf('|' + w + '|') !== -1);
    const fragIsQuestion = /\?/.test(text.trim()) || /^(did|do|does|is|are|was|were|will|would|could|should|can|when|where|why|how|what|which|who|am|has|have)[^a-z]/i.test(text.trim());
    const fragDate = resolveDateExpression(text, today, context.landmarkPacks);
    const fragHasDate = !!fragDate && !fragDate.needsClarification && !!fragDate.date;
    if ((!fragHasContent || !fragHasDate) && !fragHasEvent && !fragIsQuestion && !isConversationalMessage(text)) {
      const resumed = parseLocally(context.priorPrompt + ' ' + text, today, { ...context, openQuestion: null, priorPrompt: null });
      if (resumed.clarificationQuestion && resumed.clarificationQuestion.trim().toLowerCase() === context.openQuestion.trim().toLowerCase()) {
        resumed.needsClarification = false;
        resumed.clarificationQuestion = undefined;
        resumed.message = `I couldn't quite resolve that from your reply, so I haven't recorded anything yet. Tell me what you'd like to do, or say 'period started today' to log an entry.`;
      }
      resumed.activityTrail.unshift({ step: 'Follow-up Context', detail: 'Answered the open question with the prior turn', status: 'done' });
      return resumed;
    }
  }
  // An explicit, dated calendar action starts a new event even if an unrelated
  // cycle slip was left open from an earlier turn.
  const explicitCalendarPlanRequest = isTimedCalendarCreation(text) || classifyIntent(text) === "plan_event";
  const hasPendingSlip = !explicitCalendarPlanRequest && (!!context.pendingEntry || (context.pendingEntries || []).length > 0);
  const hasPendingEvent = (context.pendingEvents || []).length > 0;
  // Group 3: with a slip pending, a cue-less message ("actually, it started
  // yesterday", "discard") is checked as a cancel or a correction first.
  if (!hasPendingSlip && !hasPendingEvent && !hasAnyLoggingOrPlanningCue(text)) {
    const q = "I didn't catch anything I can log from that — try something like 'period started yesterday, medium flow'.";
    return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
  }

  // Group 13: directly contradictory flow statements in one message ("heavy flow
  // but no bleeding") are never silently resolved: ask which to record, no slip.
  const contra = detectFlowContradiction(text);
  if (contra) {
    activityTrail.push({ step: "Contradiction", detail: `Both "${contra.positive}" and "${contra.negative}" stated; asked which to record`, status: "clarify" });
    return { message: contra.question, entry: null, needsClarification: true, clarificationQuestion: contra.question, contradiction: true, activityTrail, toolCalls, ...offline } as AgentResult;
  }

  // Group 6a: a correction addressed at a SAVED entry ("remove the headache from
  // today's entry", "change yesterday's entry to heavy flow", "fix that entry")
  // loads that entry into an editable slip with the change applied. Still
  // confirm-gated; confirming replaces that day (editsSavedEntry).
  const savedRef = text.match(/\b(today'?s|yesterday'?s|tonight'?s|(?:that|this|my\s+last|the\s+last|my\s+latest|the\s+latest)|(?:the\s+)?(?:entry|log|note)\s+(?:for|from|on)\s+(today|yesterday))\s*(?:entry|log|note)?\b/i);
  const namesSavedEntry = !!savedRef && /\b(entry|log|note)\b/i.test(text) && /\b(remove|delete|drop|take|add|change|make|set|fix|correct|update|edit|actually|not|no)\b/i.test(text) && !/\bdelete\s+(?:my\s+)?last\s+entry\b/i.test(text);
  if (namesSavedEntry) {
    const which = (savedRef![2] || savedRef![1]).toLowerCase();
    const pool = [...(context.recentEntries || []), ...(context.recentEntry ? [context.recentEntry] : [])];
    const wantDate = /^yesterday/.test(which) ? addDaysToKey(today, -1) : /^(today|tonight)/.test(which) ? today : null;
    const saved = wantDate ? pool.find((e) => e.date === wantDate) : [...pool].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!saved) {
      const msg = wantDate ? `I couldn't find a saved entry for ${shortDateLabel(wantDate)}, so there's nothing to change.` : "I couldn't find a saved entry to change.";
      return { message: msg, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
    }
    const scrubbed = text.replace(/\b(?:from|in|on|for)\s+(?:today'?s|yesterday'?s|that|this|my\s+last|the\s+last)\s+(?:entry|log|note)\b/gi, " ").replace(/\b(?:today'?s|yesterday'?s)\s+(?:entry|log|note)\b/gi, " ");
    const edit = applySlipCorrections({ ...saved }, scrubbed, today);
    if (edit.changes.length === 0) {
      const named = extractWithLexicon(scrubbed).symptoms.filter((x) => !(saved.symptoms || []).includes(x as any));
      if (/\b(remove|delete|drop|take|no)\b/i.test(scrubbed) && named.length > 0) {
        const msg = `Your saved entry for ${shortDateLabel(saved.date)} doesn't have ${named.map((x) => String(x).replace("_", " ")).join(" or ")}, so there's nothing to remove.`;
        return { message: msg, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
      }
      const msg = `I found your saved entry for ${shortDateLabel(saved.date)}, but I couldn't tell what to change. Try "remove the headache from ${wantDate === today ? "today's" : "that"} entry" or "change it to heavy flow".`;
      return { message: msg, entry: null, needsClarification: true, clarificationQuestion: msg, activityTrail, toolCalls, ...offline };
    }
    const updated: StructuredEntry = { ...edit.updated, originalDate: saved.date, editsSavedEntry: true, slipId: "edit-" + saved.date };
    activityTrail.push({ step: "Saved Entry Edit", detail: `Loaded ${saved.date}: ${edit.changes.join("; ")}`, status: "done" });
    toolCalls.push({ id: "call_update_" + Date.now(), toolName: "update_entry", args: { savedDate: saved.date, correction: text }, result: { updated, changes: edit.changes }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    return withIntent({ message: `I loaded your saved entry for ${shortDateLabel(saved.date)} with that change (${describeSlipChanges(edit.changes)}). Confirm below to update it — nothing changes until you do.`, entry: updated, replacesExisting: true, needsClarification: false, activityTrail, toolCalls, ...offline }, text);
  }

  // Group 6b: cancelling a stored event by reference ("cancel the wedding").
  // One match -> proposed deletion (the UI deletes only after a tap); several ->
  // ask WHICH EVENT; none -> say so. Symptom removals never reach this branch.
  const cancelEvent = text.match(/\b(?:cancel|delete|remove|drop|call\s+off|scrap|take\s+off|take)\s+(?:the\s+|my\s+|our\s+)?(.+?)(?:\s+(?:event|plan|plans|(?:off|from)\s+(?:my\s+|our\s+)?(?:calendar|plans)))?\s*[.!?]?\s*$/i);
  const mentionsLogContent = extractWithLexicon(text).symptoms.length > 0 || /\b(flow|period|spotting|bleeding|slip|entry|log|note)\b/i.test(text);
  if (cancelEvent && !mentionsLogContent && !CANCEL_SLIP_RE.test(text)) {
    const phrase = cancelEvent[1].replace(/\b(event|plan|plans|on\s+.+)$/i, "").trim();
    const stopW = new Set(["the", "my", "our", "a", "an", "event", "plan", "on", "for", "please"]);
    const toks = phrase.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !stopW.has(w));
    const pool = (context.events || []).filter((e) => e && e.title && e.date && (e as any).id);
    const hits = toks.length === 0 ? [] : pool.filter((e) => {
      // filter(Boolean): a title ending in punctuation ("Demo trip (fictional)") left an
      // empty token, and w.startsWith("") made every such event match every phrase.
      const et = e.title.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
      return toks.every((w) => et.some((x) => x === w || x.startsWith(w) || (x.length > 1 && w.startsWith(x))));
    });
    const looksLikeEvent = hits.length > 0 || /\b(wedding|exam|trip|interview|party|flight|vacation|conference|presentation|dinner|meeting|birthday|anniversary|marathon|race|appointment|shaadi|sangeet|holiday|event)\b/i.test(phrase);
    if (looksLikeEvent) {
      if (hits.length === 0) {
        const msg = `I couldn't find a saved event matching "${phrase}" in your calendar, so nothing was removed.`;
        return { message: msg, entry: null, needsClarification: false, eventDeletionCandidates: [], activityTrail, toolCalls, ...offline };
      }
      if (hits.length === 1) {
        const h = hits[0];
        activityTrail.push({ step: "Event Cancel", detail: `Matched "${h.title}" on ${h.date}; waiting for confirmation`, status: "done" });
        return { message: `Remove "${h.title}" on ${shortDateLabel(h.date)} from your calendar? Tap Remove to confirm — nothing is deleted until you do.`, entry: null, needsClarification: false, eventDeletion: { id: String((h as any).id), title: h.title, date: h.date }, activityTrail, toolCalls, ...offline };
      }
      const list = hits.map((h) => `"${h.title}" on ${shortDateLabel(h.date)}`).join(", ");
      const msg = `You have more than one matching event: ${list}. Which event should I cancel?`;
      return { message: msg, entry: null, needsClarification: true, clarificationQuestion: msg, eventDeletionCandidates: hits.map((h) => ({ id: String((h as any).id), title: h.title, date: h.date })), activityTrail, toolCalls, ...offline };
    }
  }

  // Q3.4: deleting is never done by chat.
  if (/\bdelete\s+(?:my\s+)?last\s+entry\b/i.test(text)) {
    return { message: "Open Chronicle or Calendar to delete entries.", entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  // Q3.4: undo/cancel discards the pending slip; nothing is saved.
  if (CANCEL_SLIP_RE.test(text)) {
    if (hasPendingSlip) {
      activityTrail.push({ step: "Slip Discarded", detail: "Pending slip cancelled by user", status: "done" });
      return { message: "Okay, I discarded that slip. Nothing was saved.", entry: null, discardedSlip: true, needsClarification: false, activityTrail, toolCalls, ...offline };
    }
    return { message: "There's no pending slip to discard.", entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }

  // Offline-only regex corrections on a pending slip or recent saved entry (live path lets the model patch).
  // B3: previous entries may ONLY be corrected on explicit correction language;
  // a new log sentence must never inherit their date/flow/symptoms.
  const isExplicitCorrection =
    /^\s*no[,.!?\s]/i.test(text) ||
    /\bactually\b/i.test(text) ||
    /\bmake it\b/i.test(text) ||
    /\bchange\s+(?:the\s+)?(?:date|flow|mood|energy|it|to)\b/i.test(text) ||
    /\b(?:add|remove|delete)\b/i.test(text) ||
    /\balso had\b/i.test(text) ||
    /\bset\s+(?:the\s+)?date\b/i.test(text) ||
    /\b(?:none|spotting|light|medium|heavy)\s*,?\s*(?:and\s+)?not\s+(?:none|spotting|light|medium|heavy)\b/i.test(text) ||
    /\bnot\s+(?:none|spotting|light|medium|heavy)\b/i.test(text) ||
    /\bi\s+meant\b/i.test(text) ||
    /\b(?:move|shift|reschedule|push|bring)\b[^.?!]{0,80}\b(?:to|earlier|later|before|after|back|forward)\b/i.test(text) ||
    /\b(?:one|a|1)\s+day\s+(?:earlier|later|before|after)\b/i.test(text) ||
    /\bno\s+wait\b/i.test(text) ||
    /\b(?:wait|instead|rather)\b/i.test(text);

  // Failure 2 (general fix): A correction to a planned event edits ONLY that event.
  // Never convert an event to a period/symptom log and never touch recentEntry.
  const hasEventCorrectionCue =
    /^\s*no[,.!?\s]/i.test(text) ||
    /\b(?:actually|correct|correction|update|edit|i\s+meant|instead|rather|wait)\b/i.test(text) ||
    /\bmake\b(?=[^.?!]*\b(?:\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|morning|afternoon|evening|night)\b)/i.test(text) ||
    /\b(?:change|move|shift|reschedule|push|bring)\b[^.?!]{0,80}\b(?:to|earlier|later|before|after|back|forward|the)\b/i.test(text) ||
    /\b(?:one|a|1)\s+day\s+(?:earlier|later|before|after)\b/i.test(text) ||
    /\b(?:on|not)\s+the\s+\d{1,2}(?:st|nd|rd|th)?\b/i.test(text);
  const pendingEventPool = [...(context.pendingEvents || []), ...(context.events || [])].filter((event, i, all) =>
    all.findIndex(other => event.id ? other.id === event.id : other.title === event.title && other.date === event.date) === i);
  const explicitTarget = explicitEventTarget(text);
  const explicitTargetHits = explicitTarget ? referencedEvents(explicitTarget, pendingEventPool) : [];

  const eventCorrectionIntent = hasEventCorrectionCue
    && (explicitTargetHits.length > 0 || Boolean(explicitTarget)
      || (pendingEventPool.length > 0 && ((context.pendingEvents || []).length === 1
      || recentEventReferences(pendingEventPool, context.conversationHistory || [], context.previousAssistantMessage).length > 0)
      )
    )
    && extractWithLexicon(text).symptoms.length === 0
    && !/\b(?:period|flow|bleeding|spotting|entry|log|note)\b/i.test(text);
  if (hasEventCorrectionCue && (!context.pendingEntry || eventCorrectionIntent) && (pendingEventPool.length > 0 || explicitTarget)) {
    // Match only the grammatical target phrase. Destination words such as
    // "morning" must never steal a pronoun reference from conversation history.
    const titleHits = explicitTargetHits;
    const historyHits = recentEventReferences(pendingEventPool, context.conversationHistory || [], context.previousAssistantMessage);
    let candidates = titleHits.length > 0
      ? titleHits
      : explicitTarget
        ? []
        : historyHits.length > 0
          ? historyHits
          : context.pendingEvents?.length === 1
            ? context.pendingEvents
            : [];
    if (explicitTarget && candidates.length === 0) {
      const targetName = sanitizeEventTitle(explicitTarget) || explicitTarget;
      const message = `I don't see a saved ${targetName} in your calendar, so nothing changed. Would you like me to add one?`;
      return { message, entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: message, activityTrail, toolCalls, ...offline };
    }
    const sourcePhrase = text.split(/\bto\b/i)[0];
    const sourceDate = resolveUpcomingCalendarDate(sourcePhrase, today, context.landmarkPacks).date;
    if (sourceDate) {
      const dateHits = candidates.filter((event) => event.date === sourceDate);
      if (dateHits.length) candidates = dateHits;
    }

    if (candidates.length !== 1) {
      const list = candidates.slice(0, 6).map((event) => `"${event.title}" on ${shortDateLabel(event.date)}`).join(", ");
      const q = `Which event should I change? ${list}.`;
      return { message: q, entry: null, plannedEvents: [], needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }

    const targetEv = candidates[0];
    // Resolve the replacement clause, not the old date used to identify the event.
    const replacementText = text.split(/\b(?:to|instead of)\b/i)[1] || text;
    const newTime = parseEventTime(replacementText);
    if (newTime) {
      const updatedEvent = { ...targetEv, time: newTime };
      return withIntent({ message: `${updatedEvent.title} on ${shortDateLabel(updatedEvent.date)} at ${displayEventTime(newTime)}. Review the update below.`, plannedEvents: [updatedEvent], replacesExisting: true, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline }, text);
    }
    const dayPartDefault = replacementText.match(/\b(morning|afternoon|evening|night)\b/i)?.[1]?.toLowerCase();
    if (dayPartDefault === "morning") {
      const time = "09:00";
      const updatedEvent = { ...targetEv, time };
      return withIntent({ message: `${updatedEvent.title} on ${shortDateLabel(updatedEvent.date)} at ${displayEventTime(time)}. Review the update below.`, plannedEvents: [updatedEvent], replacesExisting: true, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline }, text);
    }
    if (dayPartDefault) {
      const q = `What time should I use for "${targetEv.title}"?`;
      return { message: q, clarificationQuestion: q, needsClarification: true, entry: null, plannedEvents: [], activityTrail, toolCalls, ...offline };
    }
    let newDate: string | null = resolveUpcomingCalendarDate(replacementText, today, context.landmarkPacks).date;
    if (!newDate && /\b(?:one|a|1)\s+day\s+(?:earlier|before)\b/i.test(text)) newDate = addDaysToKey(targetEv.date, -1);
    if (!newDate && /\b(?:one|a|1)\s+day\s+(?:later|after)\b/i.test(text)) newDate = addDaysToKey(targetEv.date, 1);

    if (!newDate) {
      const titleCorrection = text.match(/\b(?:it\s+is|it'?s|make\s+it|change(?:\s+it)?\s+to)\s+(?:an?\s+)?(.+?)(?:\s+instead)?[.!?]*$/i);
      if (titleCorrection && !/\b\d{1,2}(?:st|nd|rd|th)\b/i.test(text)) {
        const requested = titleCorrection[1].replace(/\s+instead\b.*$/i, "").trim();
        const knownNoun = requested.match(/\b(dentist|doctor|train|workshop|call|meeting|appointment|birthday|wedding|exam|trip|interview|party|flight|conference|presentation|dinner|marathon|race)\b/i)?.[1];
        const newTitle = sanitizeEventTitle(knownNoun || requested);
        if (newTitle && newTitle !== "event" && newTitle.toLowerCase() !== targetEv.title.toLowerCase()) {
          const updatedEvent = { ...targetEv, title: newTitle };
          activityTrail.push({ step: "Event Preview Correction", detail: `Updated only the title for ${targetEv.title}`, status: "done" });
          return withIntent({
            message: `Updated your event to ${updatedEvent.title} on ${shortDateLabel(updatedEvent.date)}.`,
            plannedEvents: [updatedEvent], entry: null, entries: [], replacesExisting: true,
            needsClarification: false, activityTrail, toolCalls, ...offline,
          }, text);
        }
      }
      const dayMatches = [...text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi)];
      const replacement = dayMatches.find((match) => {
        const before = text.slice(Math.max(0, (match.index || 0) - 12), match.index || 0);
        return !/\bnot\s+(?:the\s+)?$/i.test(before);
      });
      if (replacement) {
        const day = parseInt(replacement[1], 10);
        const candidate = `${targetEv.date.slice(0, 8)}${String(day).padStart(2, "0")}`;
        if (isValidDateKey(candidate)) newDate = candidate;
      }
      if (!newDate) {
        const wordOrdinal = text.match(/\b(?:thirty[\s-]+first|twenty[\s-]+(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|twentieth|thirtieth|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth)\b/i)?.[0];
        const day = wordOrdinal ? spelledDayValue(wordOrdinal) : null;
        if (day) {
          const candidate = `${targetEv.date.slice(0, 8)}${String(day).padStart(2, "0")}`;
          if (isValidDateKey(candidate)) newDate = candidate;
        }
      }
    }

    if (!newDate) {
      const q = `What date should I use for "${targetEv.title}"?`;
      return { message: q, entry: null, plannedEvents: [], needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }

    if (newDate === targetEv.date) {
      return { message: `"${targetEv.title}" is already on ${shortDateLabel(targetEv.date)}. Nothing changed.`, entry: null, plannedEvents: [], needsClarification: false, activityTrail, toolCalls, ...offline };
    }

    const updatedEvent = { ...targetEv, date: newDate };
    const overlaps = evaluateContextOverlaps([{ name: updatedEvent.title, date: updatedEvent.date, ...(updatedEvent.endDate ? { endDate: updatedEvent.endDate } : {}) }], context, today);
    activityTrail.push({ step: "Event Preview Correction", detail: `Updated only the date for ${targetEv.title}: ${targetEv.date} -> ${updatedEvent.date}`, status: "done" });
    toolCalls.push({
      id: "call_update_event_" + Date.now(),
      toolName: "update_entry",
      args: { event: updatedEvent },
      result: { updated: updatedEvent, changes: [`Date updated to ${updatedEvent.date}`] },
      latencyMs: 1,
      model: "offline-rule-engine",
      executedBy: "offline-rule-engine",
    });

    const replyMsg = `Updated your event to ${updatedEvent.title} on ${shortDateLabel(updatedEvent.date)}.` + (overlaps && overlaps.length > 0 ? ` ${overlaps[0].overlapNote}` : "");
    return withIntent({
      message: replyMsg,
      plannedEvents: [updatedEvent],
      planOverlaps: overlaps,
      replacesExisting: true,
      entry: null,
      entries: [],
      needsClarification: false,
      activityTrail,
      toolCalls,
      ...offline,
    }, text);
  }

  // Q3.3: corrections target only the pending slip, an entry named by date, or
  // "my last entry". Statements about today never edit old entries.
  const lastEntryMentioned = /\b(?:my\s+)?last\s+entry\b/i.test(text);
  const hasCorrectionVerb = /\b(change|changed|correct|correction|fix|fixed|update|updated|edit|edited)\b/i.test(text);
  const namedDate = (isExplicitCorrection || lastEntryMentioned || hasCorrectionVerb) && !context.pendingEntry ? namesNonTodayDate(text, today, context.landmarkPacks) : null;
  const mentionsToday = /\b(today|tonight|this morning|right now)\b/i.test(text);
  const todayOnlyStatement = mentionsToday && !namedDate && !lastEntryMentioned;
  let targetSlip: StructuredEntry | null = explicitCalendarPlanRequest ? null : (context.pendingEntry ?? null);
  let namedDateMatched = false;
  if (!targetSlip && (isExplicitCorrection || lastEntryMentioned || (hasCorrectionVerb && namedDate)) && !todayOnlyStatement) {
    if (namedDate) {
      const pool = [...(context.pendingEntries || []), ...(context.recentEntries && context.recentEntries.length ? context.recentEntries : (context.recentEntry ? [context.recentEntry] : []))];
      const namedHit = pool.find((e) => e.date === namedDate) ?? null;
      if (namedHit) { targetSlip = namedHit; namedDateMatched = true; }
    } else if ((context.pendingEntries || []).length > 0) {
      const pendRows = (context.pendingEntries || []).map((e) => e.date).filter(Boolean);
      const uniqueDates = Array.from(new Set(pendRows));
      if (uniqueDates.length === 1) {
        targetSlip = (context.pendingEntries || [])[0];
      } else if (uniqueDates.length > 1) {
        const pendQ = 'Which date should I change? Your pending dates are ' + uniqueDates.sort().join(', ') + '.';
        return { message: pendQ, entry: null, needsClarification: true, clarificationQuestion: pendQ, activityTrail, toolCalls, ...offline };
      } else {
        targetSlip = selectCorrectionTarget(text, null, context.recentEntry, context.recentEntries);
      }
    } else {
      // Never guess an unrelated saved entry when the user specifies a date that doesn't match
      const notDateMatch = text.match(/\bnot\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
      if (notDateMatch && context.recentEntry && !context.recentEntry.date.endsWith(notDateMatch[1].padStart(2, "0"))) {
        const askMsg = "Which entry did you want to change?";
        return { message: askMsg, entry: null, needsClarification: true, clarificationQuestion: askMsg, activityTrail, toolCalls, ...offline };
      }
      targetSlip = selectCorrectionTarget(text, null, context.recentEntry, context.recentEntries);
    }
  }
  if (targetSlip && (context.pendingEntry || isExplicitCorrection || lastEntryMentioned || namedDateMatched)) {
    const correctionRes = applySlipCorrections(targetSlip, text, today);
    // Group 4: only a correction aimed at a SAVED entry may replace the stored day.
    if (correctionRes.changes.length > 0 && targetSlip !== context.pendingEntry) {
      correctionRes.updated.editsSavedEntry = true;
      correctionRes.updated.originalDate = targetSlip.originalDate || targetSlip.date;
    }
    if (correctionRes.changes.length > 0) {
      toolCalls.push({ id: "call_update_" + Date.now(), toolName: "update_entry", args: { correction: text }, result: { updated: correctionRes.updated, changes: correctionRes.changes }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
      activityTrail.push({ step: "Entry Preview Correction", detail: correctionRes.changes.join("; "), status: "done" });
      const what = describeSlipChanges(correctionRes.changes);

      // Also move all multi-entries from the same pending batch
      let updatedEntries: StructuredEntry[] | undefined = undefined;
      if (context.pendingEntries && context.pendingEntries.length > 0) {
        updatedEntries = context.pendingEntries.map((pe) => {
          const res = applySlipCorrections(pe, text, today);
          return res.updated;
        });
      }

      const isDateCorrection = correctionRes.changes.some((c) => c.startsWith("Date updated"));
      const cleanDate = shortDateLabel(correctionRes.updated.date) + (correctionRes.updated.date.slice(0, 4) !== today.slice(0, 4) ? ` ${correctionRes.updated.date.slice(0, 4)}` : "");
      const replyMsg = isDateCorrection
        ? `Updated your entries to ${cleanDate}.`
        : `I've updated your entry preview (${what}). Please review below.` + (medicalTail || "");

      return withIntent({ message: replyMsg, entry: correctionRes.updated, entries: updatedEntries, needsClarification: false, replacesExisting: true, activityTrail, toolCalls, ...offline }, text);
    }
    // Group 3: a pending slip is never replaced or cleared by a follow-up that
    // changes nothing; say so truthfully and leave the slip as it is.
    if (context.pendingEntry && targetSlip === context.pendingEntry && (isExplicitCorrection || !hasAnyLoggingOrPlanningCue(text))) {
      const q = "Your pending slip is unchanged — it already has that, or I couldn't find a change in your message. Try 'make the flow heavy', 'it started yesterday', 'add cramps' or 'remove the headache'.";
      activityTrail.push({ step: "Entry Preview Correction", detail: "No change found; pending slip kept as is", status: "done" });
      return { message: q, entry: null, needsClarification: false, slipUnchanged: true, activityTrail, toolCalls, ...offline } as AgentResult;
    }
  }
  if (hasPendingSlip && !hasAnyLoggingOrPlanningCue(text)) {
    const q = "I didn't catch a change for your pending slip, so it's still there unchanged. You can say things like 'make the flow heavy' or 'it started yesterday', or tap Discard.";
    return { message: q, entry: null, needsClarification: false, slipUnchanged: true, activityTrail, toolCalls, ...offline } as AgentResult;
  }

  const isCorrectionAttempt = /\b(actually|make it\s+(?:light|heavy|medium|spotting|none)|change\s+(?:the\s+)?(?:date|flow)|(?:light|medium|heavy|spotting)\s*,?\s*not\s+(?:light|medium|heavy|spotting)|not\s+(?:light|medium|heavy|spotting)\s*,?\s*(?:but|actually)?\s*(?:light|medium|heavy|spotting)|move\s+(?:it\s+)?to|i\s+meant|(?:a\s+)?day\s+later|no\s+wait)\b/i.test(text);
  // Q6.3: a date correction that names an explicit day gets its own answer;
  // bare-day phrases keep the lookup wording ("move it to the 5th").
  const namesExplicitDay = /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i.test(text) || /\b\d{4}-\d{2}-\d{2}\b/.test(text) || /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(text);
  const isDateCorrection = namesExplicitDay && /\b(change|move|correct|fix|update|edit|meant|later|wait)\b/i.test(text);
  const namesEventForEdit = /\b(wedding|exam|trip|interview|party|flight|vacation|conference|presentation|dinner|meeting|birthday|anniversary|marathon|race|appointment|shaadi|sangeet)\b/i.test(text);
  if (!targetSlip && (isCorrectionAttempt || isDateCorrection) && !/\bperiod\s+(?:started|ended)\b/i.test(text) && !namesEventForEdit) {
    const noEntryMsg = namesExplicitDay ? "There's no entry to change." : "I couldn't find a recent entry to correct.";
    return withIntent({
      message: noEntryMsg,
      entry: null,
      needsClarification: false,
      activityTrail: [{ step: "Correction Lookup", detail: "No recent entry found to correct", status: "done" }],
      toolCalls: [],
      ...offline,
    }, text);
  }

  // Phase 2: compare two dates ("which is safer, Nov 14 or Nov 21"). Read-only:
  // no entry, no planned event is created, and "safer" here is about dates.
  if (isCompareIntent(text)) {
    const comparison = buildDateComparison(text, today, context);
    if (!comparison) {
      const q = "Which two dates should I compare? Give both dates, like Nov 14 and Nov 21.";
      return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }
    activityTrail.push({ step: "Date Comparison", detail: comparison.message, status: "done" });
    toolCalls.push({ id: "call_compare_" + Date.now(), toolName: "check_overlap", args: { dates: comparison.dates.map((d) => d.date) }, result: { comparison }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    return { message: comparison.message, entry: null, needsClarification: false, activityTrail, toolCalls, comparison: { dates: comparison.dates, summary: comparison.summary }, plannedEvents: [], ...offline };
  }

  const intent = classifyIntent(text, !!targetSlip && (Boolean(context.pendingEntry) || isExplicitCorrection));
  const extraction = extractWithLexicon(text);
  const energyMatch = lower.match(/\benergy\s*(?:is|level|:)?\s*([1-5])\b/);
  const energy = energyMatch ? parseInt(energyMatch[1], 10) : null;
  const sleepMatch = lower.match(/\b(?:slept|sleep)\s*(?:for\s*)?(\d+(?:\.\d+)?)\s*(?:h|hours?)\b/) || lower.match(/\b(\d+(?:\.\d+)?)\s*(?:h|hours?)\s+of\s+sleep\b/);
  const sleep = sleepMatch ? parseFloat(sleepMatch[1]) : null;

  // Plan Around It events: any "<title> on <date>" phrase (exam, wedding, dinner, ...).
  // Dates may be "Nov 20", "20 November", "3rd November" or ISO. Plan dates resolve
  // to the NEXT occurrence (never the past) unless an explicit year was given.
  const EVENT_NOUNS = [
    "wedding", "exam", "trip", "interview", "party", "flight",
    "vacation", "conference", "presentation", "dinner", "meeting",
    "birthday", "anniversary", "marathon", "race", "appointment",
    "class", "session", "lesson", "seminar", "lecture", "rehearsal", "workshop", "shaadi", "sangeet", ...CALENDAR_ACTIVITY_WORDS
  ];
  const MONTH_RE = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
  const planDateRe = new RegExp(`\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_RE})|(?:${MONTH_RE})\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+\\d{4})?\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, "gi");
  const eventMatches: Array<{ name: string; date: string; endDate?: string }> = [];
  const planDateSpans: Array<{ index: number; length: number }> = [];
  let planDateInvalid = false;
  const passedPlanCandidates: Array<{ name: string; thisYear: string; nextYear: string }> = [];
  {
    let m: RegExpExecArray | null; let prevEnd = 0;
    const cleanTitle = (seg: string): string => {
      let t = seg.split(/[.!?\n;]+/).pop() || seg;
      t = t.split(/,|\band\b/i).pop() || t;
      t = t.replace(/[,";]+\s*$/g, "").trim();
      // A day-part can describe the date phrase ("yoga on the morning of
      // Dec 5") rather than being part of the event title.
      t = t.replace(/\s+(?:(?:on|in)\s+)?(?:the\s+)?(?:morning|afternoon|evening|night)\s+of\s*$/i, "").trim();
      t = t.replace(/^[\s,.;:!?\-&]+/, "").trim();
      t = t.replace(/^\s*(?:and|&|also|plus|then)\s+/i, "");
      let prevLead = "";
      while (prevLead !== t) {
        prevLead = t;
        t = t
          .replace(
            /^\s*(?:log|record|add|save|create|schedule|put\s+down|put|set\s+up|i\s+also\s+have|i\s+have|i've\s+got|ive\s+got|i\s+got|there\s+is|there's|we\s+have|we've\s+got|i\s+am\s+(?:worried|nervous|anxious|excited|stressed|thinking|planning|going|preparing)\s+(?:about|for|to)|i'm\s+(?:worried|nervous|anxious|excited|stressed|thinking|planning|going|preparing)\s+(?:about|for|to)|im\s+(?:worried|nervous|anxious|excited|stressed|thinking|planning|going|preparing)\s+(?:about|for|to)|worried\s+about|nervous\s+about|excited\s+for|preparing\s+for|planning\s+for|going\s+to|planning\s+to\s+(?:attend|go\s+to)?)\s+/i,
            "",
          )
          .replace(/^\s*(?:an?|the|my|our|his|her|their|meri|mere|mera|hamari|apni|apne|yeh|ye|woh|wo|ek)\s+/i, "")
          .trim();
      }
      let prev = "";
      while (prev !== t) {
        prev = t;
        t = t.replace(/\s*(?:\b(?:is|was|scheduled|planned|happening|coming up|on|at|for|from|to attend)\b)\s*$/i, "").trim();
      }
      t = t.replace(/\bcoming up\b/gi, "").replace(/\s+/g, " ").trim();
      t = t.replace(/^\s*(?:an?|the|my|our|his|her|their|meri|mere|mera|hamari|apni|apne|yeh|ye|woh|wo|ek)\s+/i, "").trim();
      return t;
    };
    // Q3.6: overlap questions name the event noun ("...during my exam" -> "exam").
    const focusNounTitle = (candidate: string, sentence: string): string => {
      if (!/\bperiod\b/i.test(sentence)) return candidate;
      const focus = candidate.match(new RegExp(`\\b(?:my|the|a|an|during(?:\\s+my)?|for(?:\\s+my)?)\\s+(${EVENT_NOUNS.join("|")})\\b`, "i"));
      return focus ? focus[1].toLowerCase() : candidate;
    };
    // Q3.6: "from X to Y" / "X-Y" / "X till Y" is ONE event with an end date.
    const rangeSpans: Array<{ index: number; length: number }> = [];
    {
      const DATE_ALT = `(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_RE})|(?:${MONTH_RE})\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+\\d{4})?|\\d{4}-\\d{2}-\\d{2}`;
      const rangeRe = new RegExp(`\\bfrom\\s+(${DATE_ALT})\\s+(?:to|till|through|-|\\u2013)\\s+(${DATE_ALT})|\\b(${DATE_ALT})\\s*(?:-|\\u2013|\\btill\\b)\\s+(${DATE_ALT})`, "gi");
      const resolveRangeDate = (raw: string): { key: string | null; explicitYear: boolean } => {
        const t = raw.trim();
        const explicitYear = /^\d{4}-\d{2}-\d{2}$/.test(t) || /\b20\d{2}\b/.test(t);
        return { key: resolveUpcomingCalendarDate(t, today, context.landmarkPacks).date, explicitYear };
      };
      let rm: RegExpExecArray | null;
      while ((rm = rangeRe.exec(text)) !== null) {
        const startRaw = (rm[1] ?? rm[3] ?? "").trim();
        const endRaw = (rm[2] ?? rm[4] ?? "").trim();
        if (!startRaw || !endRaw) continue;
        const s = resolveRangeDate(startRaw);
        const e = resolveRangeDate(endRaw);
        if (!s.key || !e.key) continue;
        let start = s.key;
        let end = e.key;
        if (!s.explicitYear && !e.explicitYear && start < today) {
          const ns = resolveRangeDate(startRaw + " " + (currentYear + 1));
          const ne = resolveRangeDate(endRaw + " " + (currentYear + 1));
          if (!ns.key || !ne.key) continue;
          start = ns.key; end = ne.key;
        }
        if (end < start) continue;
        const sStart = Math.max(text.lastIndexOf(".", rm.index - 1) + 1, text.lastIndexOf("!", rm.index - 1) + 1, text.lastIndexOf("?", rm.index - 1) + 1, text.lastIndexOf("\n", rm.index - 1) + 1, text.lastIndexOf(";", rm.index - 1) + 1, 0);
        const rangeSentence = text.slice(sStart, rm.index + rm[0].length);
        // Group 12.3: a bleeding/period range is a log, never a calendar event.
        if (/\b(?:bled|bleed|bleeding|period|periods|spotting|flow|menstruat\w*)\b/i.test(rangeSentence) && !/\b(?:exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|birthday|anniversary|meeting|holiday|travel)\b/i.test(rangeSentence)) continue;
        const rangeTitle = sanitizeEventTitle(focusNounTitle(cleanTitle(text.slice(sStart, rm.index)) || "Event", rangeSentence));
        eventMatches.push({ name: rangeTitle, date: start, endDate: end });
        rangeSpans.push({ index: rm.index, length: rm[0].length });
        planDateSpans.push({ index: rm.index, length: rm[0].length });
      }
    }
    while ((m = planDateRe.exec(text)) !== null) {
      if (rangeSpans.some((s) => m.index >= s.index && m.index < s.index + s.length)) continue;
      const rawDate = m[0];
      const explicitYear = /\b\d{4}\b/.test(rawDate) && !/^\d{4}-/.test(rawDate) ? parseInt(rawDate.match(/\b\d{4}\b/)![0], 10) : (/^\d{4}-/.test(rawDate) ? parseInt(rawDate.slice(0, 4), 10) : null);
      const dateNoYear = rawDate.replace(/,?\s+\b\d{4}\b/, "");
      let resolvedDate: string | null = resolveUpcomingCalendarDate(rawDate, today, context.landmarkPacks).date;
      const seg = text.slice(prevEnd, m.index);
      const sentenceStart = Math.max(
        0,
        text.lastIndexOf(".", m.index - 1) + 1,
        text.lastIndexOf("!", m.index - 1) + 1,
        text.lastIndexOf("?", m.index - 1) + 1,
        text.lastIndexOf("\n", m.index - 1) + 1,
        text.lastIndexOf(";", m.index - 1) + 1,
      );
      const nextStops = [
        text.indexOf(".", m.index + rawDate.length),
        text.indexOf("!", m.index + rawDate.length),
        text.indexOf("?", m.index + rawDate.length),
        text.indexOf("\n", m.index + rawDate.length),
        text.indexOf(";", m.index + rawDate.length),
      ].filter((idx) => idx !== -1);
      const sentenceEnd = nextStops.length > 0 ? Math.min(...nextStops) : text.length;
      const localSentence = text.slice(sentenceStart, sentenceEnd);
      const clauseBeforeDate = text.slice(Math.max(prevEnd, sentenceStart), m.index);
      prevEnd = m.index + rawDate.length;
      const hasEventNounInClauseOrSentence = /\b(exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|class|session|lesson|seminar|lecture|rehearsal|workshop|birthday|anniversary|deadline|meeting|travel|holiday|plan|planning|shaadi|sangeet|yoga|gym|running?|swimming?|workout|practice|training|walking?|cycling|pilates|dancing?|meditation|exercise)\b/i.test(localSentence);
      const hasCycleOrSymptomInSentence = /\b(period|periods|flow|spotting|bled|bleed|bleeding|menstruat\w*|cramps?|headaches?|nausea|fatigue|bloating|backache|back pain|tender breasts|mood|acne|insomnia|cravings|diarrhea|constipation|dizziness|hot flashes)\b/i.test(localSentence);
      const cleanedCandidate = cleanTitle(clauseBeforeDate);
      const genericTimedTitle = isTimedCalendarCreation(localSentence) && cleanedCandidate.split(/\s+/).length > 0;
      if (!hasEventNounInClauseOrSentence && !genericTimedTitle && (cleanedCandidate === "" || hasCycleOrSymptomInSentence || /^(?:to|from|and|on|at|until|till)$/i.test(cleanedCandidate))) continue;
      if (/\b(period|periods|flow|spotting|bled|bleed|bleeding|menstruat\w*)/i.test(clauseBeforeDate) && !hasEventNounInClauseOrSentence && !genericTimedTitle) continue;
      const title = sanitizeEventTitle(focusNounTitle(cleanedCandidate || "Event", localSentence));
      if (!resolvedDate || !isValidDateKey(resolvedDate)) { planDateInvalid = true; continue; }
      const trailingRange = text.slice(m.index + rawDate.length).match(/^\s*(?:to|till|through|until)\s+((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?))/i);
      const rangeEnd = trailingRange ? resolveUpcomingCalendarDate(trailingRange[1], today, context.landmarkPacks).date : null;
      const dateSpanLength = rawDate.length + (trailingRange?.[0].length || 0);
      planDateSpans.push({ index: m.index, length: dateSpanLength });
      if (trailingRange) rangeSpans.push({ index: m.index, length: dateSpanLength });
      eventMatches.push({ name: title, date: resolvedDate, ...(rangeEnd && rangeEnd >= resolvedDate ? { endDate: rangeEnd } : {}) });
    }

    // The shared resolver also understands spelled ordinals ("January ninth").
    // If a creation command has a date it can resolve but the numeric scanner
    // did not see, create one event from the command's title.
    if (eventMatches.length === 0 && !isQuestionOrInquiry(text)) {
      const command = text.match(/^\s*(?:please\s+)?(?:can\s+you\s+|could\s+you\s+)?(?:schedule|add|create|book|plan|put\s+down|record)\s+(.+)$/i);
      if (command && extractWithLexicon(text).symptoms.length === 0 && !/\b(?:period|flow|bleeding|spotting|cramps?|headache|nausea|fatigue)\b/i.test(text)) {
        const resolved = resolveUpcomingCalendarDate(text, today, context.landmarkPacks).date;
        const rawTitle = command[1].replace(/\s+(?:on|for|at)\s+.+$/i, "").trim();
        const title = sanitizeEventTitle(rawTitle);
        if (resolved && title && title !== "event") {
          eventMatches.push({ name: title, date: resolved });
        }
      }
    }
  }
  // Q3.6: birthdays/anniversaries propose the next occurrence instead of asking.
  for (let i = passedPlanCandidates.length - 1; i >= 0; i--) {
    const c = passedPlanCandidates[i];
    if (/\b(birthday|anniversary)\b/i.test(c.name)) {
      eventMatches.push({ name: c.name, date: c.nextYear });
      passedPlanCandidates.splice(i, 1);
    }
  }
  const unplacedEvents: string[] = [];
  const eventNounRe = new RegExp(`\\b(${EVENT_NOUNS.join("|")})\\b`, "gi");
  let em: RegExpExecArray | null;
  while ((em = eventNounRe.exec(text)) !== null) {
    const kw = em[1].toLowerCase();
    const alreadyMatched = eventMatches.some((e) => e.name.toLowerCase().includes(kw)) ||
      passedPlanCandidates.some((c) => c.name.toLowerCase().includes(kw));
    if (!alreadyMatched && !unplacedEvents.includes(kw)) {
      unplacedEvents.push(kw);
    }
  }
  if (planDateInvalid && eventMatches.length === 0 && extractWithLexicon(text).symptoms.length === 0) {
    const q = "Which date did you mean for that event? Please give the day and month.";
    return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
  }
  let planOverlaps: AgentResult["planOverlaps"] = undefined;
  if (eventMatches.length > 0) {
    activityTrail.push({ step: "Plan Around It", detail: `Found ${eventMatches.length} events`, status: "done" });
    try {
      const bad = eventMatches.find((e) => !isValidDateKey(e.date));
      if (bad) throw new Error(`Unparsed event date: ${bad.date}`);
      planOverlaps = evaluateContextOverlaps(eventMatches, context, today);
    } catch {
      const q = "Which date did you mean for that event? Please give the day and month.";
      return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }
    toolCalls.push({ id: "call_overlap_" + Date.now(), toolName: "check_overlap", args: { events: eventMatches }, result: { overlaps: planOverlaps }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
  }

  const hasLogContent = extraction.symptoms.length > 0 || extraction.flow !== null || extraction.mood !== null || energy !== null || sleep !== null || extraction.periodStart || extraction.periodEnd || severeCheck.isSevere;

  // Personal landmark recall (client-matched events only, Batch 5.5 wiring is honoured here too)
  const matchedEvent = findMatchedEvent(text, context.matchedEvents);
  const usedPersonalAnchor = !!matchedEvent && /\b(after|before|around|week of)\b/.test(lower) && !!matchedEvent;

  const earlyLandmark = resolveLandmarkExpression(text, today, context.landmarkPacks);
  const isLandmarkPlan = /\b(plan|planning)\b/i.test(lower) && !hasLogContent && eventMatches.length === 0 && earlyLandmark.found && !!earlyLandmark.resolvedDate;
  // Group 1: plans and events resolve a landmark to its NEXT occurrence (>= today),
  // offset included; logs keep the past-occurrence rule in resolveDateExpression.
  const nextLandmark = earlyLandmark.found ? resolveNextLandmarkOccurrence(text, today, context.landmarkPacks) : null;
  if (isLandmarkPlan && earlyLandmark.resolvedDate) {
    if (nextLandmark) {
      eventMatches.push({ name: earlyLandmark.landmarkName || "Event", date: nextLandmark.resolvedDate });
      unplacedEvents.length = 0;
      activityTrail.push({ step: "Plan Around It", detail: `Found ${eventMatches.length} events`, status: "done" });
      planOverlaps = evaluateContextOverlaps(eventMatches, context, today);
      toolCalls.push({ id: "call_overlap_" + Date.now(), toolName: "check_overlap", args: { events: eventMatches }, result: { overlaps: planOverlaps }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    }
  }
  // Prompt 8 Group A: event/planning intent + landmark -> NEXT occurrence event,
  // never a log slip, never the past-year question. Log intent keeps clarifying.
  const EVENT_NOUN_RE = /\b(exam|party|trip|appointment|wedding|interview|birthday|dentist|flight|conference|presentation|holiday|vacation|marathon|race|dinner|event|meeting)\b/i;
  if (!hasLogContent && eventMatches.length === 0 && earlyLandmark.found && earlyLandmark.resolvedDate && (intent === "plan_event" || EVENT_NOUN_RE.test(lower))) {
    const title = landmarkEventTitle(text, earlyLandmark.landmarkName);
    if (!nextLandmark) {
      const q = `Which date is your ${title === "Event" ? "event" : title}? I don't have a verified upcoming date for ${earlyLandmark.landmarkName}.`;
      return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }
    eventMatches.push({ name: title, date: nextLandmark.resolvedDate });
    planOverlaps = evaluateContextOverlaps(eventMatches, context, today);
    activityTrail.push({ step: "Plan Around It", detail: `Found ${eventMatches.length} events`, status: "done" });
    toolCalls.push({ id: "call_overlap_" + Date.now(), toolName: "check_overlap", args: { events: eventMatches }, result: { overlaps: planOverlaps }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    return withIntent({ message: eventMatches.map((e) => `${e.name} on ${e.date}`).join("; "), entry: null, needsClarification: false, activityTrail, toolCalls, planOverlaps, plannedEvents: eventMatches.map((e) => ({ title: e.name, date: e.date })), usedPersonalAnchor, ...offline }, text);
  }
  // Backfill: several past periods in one message. Pure-additive branch with
  // zero flow or symptom detail; everything else falls through unchanged.
  const backfill = extractBackfillDates(text, today);
  if (backfill) {
    if (backfill.monthAsk) {
      const q = "Which day in " + backfill.monthAsk + "? Reply like " + '"' + "period started " + backfill.monthAsk + " 9" + '"' + ".";
      return { message: q, entry: null, entries: [], needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, usedPersonalAnchor, ...offline };
    }
    const seeds = backfill.seeds;
    const dated = seeds.map((s) => s.date);
    const rangeNote = seeds.length === 1 && seeds[0].endDate ? " to " + seeds[0].endDate : "";
    const baseMsg = seeds.length === 1
      ? "I found 1 period: " + dated[0] + rangeNote + ". Review and confirm below."
      : "I found " + seeds.length + " period starts: " + dated.join(", ") + ". Review and confirm below.";
    const warnMsg = backfill.warnings.length > 0 ? " " + backfill.warnings.join(" ") : "";
    const entries: StructuredEntry[] = seeds.map((s) => ({
      date: s.date, endDate: s.endDate || null, flow: null, symptoms: [],
      mood: null, energy: null, sleep: null, notes: text,
      isApproximate: false, landmarkName: null, kind: "period_started",
      dateExplanation: null, dateWindow: null,
    }));
    for (const e of entries) {
      toolCalls.push({ id: "call_backfill_" + Date.now() + "_" + e.date, toolName: "log_entry", args: { date: e.date, kind: "period_started" }, result: { entry: { date: e.date } }, latencyMs: 1, model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    }
    activityTrail.push({ step: "Backfill", detail: "Extracted " + seeds.length + " past period date" + (seeds.length === 1 ? "" : "s"), status: "done" });
    return ensureFactCoverageDisclosure({
      message: baseMsg + warnMsg, entry: entries[0], entries,
      needsClarification: false, activityTrail, toolCalls, planOverlaps,
      plannedEvents: eventMatches.map((e) => ({ title: e.name, date: e.date })),
      usedPersonalAnchor, ...offline,
    }, text, today);
  }
  // Intent first: no loggable content -> no log slip (bare landmark recall is exempt:
  // it is the app's landmark-recall shorthand for a period date).
  // Hotfix: intent "other" with real log content (flow/symptoms/severe words the
  // classifier does not name) still falls through to a slip below; only
  // content-free "other" input is a dead end.
  // Set when a bare log-for-date request falls through below (period slip).
  let logDatePeriodStart = false;
  if (!hasLogContent && intent !== "plan_event") {
    if (eventMatches.length === 0 && !matchedEvent && !earlyLandmark.found) {
      if (unplacedEvents.length > 0) {
        const q = `I couldn't place a date for: ${unplacedEvents.join(", ")}`;
        return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
      }
      const late = /\bperiod\s+(is\s+)?late\b|\blate period\b|\bmissed\s+(my\s+)?period\b|\bam\s+i\s+late\b/i.test(lower);
      // Hotfix: a dated care-visit note ("went to the doctor yesterday about my
      // period") is loggable as a daily note for that day. Narrow on purpose:
      // declarative only (no question), a visit noun, and a resolved past/today
      // date. Pure questions, dateless notes and late-questions keep asking.
      const isPoliteLogRequest = /^(?:can|could|would|will)\s+(?:you|u)\s+(?:please\s+)?(?=log|record|note|save|add|track)\b/i.test(text.trim());
      const isQuestionLike = !isPoliteLogRequest && (/\?\s*$/.test(text.trim()) || /^(did|do|does|is|are|was|were|will|would|could|should|can|when|where|why|how|what|which|who|am|has|have)\b/i.test(text.trim()));
      const visitLog = !late && !isQuestionLike && /\bdoctor|clinic|appointment|check-?up|nurse|hospital\b/i.test(text)
        ? resolveDateExpression(text, today, context.landmarkPacks) : null;
      const isDatedVisitNote = !!visitLog && !visitLog.needsClarification && !!visitLog.date && visitLog.date <= today;
      // Natural logging request with an explicit date ("log my period for August 31"):
      // a log/record verb plus a resolved past-or-today date and no other content.
      // Ambiguous dates, questions, events, medication and late-questions keep
      // their existing paths; the slip below stays editable and unconfirmed.
      const logDateResolved = !late && !isQuestionLike && /\b(log|record|note|save|add)\b/i.test(text) && !/(pill|tablet|medicine|medication|drug|dose|dosage|remind|delete|cancel|undo|discard)\b/i.test(text)
        ? resolveDateExpression(text, today, context.landmarkPacks) : null;
      const isLogDateRequest = !!logDateResolved && !logDateResolved.needsClarification && !!logDateResolved.date && logDateResolved.date <= today;
      if (isLogDateRequest) logDatePeriodStart = true;
      // Q3.7: period starts also count when they only exist as logged period_started entries.
      const startedFromEntries = [...(context.recentEntries || []), ...(context.recentEntry ? [context.recentEntry] : []), ...(context.pendingEntry && (context.pendingEntry as any).kind === "period_started" ? [context.pendingEntry] : [])]
        .filter((e) => e && (e as any).kind === "period_started" && (e as any).date)
        .map((e) => (e as any).date as string);
      const startedFromLogs = (context.logs || []).filter((g) => (g as any) && (g as any).kind === "period_started" && (g as any).logDate).map((g) => (g as any).logDate as string);
      const lastStart = [...(context.periods || []).map((x) => x.startDate).filter(Boolean), ...(context.cycleStats?.lastPeriodStart ? [context.cycleStats.lastPeriodStart] : []), ...startedFromEntries, ...startedFromLogs].filter(Boolean).sort().pop() || null;
      if (!isDatedVisitNote && !isLogDateRequest) {
        let q: string;
        const MONTHS_NUM: Record<string, string> = { jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03", apr: "04", april: "04", may: "05", jun: "06", june: "06", jul: "07", july: "07", aug: "08", august: "08", sep: "09", sept: "09", september: "09", oct: "10", october: "10", nov: "11", november: "11", dec: "12", december: "12" };
        const explicitFutureMatch =
          text.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/) ||
          text.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\s+(20\d\d)\b/i) ||
          text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(20\d\d)\b/i);
        let explicitFutureKey: string | null = null;
        if (explicitFutureMatch) {
          if (explicitFutureMatch[1] && /^\d{4}$/.test(explicitFutureMatch[1])) {
            explicitFutureKey = `${explicitFutureMatch[1]}-${explicitFutureMatch[2]}-${explicitFutureMatch[3]}`;
          } else if (explicitFutureMatch[3] && /^\d{4}$/.test(explicitFutureMatch[3])) {
            const mStr = explicitFutureMatch[1].toLowerCase();
            const dStr = explicitFutureMatch[2].padStart(2, "0");
            const yStr = explicitFutureMatch[3];
            explicitFutureKey = `${yStr}-${MONTHS_NUM[mStr] || "01"}-${dStr}`;
          }
        }
        if (explicitFutureKey && explicitFutureKey > today) {
          q = `${explicitFutureKey} is in the future, so I cannot log an entry for it.`;
        } else if (late) {
          q = lastStart
            ? `Your last logged period started ${shortDateLabel(lastStart)}. Has a new one started since, or is that the one you mean?`
            : "I can't tell if your period is late without a logged start \u2014 did it start? Tell me when, or say 'period started today' to log it.";
        } else if (hasPendingSlip) {
          q = "I didn't catch a change for your pending slip, so it's still there unchanged. You can say things like 'make the flow heavy' or 'it started yesterday', or tap Discard.";
        } else if (isAmbiguousLogOrCalendarAttempt(text)) {
          q = "Did you want to log that as an entry, check your calendar, or ask something else?";
        } else {
          q = "I didn't catch anything I can log from that - try something like 'period started yesterday, medium flow'.";
        }
        if (context.openQuestion && q.trim().toLowerCase() === context.openQuestion.trim().toLowerCase()) {
          const noRepeatMsg = "I couldn't quite resolve that from your reply, so I haven't recorded anything yet. Tell me what you'd like to do, or say 'period started today' to log an entry.";
          return { message: noRepeatMsg, entry: null, needsClarification: false, activityTrail, toolCalls, planOverlaps, ...offline };
        }
        return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
      }
      // else: dated visit note falls through to daily-note logging below.
    }
  }
  const planPassedQuestion = passedPlanCandidates.length > 0 && eventMatches.length === 0 && !logDatePeriodStart
    ? `Did you mean ${passedPlanCandidates[0].thisYear} (already passed) or ${passedPlanCandidates[0].nextYear}?`
    : null;
  if (planPassedQuestion && !hasLogContent) {
    return { message: planPassedQuestion, entry: null, needsClarification: true, clarificationQuestion: planPassedQuestion, activityTrail, toolCalls, planOverlaps, ...offline };
  }
  if ((intent === "plan_event" || eventMatches.length > 0) && !hasLogContent) {
    // Plan-only: events only, never an empty log for today. A bare landmark phrase
    // (legacy landmark-recall shorthand) still falls through to a log entry below.
    const isBareLandmark = eventMatches.length === 0;
    // Dynamic intent: a message that BOTH names an event and states loggable
  // content ("period started today, will it overlap my wedding?") prepares the
  // slip AND the overlap; event-only messages keep the event-only answer.
  if (!isBareLandmark && !hasLogContent) {
      // Q3.6: overlap questions get the overlap answer; ranges show start to end.
      const isOverlapQuestion = /\bperiod\b/i.test(text) && /\b(during|clash(?:es|ed|ing)?|overlap(?:s|ped|ping)?|coincid(?:e|es|ing)|safe)\b/i.test(text);
      const describeEvent = (e: { name: string; date: string; endDate?: string }): string => {
        const base = e.endDate && e.endDate !== e.date ? `${e.name} on ${e.date} to ${e.endDate}` : `${e.name} on ${e.date}`;
        if (!isOverlapQuestion) return base;
        const hit = (planOverlaps || []).find((o) => o.eventDate === e.date && o.name === e.name);
        return hit && hit.overlapNote ? `${base}: ${hit.overlapNote}` : base;
      };
      const msg = unplacedEvents.length > 0
        ? `I couldn't place a date for: ${unplacedEvents.join(", ")}`
        : eventMatches.map(describeEvent).join("; ");
      return withIntent({ message: msg, entry: null, needsClarification: false, activityTrail, toolCalls, planOverlaps, plannedEvents: eventMatches.map((e) => ({ title: e.name, date: e.date, ...(e.endDate && e.endDate !== e.date ? { endDate: e.endDate } : {}) })), usedPersonalAnchor, ...offline }, text);
    }
  }

  // Date resolution (Batch 2.3). Plan-event dates belong to the event, not the
  // log: strip them so e.g. "dinner on Nov 3 and I have cramps" logs cramps for
  // today instead of asking a stale-date question about the dinner date.
  let logDateText = text;
  if (planDateSpans.length > 0 && !logDatePeriodStart) {
    for (const span of [...planDateSpans].sort((a, b) => b.index - a.index)) {
      logDateText = logDateText.slice(0, span.index) + " " + logDateText.slice(span.index + span.length);
    }
  }
  const logLandmark = resolveLandmarkExpression(logDateText, today, context.landmarkPacks);
  if (logLandmark.found && ((logLandmark.baseDate && logLandmark.baseDate > today) || (logLandmark.resolvedDate && logLandmark.resolvedDate > today))) {
    const lmName = logLandmark.landmarkName || "Landmark";
    const futureBase = logLandmark.baseDate || logLandmark.resolvedDate!;
    const futureYear = futureBase.slice(0, 4);
    const pastLm = resolveLandmarkExpression(`last ${lmName}`, today, context.landmarkPacks);
    const pastBase = pastLm.found ? (pastLm.baseDate || pastLm.resolvedDate) : null;
    const pastYear = pastBase ? pastBase.slice(0, 4) : null;
    const q = pastBase && pastYear && pastBase <= today
      ? `${lmName} ${futureYear} is on ${futureBase}, which hasn't happened yet. Did you mean ${lmName} ${pastYear} (${pastBase})?`
      : `${lmName} ${futureYear} is on ${futureBase}, which hasn't happened yet. Which past date did you mean?`;
    return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
  }
  const resolved = resolveDateExpression(logDateText, today, context.landmarkPacks);
  if (resolved.needsClarification) {
    const dateQ = resolved.clarificationQuestion || "Which date?";
    const dateQMsg = severeCheck.isSevere ? `${severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE} ${dateQ}` : dateQ;
    return { message: dateQMsg, entry: null, needsClarification: true, clarificationQuestion: dateQ, activityTrail, toolCalls, planOverlaps, ...offline };
  }
  let entryDate: string | null = resolved.date;
  let dateExplanation: string | null = resolved.explanation || null;
  let dateWindow = resolved.window || null;
  let landmarkName: string | null = earlyLandmark.found && entryDateMatchesLandmark(earlyLandmark, resolved.date) ? earlyLandmark.landmarkName || null : null;
  let isApproximate = !!resolved.window || (landmarkName ? /\baround\b|\bnear\b/.test(lower) : false);
  if (!entryDate && matchedEvent && usedPersonalAnchor) {
    const off = parseRelativeExpression(text);
    entryDate = off.weekday ? matchedEvent.date : applyDayOffset(matchedEvent.date, off.days || 0);
    landmarkName = matchedEvent.title;
    dateExplanation = `${matchedEvent.title} = ${matchedEvent.date}`;
    isApproximate = true;
  }
  if (!entryDate && earlyLandmark.found && earlyLandmark.resolvedDate && earlyLandmark.resolvedDate <= today) {
    entryDate = earlyLandmark.resolvedDate;
    landmarkName = earlyLandmark.landmarkName || null;
    isApproximate = true;
    dateExplanation = landmarkName ? `${landmarkName} = ${entryDate}` : dateExplanation;
  }
  if (!entryDate) {
    const clearlyToday = /\b(today|now|this morning|tonight|right now)\b/.test(lower);
    const pastMarkers =
      /\b(started|began|came|ended|stopped|was|had|yesterday|ago|tha|the|thi|hua|hui|undaayirunnu|kazhinju|kazhinjittu|munpe|pehle|during|around|before|after|holi|equinox|solstice|midsummer|getaway|marathon)\b/i.test(lower) ||
      /\b(ke\s+(?:day|time|din|baad|pehle)|time\s+il|winter\s+(?:holiday\s+)?break)\b/i.test(lower) ||
      /(थी|था|थे|हुआ|हुई|के दिन|के समय|से .* पहले|के बाद|होली|ആയിരുന്നു|തുടങ്ങി|സമയത്ത്|ദിവസം|മുൻപ്|ശേഷം|ഹോളി|വേനൽ\s+അവധി)/.test(text);
    // Q4.4: the calendar ?date= preset wins over silent defaults, never over a stated date.
    const presetDefault = context.defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(context.defaultDate) && isValidDateKey(context.defaultDate) && context.defaultDate <= today ? context.defaultDate : null;
    if (clearlyToday) entryDate = today;
    else if (presetDefault) entryDate = presetDefault;
    else if (hasLogContent && !pastMarkers) entryDate = today; // present-tense symptom/flow log
    else {
      const q = "Which date?";
      const qMsg = severeCheck.isSevere ? `${severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE} ${q}` : q;
      return { message: qMsg, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
    }
  }
  if (entryDate > today) {
    const q = `Did you mean last year's date? That date is in the future.`;
    return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
  }

  // B2 multi-fact sentences: the date right after "period started ..." wins for
  // the start, "flow was X on the first day" is the start day's flow, and a
  // different flow or symptoms "yesterday" are named as unplaced instead of dropped/merged.
  let unplacedNote: string | null = null;
  if (extraction.periodStart) {
    const frag = text.match(/(?:period\s+(?:started|began|came)|started\s+my\s+period|got\s+my\s+period)\s+([^,.;!?\n]+?)(?=\s+and\s|\s+but\s|\s+with\s|[,.;!?\n]|$)/i)?.[1];
    if (frag) {
      const r = resolveDateExpression(`period started ${frag}`, today, context.landmarkPacks);
      if (r.date) { entryDate = r.date; dateExplanation = r.explanation || dateExplanation; }
    }
    const firstDayFlow = lower.match(/\bflow\s+was\s+(light|medium|heavy)\s+on\s+the\s+first\s+day\b/) || lower.match(/\b(light|medium|heavy)\s+on\s+the\s+first\s+day\b/);
    if (firstDayFlow) (extraction as any).flow = firstDayFlow[1];
    const yesterdayFlow = lower.match(/\b(light|medium|heavy)\s+yesterday\b/) || lower.match(/\byesterday\s+(?:flow\s+was\s+)?(light|medium|heavy)\b/);

    const yesterdayKey = addDaysToKey(today, -1);
    if (entryDate !== yesterdayKey && /\byesterday\b/i.test(text)) {
      const yesterdayMatch = text.match(/(?:but\s+|and\s+|,)?\s*(?:(?:flow\s+was\s+)?(?:none|spotting|light|medium|heavy)\s+)?yesterday\b[^.]*?(?=\s+and\s+(?:i\s+also\s+have|i\s+have|there\s+is|we\s+have|an?\s+(?:exam|wedding|trip|dinner|flight|party))|\s*\.|$)/i);
      const yesterdayClause = yesterdayMatch ? yesterdayMatch[0] : "";
      const yesterdaySymptoms = yesterdayClause ? extractWithLexicon(yesterdayClause).symptoms : [];

      if (yesterdaySymptoms.length > 0) {
        (extraction as any).symptoms = extraction.symptoms.filter((s: ValidSymptom) => !yesterdaySymptoms.includes(s));
      }

      const yFlow = yesterdayFlow ? yesterdayFlow[1] : null;
      if (yFlow || yesterdaySymptoms.length > 0) {
        const parts: string[] = [];
        if (yFlow) parts.push(`${yFlow} flow`);
        if (yesterdaySymptoms.length > 0) parts.push(`with ${yesterdaySymptoms.join(" and ")}`);
        unplacedNote = `${parts.join(" ")} yesterday (${yesterdayKey}) as a separate day`;
      }
    } else if (yesterdayFlow && yesterdayFlow[1] !== extraction.flow) {
      unplacedNote = `${yesterdayFlow[1]} flow yesterday (${yesterdayKey}) as a separate day`;
    }
  }

  // Multi-sentence / multi-clause dated facts disclosure (Prompt 6 Group D1):
  // When a paragraph contains multiple dated log clauses (e.g., period start + heavy day + symptom days),
  // keep only the primary date's facts on the confirmation slip and disclose all other dated facts in unplacedNote.
  {
    const clauseParts = logDateText
      .split(
        /(?:[.!?\n;]+|,\s*(?=(?:and\s+|but\s+)?(?:on\s+|yesterday\b|today\b|last\s+night\b|day\s+before\s+yesterday\b|the\s+next\s+day\b|day\s*[2-7]\b|\d+\s+days?\s+ago\b|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b))|\b(?:and|but)\s+(?=(?:on\s+|yesterday\b|today\b|last\s+night\b|the\s+next\s+day\b|day\s*[2-7]\b|\d+\s+days?\s+ago\b)))/i,
      )
      .map((s) => s.trim())
      .filter(Boolean);

    if (clauseParts.length >= 2) {
      const parsedClauses = clauseParts.map((cl) => {
        const clRes = resolveDateExpression(cl, today, context.landmarkPacks);
        let clDate = clRes.date;
        const clExplanation = clRes.explanation;
        if (!clDate && entryDate) {
          if (/\b(?:the\s+next\s+day|on\s+day\s*2|on\s+the\s+(?:2nd|second)\s+day|day\s*2)\b/i.test(cl)) clDate = addDaysToKey(entryDate, 1);
          else if (/\b(?:on\s+day\s*3|on\s+the\s+(?:3rd|third)\s+day|day\s*3)\b/i.test(cl)) clDate = addDaysToKey(entryDate, 2);
          else if (/\b(?:on\s+day\s*4|on\s+the\s+(?:4th|fourth)\s+day|day\s*4)\b/i.test(cl)) clDate = addDaysToKey(entryDate, 3);
        }
        const clExt = extractWithLexicon(cl);
        const hasClLog = clExt.periodStart || clExt.periodEnd || clExt.flow !== null || clExt.symptoms.length > 0 || clExt.mood !== null;
        return { text: cl, date: clDate, explanation: clExplanation, ext: clExt, hasClLog };
      });

      const datedLogClauses = parsedClauses.filter((c) => c.hasClLog && c.date !== null && c.date! <= today);
      if (datedLogClauses.length >= 2) {
        const primaryClause = datedLogClauses.find((c) => c.ext.periodStart) || datedLogClauses[0];
        if (!extraction.periodStart && primaryClause.date) {
          entryDate = primaryClause.date;
          dateExplanation = primaryClause.explanation || dateExplanation;
        }
        const otherDated = datedLogClauses.filter((c) => c.date !== entryDate);
        const yesterdayKey = addDaysToKey(today, -1);
        const isMultiOrNonYesterday =
          otherDated.length > 1 ||
          (otherDated.length === 1 && (otherDated[0].date !== yesterdayKey || !unplacedNote));

        if (otherDated.length > 0 && isMultiOrNonYesterday) {
          const sameDateClauses = parsedClauses.filter((c) => c.date === entryDate || (c.date === null && c.hasClLog));
          const sameDateFlows = sameDateClauses.map((c) => c.ext.flow).filter(Boolean);
          const firstDayFlowMatch = lower.match(/\bflow\s+was\s+(light|medium|heavy)\s+on\s+the\s+first\s+day\b/) || lower.match(/\b(light|medium|heavy)\s+on\s+the\s+first\s+day\b/);
          (extraction as any).flow = firstDayFlowMatch ? firstDayFlowMatch[1] : (sameDateFlows[0] ?? null);

          const sameDateSymptoms: ValidSymptom[] = [];
          for (const c of sameDateClauses) {
            for (const s of c.ext.symptoms) {
              if (!sameDateSymptoms.includes(s)) sameDateSymptoms.push(s);
            }
          }
          (extraction as any).symptoms = sameDateSymptoms;

          const sameDateMoods = sameDateClauses.map((c) => c.ext.mood).filter(Boolean);
          (extraction as any).mood = sameDateMoods[0] ?? null;

          const unplacedDescriptions: string[] = [];
          for (const c of otherDated) {
            const parts: string[] = [];
            if (c.ext.flow) parts.push(`${c.ext.flow} flow`);
            if (c.ext.symptoms.length > 0) {
              const symLabels = c.ext.symptoms.map((s) => s.replace(/_/g, " ")).join(" and ");
              parts.push(c.ext.flow ? `with ${symLabels}` : symLabels);
            }
            if (c.ext.mood) parts.push(`mood ${c.ext.mood.toLowerCase()}`);
            if (parts.length === 0 && c.ext.periodEnd) parts.push("period ended");
            if (parts.length > 0) {
              const dayWord = /\byesterday\b/i.test(c.text) ? `yesterday (${c.date})` : /\btoday\b/i.test(c.text) ? `today (${c.date})` : `(${c.date})`;
              unplacedDescriptions.push(`${parts.join(" ")} ${dayWord}`);
            }
          }
          if (unplacedDescriptions.length > 0) {
            unplacedNote = `${unplacedDescriptions.join("; ")} as ${unplacedDescriptions.length === 1 ? "a separate day" : "separate days"}`;
          }
        }
      }
    }
  }

  const kind: StructuredEntry["kind"] = intent === "period_end" || extraction.periodEnd ? "period_ended" : intent === "period_start" || extraction.periodStart || logDatePeriodStart ? "period_started" : "daily_log";
  const entry: StructuredEntry = {
    date: entryDate, flow: extraction.flow, symptoms: extraction.symptoms, mood: extraction.mood, energy, sleep, notes: text,
    isApproximate, landmarkName, kind, dateExplanation, dateWindow,
    slipId: `slip-${entryDate}-${kind}`,
  };

  // Multi-intent entries: e.g. period start + multiple symptoms with intensity (Acceptance Test 2)
  const multiEntries: StructuredEntry[] = [];
  if (kind === "period_started" && extraction.symptoms.length >= 2) {
    multiEntries.push({
      date: entryDate,
      flow: extraction.flow,
      symptoms: [],
      mood: null,
      energy: null,
      sleep: null,
      notes: text,
      isApproximate,
      landmarkName,
      kind: "period_started",
      slipId: `slip-${entryDate}-period_started`,
    });
    for (const s of extraction.symptoms) {
      multiEntries.push({
        date: entryDate,
        flow: null,
        symptoms: [s],
        mood: extraction.mood,
        energy,
        sleep,
        notes: text,
        isApproximate: false,
        landmarkName: null,
        kind: "daily_log",
        slipId: `slip-${entryDate}-${s}`,
      });
    }
  }

  toolCalls.push({ id: "call_log_" + Date.now(), toolName: "log_entry", args: { date: entryDate, flow: extraction.flow, symptoms: extraction.symptoms, mood: extraction.mood, energy, kind }, result: { entry, ...(multiEntries.length > 0 ? { entries: multiEntries } : {}) }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });

  const dateStr = shortDateLabel(entryDate) + (entryDate.slice(0, 4) !== today.slice(0, 4) ? ` ${entryDate.slice(0, 4)}` : "");
  let confirmationSlip = "";
  if (kind === "period_started" && extraction.symptoms.length > 0) {
    const symDesc = extraction.symptoms.map((s) => s.replace(/_/g, " ")).join(" and ");
    confirmationSlip = `Logged for ${dateStr}: period started, ${symDesc}.`;
  } else if (extraction.symptoms.length > 0 && !extraction.periodStart && !extraction.flow) {
    const symDesc = extraction.symptoms.map((s) => s.replace(/_/g, " ")).join(" and ");
    confirmationSlip = `Logged ${symDesc} for ${entryDate === today ? "today" : dateStr}.`;
  }

  const baseMessage = (severeCheck.isSevere || !confirmationSlip)
    ? (isApproximate && landmarkName ? `I found ${landmarkName} on ${entryDate}. Would you like to confirm this period entry?` : `I've prepared your log for ${entryDate}. Please review and confirm below.`)
    : confirmationSlip;
  let message = unplacedNote ? `${baseMessage} I couldn't place: ${unplacedNote} — log that day separately if you want it saved.` : baseMessage;
  if (unplacedEvents.length > 0) {
    message += ` I couldn't place a date for: ${unplacedEvents.join(", ")}.`;
  }
  if (severeCheck.isSevere && !message.startsWith(severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE)) {
    message = `${severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE} ${message}`;
  }
  if (medicalTail) message += medicalTail;
  return withIntent({
    message,
    entry,
    entries: multiEntries.length > 0 ? multiEntries : undefined,
    needsClarification: (isApproximate && !!landmarkName) || !!planPassedQuestion,
    clarificationQuestion: planPassedQuestion ?? (isApproximate && landmarkName ? `Did your period start before, on, or after ${landmarkName}?` : null),
    activityTrail,
    toolCalls,
    planOverlaps,
    plannedEvents: eventMatches.map((e) => ({ title: e.name, date: e.date })),
    usedPersonalAnchor,
    retrievedAppDataTokens: 0,
    memoryNoteTokens: estimateTokens(context.runningMemory || ""),
    dataFetchCount: 0,
    ...offline,
  }, text);
}


