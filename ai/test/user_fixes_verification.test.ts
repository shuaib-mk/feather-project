import { checkMedicalAdviceGuardrail } from "../backend/guardrail";
import { applySlipCorrections } from "../backend/dateArithmetic";
import { classifyMessageIntent, buildSelectiveContext } from "../../client/src/lib/selectiveContext";
import { normalizeSymptomName, registerOrFindSymptom } from "../../client/src/lib/customSymptoms";

console.log("=== Verifying User-Reported Edge Case Fixes ===");

// 1. Guardrail interception for alarming bleeding questions
const g = checkMedicalAdviceGuardrail("i had a heavy blood coming from my private part, ion knw what that is, whats that?");
console.log("1. Guardrail refusal for bleeding inquiry:", g.isRefusal ? "PASS" : "FAIL");
if (!g.isRefusal) throw new Error("Guardrail did not refuse alarming bleeding question");

// 2. Intent classification for "make it heavy flow"
const intent = classifyMessageIntent("make it heavy flow");
console.log("2. Intent for 'make it heavy flow':", intent);
if (intent !== "correction") throw new Error("Expected intent 'correction', got " + intent);

// 3. Selective context preserves pendingEntry for today
const today = "2026-11-25";
const pendingEntry = { date: today, flow: null, symptoms: ["headache", "nausea"] as any, mood: null, energy: null, sleep: null, notes: null };
const sel = buildSelectiveContext({
  promptText: "make it heavy flow",
  allPeriods: [{ startDate: "2026-10-26" }],
  allLogs: [{ logDate: "2026-10-26", symptoms: ["fatigue"] }],
  allEvents: [],
  pendingEntry,
  recentEntries: [{ date: "2026-10-26", flow: null, symptoms: ["fatigue"] as any, mood: null, energy: null, sleep: null, notes: null, landmarkName: null, isApproximate: false, kind: "daily_log" }],
  today,
});
console.log("3. Selected pendingEntry date:", sel.context.pendingEntry?.date);
if (sel.context.pendingEntry?.date !== today) {
  throw new Error(`Expected pendingEntry date ${today}, got ${sel.context.pendingEntry?.date}`);
}

// 4. Typo normalization and open-vocabulary extraction in applySlipCorrections
const norm = normalizeSymptomName("iching on the back");
console.log("4. Normalized typo symptom:", norm);
const slip = { date: today, flow: null, symptoms: ["headache"] as any, mood: null, energy: null, sleep: null, notes: null };
const res = applySlipCorrections(slip, "add spotting too and also iching on the back", today);
console.log("5. Corrected slip flow:", res.updated.flow);
console.log("5. Corrected slip symptoms:", res.updated.symptoms);
if (res.updated.flow !== "spotting") throw new Error("Expected flow 'spotting'");
if (!res.updated.symptoms.some((s: string) => s.includes("itching") && s.includes("back"))) {
  throw new Error("Expected 'itching on back' in symptoms, got " + JSON.stringify(res.updated.symptoms));
}

console.log("All user-reported edge case verifications PASSED!");
