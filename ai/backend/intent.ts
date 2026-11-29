import { checkMedicalAdviceGuardrail, checkSevereSymptomEscalation } from "./guardrail";
import { normalizeSpeech, stripConversationalNoise, detectConversational } from "./speechNorm";

export type Intent =
  | "period_start"
  | "period_end"
  | "daily_log"
  | "plan_event"
  | "correction"
  | "medical_question"
  | "own_data_question"
  | "own_events_question"
  | "other";

export type ReasoningIntent =
  | "logging"
  | "correction"
  | "date_question"
  | "pattern_question"
  | "history_question"
  | "multi_intent"
  | "general_chat";
const OWN_EVENTS_TOPIC_SRC =
  "exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|birthday|anniversary|deadline|meeting|travel|holiday|shaadi|sangeet|dentist|doctor|checkup|concert|class|seminar|session";
const OWN_EVENTS_MONTH_SRC =
  "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
const OWN_EVENTS_DATE_HINT_RE = new RegExp(
  "\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:" +
    OWN_EVENTS_MONTH_SRC +
    ")|(?:" +
    OWN_EVENTS_MONTH_SRC +
    ")\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+\\d{4})?\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b",
  "i",
);
const TEMPORAL_REFERENCE_RE = new RegExp(
  OWN_EVENTS_DATE_HINT_RE.source +
    "|\\b(?:today|tomorrow|tonight|yesterday|this|next|last)\\s+(?:morning|afternoon|evening|night|day|week|weekend|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b" +
    "|\\bthis\\s+coming\\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b" +
    "|\\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b",
  "i",
);
// Log content belongs to the logging pipeline, not to calendar questions.
const OWN_EVENTS_LOG_CUE_RE =
  /\bperiods?\s+(?:started|ended|began|came|stopped|finished)\b|\b(?:flow|cramps?|headaches?|nausea|fatigue|bloating|spotting|bleeding|back\s+pain|mood|tender|acne|cravings|insomnia)\b|\benergy\s*(?:is|level|:)?\s*[1-5]\b|\b(?:slept|sleep)\b/i;

export const CALENDAR_ACTIVITY_WORDS = ["yoga", "gym", "run", "running", "swim", "swimming", "workout", "practice", "training", "walk", "walking", "cycling", "pilates", "dance", "dancing", "meditation", "exercise"] as const;
export const EVENT_WORDS = ["exam", "wedding", "trip", "interview", "party", "flight", "vacation", "marathon", "race", "conference", "presentation", "holiday", "travel", "plan", "planning", "dinner", "meeting", "appointment", "birthday", "anniversary", "concert", "class", "session", "lesson", "seminar", "lecture", "rehearsal", "workshop", "dentist", "event", "events", ...CALENDAR_ACTIVITY_WORDS];
const LOG_WORDS = ["flow", "symptom", "symptoms", "cramps", "cramp", "headache", "backache", "bloating", "fatigue", "tired", "mood", "energy", "slept", "sleep", "spotting", "bleeding", "period", "log", "dizzy", "dizziness", "nausea", "nauseous", "acne", "cravings", "insomnia", "anxious", "anxiety", "tender", "दर्द", "थकान", "सिरदर्द", "ತಲೆನೋವು", "தலைவலி", "തലവേദന"];

export const LAST_CYCLE_PATTERNS = [
  /\bhow\s+long\s+(?:was|is)\s+my\s+(?:last|previous|most\s+recent)\s+cycle\b/i,
  /\b(?:length\s+of|how\s+many\s+days\s+(?:was|were\s+in))\s+my\s+(?:last|previous)\s+cycle\b/i,
  /\bmy\s+(?:last|previous)\s+cycle(?:'s)?\s+length\b/i,
];
export const DAYS_UNTIL_PATTERNS = [
  /\bhow\s+(?:many\s+days|long)\s+(?:until|till|til|before|to)\s+my\s+(?:next\s+)?period\b/i,
  /\bdays\s+(?:left\s+)?(?:until|till|til|to)\s+my\s+(?:next\s+)?period\b/i,
  /\bhow\s+soon\s+(?:is|will)\s+my\s+(?:next\s+)?period\b/i,
];
export const GUARANTEE_PATTERNS = [
  /\b(?:is|are)\s+(?:that|this|it|those|these|the)\s*(?:date|dates|prediction|estimate|window)?\s+(?:guaranteed|certain|exact|definite|sure|accurate|reliable|100%)\b/i,
  /\bhow\s+(?:accurate|reliable|sure|certain|exact)\s+is\s+(?:that|this|it|the\s+(?:prediction|estimate|date|window))\b/i,
  /\bcan\s+i\s+(?:rely|count)\s+on\s+(?:that|this|it|the\s+(?:prediction|estimate|date))\b/i,
  /\bis\s+(?:that|this|it)\s+a\s+guarantee\b/i,
];
export const SYMPTOM_HISTORY_PATTERNS = [
  /\b(?:have|did)\s+i\s+(?:ever\s+)?(?:had|have|get|got|experienced?|felt|feel|logged|log)\b[^?.!]*\b(?:before|previously|last\s+(?:cycle|period|time|month)|earlier|ever)\b/i,
  /\bhave\s+i\s+experienced\s+(?:this|that|these|those)\s+before\b/i,
];
export function isSymptomPatternQuestion(text: string): boolean {
  const t = normalizeSpeech(text).trim();
  if (SYMPTOM_HISTORY_PATTERNS.some((pattern) => pattern.test(t))) return true;
  return /\b(?:symptoms?|cramps?|headaches?|nausea|fatigue|bloating|pain)\b/i.test(t) &&
    /\b(?:pattern|repeat(?:ed|ing)?|recurring|frequent|often|usual|trend|most|common)\b/i.test(t) &&
    isQuestionOrInquiry(t);
}
export const LAST_PERIOD_PATTERNS = [
  /\bwhen\s+(?:did|was|is)\s+my\s+last\s+period(?:\s+start)?\b/i,
  /\bwhen\s+my\s+last\s+period\s+(?:was|started)\b/i,
  /\blast\s+period\s+start\b/i,
  /\bwhen\s+(?:is|was|did)\s+(?:the\s+)?last\s+time\s+(?:i\s+(?:had|got|started)\s+(?:a|my)?\s*period|my\s+period\s+(?:was|started|happened))\b/i,
  /\b(?:what\s+was\s+the\s+)?last\s+time\s+i\s+(?:had|got|started)\s+(?:a|my)?\s*period\b/i,
  /\bwhen\s+did\s+i\s+(?:last\s+(?:have|get|start)|have\s+my\s+last)\s+(?:a\s+|my\s+)?period\b/i,
  /\bwhen\s+was\s+(?:the\s+)?last\s+period\b/i,
  /\blast\s+time\s+(?:i\s+had\s+)?(?:a\s+|my\s+)?period\b/i,
];
const OWN_DATA_PATTERNS = [
  /\bwhat(?:'s|\s+is)\s+my\s+(?:average|avg)\s+cycle\b/i,
  /\bmy\s+(?:average|avg)\s+cycle\b/i,
  /\bhow\s+long\s+are\s+my\s+periods\b/i, /\bhow\s+long\s+do\s+my\s+periods\s+last\b/i,
  /\bhow\s+long\s+are\s+my\s+cycles\b/i,
  /\bwhen\s+is\s+my\s+next\s+period\b/i, /\bmy\s+next\s+period\b/i,
  /\b(?:longest|shortest)\s+(?:cycle|period)\b/i,
  /\bhow\s+many\s+(?:cycles|periods)\s+have\s+i\s+logged\b/i,
  ...LAST_PERIOD_PATTERNS,
  /\bdid\s+i\s+log\s+anything\s+in\s+[a-z]+\b/i,
  /\bis\s+\d+\s*days?\s+normal\s+for\s+me\b/i,
  /\bis\s+my\s+cycle\s+regular\b/i, /\bshow\s+(?:me\s+)?my\s+(?:logged\s+)?cycles\b/i,
  // Prompt 13 Group 8: deterministic own-data answers (no model call).
  ...LAST_CYCLE_PATTERNS, ...DAYS_UNTIL_PATTERNS, ...GUARANTEE_PATTERNS, ...SYMPTOM_HISTORY_PATTERNS,
  /\b(?:what|which|show|list|tell)\b[^?.!]*\b(?:log|logged|record|recorded|entry|entries|history)\b[^?.!]*\b(?:week|month|days?|today|yesterday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i,
];
export function isHistoryWindowQuestion(text: string): boolean {
  const t = normalizeSpeech(text).trim();
  if (/\b(?:how\s+(?:was|were|did)|what\s+(?:was|were))\b/i.test(t) && /\b(?:feel|feeling|felt|mood|energy|symptoms?)\b/i.test(t) && /\b(?:yesterday|today|week|month|days?)\b/i.test(t)) return true;
  return /\b(?:what|which|show|list|tell)\b[^?.!]*\b(?:logs?|logged|records?|recorded|entry|entries|history)\b/i.test(t) &&
    /\b(?:week|month|days?|today|yesterday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(t);
}
export function isOwnDataQuestion(text: string): boolean {
  const t = normalizeSpeech(text).trim(); if (!t) return false;
  return isHistoryWindowQuestion(t) || OWN_DATA_PATTERNS.some((p) => p.test(t));
}

export function isQuestionOrInquiry(text: string): boolean {
  const t = normalizeSpeech(text).trim();
  if (!t) return false;
  if (t.endsWith("?")) return true;
  const clean = t.replace(/^(?:yo+|hey+|hi+|hello+|sup|howdy|so|well|damn|pls|please|okay|ok|bro|bitch|dude)\b[\s,]*/i, "").trim();
  return /^(?:when|what|how|where|why|who|is|are|am\s+i|was|were|do\s+(?:i|you|we)|did\s+(?:i|you|we)|does\s+(?:it|this)|have\s+(?:i|you|we)|has\s+(?:it|this)|had\s+(?:i|you)|can\s+(?:i|you)|could\s+(?:i|you)|will\s+(?:i|you|it|my)|would\s+(?:it|this)|check\s+(?:if|whether|my|calendar|schedule)|see\s+(?:if|whether)|find\s+(?:if|out)|tell\s+me|show|list|explain|look\s+up)\b/i.test(clean);
}

const CALENDAR_DATE_RE = /\b(?:today|tomorrow|yesterday|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}|20\d{2}-\d{2}-\d{2})\b/i;
const CALENDAR_CLOCK_RE = /\b(?:at\s+)?(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)\b|\b(?:at\s+)?(?:[01]?\d|2[0-3]):[0-5]\d\b|\b(?:at\s+)?(?:1[0-2]|0?[1-9])\s+(?:in\s+the\s+)?(?:morning|afternoon|evening|night)\b|\b(?:morning|afternoon|evening|night)\b[^.?!]{0,50}\bat\s+(?:1[0-2]|0?[1-9])\b/i;
const CALENDAR_COMMAND_RE = /\b(?:add|schedule|book|create|plan|put\s+down|put\s+(?:it|this|that)\s+(?:on|in)|set\s+up)\b/i;
const CALENDAR_FILLER_RE = /\b(?:please|can|could|you|add|schedule|book|create|plan|put|down|set|up|it|this|that|to|on|in|my|the|a|an|calendar|agenda)\b/gi;

/** A timed dated creation with a real title phrase is a calendar event even
 * when its activity noun is new to Feather. Creation grammar supplies intent;
 * it does not depend on a growing list of activity names. */
export function isTimedCalendarCreation(text: string): boolean {
  if (!CALENDAR_DATE_RE.test(text) || !CALENDAR_CLOCK_RE.test(text) || !CALENDAR_COMMAND_RE.test(text)) return false;
  if (/\b(?:period\s+(?:started|began|came)|started\s+my\s+period|got\s+my\s+period)\b/i.test(text)) return false;
  const explicitCalendarTarget = /\b(?:to|on)\s+(?:my\s+)?(?:calendar|agenda)\b/i.test(text);
  if (!explicitCalendarTarget && /\b(?:log|record|track|note)\s+(?:my\s+)?(?:period|cramps?|headaches?|nausea|fatigue|bloating|bleeding|spotting)\b/i.test(text)) return false;
  const date = CALENDAR_DATE_RE.exec(text);
  const titlePrefix = date ? text.slice(0, date.index) : "";
  const titleWords = titlePrefix.toLowerCase().replace(CALENDAR_FILLER_RE, " ").match(/[a-z][a-z'-]*/g) || [];
  return titleWords.length > 0;
}

/** Deterministic intent classifier. Intent first: no loggable content -> no log slip. */
export function classifyIntent(text: string, hasPendingEntry: boolean = false): Intent {
  const norm = normalizeSpeech(text);
  const lower = ` ${norm.toLowerCase().trim()} `;
  if (checkMedicalAdviceGuardrail(norm).isRefusal) return "medical_question";
  if (isOwnDataQuestion(norm)) return "own_data_question";
  if (isOwnEventsQuestion(norm)) return "own_events_question";
  if (
    (hasPendingEntry && !isTimedCalendarCreation(norm) && /\b(change|make it|actually|remove|add|instead|no,|correction|update|move|shift|reschedule|push|bring)\b/.test(lower)) ||
    /\b(move|shift|reschedule|change|update|push|bring)\b/.test(lower)
  ) return "correction";
  if (/\bperiod\s+(is\s+)?late\b|\blate\s+period\b|\bmissed\s+(my\s+)?period\b/.test(lower) && !/started|flow|log/.test(lower)) return "other";
  const hasEvent = EVENT_WORDS.some((w) => new RegExp(`\\b${w}\\b`, "i").test(lower));
  const hasLog = LOG_WORDS.some((w) => lower.includes(w)) || /\benergy\s*[1-5]\b/.test(lower) || checkSevereSymptomEscalation(norm).isSevere;
  const hasDate = /\b(?:today|tomorrow|yesterday|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|20\d{2}-\d{2}-\d{2})\b/i.test(norm);
  const hasTime = /\b(?:at\s+)?(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)\b|\b(?:at\s+)?(?:[01]?\d|2[0-3]):[0-5]\d\b|\b(?:at\s+)?(?:1[0-2]|0?[1-9])\s+(?:in\s+the\s+)?(?:morning|afternoon|evening|night)\b|\b(?:morning|afternoon|evening|night)\b[^.?!]{0,50}\bat\s+(?:1[0-2]|0?[1-9])\b/i.test(norm);
  const hasCalendarAction = /\b(?:add|schedule|book|create|plan|put\s+down|set\s+up)\b/i.test(norm);
  const namesPeriodStart = /\b(?:period\s+(?:started|began|came)|started\s+my\s+period|got\s+my\s+period)\b/i.test(norm);
  // An explicitly timed, dated activity booking is a calendar action even if
  // the utterance also contains conversational filler or a symptom-like word.
  if (isTimedCalendarCreation(norm) || (hasEvent && hasDate && hasTime && hasCalendarAction && !namesPeriodStart)) return "plan_event";
  if (hasEvent && !hasLog) return "plan_event";
  if (/\bperiod\s+(ended|stopped|finished)\b|\bflow\s+stopped\b/.test(lower)) return "period_end";
  if (/\bperiod\s+(started|began|came)\b|\bstarted\s+my\s+period\b|\bgot\s+my\s+period\b/.test(lower)) return "period_start";
  if (hasLog) return "daily_log";
  if (hasEvent) return "plan_event";
  return "other";
}

/**
 * One reasoning-level router shared by client context selection and the agent.
 * It composes domain intent, question semantics, conversational meaning and
 * prior-turn state. Clause classification handles novel multi-intent phrasing
 * without adding sentence-specific cases here.
 */
export function classifyReasoningIntent(
  text: string,
  context: { hasPendingTarget?: boolean; hasCalendarContext?: boolean; resolvingEventChoice?: boolean } = {},
): ReasoningIntent {
  const normalized = normalizeSpeech(text).trim();
  if (!normalized) return "general_chat";
  if (isHistoryWindowQuestion(normalized) && !/\b(?:and|also|then)\b/i.test(normalized)) return 'history_question';

  // A new read must not inherit an unanswered editing question's data slice.
  if (context.resolvingEventChoice && !isQuestionOrInquiry(normalized) && !/\b(?:log|record|add|create|schedule|book|tell|show)\b/i.test(normalized)) return "correction";
  // A conversational discourse marker ("no", "actually", "wait") can open a
  // real correction. When an editable target exists, domain meaning outranks
  // the social surface form so the target slice is still fetched and budgeted.
  if (context.hasPendingTarget && classifyIntent(normalized, true) === "correction") return "correction";
  const namesEditableValue = TEMPORAL_REFERENCE_RE.test(normalized) ||
    /\b(?:\d{1,2}(?:st|nd|rd|th)|light|medium|heavy|spotting|none|flow|date|title|symptoms?|mood|energy|sleep)\b/i.test(normalized);
  const startsNewRecord = /\b(?:add|create|schedule|book|log|record|new\s+entry|new\s+event)\b/i.test(normalized);
  if (context.hasPendingTarget && namesEditableValue && !startsNewRecord && !isQuestionOrInquiry(normalized)) return "correction";
  const conversation = detectConversational(normalized);
  if (conversation.isConversational) return "general_chat";

  const clauses = normalized
    .split(/(?:[,;]+|\s+(?:and|but|also|then)\s+)/i)
    .map((part) => part.trim())
    .filter(Boolean);
  const parts = clauses.length > 1 ? clauses : [normalized];
  const partIntents = parts.map((part) => classifyIntent(part, Boolean(context.hasPendingTarget)));
  const hasLogAction = partIntents.some((intent) => intent === "period_start" || intent === "period_end" || intent === "daily_log");
  const hasEventAction = partIntents.some((intent) => intent === "plan_event");
  const hasMedicalQuestion = partIntents.some((intent) => intent === "medical_question");
  const hasCorrection = partIntents.some((intent) => intent === "correction") || classifyIntent(normalized, Boolean(context.hasPendingTarget)) === "correction";
  const asksCalendar = isOwnEventsQuestion(normalized, Boolean(context.hasCalendarContext));
  const asksHistory = isOwnDataQuestion(normalized);
  const asksHistoryWindow = isHistoryWindowQuestion(normalized);
  const asksAnything = isQuestionOrInquiry(normalized);
  const hasTemporalReference = TEMPORAL_REFERENCE_RE.test(normalized);
  const asksPersonalDomainQuestion = asksAnything && hasLogAction;
  const hasMultipleSpeechActs = parts.length > 1 && parts.some(isQuestionOrInquiry) && parts.some((part) => {
    const intent = classifyIntent(part, Boolean(context.hasPendingTarget));
    return intent === "period_start" || intent === "period_end" || intent === "daily_log" || intent === "plan_event";
  });

  if (asksHistoryWindow && !hasMultipleSpeechActs) return "history_question";
  if (hasCorrection && context.hasPendingTarget) return "correction";
  if (hasMultipleSpeechActs) return "multi_intent";
  if (hasCorrection) return "correction";
  if (asksHistoryWindow) return "history_question";
  if (asksHistory) return "pattern_question";
  if (asksCalendar) return "date_question";
  if (asksPersonalDomainQuestion) return "pattern_question";
  if (asksAnything && hasTemporalReference && !hasMedicalQuestion) return "date_question";
  if (!asksAnything && (hasLogAction || hasEventAction || hasTemporalReference)) return "logging";
  if (asksAnything) return "general_chat";
  return "general_chat";
}
const OWN_EVENTS_CALENDAR_Q_RES = [
  /\bis\s+there\s+any\b/i,
  /\bare\s+there\s+any\b/i,
  /\bis\s+there\s+anything\b/i,
  /\bdo\s+i\s+have\b/i,
  /\bhave\s+i\s+got\b/i,
  /\b(?:do\s+i\s+have|i\s+have|have\s+i|got|have\s+we)\s+(?:any\s+)?(?:events?|plans?|exams?|weddings?|trips?|flights?|appointments?|schedule|commitments?)\b/i,
  /\bany\s+(?:events?|plans?|exams?|weddings?|trips?|flights?|appointments?|commitments?)\s+(?:coming|scheduled|planned|in|on|for|soon|ahead)?\b/i,
  /\b(?:events?|plans?|appointments?)\s+coming(?:\s+up)?\b/i,
  /\b(?:what|which)\s+(?:events?|plans?|appointments?)\b/i,
  /\bcheck\s+(?:if\s+(?:there\s+are|i\s+have)\s+)?(?:any\s+)?(?:events?|calendar|plans?|schedule|appointments?)\b/i,
  /\b(?:have|got)\s+any\s+(?:events?|plans?|appointments?)\b/i,
  /\b(?:what|how)\s+about\s+(?:next|this|in\s+[a-z]+|\d{4}|tomorrow|yesterday|the\s+weekend)\b/i,
  /\bany(?:thing)?\s+(?:next\s+(?:year|month|week)|this\s+(?:year|month|week)|in\s+(?:[a-z]+|\d{4})|\d{4}|planned|scheduled|coming\s+up|soon)\b/i,
  /\b(?:events?|plans?|exams?|appointments?)\s+(?:next\s+(?:year|month|week)|this\s+(?:year|month|week)|in\s+(?:[a-z]+|\d{4})|\d{4})\b/i,
  /\bwhat\s+(?:do\s+i\s+have|is\s+happening|is\s+planned|does\s+my\s+schedule\s+look\s+like)\s+(?:next\s+(?:year|month|week)|this\s+(?:year|month|week)|in\s+(?:[a-z]+|\d{4})|\d{4}|tomorrow)?\b/i,
  /\b(?:do\s+i\s+have|have\s+i\s+got)\s+anything\b/i,
  /\bwhat(?:'s|\s+is)\s+(?:on\s+my\s+(?:calendar|agenda|schedule)|coming(?:\s+up)?)\b/i,
  /\bwhat(?:\s+(?:the\s+(?:hell|fuck)|on\s+earth))?(?:'s|\s+is)?\s+(?:on\s+my\s+(?:calendar|agenda|schedule)|coming(?:\s+up)?)\b/i,
  /\bon\s+my\s+(?:calendar|agenda|schedule)\b/i,
  /\bwhat\s+do\s+i\s+have\b/i,
  /\bwhat\s+is\s+on\s+my\s+(?:calendar|agenda|schedule)\b/i,
  /\bis\s+my\s+(?:calendar|schedule)\s+(?:free|clear|busy)\b/i,
  /\bwhen\s+is\s+my\b/i,
  /\bwhen's\s+my\b/i,
  new RegExp(`\\bwhen\\s+(?:is|are)\\s+(?:the\\s+|my\\s+|our\\s+|an?\\s+)?(?:${OWN_EVENTS_TOPIC_SRC})s?\\b`, "i"),
  /\bhow\s+many\s+events\b/i,
  /\bcalendar\s+mein\s+kya\s+hai\b/i,
  /\bkab\s+hai\b/i,
];

const OWN_EVENTS_OVERLAP_WORD_RE = /\b(clash(?:es|ed|ing)?|overlap(?:s|ped|ping)?|coincid(?:e|es|ing)|during)\b/i;

/** Q4.1: overlap questions about a stored event ("will my period clash with
 * my exam", "does my wedding overlap my period"). No date: dated phrases
 * belong to the event-creation path. */
export function isOverlapQuestion(text: string): boolean {
  const norm = normalizeSpeech(text);
  if (OWN_EVENTS_DATE_HINT_RE.test(norm)) return false;
  return (
    /\bperiod\b/i.test(norm) &&
    OWN_EVENTS_OVERLAP_WORD_RE.test(norm) &&
    new RegExp("\\b(" + OWN_EVENTS_TOPIC_SRC + ")s?\\b", "i").test(norm)
  );
}

/**
 * Checks whether the message is a calendar or event question.
 * Supports follow-ups using conversation context (e.g. "what about next year?", "and December?").
 */
export function isOwnEventsQuestion(text: string, hasCalendarContext: boolean = false): boolean {
  const norm = normalizeSpeech(text).trim();
  if (OWN_EVENTS_LOG_CUE_RE.test(norm)) return false;
  // Imperative event creation requests (even with polite framing like "can you schedule...") belong to Plan Around It
  if (/\b(?:can\s+(?:you|u)|could\s+(?:you|u)|please|i\s+want\s+to|help\s+me)\s+(?:schedule|add|log|book|create|put\s+down|record|set\s+up)\b/i.test(norm)) {
    return false;
  }
  if (/^\s*(?:schedule|add|log|book|create|put\s+down|record|set\s+up)\b/i.test(norm)) {
    return false;
  }
  // Dated overlap questions belong to Plan Around It
  if (OWN_EVENTS_DATE_HINT_RE.test(norm) && OWN_EVENTS_OVERLAP_WORD_RE.test(norm) && /\bperiod\b/i.test(norm)) {
    return false;
  }
  if (isOverlapQuestion(norm)) return true;

  // Follow-up resolution: if previous turn discussed calendar/events, follow-up temporal queries inherit calendar context
  if (hasCalendarContext) {
    if (/^(?:what\s+about|how\s+about|and(?:\s+what\s+about)?|anything(?:\s+(?:in|for|on|about))?|what\s+of)\b/i.test(norm)) return true;
    if (/^(?:next\s+(?:year|month|week)|this\s+(?:year|month|week)|in\s+[a-z]+|\d{4}|tomorrow|yesterday)\b/i.test(norm)) return true;
  }

  // Pure creation phrases with an explicit date belong to Plan Around It (e.g. "exam on Nov 20"),
  // unless there is question framing or inquiry words (e.g. "do I have an exam on Nov 20?").
  const hasQuestionFraming = isQuestionOrInquiry(norm) || /\b(?:any|check|look\s+up|see\s+if)\b/i.test(norm);
  if (OWN_EVENTS_DATE_HINT_RE.test(norm) && !hasQuestionFraming) {
    return false;
  }

  // A question about what is happening, availability, or busyness on a named
  // date is a calendar read even when the user never says "calendar" or names
  // an event type. This gate runs before event extraction, so read questions
  // can never become new events.
  if (
    OWN_EVENTS_DATE_HINT_RE.test(norm) &&
    hasQuestionFraming &&
    /\b(?:happening|going\s+on|scheduled|planned|plans?|free|available|availability|busy|booked|clear|open|anything)\b/i.test(norm)
  ) {
    return true;
  }

  // General inquiry check
  if (OWN_EVENTS_CALENDAR_Q_RES.some((p) => p.test(norm))) return true;

  // General temporal inquiry: a genuine question plus a concrete date/window
  // is a read, regardless of which verb the speaker uses ("lands", "fits",
  // "falls", etc.). Logging cues and imperative creation were excluded above.
  if (hasQuestionFraming && (TEMPORAL_REFERENCE_RE.test(norm) || /\b(?:today|tomorrow|yesterday|tonight)\b/i.test(norm) || new RegExp(`\\b(?:${OWN_EVENTS_MONTH_SRC})\\b`, 'i').test(norm))) return true;

  // General questions asking about schedule, calendar, or upcoming plans
  if (hasQuestionFraming) {
    if (/\b(?:calendar|schedule|agenda|events?|plans?|appointments?|commitments?)\b/i.test(norm)) return true;
    if (new RegExp("\\b(" + OWN_EVENTS_TOPIC_SRC + ")s?\\b", "i").test(norm) && /\b(?:on|in|when|what|is|are|coming|have|got)\b/i.test(norm)) {
      return true;
    }
  }

  return false;
}

