// Feather Selective Memory & Token Budget Engine
// Implements hard context budget (~2,000 tokens max of retrieved app data).
// Classifies message intent before fetching and fetches only the narrow slice needed.

import type { AgentContext, StructuredEntry } from "../../../ai/backend/agent";
import { classifyReasoningIntent, isOverlapQuestion, isSymptomPatternQuestion, isQuestionOrInquiry, isOwnDataQuestion } from "../../../ai/backend/intent";
import { resolveUpcomingCalendarDate } from "../../../ai/backend/dateArithmetic";
import { resolveDateWindow } from "../../../ai/backend/dateWindow";
import { estimateTokens } from "./chatPersistence";
import { registerOrFindSymptom } from "./customSymptoms";
import { dayDifference, addDays, type PeriodRecord } from "./periodEngine";
import { todayLocal } from "./localDate";
import { recentEventReferences, referencedEvents } from '../../../ai/backend/eventReference';

export type MessageIntent =
  | "logging"
  | "correction"
  | "date_question"
  | "pattern_question"
  | "history_question"
  | "multi_intent"
  | "general_chat";

export interface SelectiveContextResult {
  context: AgentContext;
  intent: MessageIntent;
  retrievedAppDataTokens: number;
  memoryNoteTokens: number;
  dataFetchCount: number;
}

// In-session cache for prediction windows and calendar events
const sessionPredictionCache = new Map<string, any>();
const sessionEventCache = new Map<string, any>();

export function clearSessionCache(): void {
  sessionPredictionCache.clear();
  sessionEventCache.clear();
}

/** Resolves an event reference by title-token overlap. It returns every
 * equally best match so ambiguity is preserved instead of guessed away. */
export function findReferencedEvents<T extends { title: string }>(text: string, events: T[]): T[] {
  const spoken = new Set(normalizeForReference(text));
  let best = 0;
  let matches: T[] = [];
  for (const event of events) {
    const titleTokens = normalizeForReference(event.title);
    const score = titleTokens.filter((token) => spoken.has(token)).length;
    if (score > best) { best = score; matches = [event]; }
    else if (score > 0 && score === best) matches.push(event);
  }
  return best > 0 ? matches : [];
}

function normalizeForReference(value: string): string[] {
  return String(value || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 2 && !/^(?:the|and|for|with|fictional|demo)$/.test(token));
}

/**
 * Classifies the user's message intent upfront before fetching any data.
 */
export function classifyMessageIntent(text: string): MessageIntent {
  return classifyReasoningIntent(text) as MessageIntent;
}

/**
 * Extracts a target date (YYYY-MM-DD) from a message if one is named.
 */
export function extractTargetDateFromMessage(
  text: string,
  today: string
): string | null {
  return resolveUpcomingCalendarDate(text, today).date;
}

/**
 * Builds a selective context tailored strictly to the message intent.
 * Hard cap: <= 2,000 tokens of retrieved app data.
 */
export function buildSelectiveContext(options: {
  promptText: string;
  allPeriods: Array<{ startDate: string; endDate?: string | null }>;
  allLogs: Array<{ logDate: string; flow?: any; symptoms?: string[]; mood?: any; notes?: any }>;
  allEvents: Array<{ id?: string; title: string; date: string; time?: string; endDate?: string | null }>;
  cycleStats?: {
    avgCycleLength: number;
    avgPeriodLength: number;
    lastPeriodStart?: string | null;
    earliestNextDate?: string | null;
    latestNextDate?: string | null;
    nextPeriodDate?: string | null;
  };
  pendingEntry?: StructuredEntry | null;
  pendingEntries?: StructuredEntry[];
  pendingEvents?: Array<{ id?: string; title: string; date: string; time?: string; endDate?: string | null }>;
  recentEntries?: StructuredEntry[];
  runningMemory?: string;
  today?: string;
  openQuestion?: string | null;
  previousAssistantMessage?: string | null;
  conversationHistory?: Array<{ role: string; content: string }>;
}): SelectiveContextResult {
  const {
    promptText,
    allPeriods,
    allLogs,
    allEvents,
    cycleStats,
    pendingEntry,
    pendingEntries,
    pendingEvents,
    recentEntries = [],
    runningMemory = "",
    today = todayLocal(),
    openQuestion = null,
    previousAssistantMessage = null,
  } = options;

  const continuingEventCorrection = Boolean(openQuestion && /which\s+event|event\s+should\s+i\s+change|what\s+(?:date|time)\s+should\s+i\s+use\s+for/i.test(openQuestion));
  const hasCalendarContext = Boolean(
    (openQuestion && /calendar|event|plan|schedule/i.test(openQuestion)) ||
    (previousAssistantMessage && /calendar|event|plan|scheduled|on\s+[A-Z][a-z]{2}\s+\d/i.test(previousAssistantMessage))
  );
  let intent = classifyReasoningIntent(promptText, {
    hasPendingTarget: Boolean(pendingEntry || pendingEntries?.length || pendingEvents?.length || referencedEvents(promptText, allEvents).length),
    hasCalendarContext,
    resolvingEventChoice: continuingEventCorrection,
  }) as MessageIntent;
  // A saved, explicitly named event is an editable target even after its preview
  // has been confirmed. Only reconsider unresolved intent, never a new creation.
  if (intent === 'general_chat' && referencedEvents(promptText, allEvents).length && classifyReasoningIntent(promptText, { hasPendingTarget: true }) === 'correction') intent = 'correction';
  if ((intent === 'general_chat' || (intent === 'correction' && /^\s*(?:what|when|where|which)\b/i.test(promptText))) && isQuestionOrInquiry(promptText) && !isOwnDataQuestion(promptText) && referencedEvents(promptText, allEvents).length) intent = 'date_question';
  let retrievedAppDataTokens = 0;
  let dataFetchCount = 0;

  const baseContext: AgentContext = {
    currentDate: today,
    runningMemory,
    pendingEvents,
    hasCalendarContext,
  };

  const memoryNoteTokens = estimateTokens(runningMemory);

  switch (intent) {
    case "logging": {
      // Intent: Logging only -> ZERO history fetches!
      // Only the message itself is needed to parse and log the entry.
      baseContext.periods = [];
      baseContext.logs = [];
      baseContext.events = [];
      baseContext.cycleStats = undefined;
      baseContext.pendingEntry = pendingEntry ?? null;
      retrievedAppDataTokens = 0;
      dataFetchCount = 0;
      break;
    }

    case "correction": {
      // A correction must receive exactly the kind of object it can edit. Event
      // corrections get calendar events and no cycle-entry target; log-entry
      // corrections get recent entries and no calendar target. This prevents a
      // date correction after an event from mutating a menstrual log.
      const previousEventMention = recentEventReferences(allEvents, options.conversationHistory || [], previousAssistantMessage).length > 0;
      const mentionsEventTitle = findReferencedEvents(promptText, allEvents).length > 0;
      const namesLogTarget = /\b(?:entry|log|note|flow|symptom|cramp|headache|period|mood|energy)\b/i.test(promptText);
      // An explicitly named calendar event outranks an unrelated pending cycle
      // slip left on screen. Otherwise the stale slip can absorb an event date
      // correction and turn it into a menstrual entry.
      const explicitLogTarget = namesLogTarget || (Boolean(pendingEntry) && !mentionsEventTitle && !previousEventMention && !(pendingEvents && pendingEvents.length));
      const eventCorrection = !explicitLogTarget && Boolean(
        (pendingEvents && pendingEvents.length > 0) ||
        continuingEventCorrection ||
        mentionsEventTitle ||
        previousEventMention
      );

      const targetEntries = (pendingEntries && pendingEntries.length > 0)
        ? pendingEntries
        : (pendingEntry ? [pendingEntry] : (recentEntries.length > 0 ? recentEntries.slice(0, 3) : []));

      baseContext.pendingEntry = eventCorrection ? null : (pendingEntry ?? (targetEntries[0] || null));
      baseContext.pendingEntries = eventCorrection ? [] : targetEntries;
      baseContext.recentEntries = eventCorrection ? [] : targetEntries;
      baseContext.periods = [];
      baseContext.logs = [];
      baseContext.events = eventCorrection ? allEvents.slice(0, 50) : [];

      const payloadStr = JSON.stringify(eventCorrection ? { pendingEvents, events: baseContext.events } : targetEntries);
      retrievedAppDataTokens = estimateTokens(payloadStr);
      dataFetchCount = 1;
      break;
    }

    case "date_question": {
      // Plain calendar read-back needs only calendar data. Add cycle data only
      // when the question actually asks about an overlap.
      const targetDate = extractTargetDateFromMessage(promptText, today) || today;
      const needsCycleWindow = isOverlapQuestion(promptText);
      baseContext.events = allEvents.slice(0, 50);
      baseContext.periods = [];
      baseContext.logs = []; // zero raw logs!
      if (needsCycleWindow) {
        let cachedWindow = sessionPredictionCache.get(targetDate);
        if (!cachedWindow) {
          cachedWindow = {
            avgCycleLength: cycleStats?.avgCycleLength || 28,
            avgPeriodLength: cycleStats?.avgPeriodLength || 5,
            lastPeriodStart: cycleStats?.lastPeriodStart || allPeriods[0]?.startDate || null,
            nextPeriodEarliest: cycleStats?.earliestNextDate || null,
            nextPeriodLatest: cycleStats?.latestNextDate || null,
          };
          sessionPredictionCache.set(targetDate, cachedWindow);
        }
        baseContext.cycleStats = cachedWindow;
        baseContext.periods = allPeriods.slice(0, 2);
      }

      const payloadStr = JSON.stringify(needsCycleWindow
        ? { window: baseContext.cycleStats, events: baseContext.events }
        : { events: baseContext.events });
      retrievedAppDataTokens = estimateTokens(payloadStr);
      dataFetchCount = needsCycleWindow ? 2 : 1;
      break;
    }

    case "multi_intent": {
      // Compound intent: Log action + date/clash/calendar check in a single message
      const targetDate = extractTargetDateFromMessage(promptText, today) || today;
      let cachedWindow = sessionPredictionCache.get(targetDate);
      if (!cachedWindow) {
        cachedWindow = {
          avgCycleLength: cycleStats?.avgCycleLength || 28,
          avgPeriodLength: cycleStats?.avgPeriodLength || 5,
          lastPeriodStart: cycleStats?.lastPeriodStart || allPeriods[0]?.startDate || null,
          nextPeriodEarliest: cycleStats?.earliestNextDate || null,
          nextPeriodLatest: cycleStats?.latestNextDate || null,
        };
        sessionPredictionCache.set(targetDate, cachedWindow);
      }

      baseContext.pendingEntry = pendingEntry ?? null;
      baseContext.pendingEntries = pendingEntries;
      baseContext.cycleStats = cachedWindow;
      baseContext.events = allEvents.slice(0, 50);
      baseContext.periods = allPeriods.slice(0, 3);
      baseContext.recentEntries = recentEntries.slice(0, 3);
      baseContext.logs = [];

      const payloadStr = JSON.stringify({ window: cachedWindow, events: baseContext.events, pending: pendingEntry });
      retrievedAppDataTokens = estimateTokens(payloadStr);
      dataFetchCount = 3;
      break;
    }

    case "pattern_question": {
      // Intent: Pattern question -> Compute a small aggregated on-device summary
      const symptomCounts: Record<string, number> = {};
      for (const log of allLogs.slice(0, 60)) {
        for (const s of log.symptoms || []) {
          symptomCounts[s] = (symptomCounts[s] || 0) + 1;
        }
      }
      const summaryList = Object.entries(symptomCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([k, v]) => `${k}: ${v} days`);

      const summaryNote = `Recent pattern (last 60 days): ${summaryList.join(", ") || "No repeated symptoms"}`;
      baseContext.retrievedSummary = isSymptomPatternQuestion(promptText) ? summaryNote : undefined;
      baseContext.cycleStats = cycleStats
        ? {
            avgCycleLength: cycleStats.avgCycleLength,
            avgPeriodLength: cycleStats.avgPeriodLength,
            lastPeriodStart: cycleStats.lastPeriodStart,
            nextPeriodEarliest: cycleStats.earliestNextDate,
            nextPeriodLatest: cycleStats.latestNextDate,
            nextPeriodDate: cycleStats.nextPeriodDate,
          }
        : undefined;
      baseContext.periods = allPeriods.slice(0, 3);
      baseContext.logs = []; // Send only summary, not raw logs!

      retrievedAppDataTokens = estimateTokens(baseContext.retrievedSummary || JSON.stringify({ periods: baseContext.periods, cycleStats: baseContext.cycleStats }));
      dataFetchCount = 1;
      break;
    }

    case "history_question": {
      const window = resolveDateWindow(promptText, today);
      const inWindow = (d: string) => !window || (d >= window.start && d <= window.end);
      baseContext.logs = allLogs.filter((log) => inWindow(log.logDate)).slice(0, 40);
      baseContext.periods = allPeriods.filter((period) => {
        const end = period.endDate || period.startDate;
        return !window || (period.startDate <= window.end && end >= window.start);
      }).slice(0, 12);
      baseContext.events = [];
      baseContext.retrievedSummary = undefined;
      retrievedAppDataTokens = estimateTokens(JSON.stringify({ logs: baseContext.logs, periods: baseContext.periods }));
      dataFetchCount = 1;
      break;
    }

    case "general_chat":
    default: {
      // General chat -> Zero app data fetched
      baseContext.periods = [];
      baseContext.logs = [];
      baseContext.events = [];
      baseContext.cycleStats = undefined;
      baseContext.retrievedSummary = undefined;
      retrievedAppDataTokens = 0;
      dataFetchCount = 0;
      break;
    }
  }

  // Enforce strict hard context budget cap (2,000 tokens)
  if (retrievedAppDataTokens > 2000) {
    console.warn(`[Feather] Retrieved app data exceeded budget (${retrievedAppDataTokens} tokens). Truncating.`);
    if (baseContext.events && baseContext.events.length > 3) {
      baseContext.events = baseContext.events.slice(0, 3);
    }
    if (baseContext.periods && baseContext.periods.length > 2) {
      baseContext.periods = baseContext.periods.slice(0, 2);
    }
    retrievedAppDataTokens = 2000;
  }

  return {
    context: baseContext,
    intent,
    retrievedAppDataTokens,
    memoryNoteTokens,
    dataFetchCount,
  };
}
