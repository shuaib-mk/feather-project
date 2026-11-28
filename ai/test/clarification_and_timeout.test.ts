// Verification Suite for Live AI Timeout Fallback, Clarifying-Question State Machine & Multi-Intent
const mk = () => { const st: Record<string, string> = {}; return { getItem: (k: string) => (k in st ? st[k] : null), setItem: (k: string, v: string) => { st[k] = String(v); }, removeItem: (k: string) => { delete st[k]; }, clear: () => { for (const k in st) delete st[k]; } }; };
(globalThis as any).localStorage = mk();
(globalThis as any).sessionStorage = mk();

import { parseLocally, runLavenderAgent, isConversationalMessage, conversationalReply } from "../backend/agent";
import { sendAgentMessage } from "../frontend/aiClient";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    console.log("[PASS] " + name);
    passed++;
  } else {
    console.error("[FAIL] " + name, extra ?? "");
    failed++;
  }
}

const TODAY = "2026-11-26";

async function runTests() {
  console.log("=== Running Clarification, Timeout Fallback & Multi-Intent Verification Suite ===");

  // =========================================================================
  // Failure 1: Live AI Timeout, Retry & Honest Fallback
  // =========================================================================
  console.log("\n--- Failure 1: Live AI Timeout, Retry & Honest Fallback ---");
  {
    const origFetch = globalThis.fetch;
    try {
      let attemptsMade = 0;
      const retryNotices: string[] = [];

      // Scenario A: Live call times out on attempt 1, retries once, and succeeds on attempt 2
      globalThis.fetch = (async (_url: any, opts: any) => {
        attemptsMade++;
        if (attemptsMade === 1) return { ok: false, status: 502, json: async () => ({}) } as any;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            message: "I recorded your period start for today.",
            entry: { date: TODAY, flow: "medium", symptoms: [], mood: null, energy: null, sleep: null, notes: null, kind: "period_started" },
            mode: "live",
          }),
        };
      }) as any;

      const resRetry: any = await sendAgentMessage(
        "period started today",
        { currentDate: TODAY, customApiKey: "test-placeholder" },
        [],
        (attempt, total) => retryNotices.push(`The live AI was slow, retrying… (attempt ${attempt} of ${total})`),
        300, // Short timeout for test
        1500,
      );

      check("Transient 502 triggered retry callback", retryNotices.length > 0 && retryNotices[0].includes("attempt 2 of 2"), retryNotices);
      check("Retried attempt succeeded live without falling back to offline", resRetry.isOfflineFallback === false && resRetry.mode === "live", resRetry);
      check("Live reply preserved", resRetry.message.includes("recorded your period start"), resRetry.message);

      // Scenario B: Live call times out on BOTH attempts -> honest fallback with canRetryLive
      attemptsMade = 0;
      globalThis.fetch = (async () => {
        attemptsMade++;
        const abortErr = new Error("The operation was aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }) as any;

      const resBothTimeout: any = await sendAgentMessage(
        "my period started today with cramps",
        { currentDate: TODAY, customApiKey: "test-placeholder" },
        [],
        undefined,
        150,
        1000,
      );

      check("Double timeout falls back honestly", resBothTimeout.isOfflineFallback === true, resBothTimeout);
      check("Fallback carries honest timeout reason", /taking too long/i.test(resBothTimeout.fallbackReason || ""), resBothTimeout.fallbackReason);
      check("Fallback offers 'Try the AI again' (canRetryLive)", resBothTimeout.canRetryLive === true, resBothTimeout.canRetryLive);
      check("Timeout never prepares a fallback write", !resBothTimeout.entry && !(resBothTimeout.entries?.length) && !(resBothTimeout.plannedEvents?.length), resBothTimeout);
    } finally {
      globalThis.fetch = origFetch;
    }
  }

  // =========================================================================
  // Failure 2: Multi-Intent Messages Handled Together (No Dropping)
  // =========================================================================
  console.log("\n--- Failure 2: Multi-Intent Messages Handled Together ---");
  {
    const calContext = {
      currentDate: TODAY,
      events: [
        { id: "ev-1", title: "Dentist checkup", date: "2026-11-27" },
        { id: "ev-2", title: "Team conference", date: "2026-12-15" },
      ],
      periods: [{ id: "p1", startDate: "2026-10-25", endDate: "2026-10-29", confirmed: true, source: "manual" as const, createdAt: "", updatedAt: "" }],
      cycleStats: { lastPeriodStart: "2026-10-25" },
    };

    // Fresh sentence 1: log + calendar inquiry
    const m1 = parseLocally("my period started 2 days ago and do I have anything scheduled for tomorrow?", TODAY, calContext as any);
    check("Multi-intent 1 creates log entry for 2 days ago", m1.entry?.date === "2026-11-24" && m1.entry?.kind === "period_started", m1.entry);
    check("Multi-intent 1 answers tomorrow's calendar query", m1.message.includes("Dentist checkup on Nov 27"), m1.message);
    check("Multi-intent 1 NEVER contains 'couldn't answer the question part'", !m1.message.includes("couldn't answer the question part"), m1.message);
    check("Multi-intent 1 NEVER contains 'ask me again on its own'", !m1.message.includes("ask me again on its own"), m1.message);

    // Fresh sentence 2: log + overlap question
    const m2 = parseLocally("log mild cramps for today and also will my period clash with my conference on Dec 15?", TODAY, calContext as any);
    check("Multi-intent 2 creates daily cramps log for today", m2.entry?.date === TODAY && m2.entry?.symptoms.includes("cramps"), m2.entry);
    check("Multi-intent 2 checks conference on Dec 15", /conference on (?:Dec 15|2026-12-15)/i.test(m2.message) || m2.message.includes("Team conference"), m2.message);
    check("Multi-intent 2 NEVER drops question part", !m2.message.includes("ask me again on its own"), m2.message);

    // Fresh sentence 3: query + log
    const m3 = parseLocally("when was my last period start and please record fatigue today", TODAY, calContext as any);
    check("Multi-intent 3 creates fatigue entry for today", m3.entry?.date === TODAY && m3.entry?.symptoms.includes("fatigue"), m3.entry);
    check("Multi-intent 3 answers last period start date", m3.message.includes("Oct 25"), m3.message);
    check("Multi-intent 3 NEVER contains 'ask me again on its own'", !m3.message.includes("ask me again on its own"), m3.message);

    // Fresh sentence 4: symptom log + history question
    const m4 = parseLocally("I had spotting yesterday. Have I logged spotting before?", TODAY, { ...calContext, recentEntries: [{ date: "2026-10-10", flow: "spotting", symptoms: [] }] } as any);
    check("Multi-intent 4 creates spotting entry for yesterday", m4.entry?.date === "2026-11-25" && m4.entry?.flow === "spotting", m4.entry);
    check("Multi-intent 4 answers history question", m4.message.includes("Oct 10") || m4.message.includes("spotting"), m4.message);
    check("Multi-intent 4 NEVER drops either part", !m4.message.includes("ask me again on its own"), m4.message);
  }

  // =========================================================================
  // Failure 3: Clarifying Question Never Loops & Resolves Answers
  // =========================================================================
  console.log("\n--- Failure 3: Clarifying Question Never Loops & Resolves Answers ---");
  {
    const calContext = {
      currentDate: TODAY,
      events: [{ id: "ev-1", title: "Dentist checkup", date: "2026-11-27" }],
    };

    // Step A: Trigger the clarifying options question with an ambiguous sensation
    const initial = parseLocally("felt an unusual twinge two days ago", TODAY, calContext as any);
    check("Initial ambiguous input asks clarifying options question", initial.needsClarification === true && initial.message.includes("Did you want to log that as an entry, check your calendar, or ask something else?"), initial.message);
    const qText = initial.clarificationQuestion || initial.message;

    // Exchange 1: User replies "yeah" (affirmation)
    const replyYeah = parseLocally("yeah", TODAY, { ...calContext, openQuestion: qText, priorPrompt: "felt an unusual twinge two days ago" } as any);
    check("Reply 'yeah' logs entry from prior statement", !!replyYeah.entry && replyYeah.entry.date === "2026-11-24", replyYeah.entry);
    check("Reply 'yeah' completes without clarification loop", replyYeah.needsClarification === false, replyYeah);
    check("Reply 'yeah' does NOT repeat identical question", !replyYeah.message.includes("Did you want to log that as an entry, check your calendar, or ask something else?"), replyYeah.message);

    // Exchange 2: User replies "log it" (Option 1)
    const replyLogIt = parseLocally("log it", TODAY, { ...calContext, openQuestion: qText, priorPrompt: "felt an unusual twinge two days ago" } as any);
    check("Reply 'log it' creates entry", !!replyLogIt.entry && replyLogIt.entry.date === "2026-11-24", replyLogIt.entry);
    check("Reply 'log it' completes without clarification loop", replyLogIt.needsClarification === false, replyLogIt);

    // Exchange 3: User replies "check calendar" (Option 2)
    const replyCalendar = parseLocally("check calendar", TODAY, { ...calContext, openQuestion: qText, priorPrompt: "felt an unusual twinge two days ago" } as any);
    check("Reply 'check calendar' checks upcoming events", replyCalendar.message.includes("Dentist checkup on Nov 27") || replyCalendar.message.includes("calendar"), replyCalendar.message);
    check("Reply 'check calendar' creates no cycle entry", !replyCalendar.entry, replyCalendar.entry);
    check("Reply 'check calendar' completes without clarification loop", replyCalendar.needsClarification === false, replyCalendar);

    // Exchange 4: User replies "the third option" (Option 3)
    const replyAsk = parseLocally("the third option", TODAY, { ...calContext, openQuestion: qText, priorPrompt: "felt an unusual twinge two days ago" } as any);
    check("Reply 'the third option' gives conversational guidance", replyAsk.message.includes("help") || replyAsk.message.includes("Ask me anything"), replyAsk.message);
    check("Reply 'the third option' completes without clarification loop", replyAsk.needsClarification === false, replyAsk);

    // Exchange 5: User replies "nah never mind" (Negative)
    const replyNah = parseLocally("nah never mind", TODAY, { ...calContext, openQuestion: qText, priorPrompt: "felt an unusual twinge two days ago" } as any);
    check("Reply 'nah never mind' cancels cleanly", replyNah.message.includes("nothing was logged"), replyNah.message);
    check("Reply 'nah never mind' creates no entry", !replyNah.entry, replyNah.entry);

    // Exchange 6: User gives unclear reply ("idk whatever")
    // MUST NEVER ask the identical question twice in a row!
    const replyUnclear = parseLocally("idk whatever", TODAY, { ...calContext, openQuestion: qText, priorPrompt: "felt an unusual twinge two days ago" } as any);
    check("Unclear reply NEVER repeats identical question verbatim", !replyUnclear.message.includes("Did you want to log that as an entry, check your calendar, or ask something else?"), replyUnclear.message);
    check("Unclear reply provides plain progress explanation", replyUnclear.needsClarification === false, replyUnclear);

    // Exchange 7: User says "yes" after a casual non-log input ("something")
    const replyYesCasual = parseLocally("yes", TODAY, { ...calContext, openQuestion: qText, priorPrompt: "something" } as any);
    check("Casual 'yes' asks what to log, NEVER repeats 3-option question", !replyYesCasual.message.includes("Did you want to log that as an entry, check your calendar, or ask something else?"), replyYesCasual.message);
    check("Casual 'yes' makes conversational progress", replyYesCasual.message.includes("What would you like to log"), replyYesCasual.message);
    check("Casual 'yes' needsClarification is false", replyYesCasual.needsClarification === false, replyYesCasual);
  }

  // =========================================================================
  // Failure 4: Casual One-Word Inputs & Slang Boundaries
  // =========================================================================
  console.log("\n--- Failure 4: Casual One-Word Inputs & Slang Boundaries ---");
  {
    const casualInputs = [
      "yo",
      "sup dude",
      "bruh",
      "cool",
      "nice",
      "what's good",
      "haha lol",
    ];

    for (const c of casualInputs) {
      check(`isConversationalMessage flags '${c}' as conversation`, isConversationalMessage(c) === true, c);
      const r = parseLocally(c, TODAY, {});
      check(`Casual input '${c}' creates NO log entry`, !r.entry, r.entry);
      check(`Casual input '${c}' requires NO clarification`, r.needsClarification === false, r.needsClarification);
      check(`Casual input '${c}' NEVER asks the 3-option clarifying question`, !r.message.includes("Did you want to log that as an entry, check your calendar, or ask something else?"), r.message);
      check(`Casual input '${c}' gives natural warm reply`, r.message.length > 5, r.message);
    }
  }

  console.log(`\n==================================================================`);
  console.log(`TOTAL TESTS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  console.log(`SUCCESS RATE: ${Math.round((passed / (passed + failed)) * 100)}%`);
  console.log(`==================================================================\n`);

  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Test execution error:", err);
  process.exit(1);
});
