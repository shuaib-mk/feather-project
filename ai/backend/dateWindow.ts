import { addDaysToKey } from "../../client/src/lib/localDate";
import { resolveUpcomingCalendarDate } from "./dateArithmetic";
import { normalizeSpeech } from "./speechNorm";

export interface DateWindow {
  start: string;
  end: string;
  label: string;
}
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (key: string) => `${SHORT_MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`;

/** Monday through Sunday of the next calendar week (never a rolling 7-day span). */
export function nextCalendarWeek(today: string): { start: string; end: string } {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const daysUntilNextMonday = weekday === 1 ? 7 : (8 - weekday) % 7;
  const start = addDaysToKey(today, daysUntilNextMonday);
  return { start, end: addDaysToKey(start, 6) };
}

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3,
  april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
  august: 8, aug: 8, september: 9, sep: 9, sept: 9,
  october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
};

function monthBounds(year: number, month: number): { start: string; end: string } {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const next = month === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return { start, end: addDaysToKey(next, -1) };
}

/** One resolver for calendar and history reads. Relative weeks are rolling
 * windows anchored to today, matching the natural "previous/coming 7 days"
 * meaning used by Feather everywhere. */
export function resolveDateWindow(text: string, today: string): DateWindow | null {
  const norm = normalizeSpeech(text).trim();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  const futureWeek = norm.match(/\b(next|coming|upcoming)\s+(?:seven\s+days|7\s+days|week)\b/i);
  if (futureWeek) {
    if (futureWeek[1].toLowerCase() === "next" && futureWeek[0].toLowerCase().endsWith("week")) {
      return { ...nextCalendarWeek(today), label: "next week" };
    }
    return { start: addDaysToKey(today, 1), end: addDaysToKey(today, 7), label: futureWeek[1].toLowerCase() === "next" ? "next week" : "in the coming week" };
  }
  if (/\b(?:last|previous|past)\s+(?:seven\s+days|7\s+days|week)\b/i.test(norm)) {
    return { start: addDaysToKey(today, -7), end: today, label: "in the previous week" };
  }
  if (/\b(?:this|current)\s+week\b/i.test(norm)) {
    return { start: today, end: addDaysToKey(today, 7), label: "this week" };
  }
  if (/\b(?:next|coming|upcoming)\s+month\b/i.test(norm)) {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    return { ...monthBounds(nextYear, nextMonth), label: "next month" };
  }
  if (/\b(?:last|previous|past)\s+month\b/i.test(norm)) {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    return { ...monthBounds(prevYear, prevMonth), label: "last month" };
  }
  if (/\b(?:this|current)\s+month\b/i.test(norm)) {
    const bounds = monthBounds(year, month);
    return { start: today, end: bounds.end, label: "this month" };
  }
  if (/\btomorrow\b/i.test(norm)) {
    const d = addDaysToKey(today, 1); return { start: d, end: d, label: "tomorrow" };
  }
  if (/\byesterday\b/i.test(norm)) {
    const d = addDaysToKey(today, -1); return { start: d, end: d, label: "yesterday" };
  }
  if (/\btoday\b/i.test(norm)) return { start: today, end: today, label: "today" };

  const namedMonth = norm.match(new RegExp(`\\b(${Object.keys(MONTHS).join("|")})(?:\\s+(20\\d{2}))?\\b`, "i"));
  if (namedMonth && !/\d{1,2}(?:st|nd|rd|th)?\b/i.test(norm.replace(namedMonth[0], ""))) {
    const m = MONTHS[namedMonth[1].toLowerCase()];
    let y = namedMonth[2] ? Number(namedMonth[2]) : year;
    if (!namedMonth[2] && m < month) y += 1;
    return { ...monthBounds(y, m), label: `in ${namedMonth[1]} ${y}` };
  }

  const resolved = resolveUpcomingCalendarDate(norm, today);
  return resolved.date ? { start: resolved.date, end: resolved.date, label: `on ${shortDate(resolved.date)}` } : null;
}
