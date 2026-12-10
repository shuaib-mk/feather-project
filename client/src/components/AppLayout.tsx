import React, { type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { useCycle } from "../context/CycleContext";
import { useVoiceThread } from "../context/VoiceThreadContext";
import { clearPersistentChat } from "../lib/chatPersistence";
import { isDemoActive as isDemoModeActive, resetDemoData, isStorageVolatile } from "../lib/demoMode";
import { useDiscreetMode } from "../lib/discreetMode";
import { lastVaultLoadProblem } from "../cycleStorage";

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const location = useLocation();
  const { clearThread } = useVoiceThread();
  const isVoicePage = location.pathname === "/voice";
  const sectionName = ({ "/": "Overview", "/calendar": "Calendar", "/stats": "Cycles", "/chronicle": "History", "/vault": "Privacy & data", "/scanner": "Diary scanner", "/settings": "Settings" } as Record<string, string>)[location.pathname] || "Your space";
  const {
    showOverdueBanner,
    dismissOverdueBanner,
    backupToast,
    dismissBackupToast,
    exportBackup,
    isDemoActive,
    clearDemo,
    refreshData,
  } = useCycle();
  const { isDiscreet, isQuickHidden, toggleQuickHide } = useDiscreetMode();
  // Group 16.2: a vault that could not be read is reported, never silently shown as empty.
  const vaultProblem = lastVaultLoadProblem();
  // Group 14: computed once per mount; a probe write tells us if storage survives a refresh.
  const [storageVolatile] = React.useState(() => isStorageVolatile());

  if (isQuickHidden) {
    return (
      <>
        <div className="feather-fixed-background" aria-hidden="true" />
        <div className="min-h-dvh w-full text-stone-900 px-4 py-8 max-w-2xl mx-auto space-y-4 font-sans">
          <div className="flex items-center justify-between border-b border-stone-300/60 pb-3">
            <div>
              <h1 className="font-serif text-xl font-semibold text-stone-900">Notes</h1>
              <p className="text-xs text-stone-500">Personal scratchpad</p>
            </div>
            <button
              type="button"
              onClick={toggleQuickHide}
              className="liquid-glass-button rounded-full px-4 py-2 text-xs font-sans font-semibold cursor-pointer shadow-xs"
            >
              Restore view
            </button>
          </div>
          <div className="liquid-glass-card rounded-[20px] p-5 space-y-2">
            <h2 className="text-sm font-semibold text-stone-800">Weekly errands</h2>
            <ul className="text-xs text-stone-600 space-y-1 list-disc pl-4">
              <li>Pick up groceries and herbal tea</li>
              <li>Reply to study group messages</li>
              <li>Review calendar for next month</li>
            </ul>
          </div>
          <div className="liquid-glass-card rounded-[20px] p-5 space-y-2">
            <h2 className="text-sm font-semibold text-stone-800">Reading list</h2>
            <p className="text-xs text-stone-600">Chapter 4 notes and bookmarks saved locally.</p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {/* Fixed Ambient Background Canvas (Eliminates scroll tearing & white void) */}
      <div className="feather-fixed-background" aria-hidden="true" />

      {/* Main Content Layout */}
      <div className={isVoicePage ? "fixed inset-0 flex h-full w-full flex-col overflow-hidden pt-[calc(0.75rem+env(safe-area-inset-top,0px))] text-stone-900 antialiased" : "min-h-dvh w-full pt-[calc(2rem+env(safe-area-inset-top,0px))] text-stone-900 antialiased selection:bg-teal-100 selection:text-teal-950 md:pt-6"}>
        {/* Main Spacious Canvas (Accessible Main Landmark) */}
        <main
          id="main-content"
          className={isVoicePage ? "fe-main fe-voice-main mx-auto flex min-h-0 w-full max-w-[1500px] flex-1 flex-col overflow-hidden px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:pb-4 lg:pl-[17.5rem] lg:pr-8" : "fe-main mx-auto min-h-[85dvh] w-full max-w-[1500px] space-y-6 px-4 pb-[calc(7.5rem+env(safe-area-inset-bottom,20px))] sm:px-6 sm:py-3 lg:pb-12 lg:pl-[17.5rem] lg:pr-8"}
        >
          {!isVoicePage && <div className="fe-topbar flex items-center justify-between gap-3 pb-2">
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-[.2em] text-teal-800">Feather / {sectionName}</span>
              <span className="block text-xs text-stone-500">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</span>
            </div>
            <Link to="/voice" className="fe-topbar-action liquid-glass-button inline-flex min-h-[42px] items-center gap-2 rounded-full px-4 text-xs font-semibold">+ New log</Link>
          </div>}
          {/* Persistent Discreet Mode Quick-Hide Bar */}
          {isDiscreet && (
            <div role="status" className="rounded-[20px] liquid-glass-card p-3 sm:p-3.5 flex items-center justify-between gap-3 text-xs font-sans text-stone-900 shadow-sm border border-stone-300/80">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-stone-700 shrink-0" />
                <span className="font-medium text-stone-800">Discreet Mode on · Sensitive values masked (tap to reveal)</span>
              </div>
              <button
                type="button"
                onClick={toggleQuickHide}
                className="liquid-glass-button rounded-full px-4 py-1.5 font-sans text-xs font-semibold cursor-pointer shadow-xs shrink-0"
              >
                Quick hide
              </button>
            </div>
          )}

          {/* Persistent Demo Mode Banner: one slim strip */}
          {(isDemoActive || isDemoModeActive()) && (
            <div role="status" className="liquid-glass-pill flex items-center justify-between gap-3 rounded-[18px] px-3 py-2 text-xs font-sans text-stone-800 !border-violet-200/70 !bg-violet-50/75 sm:px-4">
              <div className="min-w-0 leading-tight">
                <span className="font-semibold text-violet-900">Demo Mode Active:</span>{" "}
                <span className="text-stone-600 hidden sm:inline">Fictional data. Your real vault is untouched; changes are kept when you refresh.</span>
                <span className="text-stone-600 sm:hidden">Fictional data</span>
                {storageVolatile && <span className="block text-amber-800 font-medium" data-testid="storage-volatile">This browser isn't keeping data between refreshes (private window or blocked storage), so demo changes will reset when you reload.</span>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => { resetDemoData(); clearThread(); clearPersistentChat(); refreshData(); window.dispatchEvent(new CustomEvent("feather_events_changed")); }}
                  className="rounded-full px-3 py-1.5 font-sans text-xs text-violet-800 hover:bg-white/80 cursor-pointer min-h-[36px]"
                  data-testid="reset-demo"
                >
                  Reset demo
                </button>
                <button
                  type="button"
                  onClick={clearDemo}
                  className="liquid-glass-button rounded-full px-3.5 py-1.5 font-sans text-xs font-semibold cursor-pointer min-h-[36px]"
                >
                  Exit demo
                </button>
              </div>
            </div>
          )}
          {vaultProblem && (
            <div role="alert" data-testid="vault-load-problem" className="rounded-[18px] liquid-glass-card border border-rose-200/80 bg-rose-50/40 px-4 py-2.5 text-xs text-rose-900 font-sans">
              {vaultProblem}
            </div>
          )}
          {/* Gentle 14-Day Export Overdue Reminder Banner */}
          {showOverdueBanner && !(isDemoActive || isDemoModeActive()) && (
            <div className="rounded-[20px] liquid-glass-card p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-sans text-stone-800 shadow-xs border border-amber-200/80 bg-amber-50/40">
              <div className="flex items-center gap-2.5">
                <div className="size-6 rounded-full bg-amber-200/40 border border-amber-300/40 flex items-center justify-center shrink-0 text-amber-800">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                </div>
                <div className="leading-tight">
                  <span className="font-semibold text-stone-900">Back up your data:</span>{" "}
                  <span className="text-stone-700">it's been 14+ days since your last export.</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={exportBackup}
                  className="liquid-glass-button rounded-full px-3.5 py-1 font-sans text-xs font-semibold cursor-pointer shadow-xs"
                >
                  Export backup
                </button>
                <button
                  type="button"
                  onClick={dismissOverdueBanner}
                  className="text-stone-600 hover:text-stone-900 text-xs px-2 py-1 cursor-pointer font-sans font-medium"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Page Content */}
          <div className={isVoicePage ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" : "fe-page"}>
            {children}
          </div>

          {/* Minimal Editorial Footer (Hidden on chat page to allow viewport-locked experience) */}
          {!isVoicePage && (
            <footer className="pt-8 pb-4 text-center border-t border-stone-200/40 text-[11px] text-stone-600 font-sans space-y-1">
              <p className="flex items-center justify-center gap-2 flex-wrap">
                <span>Feather · voice-first cycle companion</span>
                <span>·</span>
                <Link to="/vault" className="underline hover:text-stone-900">Local Vault</Link>
                <span>·</span>
                <Link to="/settings" className="underline hover:text-stone-900">Settings</Link>
              </p>
              <p className="text-[10px] text-stone-500 font-sans">
                Feather AI Assistant · Private BYOK AI companion with on-device data vault
              </p>
            </footer>
          )}
        </main>
      </div>

      {/* Navigation Sidebar & Floating Dock (Direct root sibling; never trapped in an ancestor scroll container) */}
      <Sidebar />

      {/* Non-Blocking Backup Toast (After every 5 confirmed entries) */}
      {backupToast && !(isDemoActive || isDemoModeActive()) && (
        <div className="fixed top-[calc(3.5rem+env(safe-area-inset-top,0px))] md:top-[calc(1.5rem+env(safe-area-inset-top,0px))] left-3 right-3 sm:left-auto sm:right-8 z-50 flex items-center gap-2.5 sm:gap-3 rounded-[20px] liquid-glass-island px-3.5 sm:px-4 py-2.5 font-sans text-xs font-medium text-stone-900 shadow-xl border border-white animate-in fade-in slide-in-from-top-3 max-w-sm sm:max-w-md mx-auto sm:mx-0">
          <div className="size-7 rounded-full liquid-glass-pill text-stone-900 flex items-center justify-center shrink-0">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <span className="block font-bold text-stone-900 truncate">Back up your data</span>
            <span className="text-[11px] text-stone-600 block truncate sm:whitespace-normal">Your entries live only on this device.</span>
          </div>
          <button
            type="button"
            onClick={exportBackup}
            className="liquid-glass-button rounded-full px-3.5 py-1 text-xs font-sans font-semibold shrink-0 cursor-pointer shadow-sm"
          >
            Export
          </button>
          <button
            type="button"
            onClick={dismissBackupToast}
            className="text-stone-400 hover:text-stone-800 p-1 cursor-pointer shrink-0 inline-flex items-center justify-center"
            aria-label="Close toast"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}
    </>
  );
}
