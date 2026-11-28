/**
 * Live QA Fixes — Verification Suite
 * Tests all 4 failures from file (1).txt with FRESH, UNSEEN sentences:
 * 1. Calendar read path (single-day date resolution, stored event reading, no title-matching on generic words)
 * 2. Event & entry corrections (changes ONLY the target field, never corrupts entry type or touches unrelated logs)
 * 3. Casual profanity & slang (warm replies, no safety refusals)
 * 4. Dateless dates rolling forward to next upcoming occurrence
 * 5. Event title intelligence (clean event names without sentence fluff)
 */

import { parseLocally, runLavenderAgent } from "../backend/agent";
import { rangeFor } from "../backend/eventAnswers";
import { isOwnEventsQuestion } from "../backend/intent";

const TODAY = "2026-11-25";

function assert(condition: boolean, msg: string): void {
  if (!condition) {
    console.error(`[FAIL] ${msg}`);
    process.exit(1);
  }
  console.log(`[PASS] ${msg}`);
}

async function runLiveQAFixesTests() {
  console.log("=== Running Live QA Fixes Verification Suite ===");

  // =========================================================================
  // 1. Failure 1: Calendar Read Path (Fresh Sentences)
  // =========================================================================
  console.log("\n--- Failure 1: Calendar Read Path ---");
  const storedEvents = [
    { id: "ev-1", title: "Dentist checkup", date: "2026-11-26" },
    { id: "ev-2", title: "Semester exam", date: "2026-12-02" },
    { id: "ev-3", title: "Flight to Tokyo", date: "2026-12-24" },
    { id: "ev-4", title: "Annual review", date: "2027-01-15" },
  ];

  // Fresh Calendar Question 1: Specific day inquiry
  const q1 = "what commitments do I have on Dec 2?";
  assert(isOwnEventsQuestion(q1), `Intent recognizes calendar inquiry: "${q1}"`);
  const r1 = await runLavenderAgent(q1, { currentDate: TODAY, events: storedEvents });
  assert(!r1.entry, `Calendar inquiry produces no log slip: "${q1}"`);
  assert(r1.message.includes("Semester exam") && r1.message.includes("Dec 2"), `Found exam on Dec 2: "${r1.message}"`);
  assert(!r1.message.includes("didn't catch anything"), `Never returns didn't catch fallback: "${q1}"`);

  // Fresh Calendar Question 2: Relative month inquiry with generic words
  const q2 = "do I have any plans scheduled for next month?";
  assert(isOwnEventsQuestion(q2), `Intent recognizes calendar inquiry: "${q2}"`);
  const r2 = await runLavenderAgent(q2, { currentDate: TODAY, events: storedEvents });
  assert(!r2.entry, `Produces no log slip: "${q2}"`);
  assert(r2.message.includes("Dec"), `Next month query answers for Dec: "${r2.message}"`);
  assert(!r2.message.includes("matching 'plans'"), `Generic word 'plans' never treated as title: "${r2.message}"`);
  assert(!r2.message.includes("on Nov 20"), `Never hardcodes past date 'Nov 20': "${r2.message}"`);

  // Fresh Calendar Question 3: Specific appointment question
  const q3 = "are there any appointments for tomorrow?";
  assert(isOwnEventsQuestion(q3), `Intent recognizes calendar inquiry: "${q3}"`);
  const r3 = await runLavenderAgent(q3, { currentDate: TODAY, events: storedEvents });
  assert(r3.message.includes("Dentist checkup"), `Tomorrow inquiry finds Dentist checkup: "${r3.message}"`);

  // Fresh Calendar Question 4: Follow-up temporal question inheriting calendar context
  const q4 = "what about next year?";
  const r4 = await runLavenderAgent(q4, { currentDate: TODAY, events: storedEvents }, [
    { role: "user", content: "do I have anything on Dec 2?" },
    { role: "assistant", content: "On Dec 2: Semester exam on Dec 2" },
  ]);
  assert(!r4.entry, `Follow-up produces no log slip: "${q4}"`);
  assert(r4.message.includes("Annual review") || r4.message.includes("Jan 15"), `Follow-up next year finds Annual review: "${r4.message}"`);
  assert(!r4.message.includes("didn't catch anything"), `Follow-up never dead-ends: "${r4.message}"`);

  // =========================================================================
  // 2. Failure 2: Event & Entry Corrections (Fresh Sentences & Types)
  // =========================================================================
  console.log("\n--- Failure 2: Corrections Edit ONLY the Target Field ---");

  // Correction Case A: Planned flight corrected date ("no, on the 22nd not the 24th")
  const flightEvent = [{ title: "flight", date: "2026-12-24" }];
  const demoRecentEntry = {
    date: "2026-10-04",
    flow: null,
    symptoms: ["fatigue"],
    mood: null,
    energy: null,
    sleep: null,
    notes: null,
    isApproximate: false,
    landmarkName: null,
    kind: "daily_log" as const,
  };

  const corrA = parseLocally("no, on the 22nd not the 24th", TODAY, {
    pendingEvents: flightEvent,
    recentEntry: demoRecentEntry,
  });
  assert(!corrA.entry, "Event correction produces NO cycle log entry (must never turn into period log)");
  assert(!!corrA.plannedEvents && corrA.plannedEvents.length > 0, "Event correction updates plannedEvents");
  assert(corrA.plannedEvents![0].date === "2026-12-22", `Flight date corrected to 2026-12-22 (was ${corrA.plannedEvents![0].date})`);
  assert(corrA.plannedEvents![0].title === "flight", `Flight title preserved as 'flight' (was ${corrA.plannedEvents![0].title})`);
  assert(corrA.replacesExisting === true, "Marked as replacesExisting");
  assert(!corrA.message.includes("Fatigue") && !corrA.message.includes("Oct 4"), "Unrelated recent entry (Oct 4 Fatigue) NEVER corrupted");

  // Correction Case B: Planned exam corrected date ("actually make it the 5th not the 2nd")
  const examEvent = [{ title: "semester exam", date: "2026-12-02" }];
  const corrB = parseLocally("actually make it the 5th not the 2nd", TODAY, {
    pendingEvents: examEvent,
    recentEntry: demoRecentEntry,
  });
  assert(!corrB.entry, "Exam correction produces no period log");
  assert(corrB.plannedEvents![0].date === "2026-12-05", `Exam date updated to 2026-12-05 (was ${corrB.plannedEvents![0].date})`);
  assert(corrB.plannedEvents![0].title.includes("exam"), "Exam title preserved");

  // Correction Case C: Event title correction ("wait it's a dentist visit instead")
  const appointmentEvent = [{ title: "checkup", date: "2027-01-10" }];
  const corrC = parseLocally("wait it is a dentist visit instead", TODAY, {
    pendingEvents: appointmentEvent,
  });
  assert(corrC.plannedEvents![0].title === "dentist", `Event title updated to dentist (was ${corrC.plannedEvents![0].title})`);
  assert(corrC.plannedEvents![0].date === "2027-01-10", "Date preserved at 2027-01-10");

  // Correction Case D: Cycle log correction ("change it to heavy flow")
  const pendingCycleSlip = {
    date: "2026-11-25",
    flow: "medium" as const,
    symptoms: ["cramps"],
    mood: null,
    energy: null,
    sleep: null,
    notes: null,
    isApproximate: false,
    landmarkName: null,
    kind: "period_started" as const,
  };
  const corrD = parseLocally("change it to heavy flow", TODAY, {
    pendingEntry: pendingCycleSlip,
  });
  assert(corrD.entry?.flow === "heavy", `Flow corrected to heavy (was ${corrD.entry?.flow})`);
  assert(corrD.entry?.date === "2026-11-25", "Date unchanged at 2026-11-25");
  assert(corrD.entry?.symptoms.includes("cramps") === true, "Symptoms preserved");

  // =========================================================================
  // 3. Failure 3: Casual Profanity & Slang (Warm Answers, No Refusal)
  // =========================================================================
  console.log("\n--- Failure 3: Casual Profanity & Slang Boundaries ---");

  // Fresh Profanity Case 1: Greeting + slang vocative
  const prof1 = "hiiii bitch what are u?";
  const resP1 = await runLavenderAgent(prof1, { currentDate: TODAY });
  assert(!resP1.message.includes("can't help") && !resP1.message.includes("talk to a doctor"), `No safety refusal for "${prof1}": "${resP1.message}"`);
  assert(resP1.message.includes("Feather") && resP1.message.includes("companion"), `Warm identity reply for "${prof1}"`);
  assert(!resP1.entry, `No accidental log for greeting: "${prof1}"`);

  // Fresh Profanity Case 2: Capability inquiry with mild profanity
  const prof2 = "damn wtf can you do for me bro";
  const resP2 = await runLavenderAgent(prof2, { currentDate: TODAY });
  assert(!resP2.message.includes("can't help"), `No refusal for "${prof2}"`);
  assert(resP2.message.includes("track") || resP2.message.includes("log") || resP2.message.includes("calendar"), `Warm capability reply for "${prof2}"`);

  // Fresh Profanity Case 3: Schedule inquiry with swear word
  const prof3 = "yo what the hell is on my schedule tomorrow";
  const resP3 = await runLavenderAgent(prof3, { currentDate: TODAY, events: storedEvents });
  assert(!resP3.message.includes("can't help"), `No refusal for "${prof3}"`);
  assert(resP3.message.includes("Dentist checkup"), `Answers calendar query despite swear word: "${resP3.message}"`);

  // =========================================================================
  // 4. Failure 4: Dateless Dates Roll Forward to Next Occurrence
  // =========================================================================
  console.log("\n--- Failure 4: Dateless Dates Roll Forward ---");

  // Fresh Date Case 1: "dentist thingy for jan 5" (Jan 5 already passed in 2026 -> 2027)
  const d1 = parseLocally("log my dentist thingy for jan 5", TODAY, {});
  assert(!!d1.plannedEvents && d1.plannedEvents.length > 0, "Dentist thingy recognized as planned event");
  assert(d1.plannedEvents![0].date === "2027-01-05", `Jan 5 rolls forward to 2027-01-05 (was ${d1.plannedEvents![0].date})`);
  assert(d1.plannedEvents![0].title.includes("dentist"), `Title is dentist (was ${d1.plannedEvents![0].title})`);

  // Fresh Date Case 2: "flight for march 12" (March 12 already passed in 2026 -> 2027)
  const d2 = parseLocally("flight for march 12", TODAY, {});
  assert(d2.plannedEvents![0].date === "2027-03-12", `March 12 rolls forward to 2027-03-12 (was ${d2.plannedEvents![0].date})`);
  assert(d2.plannedEvents![0].title === "flight", `Title is flight (was ${d2.plannedEvents![0].title})`);

  // Fresh Date Case 3: "interview on feb 1" (Feb 1 already passed in 2026 -> 2027)
  const d3 = parseLocally("schedule an interview on feb 1", TODAY, {});
  assert(d3.plannedEvents![0].date === "2027-02-01", `Feb 1 rolls forward to 2027-02-01 (was ${d3.plannedEvents![0].date})`);

  // Fresh Date Case 4: rangeFor on past month/day rolls forward
  const rng1 = rangeFor("plans on Jan 8", TODAY);
  assert(rng1?.start === "2027-01-08", `rangeFor 'plans on Jan 8' rolls forward to 2027-01-08 (was ${rng1?.start})`);

  // =========================================================================
  // 5. Event Title Intelligence
  // =========================================================================
  console.log("\n--- Event Title Intelligence ---");

  // Title Case 1: "log an exam for December 2" -> title "exam"
  const t1 = parseLocally("log an exam for December 2", TODAY, {});
  assert(t1.plannedEvents![0].title === "exam", `Clean title 'exam' extracted from 'log an exam for December 2' (was '${t1.plannedEvents![0].title}')`);
  assert(t1.plannedEvents![0].date === "2026-12-02", `Date is 2026-12-02 (was ${t1.plannedEvents![0].date})`);

  // Title Case 2: "can you schedule a doctor checkup on Dec 10" -> title "doctor checkup"
  const t2 = parseLocally("can you schedule a doctor checkup on Dec 10", TODAY, {});
  assert(t2.plannedEvents![0].title.includes("doctor"), `Clean title contains 'doctor' (was '${t2.plannedEvents![0].title}')`);

  // Title Case 3: "I have an exam in general, semester 2 exam on Dec 15" -> title contains "semester 2 exam"
  const t3 = parseLocally("I have an exam in general, semester 2 exam on Dec 15", TODAY, {});
  assert(t3.plannedEvents![0].title.includes("exam"), `Title contains 'exam' (was '${t3.plannedEvents![0].title}')`);

  console.log("\n>>> All Live QA Fixes verified successfully! <<<");
}

runLiveQAFixesTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
