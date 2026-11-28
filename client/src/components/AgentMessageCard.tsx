import React from "react";
import { agentMessageKind } from "../lib/voiceMessage";
import { humanizeDates } from "./ConversationThread";

/**
 * The ONE message-outcome rendering path for the Voice page: any non-refusal
 * agent message is shown as a visible card - alone (clarifying question,
 * "didn't understand") or alongside the slip/event cards (disclosures about
 * facts that could not be placed). Refusals render elsewhere, unchanged.
 */
export function AgentMessageCard({ message }: { message?: string | null }) {
  if (agentMessageKind(message) !== "message") return null;
  return (
    <div role="status" data-testid="agent-message" className="flex items-start gap-2.5">
      <div className="liquid-glass-pill mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[14px] border border-white/80 text-violet-700 shadow-2xs">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
          <line x1="16" y1="8" x2="2" y2="22" />
          <line x1="17.5" y1="15" x2="9" y2="15" />
        </svg>
      </div>
      <div className="liquid-glass-card min-w-0 max-w-full flex-1 space-y-1.5 rounded-[20px] rounded-tl-md p-3.5 shadow-xs sm:max-w-2xl sm:p-4">
        <div className="flex items-center gap-1.5">
          <span className="font-sans text-[10px] font-semibold text-stone-500">Feather</span>
        </div>
        <p className="text-pretty font-sans text-[13px] leading-relaxed text-stone-800 sm:text-sm">{humanizeDates(message)}</p>
      </div>
    </div>
  );
}
