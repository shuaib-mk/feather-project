import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useCycle } from "../context/CycleContext";
import { PageHeader } from "../components/PageHeader";
import { EmptyState } from "../components/EmptyState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { prettyDate, countDailyNotes, effectivePeriodDurationDays, type Period, type DayLog } from "../cycleStorage";
import { useDiscreetMode } from "../lib/discreetMode";

export interface TimelineItem {
  id: string;
  date: string;
  isPeriod: boolean;
  periodItem?: Period;
  isLog: boolean;
  logItem?: DayLog;
}

export function buildAndFilterChronicleItems(
  periods: Period[],
  logs: DayLog[],
  filterType: "all" | "periods" | "logs",
): { allItems: TimelineItem[]; filteredItems: TimelineItem[] } {
  const dateMap = new Map<string, TimelineItem>();
  periods.forEach((p) => {
    const existing = dateMap.get(p.startDate) || {
      id: `p-${p.id || p.startDate}`,
      date: p.startDate,
      isPeriod: true,
      periodItem: p,
      isLog: false,
    };
    existing.isPeriod = true;
    existing.periodItem = p;
    dateMap.set(p.startDate, existing);
  });
  logs.forEach((l) => {
    const existing = dateMap.get(l.logDate) || {
      id: `l-${l.id || l.logDate}`,
      date: l.logDate,
      isPeriod: false,
      isLog: true,
      logItem: l,
    };
    existing.isLog = true;
    existing.logItem = l;
    dateMap.set(l.logDate, existing);
  });
  const allItems = Array.from(dateMap.values()).sort((a, b) => b.date.localeCompare(a.date));
  const filteredItems = allItems.filter((item) => {
    if (filterType === "periods") return item.isPeriod;
    if (filterType === "logs") return !item.isPeriod && item.isLog;
    return true;
  });
  return { allItems, filteredItems };
}

export function ChroniclePage() {
  const { data, removePeriod, removeLog } = useCycle();
  const { isDiscreet } = useDiscreetMode();
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [filterType, setFilterType] = useState<"all" | "periods" | "logs">("all");
  const [deleteTarget, setDeleteTarget] = useState<{
    type: "period" | "log";
    id?: number;
    date: string;
  } | null>(null);

  const toggleRevealItem = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const periods = data.periods;
  const logs = data.logs;
  const { allItems, filteredItems } = buildAndFilterChronicleItems(periods, logs, filterType);

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.type === "period" && deleteTarget.id != null) {
      removePeriod(deleteTarget.id);
    } else if (deleteTarget.type === "log") {
      removeLog(deleteTarget.date);
    }
    setDeleteTarget(null);
  };

  return (
    <div className="fe2-chronicle-screen space-y-6">
      <PageHeader
        title="Chronicle"
        subtitle="Every period and daily note you have saved, newest first."
        badge={`${allItems.length} entries`}
        actions={
          <div className="flex items-center gap-2">
            <Link
              to="/voice"
              className="liquid-glass-button rounded-full px-4 py-2 font-sans text-xs font-semibold cursor-pointer shadow-sm"
            >
              + Log New Entry
            </Link>
          </div>
        }
      />

      {/* Filter Tabs */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="w-full sm:w-auto overflow-x-auto no-scrollbar py-0.5">
          <div className="inline-flex rounded-full liquid-glass-pill p-1 gap-1 min-w-max">
            {[
              { id: "all", label: `All Entries (${allItems.length})` },
              { id: "periods", label: `Periods (${periods.length})` },
              { id: "logs", label: `Daily Notes (${countDailyNotes(periods, logs)})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id as any)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  filterType === tab.id
                    ? "liquid-glass-button text-stone-900 shadow-xs font-semibold"
                    : "text-stone-600 hover:text-stone-950"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <span className="font-sans text-[11px] text-stone-500 font-medium self-end sm:self-auto shrink-0">
          Saved in localStorage
        </span>
      </div>

      {/* Entries List */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title="No records found in this view"
          description="You haven't logged any cycle records yet. Use voice or natural text to record your first entry."
          action={
            <Link
              to="/voice"
              className="liquid-glass-button rounded-full px-5 py-2 font-sans text-xs font-semibold cursor-pointer shadow-sm"
            >
              Log Entry Now
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const p = item.periodItem;
            const l = item.logItem;
            const duration = p ? effectivePeriodDurationDays(p, periods, logs) : null;
            const isItemMasked = isDiscreet && !revealedIds[item.id];

            return (
              <div
                key={item.id}
                className="liquid-glass-card rounded-[22px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs hover:border-stone-300 transition-all"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-serif text-lg font-semibold text-stone-900">
                      {prettyDate(item.date)}
                    </span>

                    {isItemMasked ? (
                      <button
                        type="button"
                        onClick={() => toggleRevealItem(item.id)}
                        className="liquid-glass-pill rounded-full px-3 py-0.5 text-[11px] font-sans font-medium text-violet-700 cursor-pointer"
                      >
                        ••• · Tap to reveal details
                      </button>
                    ) : (
                      <>
                        {item.isPeriod && (
                          <span className="px-2.5 py-0.5 rounded-full font-sans text-[11px] font-semibold bg-rose-50/90 text-rose-700 border border-rose-200/80">
                            Period Start {duration ? `(${duration}d)` : ""}
                          </span>
                        )}

                        {item.isPeriod && (!l?.flow || l.flow === "none") ? (
                          <span className="px-2.5 py-0.5 rounded-full font-sans text-[11px] font-medium bg-stone-100 text-stone-600 border border-stone-200">
                            flow not noted
                          </span>
                        ) : l?.flow && l.flow !== "none" ? (
                          <span className="px-2.5 py-0.5 rounded-full font-sans text-[11px] font-medium bg-violet-50/90 text-violet-700 border border-violet-200/80">
                            {l.flow === "spotting" ? "spotting" : `${l.flow} flow`}
                          </span>
                        ) : null}

                        {p?.landmarkName && (
                          <span className="liquid-glass-pill rounded-full px-2.5 py-0.5 text-[11px] font-sans font-medium text-stone-700 inline-flex items-center gap-1.5">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-violet-600">
                              <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
                              <path d="M7 7h.01" />
                            </svg>
                            <span>{p.landmarkName}</span>
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {/* Symptoms & Notes Row */}
                  {!isItemMasked && (
                    <div
                      className={`flex items-center gap-2 flex-wrap text-xs text-stone-600 ${isDiscreet ? "cursor-pointer" : ""}`}
                      onClick={isDiscreet ? () => toggleRevealItem(item.id) : undefined}
                    >
                      {l?.symptoms && l.symptoms.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap">
                          {l.symptoms.map((sym) => (
                            <span
                              key={sym}
                              className="liquid-glass-pill rounded-full px-2.5 py-0.5 text-[11px] text-stone-600 font-sans"
                            >
                              {sym}
                            </span>
                          ))}
                        </div>
                      )}

                      {l?.notes && (
                        <span className="text-[11px] text-stone-600 italic">
                          "{l.notes}"
                        </span>
                      )}

                      {l?.energy != null && (
                        <span className="font-sans text-[11px] text-stone-500">
                          Energy: {l.energy}/5
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Delete Entry Control */}
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                  {item.isPeriod && p?.id != null && (
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          type: "period",
                          id: p.id,
                          date: item.date,
                        })
                      }
                      className="liquid-glass-pill rounded-full p-2 text-stone-400 hover:text-rose-600 cursor-pointer transition-colors"
                      aria-label={`Delete period for ${prettyDate(item.date)}`}
                      title="Delete period record"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 6h18" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                        <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  )}

                  {!item.isPeriod && item.isLog && (
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          type: "log",
                          date: item.date,
                        })
                      }
                      className="liquid-glass-pill rounded-full p-2 text-stone-400 hover:text-rose-600 cursor-pointer transition-colors"
                      aria-label={`Delete log for ${prettyDate(item.date)}`}
                      title="Delete daily log"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 6h18" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                        <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete History Record?"
        message={deleteTarget && (deleteTarget.type === "period" || data.periods.some((p) => p.startDate === deleteTarget.date))
          ? `This deletes the entire period starting ${prettyDate(deleteTarget.date)}, including that day's note. This cannot be undone.`
          : `Are you sure you want to remove the record for ${deleteTarget ? prettyDate(deleteTarget.date) : ""}? This cannot be undone.`}
        confirmLabel="Delete Record"
        cancelLabel="Cancel"
        isDestructive={true}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
