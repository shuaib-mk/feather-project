// Feather Persistent Chat Assistant & Token Budget Verification
import { parseLocally, runLavenderAgent } from "../backend/agent";
import {
  loadPersistentChat,
  savePersistentChat,
  clearPersistentChat,
  compactChatHistory,
  estimateTokens,
} from "../../client/src/lib/chatPersistence";
import {
  loadCustomSymptoms,
  registerOrFindSymptom,
  saveCustomSymptoms,
} from "../../client/src/lib/customSymptoms";
import {
  classifyMessageIntent,
  buildSelectiveContext,
} from "../../client/src/lib/selectiveContext";

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    console.log(`[PASS] ${name}`);
    passed++;
  } else {
    console.error(`[FAIL] ${name}`, extra !== undefined ? extra : "");
    failed++;
  }
}

async function runAcceptanceTests() {
  console.log("=== RUNNING FEATHER PERSISTENT CHAT ACCEPTANCE TESTS ===");
  const TODAY = "2026-11-25";

  // ---------------------------------------------------------
  // Acceptance Test 1:
  // "I had a cramp today" -> cramps logged for today, 1-line confirmation, zero history fetches
  // ---------------------------------------------------------
  const r1 = parseLocally("I had a cramp today", TODAY, {});
  check(
    "Test 1: Cramps logged for today",
    Boolean(
      r1.entry &&
        r1.entry.date === TODAY &&
        r1.entry.symptoms.some((s) => s.includes("cramps"))
    ),
    r1.entry
  );
  check(
    "Test 1: One-line confirmation slip",
    typeof r1.message === "string" &&
      r1.message.includes("cramps") &&
      !r1.message.includes("\n") &&
      r1.message.length < 100,
    r1.message
  );
  check(
    "Test 1: Zero history fetches",
    (r1.retrievedAppDataTokens ?? 0) === 0 && (r1.dataFetchCount ?? 0) === 0,
    { tokens: r1.retrievedAppDataTokens, fetches: r1.dataFetchCount }
  );

  // ---------------------------------------------------------
  // Acceptance Test 2:
  // "I got my period two days before Onam and I had a bad headache and painful cramps"
  // -> three entries logged, correct landmark-resolved date (2026-08-24), headache + cramps with intensity
  // ---------------------------------------------------------
  const r2 = parseLocally(
    "I got my period two days before Onam and I had a bad headache and painful cramps",
    TODAY,
    {}
  );
  const ONAM_MINUS_TWO = "2026-08-24";
  check(
    "Test 2: Correct landmark date resolved (24 Aug 2026)",
    Boolean(r2.entry && r2.entry.date === ONAM_MINUS_TWO),
    r2.entry?.date
  );
  check(
    "Test 2: Three entries logged (multi-intent)",
    Boolean(r2.entries && r2.entries.length === 3),
    r2.entries?.length
  );
  check(
    "Test 2: Headache with intensity",
    Boolean(
      r2.entry &&
        r2.entry.symptoms.some((s) => s.includes("headache") && s.includes("bad"))
    ),
    r2.entry?.symptoms
  );
  check(
    "Test 2: Cramps with intensity",
    Boolean(
      r2.entry &&
        r2.entry.symptoms.some((s) => s.includes("cramps") && s.includes("painful"))
    ),
    r2.entry?.symptoms
  );
  check(
    "Test 2: One short confirmation slip with date",
    typeof r2.message === "string" &&
      (r2.message.includes("24 Aug") || r2.message.includes("Aug 24")) &&
      r2.message.includes("period started"),
    r2.message
  );

  // ---------------------------------------------------------
  // Acceptance Test 3:
  // Next message: "no wait, that was the 22nd, not the 24th"
  // -> the same entries move to the 22nd, confirmed.
  // ---------------------------------------------------------
  const r3 = parseLocally(
    "no wait, that was the 22nd, not the 24th",
    TODAY,
    {
      pendingEntry: r2.entry,
      pendingEntries: r2.entries,
    }
  );
  const TARGET_22ND = "2026-08-22";
  check(
    "Test 3: Primary entry date moves to 2026-08-22",
    Boolean(r3.entry && r3.entry.date === TARGET_22ND),
    r3.entry?.date
  );
  check(
    "Test 3: All entries move to 2026-08-22",
    Boolean(
      r3.entries &&
        r3.entries.length === 3 &&
        r3.entries.every((e) => e.date === TARGET_22ND)
    ),
    r3.entries?.map((e) => e.date)
  );
  check(
    "Test 3: One-line confirmation of move",
    typeof r3.message === "string" &&
      (r3.message.includes("22") || r3.message.includes("Aug 22")),
    r3.message
  );

  // ---------------------------------------------------------
  // Acceptance Test 4:
  // Custom symptom never used before ("my knees were aching")
  // -> logged as new first-class symptom, visible in Chronicle, reused without duplicate
  // ---------------------------------------------------------
  const r4 = parseLocally("my knees were aching", TODAY, {});
  check(
    "Test 4: Logged knees aching",
    Boolean(
      r4.entry &&
        r4.entry.symptoms.some((s) => s.includes("knees aching"))
    ),
    r4.entry?.symptoms
  );
  const customs = loadCustomSymptoms();
  check(
    "Test 4: Registered in custom symptoms registry",
    customs.some((c) => c.includes("knees aching")),
    customs
  );
  // Reused when mentioned again
  const reuseCheck = registerOrFindSymptom("my knees were aching");
  check(
    "Test 4: Reused canonical symptom without duplicating",
    reuseCheck === "knees aching",
    reuseCheck
  );

  // ---------------------------------------------------------
  // Acceptance Test 5:
  // "I have an exam on 24 December, will my period clash?"
  // -> uses ONLY prediction window + calendar around that date; response states estimate neutrally
  // ---------------------------------------------------------
  const r5 = parseLocally(
    "I have an exam on 24 December, will my period clash?",
    TODAY,
    {
      periods: [
        { startDate: "2026-09-25" },
        { startDate: "2026-10-23" },
        { startDate: "2026-11-20" },
      ],
    }
  );
  check(
    "Test 5: Overlap evaluated for 2026-12-24",
    Boolean(
      r5.planOverlaps &&
        r5.planOverlaps.length > 0 &&
        r5.planOverlaps[0].eventDate === "2026-12-24"
    ),
    r5.planOverlaps
  );
  check(
    "Test 5: Neutral phrasing (no guarantee, no safe words)",
    typeof r5.message === "string" &&
      !r5.message.includes("safe") &&
      !r5.message.includes("guaranteed") &&
      (r5.message.includes("overlap") || r5.message.includes("estimate") || r5.message.includes("window")),
    r5.message
  );

  // ---------------------------------------------------------
  // Acceptance Test 6:
  // Close and reopen the app -> chat thread and memory are still there
  // ---------------------------------------------------------
  clearPersistentChat();
  savePersistentChat({
    messages: [
      { role: "user", content: "I had cramps yesterday" },
      { role: "assistant", content: "Logged cramps for yesterday." },
      { role: "user", content: "When is my period?" },
      { role: "assistant", content: "Your estimated window is around Dec 18." },
    ],
    runningMemory: "User logged cramps on 2026-11-24; estimated window around Dec 18.",
  });
  const reloadedChat = loadPersistentChat();
  check(
    "Test 6: Chat thread messages persist after reload",
    reloadedChat.messages.length === 4,
    reloadedChat.messages.length
  );
  check(
    "Test 6: Running memory note persists after reload",
    reloadedChat.runningMemory.includes("User logged cramps"),
    reloadedChat.runningMemory
  );

  // ---------------------------------------------------------
  // Acceptance Test 8:
  // Memory & rate-limit test (measure and report actual numbers)
  // ---------------------------------------------------------
  console.log("\n--- TEST 8: MEMORY & TOKEN BUDGET MEASUREMENTS ---");

  // (a) 10 plain logging messages in a row -> expect ZERO history fetches
  console.log("(a) Testing 10 plain logging messages in a row...");
  let maxTokensLogged = 0;
  let totalFetchesLogged = 0;
  for (let i = 1; i <= 10; i++) {
    const sel = buildSelectiveContext({
      promptText: `I had mild bloating on day ${i}`,
      allPeriods: [{ startDate: "2026-10-23" }, { startDate: "2026-11-20" }],
      allLogs: Array.from({ length: 15 }, (_, j) => ({
        logDate: `2026-11-${String(j + 1).padStart(2, "0")}`,
        symptoms: ["cramps"],
      })),
      allEvents: [{ title: "Trip", date: "2026-12-10" }],
      runningMemory: "Prior history note",
      today: TODAY,
    });
    if (sel.retrievedAppDataTokens > maxTokensLogged) maxTokensLogged = sel.retrievedAppDataTokens;
    totalFetchesLogged += sel.dataFetchCount;
  }
  console.log(`    Result: Max retrieved app data tokens = ${maxTokensLogged}, Total history fetches = ${totalFetchesLogged}`);
  check("Test 8a: 10 logging messages -> ZERO history fetches", maxTokensLogged === 0 && totalFetchesLogged === 0);

  // (b) 24 December clash question -> only prediction window + nearby calendar events
  console.log("(b) Testing 24 December clash question context...");
  const selClash = buildSelectiveContext({
    promptText: "I have an exam on 24 December, will my period clash?",
    allPeriods: [{ startDate: "2026-09-25" }, { startDate: "2026-10-23" }, { startDate: "2026-11-20" }],
    allLogs: Array.from({ length: 60 }, (_, j) => ({
      logDate: `2026-10-${String((j % 28) + 1).padStart(2, "0")}`,
      symptoms: ["cramps"],
    })),
    allEvents: [
      { title: "Exam", date: "2026-12-24" },
      { title: "Old Summer Camp", date: "2026-06-15" },
      { title: "Next Year Trip", date: "2027-04-10" },
    ],
    today: TODAY,
  });
  console.log(`    Result: Clash question retrieved app data tokens = ${selClash.retrievedAppDataTokens} (cap is 2000)`);
  console.log(`    Retrieved periods count: ${selClash.context.periods?.length} (months of raw logs: ${selClash.context.logs?.length})`);
  check(
    "Test 8b: Clash question retrieved data under 2,000 tokens",
    selClash.retrievedAppDataTokens < 2000 && (selClash.context.logs?.length ?? 0) === 0,
    selClash.retrievedAppDataTokens
  );

  // (c) 30-message conversation -> retrieved context per reply < 2,000 cap, memory note < 300 tokens
  console.log("(c) Testing 30-message conversation compaction and memory cap...");
  const conversation: Array<{ role: "user" | "assistant"; content: string }> = [];
  let runningMem = "";
  for (let m = 1; m <= 30; m++) {
    conversation.push({ role: "user", content: `Day ${m}: I felt cramps and headache, and my lower back was killing me.` });
    conversation.push({ role: "assistant", content: `Logged day ${m} symptoms.` });
    const compacted = compactChatHistory(conversation, runningMem, 10);
    runningMem = compacted.runningMemory;
  }
  const memoryTokens = estimateTokens(runningMem);
  console.log(`    Result: 30-turn running memory length = ${runningMem.length} chars (~${memoryTokens} tokens, cap <= 300 tokens)`);
  check(
    "Test 8c: Running memory note stays strictly under 300 tokens",
    memoryTokens <= 300,
    memoryTokens
  );

  console.log(`\nVerification finished: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runAcceptanceTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
