import React, { type ReactNode } from "react";
import { PipAnimation } from "./PipAnimation";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  mochiMood?: string; // Kept as optional for backwards compatibility
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="liquid-glass-card flex w-full flex-col items-center justify-center space-y-3 rounded-[22px] p-8 text-center sm:p-10">
      <PipAnimation mood="empty" className="fe3-empty-companion" />
      <div className="liquid-glass-pill mb-1 flex size-11 items-center justify-center rounded-[14px] border border-white/80 text-violet-700 shadow-2xs">
        {icon || (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
            <line x1="16" y1="8" x2="2" y2="22" />
            <line x1="17.5" y1="15" x2="9" y2="15" />
          </svg>
        )}
      </div>
      <h3 className="text-balance font-serif text-lg font-semibold text-stone-900">
        {title}
      </h3>
      <p className="text-pretty max-w-sm font-sans text-xs leading-relaxed text-stone-600">
        {description}
      </p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
