import React, { type ReactNode } from "react";

interface PageHeaderProps { title: string; subtitle?: string; badge?: string; actions?: ReactNode; }

export function PageHeader({ title, subtitle, badge, actions }: PageHeaderProps) {
  return <header className={`fe2-page-header fe2-header-${title === "Voice Capture" ? "voice" : "default"}`}>
    <div className="fe2-header-copy">
      <span className="fe2-kicker">FEATHER / {title.toUpperCase()}</span>
      <div className="fe2-title-line"><h1>{title}</h1>{badge && <span className="fe2-header-badge">{badge}</span>}</div>
      {subtitle && <p>{subtitle}</p>}
      {actions && <div className="fe2-header-actions">{actions}</div>}
    </div>
    <span className="fe5-header-mark" aria-hidden="true"><i /><i /><i /><i /><b /></span>
  </header>;
}
