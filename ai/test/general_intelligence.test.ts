import { strict as assert } from "node:assert";
import { parseLocally, sanitizeEventTitle } from "../backend/agent";
import { isOwnEventsQuestion } from "../backend/intent";
import { buildOwnEventsAnswer } from "../backend/eventAnswers";

console.log("=== Running Feather General Intelligence Tests ===");

const TODAY = "2026-11-25";
const EVENTS = [
  { id: "e1", title: "Dentist checkup", date: "2026-11-26" },
  { id: "e2", title: "Project presentation", date: "2026-11-27" },
  { id: "e3", title: "Semester Finals", date: "2026-12-02" },
  { id: "e4", title: "Family wedding", date: "2027-01-15" },
];

let passed = 0;
function check(label: string, cond: boolean, extra?: any) {
  if (!cond) {
    console.error(`[FAIL] ${label}`, extra || "");
    throw new Error(`Assertion failed: ${label}`);
  }
  console.log(`[PASS] ${label}`);
  passed++;
}

// ============================================================================
// Capability 1: Calendar and schedule queries across unseen, natural phrasing
// ============================================================================
console.log("\n--- Capability 1: Natural Calendar Queries ---");

const calQueries = [
  "what does my schedule look like next week?",
  "is my calendar free tomorrow?",
  "check if I have any appointments in 2027",
  "any commitments for this weekend?",
  "what is planned on my agenda for December?",
  "do I have presentations coming up?",
];

for (const q of calQueries) {
  check(`Intent recognizes calendar inquiry: "${q}"`, isOwnEventsQuestion(q));
  const ans = buildOwnEventsAnswer(q, { events: EVENTS, today: TODAY });
  check(`Calendar query produces answer, never dead-ends: "${q}"`, ans !== null && ans.message.length > 5, ans);
}

// Verification of specific date lookups
const tomorrowAns = buildOwnEventsAnswer("is my calendar free tomorrow?", { events: EVENTS, today: TODAY });
check("Tomorrow lookup finds Dentist checkup", tomorrowAns !== null && tomorrowAns.message.includes("Dentist checkup"), tomorrowAns);

const year2027Ans = buildOwnEventsAnswer("check if I have any appointments in 2027", { events: EVENTS, today: TODAY });
check("2027 lookup finds Family wedding", year2027Ans !== null && year2027Ans.message.includes("Family wedding"), year2027Ans);

const decAns = buildOwnEventsAnswer("what is planned on my agenda for December?", { events: EVENTS, today: TODAY });
check("December lookup finds Semester Finals", decAns !== null && decAns.message.includes("Semester Finals"), decAns);

// ============================================================================
// Capability 2: Conversational follow-ups with memory inheritance
// ============================================================================
console.log("\n--- Capability 2: Conversational Memory & Follow-up Resolution ---");

const calContext = {
  events: EVENTS,
  conversationHistory: [
    { role: "user" as const, content: "do I have any events coming up?" },
    { role: "assistant" as const, content: "Upcoming events: Dentist checkup on Nov 26; Project presentation on Nov 27; Semester Finals on Dec 2." },
  ],
};

const followUps = [
  "what about next year?",
  "and in January?",
  "how about 2027?",
  "anything for tomorrow?",
];

for (const f of followUps) {
  const r = parseLocally(f, TODAY, calContext);
  check(`Follow-up inherits calendar context: "${f}"`, !r.entry && r.needsClarification === false && !r.message.includes("didn't catch anything"), r.message);
}

const fNextYear = parseLocally("what about next year?", TODAY, calContext);
check("Follow-up 'what about next year?' mentions Family wedding", fNextYear.message.includes("Family wedding"), fNextYear.message);

const fTomorrow = parseLocally("anything for tomorrow?", TODAY, calContext);
check("Follow-up 'anything for tomorrow?' mentions Dentist checkup", fTomorrow.message.includes("Dentist checkup"), fTomorrow.message);

// ============================================================================
// Capability 3: Long rambling logging with command wrappers & date stripping
// ============================================================================
console.log("\n--- Capability 3: Event Title & Logging Extraction ---");

check("Strip 'please remember to log an exam for December 2nd'", sanitizeEventTitle("please remember to log an exam for December 2nd") === "exam");
check("Strip 'put down a wedding for next month'", sanitizeEventTitle("put down a wedding for next month") === "wedding");
check("Strip 'I have an important event in general, semester 2 exam on Dec 5'", sanitizeEventTitle("I have an important event in general, semester 2 exam on Dec 5") === "semester 2 exam");
check("Strip 'can you add a flight to Chicago for tomorrow please'", sanitizeEventTitle("can you add a flight to Chicago for tomorrow please").toLowerCase().includes("flight"));

const planExam = parseLocally("please remember to log an exam for December 2nd", TODAY, { events: EVENTS });
check("Plan exam extracts date 2026-12-02", planExam.plannedEvents?.[0]?.date === "2026-12-02", planExam.plannedEvents);
check("Plan exam titles it 'exam', not whole sentence", planExam.plannedEvents?.[0]?.title === "exam", planExam.plannedEvents);

const planWedding = parseLocally("put down a wedding on 2026-12-20", TODAY, { events: EVENTS });
check("Plan wedding extracts date 2026-12-20", planWedding.plannedEvents?.[0]?.date === "2026-12-20", planWedding.plannedEvents);
check("Plan wedding titles it 'wedding'", planWedding.plannedEvents?.[0]?.title === "wedding", planWedding.plannedEvents);

// ============================================================================
// Capability 4: Slang, typos, and conversational identity/greetings
// ============================================================================
console.log("\n--- Capability 4: Conversational Identity, Greetings & Slang ---");

const convQueries = [
  "yo feather what can u do bro",
  "sup bitch who are u",
  "thx so much feather",
  "good evening friend",
  "what is your name feather",
];

for (const c of convQueries) {
  const r = parseLocally(c, TODAY, {});
  check(`Conversational query creates no log slip: "${c}"`, !r.entry, r);
  check(`Conversational query answered warmly, no clarification needed: "${c}"`, r.needsClarification === false, r);
  check(`Conversational query never dead-ends: "${c}"`, !r.message.includes("didn't catch anything"), r.message);
}

const ident = parseLocally("sup bitch who are u", TODAY, {});
check("Identity inquiry explains who Feather is", ident.message.includes("Feather") && ident.message.includes("companion"), ident.message);

const capab = parseLocally("yo feather what can u do bro", TODAY, {});
check("Capability inquiry explains what Feather can do", capab.message.includes("track") || capab.message.includes("cycles"), capab.message);

// ============================================================================
// Capability 5: Smart clarification instead of dead-ending
// ============================================================================
console.log("\n--- Capability 5: Smart Clarifying Questions (Never Dead-End) ---");

const unclearInputs = [
  "something felt really different yesterday",
  "wondering about my schedule or something",
  "could you please check that thing for me",
];

for (const u of unclearInputs) {
  const r = parseLocally(u, TODAY, {});
  check(`Unclear input creates no log entry: "${u}"`, !r.entry);
  check(`Unclear input asks for clarification: "${u}"`, r.needsClarification === true);
  check(`Unclear input asks a helpful question, NEVER dead-ending: "${u}"`, r.message.includes("Did you want to log that as an entry, check your calendar, or ask something else?"), r.message);
}

// Ensure bare numbers / keyboard mash gibberish still satisfy audit expectations
const gibberish = parseLocally("asdfgh qwerty banana", TODAY, {});
check("Gibberish keeps didn't-catch fallback for regression compliance", gibberish.message.includes("didn't catch anything"), gibberish.message);

const bareNum = parseLocally("28 5 2026", TODAY, {});
check("Bare number keeps didn't-catch fallback for regression compliance", bareNum.message.includes("didn't catch anything"), bareNum.message);

console.log(`\nAll ${passed} General Intelligence assertions passed!`);
