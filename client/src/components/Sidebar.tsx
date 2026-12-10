import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

interface NavItem {
  path: string;
  label: string;
  shortLabel: string;
  icon: (active: boolean) => React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    path: "/",
    label: "Home",
    shortLabel: "Home",
    icon: (active) => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2.2" : "1.8"} strokeLinecap="round" strokeLinejoin="round">
        <rect width="7" height="9" x="3" y="3" rx="1" />
        <rect width="7" height="5" x="14" y="3" rx="1" />
        <rect width="7" height="9" x="14" y="12" rx="1" />
        <rect width="7" height="5" x="3" y="16" rx="1" />
      </svg>
    ),
  },
  {
    path: "/calendar",
    label: "Calendar",
    shortLabel: "Calendar",
    icon: (active) => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2.2" : "1.8"} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2"/>
        <line x1="16" y1="2" x2="16" y2="6"/>
        <line x1="8" y1="2" x2="8" y2="6"/>
        <line x1="3" y1="10" x2="21" y2="10"/>
      </svg>
    ),
  },
  {
    path: "/voice",
    label: "Log by voice",
    shortLabel: "Voice",
    icon: (active) => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2.2" : "1.8"} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" y1="19" x2="12" y2="22" />
      </svg>
    ),
  },
  {
    path: "/stats",
    label: "Your cycles",
    shortLabel: "Cycles",
    icon: (active) => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2.2" : "1.8"} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
    ),
  },
  {
    path: "/chronicle",
    label: "Chronicle",
    shortLabel: "History",
    icon: (active) => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2.2" : "1.8"} strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
        <path d="M6 6h10" />
        <path d="M6 10h10" />
      </svg>
    ),
  },
  {
    path: "/vault",
    label: "Privacy & data",
    shortLabel: "Vault",
    icon: (active) => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2.2" : "1.8"} strokeLinecap="round" strokeLinejoin="round">
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    ),
  },
  {
    path: "/scanner",
    label: "Diary Scanner",
    shortLabel: "Scanner",
    icon: (active) => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2.2" : "1.8"} strokeLinecap="round" strokeLinejoin="round">
        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
        <circle cx="12" cy="13" r="4" />
      </svg>
    ),
  },
  {
    path: "/settings",
    label: "Settings",
    shortLabel: "Settings",
    icon: (active) => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2.2" : "1.8"} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

export function Sidebar() {
  const location = useLocation();
  const [isExpanded, setIsExpanded] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => setMoreOpen(false), [location.pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setMoreOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [moreOpen]);

  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/";
    return location.pathname.startsWith(path);
  };

  const handleMouseLeave = () => {
    setIsExpanded(false);
  };

  return (
    <>
      {/* Desktop glass rail: compact at rest, expands smoothly without shifting the page. */}
      <aside
        data-slot="sidebar"
        className={`fe-sidebar fixed left-5 z-40 hidden select-none lg:flex ${isExpanded ? "is-expanded" : ""}`}
        onMouseEnter={() => setIsExpanded(true)}
        onMouseLeave={handleMouseLeave}
        onFocusCapture={() => setIsExpanded(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsExpanded(false);
        }}
        style={{
          top: "max(1.25rem, calc(env(safe-area-inset-top, 0px) + 1rem))",
        }}
      >
        <div
          data-slot="sidebar-card"
          className="fe-nav-rail flex w-full max-h-[calc(100dvh-2.5rem)] flex-col rounded-[24px] p-2 shadow-lg"
        >
          <Link
            to="/"
            onClick={handleMouseLeave}
            className="fe-sidebar-link flex h-11 items-center rounded-[16px] text-stone-900"
            aria-label="Feather Home"
          >
            <span className="fe-sidebar-icon">
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
                <line x1="16" y1="8" x2="2" y2="22" />
                <line x1="17.5" y1="15" x2="9" y2="15" />
              </svg>
            </span>
            <span className="fe-sidebar-label">
              <span className="block font-serif text-base font-semibold">Feather</span>
              <span className="block text-[10px] font-medium text-stone-500">Cycle companion</span>
            </span>
          </Link>

          <div className="my-3 h-px w-full bg-stone-900/10" />
          <span className="fe-sidebar-label px-3 pb-2 text-[10px] font-bold uppercase tracking-[.18em] text-stone-500">Your space</span>
          <nav aria-label="Desktop Navigation" className="no-scrollbar flex min-h-0 flex-col gap-1 overflow-y-auto py-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.path);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={handleMouseLeave}
                  className={`fe-sidebar-link flex h-10 shrink-0 items-center rounded-[14px] ${
                    active
                      ? "liquid-glass-nav-active text-white"
                      : "liquid-glass-nav-item text-stone-700"
                  }`}
                  aria-label={item.label}
                >
                  <span className="fe-sidebar-icon">{item.icon(active)}</span>
                  <span className="fe-sidebar-label truncate font-sans text-[13px] font-medium">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="my-3 h-px w-full bg-stone-900/10" />
          <div
            data-slot="sidebar-badge"
            aria-label="Data stored on your device. AI answers are generated in the cloud from what you send"
            className="fe-sidebar-link flex h-10 shrink-0 items-center rounded-[14px] text-emerald-700"
          >
            <span className="fe-sidebar-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </span>
            <span className="fe-sidebar-label font-sans text-[11px] font-semibold text-stone-700">Stored on this device</span>
          </div>
        </div>
      </aside>

      <nav
        aria-label="Mobile Navigation"
        className="fixed left-3 right-3 z-40 mx-auto flex max-w-md items-center justify-around rounded-[22px] liquid-glass-dock px-2 py-1.5 lg:hidden"
        style={{
          bottom: "max(0.6rem, env(safe-area-inset-bottom, 0.6rem))",
        }}
      >
        {[NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[4]].map((item) => {
          const active = isActive(item.path);
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex min-w-14 flex-col items-center gap-1 rounded-[14px] px-2 py-1.5 text-xs ${
                active
                  ? "liquid-glass-nav-active text-white"
                  : "text-stone-600"
              }`}
              aria-label={item.shortLabel}
            >
              {item.icon(active)}
              <span className="font-sans text-[10px] font-medium">
                {item.shortLabel}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-label="More pages"
          aria-expanded={moreOpen}
          aria-controls="fe-more-menu"
          onClick={() => setMoreOpen((open) => !open)}
          className={`flex min-w-14 flex-col items-center gap-1 rounded-[14px] px-2 py-1.5 text-xs ${moreOpen || ["/stats", "/vault", "/scanner", "/settings"].some(isActive) ? "liquid-glass-nav-active text-white" : "text-stone-600"}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>
          <span className="font-sans text-[10px] font-medium">More</span>
        </button>
      </nav>
      {moreOpen && <>
        <button type="button" className="fixed inset-0 z-30 bg-stone-950/20 lg:hidden" aria-label="Close more pages" onClick={() => setMoreOpen(false)} />
        <nav id="fe-more-menu" className="fe-more-menu fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-40 mx-auto max-w-md rounded-[22px] p-3 lg:hidden" aria-label="More pages">
          <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[.15em] text-stone-500">Explore Feather</p>
          {[NAV_ITEMS[3], NAV_ITEMS[5], NAV_ITEMS[6], NAV_ITEMS[7]].map((item) => <Link key={item.path} to={item.path} className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-sm font-medium ${isActive(item.path) ? "liquid-glass-nav-active" : "text-stone-800 hover:bg-stone-100"}`}>{item.icon(isActive(item.path))}{item.label}</Link>)}
        </nav>
      </>}
    </>
  );
}
