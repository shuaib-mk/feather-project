import React, { useEffect, useState } from "react";
import { PipAnimation } from "./PipAnimation";
import { Link, useLocation } from "react-router-dom";

const navigation = [
  { path: "/", label: "Overview", icon: "home" },
  { path: "/calendar", label: "Calendar", icon: "calendar" },
  { path: "/voice", label: "Voice studio", icon: "voice" },
  { path: "/stats", label: "Your cycles", icon: "stats" },
  { path: "/chronicle", label: "Chronicle", icon: "chronicle" },
  { path: "/vault", label: "Privacy & data", icon: "vault" },
  { path: "/scanner", label: "Diary scanner", icon: "scanner" },
  { path: "/settings", label: "Settings", icon: "settings" },
] as const;

export function Sidebar() {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => setMoreOpen(false), [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMoreOpen(false); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [moreOpen]);
  const active = (path: string) => path === "/" ? pathname === "/" : pathname.startsWith(path);
  const item = (entry: typeof navigation[number], mobile = false) => (
    <Link key={entry.path} to={entry.path} aria-current={active(entry.path) ? "page" : undefined}
      className={`fe2-nav-link ${mobile ? "fe2-nav-mobile" : ""} ${active(entry.path) ? "is-active" : ""}`}>
      <img src={`/icons/${entry.icon}.svg`} alt="" width="22" height="22" />
      <span>{entry.label}</span>
    </Link>
  );
  return <>
    <aside className="fe2-sidebar" aria-label="Feather navigation">
      <Link to="/" className="fe2-brand"><img src="/icons/mark.svg" alt="" width="35" height="35" /><span><strong>feather</strong><small>YOUR CYCLE COMPANION</small></span></Link>
      <div className="fe2-nav-caption">YOUR SPACE</div>
      <nav aria-label="Main navigation" className="fe2-nav">{navigation.slice(0, 5).map(entry => item(entry))}</nav>
      <div className="fe2-nav-caption">MORE TO EXPLORE</div>
      <nav aria-label="Tools and settings" className="fe2-nav">{navigation.slice(5).map(entry => item(entry))}</nav>
      <div className="fe2-sidebar-note"><PipAnimation mood="idle" className="fe3-sidebar-companion" /><span className="fe2-note-dot" /> A quiet place to keep track.<small>Entries stay on this device. AI answers are generated in the cloud from what you send.</small></div>
    </aside>
    <nav aria-label="Mobile navigation" className="fe2-mobile-dock">
      {[navigation[0], navigation[1], navigation[2], navigation[4]].map(entry => item(entry, true))}
      <button type="button" className={`fe2-nav-link fe2-nav-mobile ${moreOpen ? "is-active" : ""}`} aria-label="More pages" aria-expanded={moreOpen} aria-controls="fe2-more" onClick={() => setMoreOpen(!moreOpen)}><span className="fe2-more-symbol" aria-hidden="true">···</span><span>More</span></button>
    </nav>
    {moreOpen && <><button type="button" className="fe2-menu-scrim" aria-label="Close more pages" onClick={() => setMoreOpen(false)} /><nav id="fe2-more" aria-label="More pages" className="fe2-more-menu"><span className="fe2-nav-caption">EXPLORE FEATHER</span>{[navigation[3], ...navigation.slice(5)].map(entry => item(entry))}</nav></>}
  </>;
}
