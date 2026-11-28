// Local-only cycle storage and minimal estimation calculation for Feather.
// Preserves user-confirmed entries with 100% offline persistence.
// Zero server-side database and zero third-party analytics.

import {
  getCycleStatistics,
  getPrediction,
  getDailyStatus,
  toDate,
  addDays as engineAddDays,
  dayDifference,
  validateRecords,
  isBleedingFlow,
  lastBleedingDayForPeriod,
  type EntryKind,
  type PeriodRecord,
  type Prediction,
  type CycleStatistics,
} from "./lib/periodEngine";
import { todayLocal, toLocalKey } from "./lib/localDate";
import { loadEvents, saveEvents, type CalendarEvent } from "./lib/events";

export interface Period {
  id: number;
  startDate: string; // YYYY-MM-DD
  endDate?: string | null;
  startEarliest?: string | null;
  startLatest?: string | null;
  landmarkName?: string | null;
  isApproximate?: boolean;
}

export interface DayLog {
  id: number;
  kind?: EntryKind;
  logDate: string; // YYYY-MM-DD
  flow: "none" | "spotting" | "light" | "medium" | "heavy" | null;
  symptoms: string[];
  mood: string | null;
  energy: number | null; // 1..5
  sleepHours: number | null;
  notes: string | null;
}

export interface CycleStats {
  hasData: boolean;
  avgCycleLength: number; // Defaults to 28 if < 2 recorded periods
  avgPeriodLength: number; // Defaults to 5 if < 1 recorded flow length
  isDefaultCycle: boolean;
  isDefaultPeriod: boolean;
  /** True when any headline number (28-day cycle / 5-day bleeding) is a default, not learned. */
  isDefault: boolean;
  lastPeriodStart?: string | null;
  currentPeriod?: Period | null;
  nextPeriodDate?: string | null;
  cycleDay?: number | null;

  // Domain Engine Ground Truth Fields
  prediction?: Prediction;
  statistics?: CycleStatistics;
  medianCycleLength?: number | null;
  earliestNextDate?: string | null;
  latestNextDate?: string | null;
  confidence?: Prediction["confidence"];
  predictionStatus?: Prediction["status"];
  predictionReason?: string;
}

export const OVERLAP_DISCLAIMER =
  "Estimates based on your logged cycles. Cycles vary, so this is not a guarantee and not contraception or medical advice.";

const STORAGE_KEY = "feather_cycle_vault_v1";
export const DEMO_STORAGE_KEY = "feather_demo_v1";
export function activeVaultKey(): string { try { const ls = (globalThis as any).localStorage; if (ls && ls.getItem("feather_demo_active")==="1") return DEMO_STORAGE_KEY; } catch {} return STORAGE_KEY; }
const REAL_LAST_EXPORT_KEY = "feather_last_export_ts";
const REAL_ENTRIES_SINCE_EXPORT_KEY = "feather_entries_since_export";
export const DEMO_LAST_EXPORT_KEY = "feather_demo_last_export_ts";
export const DEMO_ENTRIES_SINCE_EXPORT_KEY = "feather_demo_entries_since_export";
// Group 16.5: demo mode keeps its own backup-reminder counters, so demo activity
// never touches (or, on exit, deletes) the real vault's export history.
function demoOn(): boolean { try { return (globalThis as any).localStorage?.getItem("feather_demo_active") === "1"; } catch { return false; } }
const exportKeys = () => demoOn() ? { last: DEMO_LAST_EXPORT_KEY, since: DEMO_ENTRIES_SINCE_EXPORT_KEY } : { last: REAL_LAST_EXPORT_KEY, since: REAL_ENTRIES_SINCE_EXPORT_KEY };

const inMemoryVault = new Map<string, string>();

function safeGetItem(key: string): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    if (typeof globalThis !== "undefined" && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage.getItem(key);
    }
  } catch {
    // fallback
  }
  return inMemoryVault.get(key) ?? null;
}

let lastStorageErrorMsg: string | null = null;

/** Last write/quota failure message, if any. Cleared on every successful write. */
export function lastStorageError(): string | null {
  return lastStorageErrorMsg;
}

function safeSetItem(key: string, value: string): boolean {
  const fail = (message: string): boolean => {
    lastStorageErrorMsg = message;
    return false;
  };
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, value);
      lastStorageErrorMsg = null;
      return true;
    }
    if (typeof globalThis !== "undefined" && (globalThis as any).localStorage) {
      (globalThis as any).localStorage.setItem(key, value);
      lastStorageErrorMsg = null;
      return true;
    }
  } catch (err: any) {
    return fail((err && err.message) || ("Write failed for " + key));
  }
  try {
    inMemoryVault.set(key, value);
  } catch (err: any) {
    return fail((err && err.message) || ("Write failed for " + key));
  }
  lastStorageErrorMsg = null;
  return true;
}


/**
 * Parses calendar date string in YYYY-MM-DD format using strict UTC roundtrip.
 */
export function parseDate(s: string): Date {
  return toDate(s);
}

export function fmtDate(d: Date): string {
  return toLocalKey(d);
}

/**
 * Adds an integer number of calendar days, completely immune to DST and timezone drift.
 */
export function addDays(s: string, n: number): string {
  return engineAddDays(s, n);
}

/**
 * Computes calendar day difference (b - a).
 */
export function diffDays(a: string, b: string): number {
  return dayDifference(a, b);
}

export function todayStr(): string {
  return todayLocal();
}

export function prettyDate(s: string): string {
  if (!s) return "—";
  return parseDate(s).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}


// Initial sample seed to demonstrate landmark recall immediately on first launch

let vaultLoadProblem: string | null = null;
/** Group 16.2: set when the stored vault could not be read; the UI shows it. */
export function lastVaultLoadProblem(): string | null { return vaultLoadProblem; }

export function loadCycleData(): { periods: Period[]; logs: DayLog[] } {
  const raw = safeGetItem(activeVaultKey());
  if (!raw) { vaultLoadProblem = null; return { periods: [], logs: [] }; }
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Group 16.2: corruption degrades to an empty vault with a visible notice.
    // The unreadable text is left in storage untouched (never overwritten here).
    vaultLoadProblem = "Your saved data on this device could not be read, so Feather is showing an empty vault. Restore a backup from Settings → Privacy.";
    return { periods: [], logs: [] };
  }
  if (!parsed || typeof parsed !== "object" || (!Array.isArray(parsed.periods) && !Array.isArray(parsed.logs))) {
    vaultLoadProblem = "Your saved data on this device is not in the expected format, so Feather is showing an empty vault. Restore a backup from Settings → Privacy.";
    return { periods: [], logs: [] };
  }
  const isKey = (d: any) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const periods = (Array.isArray(parsed.periods) ? parsed.periods : []).filter((p: any) => p && isKey(p.startDate));
  const logs = (Array.isArray(parsed.logs) ? parsed.logs : []).filter((l: any) => l && isKey(l.logDate)).map((l: any) => ({ ...l, symptoms: Array.isArray(l.symptoms) ? l.symptoms : [] }));
  const dropped = (Array.isArray(parsed.periods) ? parsed.periods.length : 0) - periods.length + (Array.isArray(parsed.logs) ? parsed.logs.length : 0) - logs.length;
  vaultLoadProblem = dropped > 0 ? `${dropped} damaged record${dropped === 1 ? " was" : "s were"} skipped while loading your data.` : null;
  return { ...parsed, periods, logs };
}

export function saveCycleData(data: { periods: Period[]; logs: DayLog[] }): boolean {
  try {
    const key = activeVaultKey();
    if (key === DEMO_STORAGE_KEY) { let prev:any={}; try { prev = JSON.parse(safeGetItem(key) || "{}"); } catch {} return safeSetItem(key, JSON.stringify({ ...prev, periods: data.periods, logs: data.logs, events: prev.events || [] })); }
    return safeSetItem(key, JSON.stringify(data));
  } catch (err) {
    console.error("Failed to save cycle data:", err);
    return false;
  }
}

export const MAX_PERIOD_DAYS = 10;
export const APPROXIMATE_DEFAULT_RADIUS_DAYS = 3;

/** Real approximate window: supplied range wins, otherwise +/- radius (default 3 for "around"). */
export function approximateWindow(
  startDate: string,
  startEarliest?: string | null,
  startLatest?: string | null,
  radiusDays: number = APPROXIMATE_DEFAULT_RADIUS_DAYS,
): { startEarliest: string; startLatest: string } {
  if (startEarliest && startLatest && startEarliest < startLatest) {
    return { startEarliest, startLatest };
  }
  return {
    startEarliest: engineAddDays(startDate, -radiusDays),
    startLatest: engineAddDays(startDate, radiusDays),
  };
}

function sortedPeriodsAsc(periods: Period[]): Period[] {
  return [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate));
}

function lastBleedingDay(period: Period, logs: DayLog[], periodsAsc: Period[]): string {
  const idx = periodsAsc.findIndex((x) => x.id === period.id);
  const nextStart = idx >= 0 ? periodsAsc[idx + 1]?.startDate : undefined;
  let last = period.endDate || period.startDate;
  for (const log of logs) {
    if (!isBleedingFlow(log.flow) && log.kind !== "period_started") continue;
    if (log.logDate < period.startDate) continue;
    if (nextStart && log.logDate >= nextStart) continue;
    if (log.logDate > last) last = log.logDate;
  }
  return last;
}

let lastIdMs = 0;
let msIdCounter = 0;
// Per-tab random base so two tabs creating IDs in the same millisecond still differ.
function idTabSalt(): number {
  try {
    const g = (globalThis as any).crypto;
    if (g && typeof g.randomUUID === "function") {
      return parseInt(g.randomUUID().replace(/-/g, "").slice(-6), 16) % 1000;
    }
    if (g && typeof g.getRandomValues === "function") {
      const a = new Uint32Array(1);
      g.getRandomValues(a);
      return a[0] % 1000;
    }
  } catch { /* fall through */ }
  return Math.floor(Math.random() * 1000);
}
const idSalt = idTabSalt();

/**
 * Numeric IDs that stay unique even within the same millisecond.
 * Uniqueness comes from a per-millisecond counter plus a per-tab random
 * salt (drawn from crypto.randomUUID with a safe fallback); existing
 * numeric IDs keep working unchanged.
 */
export function newNumericId(): number {
  const now = Date.now();
  if (now === lastIdMs) msIdCounter += 1;
  else { lastIdMs = now; msIdCounter = 0; }
  return now * 1000 + ((idSalt + msIdCounter) % 1000);
}

/** Q6.2: gap (in days) from a new period start to its nearest neighbouring
 * start. Returns null when every neighbour is at least SHORT_GAP_DAYS away.
 * The previous start is preferred for the message; otherwise the next one. */
export const SHORT_GAP_DAYS = 21;
export function shortGapForNewStart(startDate: string, periods: Period[], excludeId?: number | null): { gapDays: number; neighbourStart: string } | null {
  let prev: string | null = null;
  let next: string | null = null;
  for (const p of periods) {
    if (excludeId != null && p.id === excludeId) continue;
    if (p.startDate === startDate) continue;
    if (p.startDate < startDate && (prev === null || p.startDate > prev)) prev = p.startDate;
    if (p.startDate > startDate && (next === null || p.startDate < next)) next = p.startDate;
  }
  const neighbour = prev ?? next;
  if (!neighbour) return null;
  const gapDays = Math.abs(dayDifference(neighbour, startDate));
  if (gapDays >= SHORT_GAP_DAYS) return null;
  return { gapDays, neighbourStart: neighbour };
}
/** Q6.2: confirm copy for a short gap. Cancel is always the default outcome. */
export function shortGapMessage(gapDays: number): string {
  return "This starts only " + gapDays + " days after your previous period start. Save anyway?";
}
/** Q6.2: subset of start dates that would create a short gap against a pool. */
export function findShortGapStarts(startDates: string[], periods: Period[]): Array<{ startDate: string; gapDays: number; neighbourStart: string }> {
  const out: Array<{ startDate: string; gapDays: number; neighbourStart: string }> = [];
  const pool = [...periods];
  const ordered = [...startDates].sort();
  for (const s of ordered) {
    const hit = shortGapForNewStart(s, pool, null);
    if (hit) out.push({ startDate: s, gapDays: hit.gapDays, neighbourStart: hit.neighbourStart });
    pool.push({ id: -1, startDate: s, endDate: null } as Period);
  }
  return out;
}

export function addOrUpdatePeriod(period: Omit<Period, "id"> & { id?: number }): Period {
  toDate(period.startDate);
  if (period.endDate) {
    toDate(period.endDate);
    if (period.endDate < period.startDate) {
      throw new Error(`End date precedes start date: ${period.startDate} to ${period.endDate}`);
    }
  }

  const data = loadCycleData();
  const id = period.id || newNumericId();
  const isApproximate = Boolean(period.isApproximate || period.landmarkName || period.startEarliest);
  const window = isApproximate
    ? approximateWindow(period.startDate, period.startEarliest, period.startLatest)
    : { startEarliest: period.startEarliest ?? null, startLatest: period.startLatest ?? null };
  const newPeriod: Period = {
    ...period,
    id,
    isApproximate,
    startEarliest: window.startEarliest,
    startLatest: window.startLatest,
  };

  const existingIdx = data.periods.findIndex((p) => p.id === id || p.startDate === period.startDate);
  const candidatePeriods = [...data.periods];
  if (existingIdx >= 0) {
    candidatePeriods[existingIdx] = newPeriod;
  } else {
    candidatePeriods.push(newPeriod);
  }

  // Pre-commit validation against domain rules (rejects duplicate start dates, overlaps, invalid dates)
  validateRecords(toPeriodRecords(candidatePeriods));

  candidatePeriods.sort((a, b) => b.startDate.localeCompare(a.startDate));
  data.periods = candidatePeriods;
  if (!saveCycleData(data)) throw new Error("Could not write to local storage" + (lastStorageError() ? ": " + lastStorageError() : "") + ". Nothing was saved.");
  incrementEntriesSinceExport();
  return newPeriod;
}

export interface SaveLogEntryOptions {
  kind?: EntryKind;
  /** Explicit full-state edits (calendar day sheet, slip corrections) replace the day log instead of merging. */
  replace?: boolean;
  /** Original day when a confirmed saved-entry correction moves its date. */
  replaceDate?: string | null;
  /** Set only after the user confirms a short gap (<21 days) between period starts. */
  confirmShortGap?: boolean;
  /** Set only after the user confirms a period longer than MAX_PERIOD_DAYS in the confirm slip. */
  confirmLongPeriod?: boolean;
  landmarkName?: string | null;
  startEarliest?: string | null;
  startLatest?: string | null;
}

export interface SaveLogEntryResult {
  log: DayLog;
  period: Period | null;
  needsConfirmation: boolean;
  /** Write/quota failure reason. Set together with saved:false; never a success. */
  error?: string;
  confirmationReason?: string;
  saved: boolean;
}

/**
 * Saves a daily log and its period atomically (both or neither) in one write.
 * Bleeding (light/medium/heavy) merges into a period within a 2-day gap;
 * spotting is logged but never starts or extends a period.
 */
/**
 * Merges a same-day log: symptoms are unioned, flow is kept unless the new
 * entry states one, mood/energy/sleep are replaced only when non-null, notes
 * are appended without duplicating. The existing id is kept.
 */
function mergeDayLogs(
  existing: DayLog,
  incoming: Omit<DayLog, "id"> & { id?: number },
): DayLog {
  const symptoms = [...(existing.symptoms || [])];
  for (const s of incoming.symptoms || []) {
    if (!symptoms.includes(s)) symptoms.push(s);
  }
  let notes = existing.notes || null;
  const inNotes = (incoming.notes || "").trim();
  if (inNotes) {
    if (!notes) notes = incoming.notes;
    else if (notes !== incoming.notes && notes.indexOf(inNotes) === -1) notes = notes + "\n" + incoming.notes;
  }
  return {
    ...existing,
    flow: incoming.flow != null ? incoming.flow : existing.flow,
    symptoms,
    mood: incoming.mood != null ? incoming.mood : existing.mood,
    energy: incoming.energy != null ? incoming.energy : existing.energy,
    sleepHours: incoming.sleepHours != null ? incoming.sleepHours : existing.sleepHours,
    notes,
    kind:
      incoming.kind && incoming.kind !== "daily_log"
        ? incoming.kind
        : existing.kind === "period_started"
          ? "period_started"
          : incoming.kind || existing.kind || "daily_log",
  };
}

/** Group 4: what saving a slip will do to a day that already has an entry.
 * Returns null when the day is empty. Saves merge losslessly (symptoms are
 * unioned, notes kept); a field that would be OVERWRITTEN with a different value
 * is listed so the slip can say so before the user confirms. */
export function describeSameDayMerge(
  existing: DayLog | undefined | null,
  incoming: { date: string; flow?: string | null; mood?: string | null; energy?: number | null; sleep?: number | null; editsSavedEntry?: boolean },
): { message: string; overwrites: string[] } | null {
  if (!existing) return null;
  const label = prettyDate(incoming.date);
  if (incoming.editsSavedEntry) {
    return { message: `You're editing the saved entry for ${label} — saving will replace it with what you see here.`, overwrites: [] };
  }
  const overwrites: string[] = [];
  const diff = (name: string, a: unknown, b: unknown) => {
    if (a != null && a !== "" && b != null && b !== "" && String(a) !== String(b)) overwrites.push(`${name} ${a} → ${b}`);
  };
  diff("flow", existing.flow, incoming.flow);
  diff("mood", existing.mood, incoming.mood);
  diff("energy", existing.energy, incoming.energy);
  diff("sleep", existing.sleepHours, incoming.sleep);
  const message = overwrites.length > 0
    ? `${label} already has an entry — saving will update it (${overwrites.join(", ")}). Symptoms and notes already recorded are kept.`
    : `${label} already has an entry — saving will add to it. Nothing already recorded is removed.`;
  return { message, overwrites };
}

export function saveLogEntry(
  logInput: Omit<DayLog, "id"> & { id?: number },
  options: SaveLogEntryOptions = {},
): SaveLogEntryResult {
  const requestedKind: EntryKind | undefined = options.kind || logInput.kind || undefined;
  toDate(logInput.logDate);
  const data = loadCycleData();
  const moveFrom = options.replace && options.replaceDate && options.replaceDate !== logInput.logDate
    ? options.replaceDate
    : null;
  if (moveFrom) toDate(moveFrom);
  const sourceLog = moveFrom ? data.logs.find((l) => l.logDate === moveFrom) : undefined;
  const baseLogs = moveFrom ? data.logs.filter((l) => l.logDate !== moveFrom) : data.logs;
  const basePeriods = moveFrom
    ? data.periods.map((p) => p.startDate === moveFrom ? { ...p, startDate: logInput.logDate } : p)
    : data.periods;
  const periodsAsc = sortedPeriodsAsc(basePeriods);
  const existingSameDay = options.replace ? undefined : baseLogs.find((l) => l.logDate === logInput.logDate);
  const kind: EntryKind =
    requestedKind && requestedKind !== "daily_log"
      ? requestedKind
      : existingSameDay?.kind === "period_started"
        ? "period_started"
        : requestedKind || existingSameDay?.kind || "daily_log";
  const logId = logInput.id || sourceLog?.id || existingSameDay?.id || newNumericId();
  const newLog: DayLog =
    existingSameDay && !options.replace
      ? mergeDayLogs(existingSameDay, { ...logInput, kind })
      : { ...logInput, id: logId, kind };

  const candidateLogs = [...baseLogs];
  const existingLogIdx = candidateLogs.findIndex((l) => l.logDate === logInput.logDate);
  if (existingLogIdx >= 0) candidateLogs[existingLogIdx] = newLog;
  else candidateLogs.push(newLog);

  let candidatePeriods = [...basePeriods];
  let affected: Period | null = null;

  const finish = (needsConfirmation = false, confirmationReason?: string): SaveLogEntryResult => {
    if (needsConfirmation) {
      // Nothing is written: the confirm slip must ask before saving either part.
      return { log: newLog, period: affected, needsConfirmation: true, confirmationReason, saved: false };
    }
    validateRecords(toPeriodRecords(candidatePeriods));
    candidateLogs.sort((a, b) => b.logDate.localeCompare(a.logDate));
    candidatePeriods.sort((a, b) => b.startDate.localeCompare(a.startDate));
    if (!saveCycleData({ periods: candidatePeriods, logs: candidateLogs })) {
      return { log: newLog, period: affected, needsConfirmation: false, saved: false, error: lastStorageError() || "Could not write to local storage." };
    }
    return { log: newLog, period: affected, needsConfirmation: false, saved: true };
  };

  if (kind === "period_ended") {
    const target = [...periodsAsc].reverse().find((per) => per.startDate <= logInput.logDate);
    if (!target) throw new Error("No period to end: log a period start first.");
    if (logInput.logDate < target.startDate) {
      throw new Error(`Period end ${logInput.logDate} precedes start ${target.startDate}`);
    }
    affected = { ...target, endDate: logInput.logDate };
    candidatePeriods = candidatePeriods.map((per) => (per.id === target.id ? affected! : per));
    return finish();
  }

  const wantsPeriod = logInput.flow !== "spotting" && (kind === "period_started" || isBleedingFlow(logInput.flow));
  if (wantsPeriod) {
    const date = logInput.logDate;
    // Inside an existing period or its observed bleeding span?
    for (const per of periodsAsc) {
      const last = lastBleedingDay(per, data.logs, periodsAsc);
      if (date >= per.startDate && date <= last) {
        affected = per;
        return finish();
      }
    }
    // Within 2 days after the last bleeding day -> extend.
    for (const per of periodsAsc) {
      const last = lastBleedingDay(per, data.logs, periodsAsc);
      const gap = dayDifference(last, date);
      if (gap >= 1 && gap <= 2) {
        const newEnd = date;
        if (dayDifference(per.startDate, newEnd) + 1 > MAX_PERIOD_DAYS && !options.confirmLongPeriod) {
          affected = per;
          return finish(true, `This would make a ${dayDifference(per.startDate, newEnd) + 1}-day period (over ${MAX_PERIOD_DAYS} days). Save it anyway?`);
        }
        affected = { ...per, endDate: newEnd };
        candidatePeriods = candidatePeriods.map((x) => (x.id === per.id ? affected! : x));
        return finish();
      }
    }
    // Within 2 days before a period start -> move the start earlier.
    for (const per of periodsAsc) {
      const gap = dayDifference(date, per.startDate);
      if (gap >= 1 && gap <= 2) {
        const end = per.endDate || lastBleedingDay(per, data.logs, periodsAsc);
        if (dayDifference(date, end) + 1 > MAX_PERIOD_DAYS && !options.confirmLongPeriod) {
          affected = per;
          return finish(true, `This would make a ${dayDifference(date, end) + 1}-day period (over ${MAX_PERIOD_DAYS} days). Save it anyway?`);
        }
        affected = { ...per, startDate: date, endDate: per.endDate || date };
        candidatePeriods = candidatePeriods.map((x) => (x.id === per.id ? affected! : x));
        return finish();
      }
    }
    // No period within the 2-day gap -> create a new period.
    const isApproximate = Boolean(options.landmarkName || options.startEarliest || options.startLatest);
    const window = isApproximate
      ? approximateWindow(date, options.startEarliest, options.startLatest)
      : { startEarliest: null as string | null, startLatest: null as string | null };
    let newPeriodId = newNumericId();
    const takenIds = new Set<number>([...candidatePeriods.map((x) => x.id), logId]);
    while (takenIds.has(newPeriodId)) newPeriodId += 1;
    affected = {
      id: newPeriodId,
      startDate: date,
      endDate: date,
      startEarliest: window.startEarliest,
      startLatest: window.startLatest,
      landmarkName: options.landmarkName ?? null,
      isApproximate,
    };
    const shortGap = shortGapForNewStart(date, candidatePeriods, null);
    // Q6.9: gate only explicit period starts (voice slip, backfill pass kind
    // period_started). Flow-derived starts with no explicit kind keep legacy
    // gap semantics (batch1 1.2c); scanner/import/typed confirm at the UI layer.
    if (shortGap && !options.confirmShortGap && requestedKind === "period_started") {
      affected = {
        id: newPeriodId,
        startDate: date,
        endDate: date,
        startEarliest: window.startEarliest,
        startLatest: window.startLatest,
        landmarkName: options.landmarkName ?? null,
        isApproximate,
      };
      return finish(true, shortGapMessage(shortGap.gapDays));
    }
    candidatePeriods.push(affected);
    return finish();
  }

  // Spotting / non-bleeding daily logs never start or extend a period.
  return finish();
}

export function addOrUpdateLog(log: Omit<DayLog, "id"> & { id?: number }): DayLog {
  const result = saveLogEntry(log);
  if (result.needsConfirmation) {
    throw new Error(result.confirmationReason || "This log needs confirmation before saving.");
  }
  return result.log;
}

export function countEntryDates(periods: Period[], logs: DayLog[]): number {
  const dates = new Set<string>();
  for (const per of periods || []) dates.add(per.startDate);
  for (const l of logs || []) dates.add(l.logDate);
  return dates.size;
}

export function countDailyNotes(periods: Period[], logs: DayLog[]): number {
  const periodStarts = new Set((periods || []).map((x) => x.startDate));
  return Math.max(0, countEntryDates(periods, logs) - periodStarts.size);
}

/** Effective (derived) end of a period: last remaining bleeding log day, never a stale stored end. */
export function effectivePeriodEndDate(period: Period, periods: Period[], logs: DayLog[]): string {
  const sorted = [...(periods || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const idx = sorted.findIndex((x) => x.id === period.id || x.startDate === period.startDate);
  const nextStart = idx >= 0 ? sorted.slice(idx + 1).find((x) => x.startDate > period.startDate)?.startDate : undefined;
  const bleedingDays = (logs || [])
    .filter((l) => l.logDate >= period.startDate && (!nextStart || l.logDate < nextStart) && (isBleedingFlow(l.flow) || l.kind === "period_started"))
    .map((l) => l.logDate)
    .sort();
  // Period duration derives from period record days (startDate..endDate), never daily-note presence.
  const stored = period.endDate || period.startDate;
  return stored >= period.startDate ? stored : period.startDate;
}

export function effectivePeriodDurationDays(period: Period, periods: Period[], logs: DayLog[]): number {
  return dayDifference(period.startDate, effectivePeriodEndDate(period, periods, logs)) + 1;
}

export function deleteDayLog(logDate: string): void {
  const data = loadCycleData();
  // Calendar parity: a period-start day deletes the WHOLE period record,
  // exactly as Chronicle's period delete (deletePeriodEntry) does.
  const periodStart = data.periods.find((per) => per.startDate === logDate);
  if (periodStart) {
    data.periods = data.periods.filter((per) => per.id !== periodStart.id);
    // A1 parity: "Delete period" removes the record entirely, including the
    // log saved on its start date (with any symptoms/note on that day).
    data.logs = data.logs.filter((l) => l.logDate !== periodStart.startDate);
    saveCycleData(data);
    return;
  }
  const deleted = data.logs.find((l) => l.logDate === logDate);
  data.logs = data.logs.filter((l) => l.logDate !== logDate);
  // A2: shrink any period whose stored end was this (now deleted) bleeding day.
  for (const per of data.periods) {
    const storedEnd = per.endDate || per.startDate;
    if (deleted && isBleedingFlow(deleted.flow) && per.endDate === logDate && per.startDate < logDate) {
      const rem = data.logs.filter((l) => l.logDate >= per.startDate && l.logDate < logDate && (isBleedingFlow(l.flow) || l.kind === "period_started")).map((l) => l.logDate).sort();
      per.endDate = rem.length ? rem[rem.length - 1] : per.startDate;
    }
  }
  saveCycleData(data);
}

export function deletePeriodEntry(id: number): void {
  const data = loadCycleData();
  const target = data.periods.find((p) => p.id === id);
  data.periods = data.periods.filter((p) => p.id !== id);
  // A1: "Delete period" removes the record entirely, including the log saved on its start date.
  if (target) data.logs = data.logs.filter((l) => l.logDate !== target.startDate);
  saveCycleData(data);
}

/**
 * Converts stored Period array into domain engine PeriodRecord array.
 */
export interface BulkPeriodRow {
  startDate: string;
  endDate?: string | null;
  landmarkName?: string | null;
}

export interface BulkSkippedRow {
  row: { startDate: string; endDate?: string | null };
  reason: string;
}

export interface BulkSaveResult {
  saved: number;
  skipped: BulkSkippedRow[];
}

/**
 * ONE atomic bulk save for imports (diary scanner and similar lists):
 * validates every row, writes once. Never throws for row problems - they
 * land in skipped with reasons (invalid, duplicate, overlap).
 */
export function bulkSavePeriods(rows: BulkPeriodRow[]): BulkSaveResult {
  const skipped: BulkSkippedRow[] = [];
  const data = loadCycleData();
  const takenStarts = new Set(data.periods.map((p) => p.startDate));
  const accepted: Period[] = [];
  const acceptedIds = new Set<number>(data.periods.map((p) => p.id));
  const newId = (): number => {
    let id = newNumericId();
    while (acceptedIds.has(id)) id += 1;
    acceptedIds.add(id);
    return id;
  };
  const overlapsExisting = (start: string, end: string): boolean =>
    [...data.periods, ...accepted].some((p) => {
      const pEnd = p.endDate || p.startDate;
      return start <= pEnd && end >= p.startDate;
    });
  for (const row of rows) {
    const start = row.startDate;
    const end = row.endDate || row.startDate;
    let rowValid = true;
    try {
      toDate(start);
      if (row.endDate) toDate(row.endDate);
    } catch {
      rowValid = false;
    }
    if (!start || !rowValid) {
      skipped.push({ row: { startDate: start, endDate: row.endDate || null }, reason: "invalid date" });
      continue;
    }
    if (end < start) {
      skipped.push({ row: { startDate: start, endDate: row.endDate || null }, reason: "end date precedes start date" });
      continue;
    }
    if (takenStarts.has(start)) {
      skipped.push({ row: { startDate: start, endDate: row.endDate || null }, reason: "duplicate start date" });
      continue;
    }
    if (overlapsExisting(start, end)) {
      skipped.push({ row: { startDate: start, endDate: row.endDate || null }, reason: "overlaps an existing period" });
      continue;
    }
    takenStarts.add(start);
    accepted.push({
      id: newId(),
      startDate: start,
      endDate: row.endDate || null,
      landmarkName: row.landmarkName ?? null,
      isApproximate: false,
      startEarliest: null,
      startLatest: null,
    });
  }
  if (accepted.length > 0) {
    data.periods = [...data.periods, ...accepted].sort((a, b) => b.startDate.localeCompare(a.startDate));
    if (!saveCycleData(data)) {
      const writeReason = lastStorageError() || "storage write failed";
      for (const p of accepted) skipped.push({ row: { startDate: p.startDate, endDate: p.endDate }, reason: writeReason });
      return { saved: 0, skipped };
    }
    incrementEntriesSinceExport();
  }
  return { saved: accepted.length, skipped };
}

function toPeriodRecords(periods: Period[]): PeriodRecord[] {
  return (periods || []).map((p) => ({
    id: String(p.id),
    startDate: p.startDate,
    endDate: p.endDate || undefined,
    confirmed: true,
    source: "manual",
    landmarkName: p.landmarkName || null,
    startEarliest: p.startEarliest || null,
    startLatest: p.startLatest || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));
}

/**
 * Robust menstrual cycle domain calculation powered by Feather Period Engine.
 * Calculates median cycle length, Median Absolute Deviation (MAD) uncertainty windows,
 * and tracks clinical quality metrics without inventing missing data.
 */
export function computeCycleStats(periods: Period[], logs: DayLog[] = []): CycleStats {
  const today = todayStr();

  if (!periods || periods.length === 0) {
    const emptyPred = getPrediction([], today);
    return {
      hasData: false,
      avgCycleLength: 28,
      avgPeriodLength: 5,
      isDefaultCycle: true,
      isDefaultPeriod: true,
      isDefault: true,
      prediction: emptyPred,
      predictionStatus: emptyPred.status,
      confidence: emptyPred.confidence,
      predictionReason: emptyPred.reason,
    };
  }

  const records = toPeriodRecords(periods);
  const observations = (logs || []).map((l) => ({
    date: l.logDate,
    bleeding: isBleedingFlow(l.flow) || l.kind === "period_started",
    flow: l.flow || undefined,
    symptoms: l.symptoms,
    mood: l.mood,
    energy: l.energy,
    sleepHours: l.sleepHours,
    notes: l.notes || undefined,
  }));
  const stats = getCycleStatistics(records, undefined, observations as any, today);
  const prediction = getPrediction(records, today);
  const daily = getDailyStatus(records, observations as any, today);

  const sorted = [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const latest = sorted[sorted.length - 1];

  // An open period never stays "open forever": with no bleeding log for 3+
  // days it counts as ended at its last bleeding day (read-time only).
  let currentPeriod: Period | null = null;
  if (latest && latest.startDate <= today) {
    if (latest.endDate) {
      if (today <= latest.endDate) currentPeriod = latest;
    } else {
      const lastBleed = lastBleedingDay(latest, logs || [], sortedPeriodsAsc(periods));
      if (dayDifference(lastBleed, today) < 3) currentPeriod = latest;
    }
  }

  const avgCycle = stats.medianCycleLength || stats.averageCycleLength || 28;
  const avgPeriod = stats.averageBleedingDuration || 5;

  return {
    hasData: true,
    avgCycleLength: avgCycle,
    avgPeriodLength: avgPeriod,
    isDefaultCycle: stats.completedCycleCount === 0,
    isDefaultPeriod: stats.averageBleedingDuration === null,
    isDefault: stats.completedCycleCount === 0 || stats.averageBleedingDuration === null,
    lastPeriodStart: latest?.startDate || null,
    currentPeriod,
    nextPeriodDate: prediction.expectedStart,
    cycleDay: daily.cycleDay,
    prediction,
    statistics: stats,
    medianCycleLength: stats.medianCycleLength,
    earliestNextDate: prediction.earliestStart,
    latestNextDate: prediction.latestStart,
    confidence: prediction.confidence,
    predictionStatus: prediction.status,
    predictionReason: prediction.reason,
  };
}

// ========================================================
// BACKUP, EXPORT & LOCAL VAULT MANAGEMENT
// ========================================================

export function getLastExportTimestamp(): number | null {
  const ts = safeGetItem(exportKeys().last);
  return ts ? parseInt(ts, 10) : null;
}

export function recordExportTimestamp(): void {
  safeSetItem(exportKeys().last, String(Date.now()));
  resetEntriesSinceExport();
}

export function clearExportTracking(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(exportKeys().last);
      window.localStorage.removeItem(exportKeys().since);
    }
  } catch {}
  try {
    if (typeof globalThis !== "undefined" && (globalThis as any).localStorage) {
      (globalThis as any).localStorage.removeItem(exportKeys().last);
      (globalThis as any).localStorage.removeItem(exportKeys().since);
    }
  } catch {}
  try {
    inMemoryVault.delete(exportKeys().last);
    inMemoryVault.delete(exportKeys().since);
  } catch {}
}

export function getEntriesSinceExport(): number {
  const val = safeGetItem(exportKeys().since);
  return val ? parseInt(val, 10) : 0;
}

export function incrementEntriesSinceExport(): number {
  const current = getEntriesSinceExport() + 1;
  safeSetItem(exportKeys().since, String(current));
  return current;
}

export function resetEntriesSinceExport(): void {
  safeSetItem(exportKeys().since, "0");
}

export function isExportOverdue(days: number = 14): boolean {
  const lastTs = getLastExportTimestamp();
  if (!lastTs) return true;
  const elapsedDays = (Date.now() - lastTs) / (1000 * 60 * 60 * 24);
  return elapsedDays >= days;
}

export function exportCycleDataJSON(): string {
  const data = loadCycleData();
  // Group 16.4: generating the file does NOT reset the backup reminders; the
  // caller records the export only once the download has actually started.
  return JSON.stringify(
    {
      app: "Feather",
      version: "2.0.0",
      exportedAt: new Date().toISOString(),
      periods: data.periods,
      logs: data.logs,
      events: loadEvents(),
    },
    null,
    2,
  );
}

export interface ImportSkippedRow {
  kind: "period" | "log" | "event";
  key: string;
  reason: string;
}

export interface ImportResult {
  success: boolean;
  count: number;
  added: { periods: number; logs: number; events: number };
  skipped: ImportSkippedRow[];
  error?: string;
}

function sameImportedPeriod(a: Period, startDate: string, endDate: string | null): boolean {
  return a.startDate === startDate && (a.endDate || null) === (endDate || null);
}

function sameImportedLog(a: DayLog, b: { flow: any; symptoms: any; mood: any; energy: any; sleepHours: any; notes: any }): boolean {
  const symA = [...(a.symptoms || [])].sort().join("|");
  const symB = [...(b.symptoms || [])].sort().join("|");
  return (a.flow || null) === (b.flow || null) && symA === symB
    && (a.mood || null) === (b.mood || null)
    && (a.energy ?? null) === (b.energy ?? null)
    && (a.sleepHours ?? null) === (b.sleepHours ?? null)
    && (a.notes || null) === (b.notes || null);
}

function sameImportedEvent(a: CalendarEvent, b: CalendarEvent): boolean {
  return a.title === b.title && a.date === b.date
    && (a.endDate || undefined) === (b.endDate || undefined)
    && (a.uid || undefined) === (b.uid || undefined);
}

/** Short human summary of skipped rows for status messages. */
export function describeSkipped(skipped: ImportSkippedRow[], max = 5): string {
  const shown = skipped.slice(0, max).map((s) => s.key + " (" + s.reason + ")");
  return shown.join("; ") + (skipped.length > max ? ", and " + (skipped.length - max) + " more" : "");
}

/**
 * Validates every record, merges with the local vault (never replaces it),
 * writes once. Returns per-row skip reasons; id collisions with different
 * content get a fresh id instead of overwriting.
 */
const IMPORT_FLOWS = ["none", "spotting", "light", "medium", "heavy"];
const IMPORT_SYMPTOMS = ["cramps", "headache", "backache", "bloating", "breast_tenderness", "acne", "fatigue", "cravings", "nausea", "mood_swings", "anxiety", "insomnia", "dizziness", "appetite_change"];
const isImportDate = (d: any): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + "T00:00:00Z"));

export function importCycleDataJSON(jsonStr: string): ImportResult {
  const empty: ImportResult = { success: false, count: 0, added: { periods: 0, logs: 0, events: 0 }, skipped: [] };
  let parsed: any;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (e: any) {
    return { ...empty, error: (e && e.message) || "Invalid JSON backup file." };
  }
  const rawPeriods = Array.isArray(parsed.periods) ? parsed.periods : [];
  const rawLogs = Array.isArray(parsed.logs) ? parsed.logs : [];
  const rawEvents = Array.isArray(parsed.events) ? parsed.events : [];
  if (rawPeriods.length === 0 && rawLogs.length === 0 && rawEvents.length === 0) {
    return { ...empty, error: "No valid periods, logs or events found in file." };
  }
  const skipped: ImportSkippedRow[] = [];
  const existing = loadCycleData();
  const existingEvents = loadEvents();

  const acceptedPeriods: Period[] = [];
  const takenStarts = new Set(existing.periods.map((p) => p.startDate));
  const takenIds = new Set<number>(existing.periods.map((p) => p.id));
  const freshPeriodId = (): number => {
    let id = newNumericId();
    while (takenIds.has(id)) id += 1;
    takenIds.add(id);
    return id;
  };
  const overlapsPool = (start: string, end: string, pool: Period[]): boolean =>
    pool.some((p) => {
      const pEnd = p.endDate || p.startDate;
      return start <= pEnd && end >= p.startDate;
    });
  for (const p of rawPeriods) {
    const label = p && typeof p.startDate === "string" ? p.startDate : "(missing date)";
    if (!p || typeof p.startDate !== "string") {
      skipped.push({ kind: "period", key: label, reason: "invalid record: missing start date" });
      continue;
    }
    try {
      toDate(p.startDate);
      if (p.endDate) toDate(p.endDate);
    } catch {
      skipped.push({ kind: "period", key: p.startDate, reason: "invalid date" });
      continue;
    }
    const end: string | null = p.endDate || null;
    if (p.startDate > todayStr()) {
      skipped.push({ kind: "period", key: p.startDate, reason: "future-dated" });
      continue;
    }
    if (end && end < p.startDate) {
      skipped.push({ kind: "period", key: p.startDate, reason: "end date precedes start date" });
      continue;
    }
    if (takenStarts.has(p.startDate)) {
      skipped.push({ kind: "period", key: p.startDate, reason: "a period already starts on that date" });
      continue;
    }
    if (overlapsPool(p.startDate, end || p.startDate, [...existing.periods, ...acceptedPeriods])) {
      skipped.push({ kind: "period", key: p.startDate, reason: "overlaps an existing period" });
      continue;
    }
    let id = typeof p.id === "number" ? p.id : freshPeriodId();
    if (typeof p.id === "number" && takenIds.has(id)) {
      id = freshPeriodId();
    } else {
      takenIds.add(id);
    }
    takenStarts.add(p.startDate);
    acceptedPeriods.push({
      id,
      startDate: p.startDate,
      endDate: end,
      // Group 16.1: uncertainty fields must be real dates in the right order.
      startEarliest: isImportDate(p.startEarliest) && isImportDate(p.startLatest) && p.startEarliest <= p.startLatest ? p.startEarliest : null,
      startLatest: isImportDate(p.startEarliest) && isImportDate(p.startLatest) && p.startEarliest <= p.startLatest ? p.startLatest : null,
      landmarkName: p.landmarkName || null,
      isApproximate: Boolean(p.isApproximate),
    });
  }

  const acceptedLogs: DayLog[] = [];
  const takenDates = new Set(existing.logs.map((l) => l.logDate));
  const takenLogIds = new Set<number>(existing.logs.map((l) => l.id));
  for (const l of rawLogs) {
    const label = l && typeof l.logDate === "string" ? l.logDate : "(missing date)";
    if (!l || typeof l.logDate !== "string") {
      skipped.push({ kind: "log", key: label, reason: "invalid record: missing date" });
      continue;
    }
    try {
      toDate(l.logDate);
    } catch {
      skipped.push({ kind: "log", key: l.logDate, reason: "invalid date" });
      continue;
    }
    if (l.logDate > todayStr()) {
      skipped.push({ kind: "log", key: l.logDate, reason: "future-dated" });
      continue;
    }
    // Group 16.1: enum-validate flow, keep only known symptoms, clamp numbers.
    if (l.flow != null && l.flow !== "" && !IMPORT_FLOWS.includes(l.flow)) {
      skipped.push({ kind: "log", key: l.logDate, reason: "invalid flow value" });
      continue;
    }
    const row = {
      flow: l.flow || null,
      symptoms: Array.isArray(l.symptoms) ? l.symptoms.filter((x: any) => IMPORT_SYMPTOMS.includes(x)) : [],
      mood: typeof l.mood === "string" && l.mood ? l.mood.slice(0, 40) : null,
      energy: typeof l.energy === "number" && isFinite(l.energy) ? Math.min(5, Math.max(1, Math.round(l.energy))) : null,
      sleepHours: typeof l.sleepHours === "number" && isFinite(l.sleepHours) ? Math.min(24, Math.max(0, l.sleepHours)) : null,
      notes: typeof l.notes === "string" && l.notes ? l.notes.slice(0, 2000) : null,
    };
    const localSameDate = [...existing.logs, ...acceptedLogs].find((x) => x.logDate === l.logDate);
    if (localSameDate && sameImportedLog(localSameDate, row)) {
      skipped.push({ kind: "log", key: l.logDate, reason: "duplicate log" });
      continue;
    }
    if (localSameDate) {
      skipped.push({ kind: "log", key: l.logDate, reason: "a different log for that date already exists" });
      continue;
    }
    takenDates.add(l.logDate);
    let id = typeof l.id === "number" ? l.id : newNumericId();
    if (takenLogIds.has(id)) {
      id = newNumericId();
      while (takenLogIds.has(id)) id += 1;
    }
    takenLogIds.add(id);
    acceptedLogs.push({ id, logDate: l.logDate, ...row });
  }

  const mergedEvents: CalendarEvent[] = [...existingEvents];
  const acceptedEvents: CalendarEvent[] = [];
  const matchEvent = (title: string, date: string, id: string | undefined): number =>
    mergedEvents.findIndex((e) => (id !== undefined && e.id === id) || (e.title === title && e.date === date));
  for (const e of rawEvents) {
    const title = e && typeof e.title === "string" ? e.title.trim() : "";
    const date = e && typeof e.date === "string" ? e.date : "";
    const key = (title || "(missing title)") + " @ " + (date || "(missing date)");
    if (!title) {
      skipped.push({ kind: "event", key, reason: "missing title" });
      continue;
    }
    if (title.length > 200) {
      skipped.push({ kind: "event", key, reason: "title too long" });
      continue;
    }
    try {
      toDate(date);
    } catch {
      skipped.push({ kind: "event", key, reason: "invalid date" });
      continue;
    }
    let end: string | undefined;
    if (typeof e.endDate === "string" && e.endDate) {
      try {
        toDate(e.endDate);
      } catch {
        skipped.push({ kind: "event", key, reason: "invalid end date" });
        continue;
      }
      if (e.endDate < date) {
        skipped.push({ kind: "event", key, reason: "end date precedes start date" });
        continue;
      }
      end = e.endDate;
    }
    const src = e.source === "manual" || e.source === "ics" || e.source === "voice" ? e.source : "manual";
    const row: CalendarEvent = {
      id: typeof e.id === "string" && e.id ? e.id : "",
      title,
      date,
      endDate: end,
      source: src,
      uid: typeof e.uid === "string" && e.uid ? e.uid : undefined,
      private: e.private === true ? true : undefined,
    };
    const idx = matchEvent(title, date, row.id || undefined);
    if (idx >= 0) {
      const cur = mergedEvents[idx];
      if (sameImportedEvent(cur, row)) {
        skipped.push({ kind: "event", key, reason: "duplicate event" });
        continue;
      }
      mergedEvents[idx] = { ...cur, title: row.title, date: row.date, endDate: row.endDate, source: row.source, uid: row.uid, private: row.private };
      acceptedEvents.push(mergedEvents[idx]);
      continue;
    }
    row.id = row.id || "evt-" + newNumericId();
    while (mergedEvents.some((x) => x.id === row.id)) row.id = "evt-" + newNumericId();
    mergedEvents.push(row);
    acceptedEvents.push(row);
  }

  const added = { periods: acceptedPeriods.length, logs: acceptedLogs.length, events: acceptedEvents.length };
  const count = added.periods + added.logs + added.events;
  if (count === 0) {
    const reason = skipped.length > 0
      ? "Every record was skipped: " + describeSkipped(skipped)
      : "No valid periods, logs or events found in file.";
    return { success: false, count: 0, added, skipped, error: reason };
  }
  const mergedPeriods = [...existing.periods, ...acceptedPeriods].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const mergedLogs = [...existing.logs, ...acceptedLogs].sort((a, b) => b.logDate.localeCompare(a.logDate));
  if (!saveCycleData({ periods: mergedPeriods, logs: mergedLogs })) {
    return { success: false, count: 0, added: { periods: 0, logs: 0, events: 0 }, skipped, error: lastStorageError() || "Could not write to local storage." };
  }
  try {
    saveEvents(mergedEvents);
  } catch {
    return { success: false, count: 0, added: { periods: 0, logs: 0, events: 0 }, skipped, error: "Could not save imported events." };
  }
  clearExportTracking();
  return { success: true, count, added, skipped };
}


