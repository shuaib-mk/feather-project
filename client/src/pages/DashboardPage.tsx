import React, { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCycle } from "../context/CycleContext";
import { NextThirtyDaysStrip } from "./CalendarPage";
import { PlanAroundIt } from "../components/PlanAroundIt";
import { PageHeader } from "../components/PageHeader";
import { EmptyState } from "../components/EmptyState";
import { diffDays, prettyDate, todayStr, effectivePeriodEndDate, type Period, type DayLog } from "../cycleStorage";
import { getDayGreeting } from "../lib/localDate";
import { useDiscreetMode } from "../lib/discreetMode";
import { gradeWindowTrust, formatWindowTrustLine } from "../lib/planInsights";

/** "Oct 29" style short date for compact tiles. */
function shortDay(key: string): string {
  const d = new Date(key + "T12:00:00Z");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function DashboardPage() {
  const { data, stats, loadDemo, isDemoActive } = useCycle();
  const { isDiscreet } = useDiscreetMode();
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const navigate = useNavigate();

  const toggleReveal = (key: string) => {
    setRevealed((prev) => ({ ...prev, [key]: !prev[key] }));
  };
  const isMasked = (key: string) => isDiscreet && !revealed[key];

  const periods = data.periods;
  const logs = data.logs;
  const hasHistory = periods.length > 0;

  // Latest cycle start
  const latestPeriod = hasHistory
    ? [...periods].sort((a, b) => b.startDate.localeCompare(a.startDate))[0]
    : null;

  // Days until next predicted period
  const daysUntilNext = stats.nextPeriodDate
    ? diffDays(todayStr(), stats.nextPeriodDate)
    : null;

  // Recent 3 activity logs
  const recentLogs = [...logs]
    .sort((a, b) => b.logDate.localeCompare(a.logDate))
    .slice(0, 3);

  // Logging streak calculation
  const isLoggedToday = logs.some((l) => l.logDate === todayStr()) ||
    periods.some((p) => p.startDate <= todayStr() && (p.endDate ? p.endDate >= todayStr() : p.startDate === todayStr()));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cycle Overview"
        subtitle={getDayGreeting() + " \u00b7 here's where your cycle stands."}
        actions={
          <div className="flex items-center gap-2">
            <Link
              to="/voice"
              className="liquid-glass-button rounded-full px-4 py-2 min-h-[40px] font-sans text-xs font-semibold hidden sm:flex items-center gap-2 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="22" />
              </svg>
              <span>Log by voice</span>
            </Link>
          </div>
        }
      />

      {!isDemoActive && !hasHistory && (
        <div className="liquid-glass-card rounded-[24px] p-5 flex flex-wrap gap-3 items-center justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold">New here?</h2>
            <p className="text-xs text-stone-600">Try fictional demo data, or start with your own empty vault.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={loadDemo} className="liquid-glass-button rounded-full px-5 min-h-[44px] text-xs font-semibold">Try Demo</button>
            <Link to="/voice" className="liquid-glass-pill rounded-full px-5 min-h-[44px] text-xs inline-flex items-center">Start fresh</Link>
          </div>
        </div>
      )}

      <section className="fe-hero relative overflow-hidden rounded-[28px] p-6 sm:p-8 lg:p-10" aria-label="Cycle at a glance">
        <div className="relative z-10 grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_15rem]">
          <div className="max-w-xl">
            <span className="fe-eyebrow">A little space for you</span>
            <h2 className="mt-4 font-serif text-[2.1rem] leading-[1.1] tracking-tight sm:text-[3rem]">
              {isDiscreet ? "Your cycle, your pace." : hasHistory && stats.nextPeriodDate ? "A clearer picture of your cycle." : "Begin with what you remember."}
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/80">
              {hasHistory ? "Your logged days and estimated window, together in one calm place. Estimates can shift as you add more history." : "Say or type a period start, even if you only remember it relative to a holiday. Check every detail before saving."}
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link to="/voice" className="fe-hero-button inline-flex min-h-[46px] items-center rounded-full px-5 text-sm font-semibold">Log an entry <span aria-hidden="true" className="ml-3">↗</span></Link>
              <Link to="/calendar" className="fe-hero-secondary inline-flex min-h-[46px] items-center rounded-full px-5 text-sm font-semibold">Open calendar</Link>
            </div>
          </div>
          <div className="fe-hero-orbit mx-auto flex size-48 flex-col items-center justify-center rounded-full text-center sm:size-56" aria-label={isDiscreet ? "Cycle estimate hidden" : stats.nextPeriodDate ? `Estimated date ${prettyDate(stats.nextPeriodDate)}` : "Waiting for cycle history"}>
            <span className="text-[10px] font-bold uppercase tracking-[.2em] text-white/70">{isDiscreet ? "Private" : stats.nextPeriodDate ? "Most likely" : "Your space"}</span>
            <span className="mt-2 font-serif text-2xl leading-tight text-white">{isDiscreet ? "•••" : stats.nextPeriodDate ? shortDay(stats.nextPeriodDate) : "Feather"}</span>
            <span className="mt-1 text-[11px] text-white/70">{isDiscreet ? "Details hidden" : stats.nextPeriodDate ? "Estimated start" : "Start when ready"}</span>
          </div>
        </div>
      </section>

      {!hasHistory ? (
        <EmptyState
          title="No cycle entries in your vault yet"
          description="Log your first period by voice or text. Your entries are stored on this device."
          action={
            <div className="flex items-center gap-2.5 flex-wrap justify-center">
              <Link
                to="/voice"
                className="liquid-glass-button rounded-full px-5 py-2 font-sans text-xs font-semibold cursor-pointer shadow-sm"
              >
                Log your first period
              </Link>
              <p className="basis-full text-center text-[11px] text-stone-500">Tell me your last few periods, for example: my periods started October 2nd and September 9th.</p>
            </div>
          }
        />
      ) : (
        <>
          {/* Key Cycle Statistics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div
              className={`liquid-glass-card rounded-[20px] p-4 space-y-1 min-w-0 ${isDiscreet ? "cursor-pointer" : ""}`}
              onClick={isDiscreet ? () => toggleReveal("nextEstimate") : undefined}
            >
              <div className="flex items-center justify-between gap-1 flex-wrap">
                <span className="font-sans text-xs font-medium text-stone-500 shrink-0">
                  Most likely
                </span>
                {!isMasked("nextEstimate") && stats.predictionStatus === "overdue" && (
                  <span className="liquid-glass-pill px-2 py-0.5 rounded-full text-[10px] font-sans font-medium text-amber-900 border border-amber-200/80 shrink-0">
                    Past Expected
                  </span>
                )}
                {!isMasked("nextEstimate") && stats.predictionStatus === "provisional" && (
                  <span className="liquid-glass-pill px-2 py-0.5 rounded-full text-[10px] font-sans font-medium text-stone-700 border border-stone-200/80 shrink-0">
                    Provisional
                  </span>
                )}
              </div>
              {isMasked("nextEstimate") ? (
                <>
                  <div className="font-serif text-2xl font-semibold text-stone-700 truncate">•••</div>
                  <span className="font-sans text-[11px] text-violet-700 font-medium block truncate">Tap to reveal estimate</span>
                </>
              ) : (
                <>
                  <div className="font-serif text-2xl font-semibold text-stone-900 truncate">
                    {stats.nextPeriodDate ? prettyDate(stats.nextPeriodDate) : "Estimating"}
                  </div>
                  <span className="font-sans text-[11px] text-violet-700 font-medium block leading-snug" title={stats.earliestNextDate && stats.latestNextDate ? `${prettyDate(stats.earliestNextDate)} – ${prettyDate(stats.latestNextDate)}` : undefined}>
                    {stats.earliestNextDate && stats.latestNextDate
                      ? `Window ${shortDay(stats.earliestNextDate)} – ${shortDay(stats.latestNextDate)}`
                      : daysUntilNext != null
                      ? daysUntilNext > 0
                        ? `In ~${daysUntilNext} days`
                        : daysUntilNext === 0
                        ? "Predicted today"
                        : `${Math.abs(daysUntilNext)}d past est.`
                      : "Based on logs"}
                  </span>
                  <span data-testid="window-trust" className="font-sans text-[11px] text-stone-500 block leading-snug">{formatWindowTrustLine(gradeWindowTrust(stats.statistics?.allCycleLengths ?? []))}</span>
                </>
              )}
            </div>

            <div
              className={`liquid-glass-card rounded-[20px] p-4 space-y-1 min-w-0 ${isDiscreet ? "cursor-pointer" : ""}`}
              onClick={isDiscreet ? () => toggleReveal("cycleLength") : undefined}
            >
              <span className="font-sans text-xs font-medium text-stone-500 block truncate">
                Cycle Length
              </span>
              {isMasked("cycleLength") ? (
                <>
                  <div className="font-serif text-2xl font-semibold text-stone-700 truncate">•••</div>
                  <span className="font-sans text-[11px] text-stone-500 block leading-snug">Tap to reveal</span>
                </>
              ) : (
                <>
                  <div className="font-serif text-2xl font-semibold text-stone-900 truncate">
                    {stats.isDefaultCycle ? "Not enough data yet" : `${stats.medianCycleLength || stats.avgCycleLength}d`}
                  </div>
                  <span className="font-sans text-[11px] text-stone-500 block leading-snug">
                    {stats.isDefaultCycle ? "Log a completed cycle to learn this" : "Observed median"}
                  </span>
                </>
              )}
            </div>

            <div
              className={`liquid-glass-card rounded-[20px] p-4 space-y-1 min-w-0 ${isDiscreet ? "cursor-pointer" : ""}`}
              onClick={isDiscreet ? () => toggleReveal("flowDuration") : undefined}
            >
              <span className="font-sans text-xs font-medium text-stone-500 block truncate">
                Flow Duration
              </span>
              {isMasked("flowDuration") ? (
                <>
                  <div className="font-serif text-2xl font-semibold text-stone-700 truncate">•••</div>
                  <span className="font-sans text-[11px] text-stone-500 block leading-snug">Tap to reveal</span>
                </>
              ) : (
                <>
                  <div className="font-serif text-2xl font-semibold text-stone-900 truncate">
                    {stats.isDefaultPeriod ? "Not enough data yet" : `${stats.avgPeriodLength}d`}
                  </div>
                  <span className="font-sans text-[11px] text-stone-500 block leading-snug">
                    {stats.isDefaultPeriod ? "Log a completed period to learn this" : "Observed average"}
                  </span>
                </>
              )}
            </div>

            <div className="liquid-glass-card rounded-[20px] p-4 space-y-1 min-w-0">
              <span className="font-sans text-xs font-medium text-stone-500 block truncate">
                Storage
              </span>
              <div className="font-serif text-2xl font-semibold text-emerald-700 flex items-center gap-1.5 truncate">
                <span>On device</span>
                <span className="size-2 rounded-full bg-emerald-500 shrink-0" />
              </div>
              <span className="font-sans text-[11px] text-stone-500 block leading-snug">
                AI replies use the cloud
              </span>
            </div>
          </div>

          {/* Dual Panel: Latest Cycle Summary & Recent Activity */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Latest Period Summary */}
            <div className="liquid-glass-card rounded-[22px] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-stone-200/50 pb-2.5">
                <span className="font-sans text-xs font-semibold text-stone-700">
                  Last period
                </span>
                <Link
                  to="/chronicle"
                  className="font-sans text-xs font-medium text-violet-700 hover:text-violet-900"
                >
                  History →
                </Link>
              </div>

              {latestPeriod ? (
                isMasked("latestPeriod") ? (
                  <button
                    type="button"
                    onClick={() => toggleReveal("latestPeriod")}
                    className="w-full text-left p-3 rounded-[14px] liquid-glass-tile text-xs font-sans text-stone-700 cursor-pointer flex items-center justify-between"
                  >
                    <span>••• · Sensitive entry masked</span>
                    <span className="text-violet-700 font-semibold">Tap to reveal</span>
                  </button>
                ) : (
                  <div className="space-y-2" onClick={isDiscreet ? () => toggleReveal("latestPeriod") : undefined}>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-serif text-lg font-semibold text-stone-900">
                          {prettyDate(latestPeriod.startDate)}
                        </div>
                        <span className="text-xs text-stone-500">
                          {effectivePeriodEndDate(latestPeriod, data.periods, data.logs) !== latestPeriod.startDate
                            ? `To ${prettyDate(effectivePeriodEndDate(latestPeriod, data.periods, data.logs))} (${diffDays(latestPeriod.startDate, effectivePeriodEndDate(latestPeriod, data.periods, data.logs)) + 1} days)`
                            : "Start date logged"}
                        </span>
                      </div>

                      {latestPeriod.landmarkName && (
                        <span className="liquid-glass-pill rounded-full px-2.5 py-1 text-[11px] font-sans font-medium text-stone-700 flex items-center gap-1.5">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-violet-600">
                            <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
                            <path d="M7 7h.01" />
                          </svg>
                          <span>{latestPeriod.landmarkName}</span>
                        </span>
                      )}
                    </div>

                  </div>
                )
              ) : (
                <p className="text-xs text-stone-500">No period records yet.</p>
              )}
            </div>

            {/* Recent Daily Logs */}
            <div className="liquid-glass-card rounded-[22px] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-stone-200/50 pb-2.5">
                <span className="font-sans text-xs font-semibold text-stone-700">
                  Recent logs
                </span>
                <Link
                  to="/chronicle"
                  className="font-sans text-xs font-medium text-violet-700 hover:text-violet-900"
                >
                  All logs →
                </Link>
              </div>

              {recentLogs.length > 0 ? (
                <div className="space-y-2">
                  {recentLogs.map((log) => {
                    const logKey = `log-${log.id || log.logDate}`;
                    const masked = isMasked(logKey);
                    return (
                      <div
                        key={log.id || log.logDate}
                        onClick={isDiscreet ? () => toggleReveal(logKey) : undefined}
                        className={`p-2.5 rounded-[14px] liquid-glass-tile flex items-center justify-between text-xs ${isDiscreet ? "cursor-pointer" : ""}`}
                      >
                        <div>
                          <span className="font-semibold text-stone-900 block font-sans">
                            {prettyDate(log.logDate)}
                          </span>
                          {masked ? (
                            <span className="text-[11px] font-sans text-violet-700 font-medium">
                              ••• · Tap to reveal flow &amp; symptoms
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                              {log.flow ? (
                                <span className="text-[11px] font-sans px-2.5 py-0.5 rounded-full bg-rose-50/90 text-rose-700 font-medium border border-rose-200/80">
                                  {log.flow === "spotting" ? "spotting" : `${log.flow} flow`}
                                </span>
                              ) : log.kind === "period_started" ? (
                                <span className="text-[11px] font-sans px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-600 font-medium border border-stone-200">
                                  flow not noted
                                </span>
                              ) : null}
                              {log.symptoms && log.symptoms.slice(0, 2).map((s) => (
                                <span key={s} className="text-[11px] text-stone-600">
                                  · {s}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        {!masked && log.energy != null && (
                          <span className="text-[11px] font-sans text-stone-500 shrink-0">
                            Energy: {log.energy}/5
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-stone-500 py-3">No daily symptom notes logged yet.</p>
              )}
            </div>
          </div>

        </>
      )}
      <NextThirtyDaysStrip />
      <PlanAroundIt maskWhenDiscreet />
    </div>
  );
}
