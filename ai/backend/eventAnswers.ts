import { fuzzyMatchEvents, loadEvents } from "../../client/src/lib/events";
import type { CalendarEvent } from "../../client/src/lib/events";
import { addDaysToKey, todayLocal } from "../../client/src/lib/localDate";
import { evaluateEventOverlap, type PeriodRecord } from "../../client/src/lib/periodEngine";
import { OVERLAP_DISCLAIMER_TEXT } from "./ownDataAnswer";
import { resolveUpcomingCalendarDate } from "./dateArithmetic";
import { resolveDateWindow } from "./dateWindow";
import { isOwnEventsQuestion, isOverlapQuestion, isQuestionOrInquiry, isOwnDataQuestion } from "./intent";
import { referencedEvents } from './eventReference';
import { normalizeSpeech } from "./speechNorm";
import { displayEventTime } from "./eventTime";
export interface OwnEventsContext {
  events?: Array<{ title: string; date: string; time?: string; endDate?: string | null }> | null;
  periods?: Array<{ startDate: string; endDate?: string | null }>;
  cycleStats?: { lastPeriodStart?: string | null };
  today?: string;
  hasCalendarContext?: boolean;
  previousCalendarText?: string | null;
}

export interface OwnEventsResult {
  kind: "own_data_answer";
  message: string;
  usedLiveModel: false;
}

export const EVENT_TOPIC_SRC =
  "exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|birthday|anniversary|deadline|meeting|travel|holiday|shaadi|sangeet|dentist|doctor|checkup|concert|class|seminar|session";

export const GENERIC_CALENDAR_WORDS = /^(?:event|events|plan|plans|appointment|appointments|commitment|commitments|schedule|agenda)$/i;

function cleanKeyword(s: string): string | null {
  const t = s
    .toLowerCase()
    .replace(/[?.!]+$/g, "")
    .replace(/^(an?\s+|the\s+|my\s+)/, "")
    .replace(/\s+(for\s+me|planned|scheduled|on|in|at|for)$/, "")
    .trim();
  const meaningful = t.split(/\s+/).filter((word) => !/^(?:a|an|the|in|on|at|for|to|of|my|our|your|any|some|coming|up|next|this)$/.test(word));
  if (
    !t ||
    meaningful.length === 0 ||
    /^(anything|something|events?|plans?|appointments?|commitments?|schedule|agenda|coming|up|next|this|next\s+week|this\s+week|tomorrow|next\s+year|this\s+year|this\s+month|next\s+month|events?\s+for\s+me|plans?\s+for\s+me)$/.test(t) ||
    /^(?:anything|something|events?|plans?|appointments?|commitments?|schedule|agenda)\s+(?:on|in|for|at|coming|planned|scheduled)\b/i.test(t)
  ) return null;
  return t;
}

function extractKeyword(text: string): string | null {
  const norm = normalizeSpeech(text);
  let m =
    norm.match(/\bis\s+there\s+any\s+(.+?)\s+coming\b/i) ||
    norm.match(/\bare\s+there\s+any\s+(.+?)\s+coming\b/i);
  if (m) return cleanKeyword(m[1]);
  m = norm.match(
    /\b(?:do\s+i\s+have|i\s+have|have\s+i)\s+(?:an?\s+|any\s+)?(.+?)\s+(?:coming\s+up|coming|this\s+week|tomorrow|next\s+(?:week|month)|on\s+my\s+calendar|in\s+[a-z]+)\b/i,
  );
  if (m) return cleanKeyword(m[1]);
  m = norm.match(/\bwhen's?(?:\s+is)?\s+my\s+(.+?)[?.!]*$/i) || norm.match(/\bwhen\s+is\s+my\s+(.+?)[?.!]*$/i);
  if (m) return cleanKeyword(m[1]);
  m = norm.match(/([a-z]+)\s+kab\s+hai\b/i);
  if (m) return m[1].toLowerCase();

  // Extract specific event topic noun from topic words (ignore generic words like event, plan, appointment)
  const topicMatch = norm.match(new RegExp("\\b(" + EVENT_TOPIC_SRC + ")s?\\b", "i"));
  if (topicMatch) {
    const rawTopic = topicMatch[1].toLowerCase();
    if (!GENERIC_CALENDAR_WORDS.test(rawTopic)) {
      return rawTopic;
    }
  }
  return null;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function label(key: string): string {
  return SHORT_MONTHS[parseInt(key.slice(5, 7), 10) - 1] + " " + parseInt(key.slice(8, 10), 10);
}

function fmt(ev: { title: string; date: string; time?: string; endDate?: string | null }): string {
  const base = ev.title + " on " + label(ev.date) + (ev.time ? " at " + displayEventTime(ev.time) : "");
  return ev.endDate && ev.endDate !== ev.date ? base + " to " + label(ev.endDate) : base;
}

function upcomingFirst<T extends { date: string; endDate?: string | null }>(list: T[], today: string): T[] {
  const up = (e: T): boolean => (e.endDate || e.date) >= today;
  return [...list].sort((a, b) => Number(up(b)) - Number(up(a)) || a.date.localeCompare(b.date));
}

function recordsFor(ctx: OwnEventsContext): PeriodRecord[] {
  const starts = [...(ctx.periods || []).map((p) => p.startDate).filter(Boolean)];
  if (ctx.cycleStats && ctx.cycleStats.lastPeriodStart) starts.push(ctx.cycleStats.lastPeriodStart);
  return [...new Set(starts)].map((s, i) => ({
    id: "ctx-" + i,
    startDate: s,
    endDate: undefined,
    confirmed: true,
    source: "manual" as const,
    createdAt: "",
    updatedAt: "",
  }));
}

const OVERLAP_RANK: Record<string, number> = {
  past: 0,
  unlikely: 1,
  unknown: 2,
  possible: 3,
  likely: 4,
  "period-day": 5,
  logged: 5,
};

function overlapNoteFor(
  ev: { title: string; date: string; endDate?: string | null },
  records: PeriodRecord[],
  today: string,
): string {
  let best = evaluateEventOverlap(ev.date, records, today);
  if (ev.endDate && ev.endDate > ev.date) {
    let d = addDaysToKey(ev.date, 1);
    let guard = 0;
    while (d <= ev.endDate && guard < 366) {
      const r = evaluateEventOverlap(d, records, today);
      if ((OVERLAP_RANK[r.status] ?? 0) > (OVERLAP_RANK[best.status] ?? 0)) best = r;
      d = addDaysToKey(d, 1);
      guard++;
    }
  }
  return best.note;
}

export function rangeFor(text: string, today: string): { start: string; end: string; label: string } | null {
  const norm = normalizeSpeech(text);
  const currentYear = parseInt(today.slice(0, 4), 10);
  const currentMonth = parseInt(today.slice(5, 7), 10);

  // A numbered week inside a named month is a real calendar window, not a
  // free-standing relative week. This also lets a conversational follow-up
  // inherit the month/year that was already being discussed.
  const monthNumber: Record<string, number> = {
    january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3,
    april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
    august: 8, aug: 8, september: 9, sep: 9, sept: 9,
    october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
  };
  const monthNameSource = Object.keys(monthNumber).join("|");
  const monthWeek = norm.match(new RegExp(`\\b(?:the\\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|last|final)\\s+week(?:\\s+(?:of|in))?\\s+(${monthNameSource})(?:\\s+(20\\d\\d))?\\b`, "i"));
  if (monthWeek) {
    const month = monthNumber[monthWeek[2].toLowerCase()];
    let year = monthWeek[3] ? Number(monthWeek[3]) : currentYear;
    if (!monthWeek[3] && month < currentMonth) year += 1;
    const firstOfMonth = `${year}-${String(month).padStart(2, "0")}-01`;
    const nextMonth = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    const lastOfMonth = addDaysToKey(nextMonth, -1);
    const ord = monthWeek[1].toLowerCase();
    if (ord === "last" || ord === "final") {
      const start = addDaysToKey(lastOfMonth, -6);
      return { start, end: lastOfMonth, label: `in the final week of ${SHORT_MONTHS[month - 1]} ${year}` };
    }
    const index = /^(?:first|1st)$/.test(ord) ? 0 : /^(?:second|2nd)$/.test(ord) ? 1 : /^(?:third|3rd)$/.test(ord) ? 2 : 3;
    const start = addDaysToKey(firstOfMonth, index * 7);
    const end = addDaysToKey(start, 6) < lastOfMonth ? addDaysToKey(start, 6) : lastOfMonth;
    return { start, end, label: `in the ${monthWeek[1]} week of ${SHORT_MONTHS[month - 1]} ${year}` };
  }

  const sharedWindow = resolveDateWindow(norm, today);
  if (sharedWindow) return sharedWindow;

  // Tomorrow / Today / Yesterday
  if (/\btomorrow\b/i.test(norm)) {
    const d = addDaysToKey(today, 1);
    return { start: d, end: d, label: "tomorrow" };
  }
  if (/\btoday\b/i.test(norm)) {
    return { start: today, end: today, label: "today" };
  }
  if (/\byesterday\b/i.test(norm)) {
    const d = addDaysToKey(today, -1);
    return { start: d, end: d, label: "yesterday" };
  }

  // Weeks
  if (/\bthis\s+week\b/i.test(norm)) return { start: today, end: addDaysToKey(today, 7), label: "this week" };
  if (/\bnext\s+week\b/i.test(norm)) {
    return { start: addDaysToKey(today, 7), end: addDaysToKey(today, 14), label: "next week" };
  }
  if (/\blast\s+week\b/i.test(norm)) {
    return { start: addDaysToKey(today, -7), end: today, label: "last week" };
  }

  // Weekends
  if (/\bthis\s+weekend\b/i.test(norm)) return { start: today, end: addDaysToKey(today, 7), label: "this weekend" };
  if (/\bnext\s+weekend\b/i.test(norm)) {
    return { start: addDaysToKey(today, 7), end: addDaysToKey(today, 14), label: "next weekend" };
  }

  // Next few days
  if (/\b(?:next\s+few\s+days|coming\s+days)\b/i.test(norm)) {
    return { start: today, end: addDaysToKey(today, 4), label: "in the coming days" };
  }

  // Relative Years
  if (/\bnext\s+year\b/i.test(norm)) {
    const y = currentYear + 1;
    return { start: `${y}-01-01`, end: `${y}-12-31`, label: "next year" };
  }
  if (/\bthis\s+year\b/i.test(norm)) {
    return { start: today, end: `${currentYear}-12-31`, label: "this year" };
  }
  if (/\blast\s+year\b/i.test(norm)) {
    const y = currentYear - 1;
    return { start: `${y}-01-01`, end: `${y}-12-31`, label: "last year" };
  }

  // Relative Months
  if (/\bnext\s+month\b/i.test(norm)) {
    let y = currentYear;
    let m = currentMonth + 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
    const first = y + "-" + String(m).padStart(2, "0") + "-01";
    let nm = m + 1;
    let ny = y;
    if (nm === 13) {
      nm = 1;
      ny += 1;
    }
    const last = addDaysToKey(ny + "-" + String(nm).padStart(2, "0") + "-01", -1);
    return { start: first, end: last, label: "next month" };
  }
  if (/\bthis\s+month\b/i.test(norm)) {
    let nm = currentMonth + 1;
    let ny = currentYear;
    if (nm === 13) { nm = 1; ny += 1; }
    const last = addDaysToKey(`${ny}-${String(nm).padStart(2, "0")}-01`, -1);
    return { start: today, end: last, label: "this month" };
  }
  if (/\blast\s+month\b/i.test(norm)) {
    let y = currentYear;
    let m = currentMonth - 1;
    if (m === 0) { m = 12; y -= 1; }
    const first = `${y}-${String(m).padStart(2, "0")}-01`;
    const last = addDaysToKey(`${currentYear}-${String(currentMonth).padStart(2, "0")}-01`, -1);
    return { start: first, end: last, label: "last month" };
  }

  // Single-day matching with day of month (e.g. "Dec 2", "December 2nd", "2nd of Dec", "Jan 5", "2026-12-02")
  const MONTHS_MAP: Record<string, number> = {
    january: 1, jan: 1,
    february: 2, feb: 2,
    march: 3, mar: 3,
    april: 4, apr: 4,
    may: 5,
    june: 6, jun: 6,
    july: 7, jul: 7,
    august: 8, aug: 8,
    september: 9, sep: 9, sept: 9,
    october: 10, oct: 10,
    november: 11, nov: 11,
    december: 12, dec: 12,
  };

  const sharedDate = resolveUpcomingCalendarDate(norm, today);
  if (sharedDate.date) {
    return { start: sharedDate.date, end: sharedDate.date, label: `on ${label(sharedDate.date)}` };
  }

  // 1. ISO date: YYYY-MM-DD
  const isoMatch = norm.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    const key = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    return { start: key, end: key, label: `on ${label(key)}` };
  }

  // 2. Month + Day (e.g. "Dec 2", "December 2nd", "Jan 5 2027")
  const mdMatch = norm.match(/\b(?:on\s+|for\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(20\d\d))?\b/i);
  if (mdMatch) {
    const mNum = MONTHS_MAP[mdMatch[1].toLowerCase()];
    const dNum = parseInt(mdMatch[2], 10);
    if (mNum && dNum >= 1 && dNum <= 31) {
      let y = mdMatch[3] ? parseInt(mdMatch[3], 10) : currentYear;
      const keyThisYear = `${y}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      if (!mdMatch[3] && keyThisYear < today) {
        y += 1;
      }
      const key = `${y}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      return { start: key, end: key, label: `on ${SHORT_MONTHS[mNum - 1]} ${dNum}${y !== currentYear ? " " + y : ""}` };
    }
  }

  // 3. Day + Month (e.g. "2 Dec", "2nd of December", "5th Jan 2027")
  const dmMatch = norm.match(/\b(?:on\s+|for\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s*,?\s*(20\d\d))?\b/i);
  if (dmMatch) {
    const dNum = parseInt(dmMatch[1], 10);
    const mNum = MONTHS_MAP[dmMatch[2].toLowerCase()];
    if (mNum && dNum >= 1 && dNum <= 31) {
      let y = dmMatch[3] ? parseInt(dmMatch[3], 10) : currentYear;
      const keyThisYear = `${y}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      if (!dmMatch[3] && keyThisYear < today) {
        y += 1;
      }
      const key = `${y}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      return { start: key, end: key, label: `on ${SHORT_MONTHS[mNum - 1]} ${dNum}${y !== currentYear ? " " + y : ""}` };
    }
  }

  // Explicit Year number (e.g. 2027, 2028, in 2026)
  const yMatch = norm.match(/\b(?:in|for|during)?\s*(20\d\d)\b/i);
  if (yMatch) {
    const y = yMatch[1];
    return { start: `${y}-01-01`, end: `${y}-12-31`, label: `in ${y}` };
  }

  // Named Months (full & abbreviated, e.g. "December", "in Aug", "for March")
  const mMatch = norm.match(/\b(?:in\s+|for\s+|about\s+|during\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+(20\d\d))?\b/i);
  if (mMatch) {
    const mStr = mMatch[1].toLowerCase();
    const mNum = MONTHS_MAP[mStr];
    if (mNum) {
      let y = mMatch[2] ? parseInt(mMatch[2], 10) : currentYear;
      if (!mMatch[2] && mNum < currentMonth) {
        y += 1;
      }
      const first = `${y}-${String(mNum).padStart(2, "0")}-01`;
      let nextM = mNum + 1;
      let nextY = y;
      if (nextM === 13) { nextM = 1; nextY += 1; }
      const last = addDaysToKey(`${nextY}-${String(nextM).padStart(2, "0")}-01`, -1);
      const capName = SHORT_MONTHS[mNum - 1];
      return { start: first, end: last, label: `in ${capName}${y !== currentYear ? " " + y : ""}` };
    }
  }

  return null;
}

function countSuffix(n: number): string {
  return n > 0 ? " You have " + n + " upcoming event" + (n === 1 ? "" : "s") + "." : "";
}

function noMatchMessage(kw: string, upcomingCount: number): string {
  return (
    "I don't see an event matching '" +
    kw +
    "' in your calendar. Add one by saying '" +
    kw +
    " on Nov 20'." +
    countSuffix(upcomingCount)
  );
}

export function buildOwnEventsAnswer(text: string, ctx: OwnEventsContext): OwnEventsResult | null {
  const named = referencedEvents(text, ctx.events || []);
  const namedInquiry = named.length > 0 && isQuestionOrInquiry(text) && !isOwnDataQuestion(text);
  if (!isOwnEventsQuestion(text, ctx.hasCalendarContext) && !namedInquiry) return null;
  // Carry only the missing temporal scope forward. The current utterance still
  // controls the requested window, and unrelated prior calendar data is not
  // copied into the query.
  if (ctx.hasCalendarContext && ctx.previousCalendarText && /\b(?:first|1st|second|2nd|third|3rd|fourth|4th|last|final)\s+week\b/i.test(text)) {
    const hasNamedMonth = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(text);
    if (!hasNamedMonth) {
      const priorScope = String(ctx.previousCalendarText).match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(20\d\d))?\b/i);
      if (priorScope) text = `${text.replace(/[?.!,]+\s*$/, "")} in ${priorScope[1]}${priorScope[2] ? ` ${priorScope[2]}` : ""}`;
    }
  }
  const today = ctx.today || todayLocal();
  let pool: CalendarEvent[];
  try {
    const src = ctx.events ?? loadEvents();
    pool = (src || []).map((e: any) => ({
      id: e.id || e.title + "@" + e.date,
      title: String(e.title),
      date: e.date,
      time: e.time,
      endDate: e.endDate,
      source: e.source || "manual",
    }));
  } catch {
    pool = [];
  }
  const upcoming = pool
    .filter((e) => (e.endDate || e.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const past = pool
    .filter((e) => (e.endDate || e.date) < today)
    .sort((a, b) => b.date.localeCompare(a.date));

  const kwRaw = extractKeyword(text);
  const nextOnly = kwRaw === "next event";

  if (isOverlapQuestion(text)) {
    const topic = kwRaw;
    const matches = topic ? upcomingFirst(fuzzyMatchEvents(topic, pool), today) : [];
    if (!matches.length) {
      const shown = topic || "that";
      return { kind: "own_data_answer", message: noMatchMessage(shown, upcoming.length), usedLiveModel: false };
    }
    const ev = matches[0];
    const note = overlapNoteFor(ev, recordsFor(ctx), today);
    return {
      kind: "own_data_answer",
      message: fmt(ev) + ": " + note + " " + OVERLAP_DISCLAIMER_TEXT,
      usedLiveModel: false,
    };
  }

  const kw = nextOnly ? null : kwRaw;
  if (!kw && namedInquiry) return { kind: 'own_data_answer', message: named.map(fmt).join('; '), usedLiveModel: false };
  if (kw) {
    let matches = upcomingFirst(fuzzyMatchEvents(kw, pool), today);
    const range = rangeFor(text, today);
    if (range) {
      matches = matches.filter((e) => e.date <= range.end && (e.endDate || e.date) >= range.start);
    }
    if (!matches.length) {
      return { kind: "own_data_answer", message: noMatchMessage(kw, upcoming.length), usedLiveModel: false };
    }
    return {
      kind: "own_data_answer",
      message: matches.map(fmt).join("; "),
      usedLiveModel: false,
    };
  }

  if (nextOnly) {
    if (!upcoming.length) {
      let msg = "Nothing coming up in your calendar.";
      if (past.length) msg += " You have " + past.length + " past event" + (past.length === 1 ? "" : "s") + ".";
      return { kind: "own_data_answer", message: msg, usedLiveModel: false };
    }
    return {
      kind: "own_data_answer",
      message: "Your next event is " + fmt(upcoming[0]) + ".",
      usedLiveModel: false,
    };
  }

  const range = rangeFor(text, today);
  if (range) {
    const inRange = pool.filter((e) => e.date <= range.end && (e.endDate || e.date) >= range.start);
    if (!inRange.length) {
      return {
        kind: "own_data_answer",
        message: "Nothing " + range.label + " in your calendar." + countSuffix(upcoming.length),
        usedLiveModel: false,
      };
    }
    const cap = range.label.charAt(0).toUpperCase() + range.label.slice(1);
    return {
      kind: "own_data_answer",
      message: cap + ": " + inRange.map(fmt).join("; "),
      usedLiveModel: false,
    };
  }

  if (!upcoming.length) {
    let msg = "Nothing coming up in your calendar.";
    if (past.length) msg += " You have " + past.length + " past event" + (past.length === 1 ? "" : "s") + ".";
    return { kind: "own_data_answer", message: msg, usedLiveModel: false };
  }
  if (/\bhow\s+many\b/i.test(text)) {
    return {
      kind: "own_data_answer",
      message:
        "You have " +
        upcoming.length +
        " upcoming event" +
        (upcoming.length === 1 ? "" : "s") +
        ": " +
        upcoming.map(fmt).join("; ") +
        ".",
      usedLiveModel: false,
    };
  }
  return {
    kind: "own_data_answer",
    message: upcoming.map(fmt).join("; "),
    usedLiveModel: false,
  };
}
