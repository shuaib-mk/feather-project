import React, { type ReactNode } from "react";
import { PipAnimation, type PipMood } from "./PipAnimation";

interface PageHeaderProps { title: string; subtitle?: string; badge?: string; actions?: ReactNode; }

const art: Record<string, string> = {
  "Cycle Overview": "bloom", Calendar: "cycle", "Voice Capture": "voice", "Your cycles": "cycle",
  Chronicle: "journal", Settings: "journal", "Privacy & data": "bloom", "Diary Scanner": "journal",
};
const scene: Record<string, string> = {
  "Cycle Overview": "calendar", Calendar: "calendar", "Voice Capture": "voice",
  "Your cycles": "calendar", Chronicle: "journal", Settings: "vault",
  "Privacy & data": "vault", "Diary Scanner": "journal",
};
const moods: Record<string, PipMood> = { "Cycle Overview": "welcome", Calendar: "wave", "Voice Capture": "listening", "Your cycles": "proud", Chronicle: "thinking", Settings: "idle", "Privacy & data": "sleepy", "Diary Scanner": "thinking" };

export function PageHeader({ title, subtitle, badge, actions }: PageHeaderProps) {
  const image = art[title] || "bloom";
  return <header className={`fe2-page-header fe2-header-${image}`}>
    <img className="fe2-header-art" src={`/art/${image}.webp`} alt="" />
    <PipAnimation mood={moods[title] || "idle"} className="fe3-header-companion" />
    <img className="fe3-header-orbit" src="/motion/orbit.svg" alt="" aria-hidden="true" />
    <img className="fe3-header-scene" src={`/motion/${scene[title] || "journal"}.svg`} alt="" aria-hidden="true" />
    <div className="fe2-header-copy">
      <span className="fe2-kicker">FEATHER / {title.toUpperCase()}</span>
      <div className="fe2-title-line"><h1>{title}</h1>{badge && <span className="fe2-header-badge">{badge}</span>}</div>
      {subtitle && <p>{subtitle}</p>}
      {actions && <div className="fe2-header-actions">{actions}</div>}
    </div>
  </header>;
}
