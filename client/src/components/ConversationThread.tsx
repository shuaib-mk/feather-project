import React from "react";
import { prettyDate } from "../cycleStorage";

/** Show "Fri, Sep 4" instead of "2026-09-04" in Feather's replies (display only;
 *  the stored data and the agent's text are unchanged). Each date is a <time>
 *  element whose dateTime keeps the exact ISO day for assistive tech. The year is
 *  shown when it is not the current one, so older entries stay unambiguous. */
export function humanizeDates(text: string | null | undefined): React.ReactNode {
  if (!text) return text || "";
  const thisYear = String(new Date().getFullYear());
  const re = /\b(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g;
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const iso = m[0];
    const pretty = prettyDate(iso);
    if (pretty === "\u2014" || /Invalid/.test(pretty)) continue;
    out.push(text.slice(last, m.index));
    out.push(<time key={m.index} dateTime={iso}>{m[1] === thisYear ? pretty : pretty + ", " + m[1]}</time>);
    last = m.index + iso.length;
  }
  if (out.length === 0) return text;
  out.push(text.slice(last));
  return out;
}

export function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="liquid-glass-user max-w-[88%] rounded-[20px] rounded-br-md px-4 py-2.5 sm:max-w-[72%]">
        <p className="text-pretty break-words font-sans text-[13px] leading-relaxed text-stone-900 sm:text-sm">{text}</p>
      </div>
    </div>
  );
}

export function FeatherBubble({ text }: { text: string }) {
  return (
    <div className="flex items-start justify-start gap-2.5">
      <div className="liquid-glass-pill mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[14px] border border-white/80 text-violet-700 shadow-2xs">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
          <line x1="16" y1="8" x2="2" y2="22" />
          <line x1="17.5" y1="15" x2="9" y2="15" />
        </svg>
      </div>
      <div className="liquid-glass-card min-w-0 max-w-full rounded-[20px] rounded-tl-md p-3.5 shadow-xs sm:max-w-2xl sm:p-4">
        <div className="mb-1 flex items-center gap-1.5">
          <span className="font-sans text-[10px] font-semibold text-stone-500">Feather</span>
        </div>
        <p className="text-pretty break-words font-sans text-[13px] leading-relaxed text-stone-800 sm:text-sm">{humanizeDates(text)}</p>
      </div>
    </div>
  );
}

export function FeatherTurn({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex justify-start">
      <div className="min-w-0 flex-1 max-w-full sm:max-w-2xl space-y-3">
        {children}
      </div>
    </div>
  );
}

export function SystemBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex justify-center">
      <div className="max-w-full rounded-full px-4 py-2 text-center">{children}</div>
    </div>
  );
}
