import React, { type ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, badge, actions }: PageHeaderProps) {
  return (
    <header className="fe-page-header flex flex-col gap-4 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-balance font-serif text-[2.25rem] font-medium leading-[1.03] tracking-tight text-stone-950 sm:text-[3.15rem]">
            {title}
          </h1>
          {badge && (
            <span className="font-sans text-[11px] font-medium tracking-normal px-2.5 py-0.5 rounded-full liquid-glass-pill text-stone-600 shrink-0">
              {badge}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="text-pretty max-w-2xl font-sans text-sm leading-relaxed text-stone-600">
            {subtitle}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          {actions}
        </div>
      )}
    </header>
  );
}
