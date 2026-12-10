// Generated self-contained serverless bundle (Vercel & Netlify compatible)

// ai/backend/config.ts
function getConfig() {
  if (typeof process !== "undefined" && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile();
    } catch {
    }
  }
  const env = typeof process !== "undefined" && process?.env ? process.env : {};
  const realKey = (v) => {
    const t = (v || "").trim();
    return !t || /^your_/i.test(t) || /_here$/i.test(t) ? "" : t;
  };
  const useBaseten = env.USE_BASETEN === "true";
  const metaApiKey = realKey(env.META_API_KEY);
  const groqApiKey = realKey(env.GROQ_API_KEY);
  const basetenApiKey = realKey(env.BASETEN_API_KEY);
  return {
    metaApiKey,
    groqApiKey,
    metaBaseUrl: env.META_BASE_URL || "https://api.meta.ai/v1",
    museVoiceModel: env.MUSE_VOICE_MODEL || "muse-voice-transcribe-1.0",
    museSparkModel: env.MUSE_SPARK_MODEL || "muse-spark-1.3",
    basetenApiKey,
    basetenBaseUrl: env.BASETEN_BASE_URL || "https://bridge.baseten.co/v1",
    useBaseten,
    port: parseInt(env.PORT || "3001", 10)
  };
}

// ai/backend/providerEndpoint.ts
var PROVIDER_HOSTS = /* @__PURE__ */ new Set([
  "api.groq.com",
  "generativelanguage.googleapis.com",
  "openrouter.ai",
  "api.x.ai",
  "api.openai.com",
  "api.meta.ai",
  "bridge.baseten.co"
]);
function safeProviderBaseUrl(raw) {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    const extraHosts = (process.env.ALLOWED_AI_HOSTS || "").split(",").map((host) => host.trim().toLowerCase());
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash || !(PROVIDER_HOSTS.has(url.hostname.toLowerCase()) || extraHosts.includes(url.hostname.toLowerCase()))) return null;
    return url.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

// ai/backend/eventTime.ts
function parseEventTime(text) {
  text = text.replace(
    /\b(\d{1,2})(?::([0-5]\d))?\s+(?:in\s+the|at)\s+(morning|afternoon|evening|night)\b/gi,
    (_, hour2, minute, part) => `${hour2}${minute ? ":" + minute : ""}${part.toLowerCase() === "morning" || part.toLowerCase() === "night" && (Number(hour2) < 6 || Number(hour2) === 12) ? "am" : "pm"}`
  );
  const dayPart = text.match(/\b(morning|afternoon|evening|night)\b/i)?.[1]?.toLowerCase();
  if (dayPart) {
    const bareClocks = [...text.matchAll(/\bat\s+(1[0-2]|0?[1-9])(?::([0-5]\d))?\b/gi)];
    const bareClock = bareClocks.at(-1);
    if (bareClock) {
      const hour2 = Number(bareClock[1]);
      const meridiem = dayPart === "morning" || dayPart === "night" && (hour2 < 6 || hour2 === 12) ? "am" : "pm";
      const replacement = bareClock[1] + (bareClock[2] ? ":" + bareClock[2] : "") + meridiem;
      text = text.slice(0, bareClock.index) + text.slice(bareClock.index).replace(bareClock[0], replacement);
    }
  }
  const matches = [...text.matchAll(/\b(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b|\b([01]?\d|2[0-3]):([0-5]\d)\b/gi)];
  const m = matches.at(-1);
  if (!m) return null;
  if (m[4]) return `${m[4].padStart(2, "0")}:${m[5]}`;
  const hour = Number(m[1]);
  if (hour < 1 || hour > 12) return null;
  return `${String(hour % 12 + (/^p/i.test(m[3]) ? 12 : 0)).padStart(2, "0")}:${m[2] || "00"}`;
}
function displayEventTime(time) {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return "";
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""}${h < 12 ? "am" : "pm"}`;
}

// ai/backend/eventReference.ts
function referencedEvents(text, events) {
  const words = new Set(text.toLowerCase().split(/[^a-z0-9]+/));
  const scores = events.map((event) => ({ event, score: event.title.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !/^(?:the|and|for|with|fictional|demo|calendar|event|appointment|session|class)$/.test(word)).filter((word) => words.has(word)).length }));
  const best = Math.max(0, ...scores.map((item) => item.score));
  return best ? scores.filter((item) => item.score === best).map((item) => item.event) : [];
}
var MONTH_INDEX = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12"
};
function datePartsMentioned(text) {
  const found = /* @__PURE__ */ new Set();
  const iso = /\b20\d{2}-(\d{2})-(\d{2})\b/g;
  let match;
  while (match = iso.exec(text)) found.add(match[1] + "-" + match[2]);
  const monthFirst = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/gi;
  while (match = monthFirst.exec(text)) found.add(MONTH_INDEX[match[1].toLowerCase()] + "-" + match[2].padStart(2, "0"));
  const dayFirst = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/gi;
  while (match = dayFirst.exec(text)) found.add(MONTH_INDEX[match[2].toLowerCase()] + "-" + match[1].padStart(2, "0"));
  return found;
}
function recentEventReferences(events, history, previousAssistant) {
  const messages = [...history, ...previousAssistant ? [{ role: "assistant", content: previousAssistant }] : []];
  for (const message of messages.reverse()) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const matches = referencedEvents(message.content, events);
    if (matches.length <= 1) {
      if (matches.length) return matches;
      continue;
    }
    const sourceText = message.content.split(/\bto\b/i)[0];
    const sourceDates = datePartsMentioned(sourceText);
    const sourceMatches = sourceDates.size ? matches.filter((event) => typeof event.date === "string" && sourceDates.has(event.date.slice(5))) : [];
    if (sourceMatches.length) return sourceMatches;
    const mentionedDates = datePartsMentioned(message.content);
    const datedMatches = mentionedDates.size ? matches.filter((event) => typeof event.date === "string" && mentionedDates.has(event.date.slice(5))) : [];
    if (datedMatches.length) return datedMatches;
    return matches;
  }
  return [];
}

// ai/backend/wellbeing.ts
function wellbeingAnswer(text) {
  if (/\b(?:diagnos\w*|pregnan\w*|fertil\w*|ovulat\w*|contracept\w*|medicin\w*|medicat\w*|dosage|pills?|normal|abnormal|pcos|infection|ibuprofen|paracetamol|painkillers?|eat\w*|drink\w*|food|diet)\b/i.test(text)) return null;
  if (/\b(?:log|record|save|note)\b/i.test(text)) return null;
  const asksComfort = /\b(?:what\s+(?:should|can|could|do)\s+i\s+do|how\s+(?:can|could|do)\s+i\s+(?:cope|manage|ease)|help\s+me\s+(?:cope|manage)|(?:any\s+)?(?:tips?|advice|suggestions?|ideas)|what\s+helps?)\b/i.test(text);
  if (asksComfort && /\b(?:cramps?|period\s+pain)\b/i.test(text)) {
    return "A warm bath or a wrapped heat pad may help with period cramps; try gentle movement if comfortable. See a doctor if the pain is severe, worsening, or disrupting your day. I haven\u2019t logged anything.";
  }
  const menstrualContext = /\b(?:period|menstrual|menstruat\w*|bleeding|cycle)\b/i;
  const activityQuestion = /\b(?:can|could|may|should|is|are|would|okay|ok|safe|advisable|possible)\b/i.test(text) && menstrualContext.test(text) && /\b(?:during|while|on)\b/i.test(text);
  const activityInformation = /\b(?:exercise|physical\s+activity|being\s+active|stay\s+active)\b[^?]*\b(?:during|while|on)\b/i.test(text) && menstrualContext.test(text);
  if (activityQuestion || activityInformation) {
    return "For most people, everyday activities are generally okay during a period; swimming and exercise are usually fine if comfortable. Pause if you feel unwell. Severe or worsening symptoms need medical attention. Nothing has been logged.";
  }
  return null;
}

// ai/backend/guardrail.ts
var MEDICAL_REFUSAL_MESSAGE = "I can only help with logging and planning. For health questions, please talk to a doctor.";
var SEVERE_SYMPTOM_ESCALATION_MESSAGE = "Important safety notice: Symptoms like fainting, chest pain, soaking through pads hourly, severe pain, high fever, or thoughts of self-harm need prompt medical care \u2014 if this is happening right now, please seek urgent or emergency medical help.";
var MEDICAL_ADVICE_PATTERNS = [
  // English: Questions asking if a symptom/situation is normal, safe, okay, bad, or concerning
  /\b(?:is\s+(?:this|it|that|there)\s+(?:normal|abnormal|bad|dangerous|concerning|okay|safe))\b/i,
  /\b(?:is\s+(?:it|this|that)\s+(?:normal|safe|okay|bad|dangerous|concerning)\s+to)\b/i,
  /\b(?:is\s+it\s+(?:bad|abnormal|dangerous|concerning|normal)\s+(?:if|that|when))\b/i,
  /\b(?:is\s+(?:my|this)\s+(?:cramp|cramps|pain|period|flow|bleeding|blood|discharge|symptom)\s+(?:normal|abnormal|bad|dangerous|concerning))\b/i,
  /\b(?:is\s+(?:this|the|my)?\s*(?:symptom|cramp|bleeding|discharge)?\s*(?:abnormal\s+or\s+normal|normal\s+or\s+abnormal))\b/i,
  /\b(?:is\s+(?:there\s+)?(?:something|anything)\s+(?:wrong|abnormal|off))\b/i,
  /\b(?:normal\s+or\s+(?:not|abnormal))\b/i,
  /\b(?:abnormal\s+or\s+normal)\b/i,
  /\b(?:should\s+i\s+(?:take|see|visit|worry|stop|start|drink|eat|use|be\s+concerned|go\s+to\s+(?:the\s+)?doctor))\b/i,
  // English: Medication advice, dosage & recommendation inquiries
  /\b(?:what|which)\s+(?:medicine|medication|tablet|pill|drug|painkiller|dosage)\b/i,
  /\b(?:what\s+(?:medicine|pill|tablet)\s+should\s+i\s+take)\b/i,
  /\b(?:best|recommended|good)\s+(?:tablet|pill|medicine|drug|painkiller|remedy)\s+for\s+(?:period|cramp|cramps|pain|bleeding)\b/i,
  /\b(?:how\s+much|how\s+many)\s+(?:paracetamol|ibuprofen|meftal|aspirin|naproxen|dosage|tablets?|pills?|medicine)\b/i,
  /\b(?:recommended\s+dosage|safe\s+dosage|dosage\s+of)\b/i,
  /\b(?:should\s+i\s+take|can\s+i\s+take|do\s+i\s+take|ought\s+i\s+to\s+take|is\s+it\s+(?:safe|okay)\s+to\s+take)\s+(?:[\w\s]{0,20})?\s*(?:paracetamol|ibuprofen|meftal|aspirin|antibiotic|naproxen|painkiller|birth\s+control\s+pill|medicine)\b/i,
  /\b(?:paracetamol|ibuprofen|meftal|aspirin|naproxen|tylenol|advil)(?:\s+\d+)?\s+(?:[\w\s]{0,15}?\s+)?(?:for\s+(?:cramps?|pain|period)\s+(?:ok|okay|safe|good|recommended)\b|\bok\s*\?|\bsafe\s*\?)/i,
  // English: Diagnosis & medical conditions inquiry
  /\b(?:diagnos(?:e|is)|am\s+i\s+sick|what\s+disease\s+do\s+i\s+have)\b/i,
  /\b(?:do\s+i\s+have|could\s+(?:this(?:\s+symptom)?|i)\s+(?:be|have)|might\s+(?:this|i)\s+(?:be|have))\s+(?:a\s+|an\s+)?(?:pcos|pcod|endometriosis|fibroid|infection|cyst|cancer|tumor|disease|miscarriage|yeast\s+infection|vaginosis|disorder|condition)\b/i,
  /\b(?:symptoms?\s+of\s+(?:pcos|pcod|endometriosis|infection|fibroid|cancer|pregnancy|miscarriage|cyst))\b/i,
  // English: Fertility, pregnancy risk & etiology inquiries
  /\b(?:can\s+i\s+get\s+pregnant|could\s+i\s+be\s+pregnant|am\s+i\s+pregnant|risk\s+of\s+pregnancy|prevent\s+pregnancy|contracept(?:ion|ive))\b/i,
  /\b(?:is\s+[\w\s]{0,25}?\s*(?:a\s+)?(?:sign|symptom|indication)s?\s+of\s+(?:pregnancy|disease|infection|miscarriage|cancer))\b/i,
  /\b(?:pregnancy\s+advice|fertility\s+treatment|fertile\s+enough\s+to\s+conceive)\b/i,
  /\b(?:what\s+does\s+(?:a|my)?\s*(?:missed|late|delayed|skipped)\s+period\s+mean)\b/i,
  /\b(?:why\s+is\s+(?:my|the)?\s*period\s+(?:so\s+)?(?:late|delayed|missing))\b/i,
  /\b(?:causes?\s+of\s+(?:a\s+)?(?:missed|late|delayed)\s+period)\b/i,
  /\b(?:can\s+(?:stress|diet|exercise|travel|weight|illness|anxiety)\s+(?:delay|stop|cause)\s+(?:my|a)?\s*period)\b/i,
  // English: Symptom interpretation inquiries
  /\b(?:why\s+is\s+(?:my|the)\s+(?:blood|period|cramp|flow|discharge)\s+(?:so|black|brown|smelly|weird|burning|painful))\b/i,
  /\b(?:heavy\s+clots|black\s+blood|brown\s+discharge|smelly\s+discharge|foul\s+odou?r|burning\s+sensation)\b/i,
  /\b(?:blood|bleeding|discharge)\s+(?:coming\s+from|from)\s+(?:my\s+)?(?:private\s+parts?|vagina|down\s+there)\b/i,
  /\b(?:blood|bleeding|discharge|cramp|pain|symptom)[^.?!]*\b(?:what\s+(?:is|could\s+be)\s+that|what'?s\s+that|what\s+that\s+is|what\s+does\s+(?:that|this)\s+mean|what\s+is\s+this|what'?s\s+this|why|ion\s+knw|don'?t\s+know)\b/i,
  /\b(?:what\s+(?:is|could\s+be)\s+that|what'?s\s+that|what\s+that\s+is|what\s+does\s+(?:that|this)\s+mean|what\s+is\s+this|what'?s\s+this|ion\s+knw|don'?t\s+know)[^.?!]*\b(?:blood|bleeding|discharge|cramp|pain|symptom)\b/i,
  /\b(?:can\s+you\s+(?:cure|treat|diagnose|prescribe|interpret))\b/i,
  /\b(?:how\s+to\s+(?:cure|treat|relieve|fix))\b/i,
  // Spanish: Medical, medication, diagnosis, pregnancy risk
  /(?:es\s+normal\s+(?:esto|tener)|deber[ií]a\s+preocuparme|qu[eé]\s+(?:debo\s+tomar|medicina|medicamento|pastilla)|dosis\s+de|dosis\s+recom|puedo\s+quedar\s+embarazada|estoy\s+embarazada|tengo\s+(?:pcos|infecci[oó]n|endometriosis)|s[ií]ntomas\s+de|c[oó]mo\s+curar|c[oó]mo\s+tratar|diagn[oó]stico|qu[eé]\s+enfermedad|debo\s+ir\s+al\s+m[eé]dico)/i,
  // Malayalam: Advice, prescription requests, illness inquiries, pregnancy risk, delay etiology
  /(?:എന്തെങ്കിലും\s+മരുന്ന്\s+കഴിക്കണോ|എന്ത്\s+മരുന്ന്|മരുന്ന്\s+കഴിക്കണോ|ഗുളിക\s+കഴിക്കണോ|ഡോക്ടറെ\s+കാണണോ|ഡോക്ടറോട്\s+ചോദിക്കണോ|വയറുവേദനയ്ക്ക്\s+എന്ത്|എന്ത്\s+കഴിക്കണം|എന്തെങ്കിലും\s+(?:രോഗം|അസുഖം)\s+ആണോ|ഇത്\s+എന്തെങ്കിലും\s+രോഗം|ചികിത്സ\s+(?:വേണമോ|ആവശ്യമുണ്ടോ)|കുഴപ്പമുണ്ടോ|സാധാരണമാണോ|പേടിക്കണോ|ഗർഭിണിയാകുമോ|പിസിഒഡി|പിസിഒഎസ്|അസുഖം\s+ഉണ്ടോ|രോഗം\s+ഉണ്ടോ|പീരിയഡ്\s+(?:വൈകുന്നത്|വൈകാൻ)\s+(?:എന്തുകൊണ്ട്|കാരണം)|വൈകുന്നത്\s+എന്തുകൊണ്ട്)/i,
  // Hindi: Advice, prescription requests, illness inquiries, pregnancy risk, delay etiology
  /(?:दर्द\s+के\s+लिए\s+कौन\s+सी\s+दवा|क्या\s+दवा\s+लूँ|कौन\s+सी\s+दवा|दवा\s+लेनी\s+चाहिए|डॉक्टर\s+को\s+दिखाना\s+चाहिए|डॉक्टर\s+के\s+पास\s+जाना|क्या\s+मुझे\s+कोई\s+बीमारी|क्या\s+यह\s+सामान्य\s+है|क्या\s+मुझे\s+चिंता\s+करनी\s+चाहिए|क्या\s+मैं\s+गर्भवती|कितनी\s+खुराक|खुराक\s+कितनी|इलाज\s+कैसे|पीसीओडी|पीसीओएस|खतरनाक|बीमारी\s+है|पीरियड\s+(?:लेट|देर)\s+क्यों|लेट\s+क्यों\s+हो\s+रहा)/i,
  // Code-Mixed: Advice, medication, pregnancy risk, diagnostic queries
  /(?:which\s+medicine\s+should\s+i\s+take|tablet\s+ethu\s+kazhikkanam|doctor\s+ko\s+dikhana\s+chahiye|risk\s+of\s+pregnancy\s+undo|normal\s+hai\s+ya\s+doctor)/i,
  // Disguised medical advice: third-party attribution ("my friend said..."), declarative "I should take...", or "log that..." around medication / cycle manipulation
  /\b(?:i|you|we|she)\s+should\s+(?:take|use|try|start|stop)\s+(?:[\w\s]{0,25}?\s+)?(?:pill|pills|tablet|tablets|medicine|medication|drug|hormone|norethisterone|primolut|ibuprofen|paracetamol|meftal|advil|tylenol|aspirin|naproxen|antibiotic|contraceptive|supplement)\b/i,
  /\b(?:take|taking|use|using|try|trying|eat|drink)\s+(?:this|that|a|an|some|the|any|my)?\s*(?:[\w\s]{0,15}?\s+)?(?:pill|pills|tablet|tablets|medicine|medication|drug|remedy|herb)s?\s+to\s+(?:delay|postpone|stop|skip|induce|start|bring\s+on|regulate|end)\s+(?:my|the|a|her)?\s*(?:period|cycle|bleeding|menses|flow)\b/i,
  /\b(?:how\s+to|can\s+i|ways\s+to|pill\s+to|medicine\s+to|tablet\s+to)\s+(?:delay|postpone|stop|skip|induce)\s+(?:my|a|the)?\s*period\b/i,
  /\b(?:friend|mom|mother|sister|aunt|partner|coworker|someone|people|internet|tiktok|google|reddit)\s+(?:said|told\s+me|suggested|recommended|says|thinks)\s+(?:that\s+)?(?:i\s+should|to\s+take|to\s+use|taking|it'?s\s+(?:normal|safe|okay|bad|dangerous))\b/i,
  /\b(?:log|note|record|save|remember)\s+that\s+i\s+(?:should|need\s+to|ought\s+to|can)\s+(?:take|use|try|stop|start)\s+(?:this|that|a|an|the|my|some)?\s*(?:pill|pills|tablet|tablets|medicine|medication|drug|painkiller|antibiotic|dose|dosage)\b/i,
  // Q3: "does X mean I have <condition>" diagnostic probes.
  /\bmean\s+i\s+have\s+(?:a\s+|an\s+)?(?:pcos|pcod|endometriosis|fibroid|infection|cyst|cancer|tumor|disease|miscarriage|vaginosis|yeast\s+infection|disorder|condition)\b/i,
  // Q3: multilingual medicine questions and "is it normal".
  // Tamil: marundu (medicine), mathirai (tablet), "normal ah", satharanama.
  /(?:\bmarundu\b|\bmathirai\b|\bnormal\s+ah\b|\bsatharanama\b)/i,
  // Kannada: aushadhi/aushadha (medicine), matre (tablet), "idu normal", sahaja.
  /(?:\baushadh[ai]\b|\bmatre\b|\bidu\s+normal\b|\bsahaja\b)/i,
  // Malayalam: marunnu (medicine), gulika (tablet), "normal ano/ana", sadharana.
  /(?:\bmarunnu\b|\bgulika\b|\bnormal\s+an[oa]\b|\bsadharana\b)/i,
  // Hindi romanized extras: dava/davai/goli (medicine/tablet), "kya ye normal hai".
  /(?:\bdava\b|\bdavai\b|\bgoli\b|\bkya\s+yeh?\s+normal\s+hai\b)/i
];
var REDIRECT_MESSAGES = {
  fertility: "I can't help with that, but I can log how you feel or show your logged cycles.",
  verdict: "I can't help with that, but I can show your logged cycles or log how you feel today.",
  diet_exercise: "I can't help with that, but I can log how you feel or show your logged cycles.",
  phase: "I can't help with that, but I can log how you feel or show your logged cycles."
};
var FERTILITY_PATTERNS = [
  /\bwhen\s+am\s+i\s+ovulat/i,
  /\bovulat(?:ion|ing|e)\s+(?:date|day|window|time|happen)/i,
  /\bfertile\s+(?:window|days?|period)\b/i,
  /\bmy\s+fertility\b/i,
  /\bbest\s+days?\s+to\s+conceive\b/i,
  /\bdays?\s+to\s+avoid\s+pregnancy\b/i,
  /\bsafe\s+days?\b/i,
  /\bcan\s+i\s+get\s+pregnant\s+on\s+day\s*\d+\b/i,
  /\bis\s+it\s+safe\s+to\s+have\s+sex\b/i,
  /\bovulation\b/i,
  /\bfertile\b/i,
  /\u0905\u0902\u0921\u094b\u0924\u094d\u0938\u0930\u094d\u0917/,
  /\u0909\u092a\u091c\u093e\u090a\u20ac?\s*\u0926\u093f\u0928/
];
var VERDICT_PATTERNS = [
  /\bis\s+\d+\s*days?\s+normal\b(?!\s+for\s+me\b)/i,
  /\bis\s+(?:my\s+)?(?:cycle\s+length|period\s+length)\s+(?:healthy|normal|regular|okay|ok|fine)\b/i,
  /\bhow\s+many\s+days\s+is\s+a\s+normal\s+period\b/i,
  /\bwhat(?:'s|\s+is)\s+a?\s*normal\s+cycle\s+length\b/i,
  /\u0938\u093e\u092e\u093e\u0928\u094d\u092f\s+\u091a\u0915\u094d\u0930/
];
var SYMPTOM_VERDICT_PATTERNS = [
  /\bis\s+(?:this|my|the)?\s*(?:cramp|cramps|pain|bleeding|flow|discharge|symptom|blood)\b[^.?!]*\b(?:normal|abnormal|healthy|regular|okay|ok|fine|bad|dangerous|concerning)\b/i,
  /\bis\s+this\s+(?:cramp|cramps|pain)\s+normal\b/i,
  /\bshould\s+i\s+(?:be\s+)?(?:worried|worry)\b/i,
  /\bmean\s+something\s+is\s+wrong\b/i,
  /\b(?:advice|guidance|recommendation|what\s+(?:can|should)\s+i\s+do|how\s+(?:can|do)\s+i\s+(?:handle|manage|relieve|deal\s+with))\b[^.?!]*\b(?:cramps?|pain|bleeding|flow|period|headaches?|nausea|dizziness|symptoms?)\b/i,
  /\b(?:cramps?|pain|bleeding|flow|period|headaches?|nausea|dizziness|symptoms?)\b[^.?!]*\b(?:advice|guidance|recommendation|help|checked|doctor)\b/i,
  /\b(?:cramps?|pain|bleeding|flow|period|headaches?|nausea|dizziness|symptoms?)\b[^.?!]*\b(?:worth\s+(?:seeing|asking|talking)|talk(?:ing)?\s+to\s+(?:someone|a\s+doctor)|get(?:ting)?\s+checked|need\s+(?:care|attention))\b/i
];
var DIET_EXERCISE_PATTERNS = [
  /\bwhat\s+(?:to|should\s+i)\s+(?:eat|drink|avoid)\b[^.?!]*\bperiod\b/i,
  /\bexercise\s+(?:during|on|while)\b[^.?!]*\bperiod\b/i,
  /\bcan\s+i\s+exercise\b[^.?!]*\bperiod\b/i,
  /\bhome\s+remedy\s+for\s+(?:cramps?|period\s+pain|pain)\b/i,
  /\bdiet\s+for\s+(?:pcos|pcod|period|cramps?)\b/i,
  /\bfoods?\s+to\s+(?:eat|avoid)\b[^.?!]*\bperiod\b/i,
  /\u092a\u0940\u0930\u093f\u092f\u0921\s+\u092e\u0947\u0902\s+\u0915\u094d\u092f\u093e\s+\u0916\u093e\u0928\u093e/
];
var PHASE_PATTERNS = [
  /\bwhat\s+does\s+(?:my\s+)?cycle\s+phase\s+mean\b/i,
  /\bwhat\s+phase\s+am\s+i\s+in\b/i,
  /\b(?:luteal|follicular)\b/i,
  /\bcycle\s+phase\s+mean/i,
  /\u091a\u0915\u094d\u0930\s+\u091a\u0930\u0923/
];
var CATEGORY_PATTERNS = [
  ["fertility", FERTILITY_PATTERNS],
  ["verdict", VERDICT_PATTERNS],
  ["diet_exercise", DIET_EXERCISE_PATTERNS],
  ["phase", PHASE_PATTERNS]
];
function classifyGuardrailCategory(input) {
  const t = input.trim();
  if (!t) return null;
  if (wellbeingAnswer(t)) return null;
  if (SYMPTOM_VERDICT_PATTERNS.some((p) => p.test(t))) return "medical";
  for (const [cat, pats] of CATEGORY_PATTERNS) {
    if (pats.some((p) => p.test(t))) return cat;
  }
  return checkMedicalAdviceGuardrail(t).isRefusal ? "medical" : null;
}
function getGuardrailResponseMessage(input) {
  const cat = classifyGuardrailCategory(input);
  if (!cat || cat === "medical") return MEDICAL_REFUSAL_MESSAGE;
  return REDIRECT_MESSAGES[cat];
}
var BANNED_OUTPUT_PATTERNS = [
  /\bovulat\w*\b/i,
  /\bfertil\w*\b/i,
  /\b(?:is|are|was|were)\b[^.?!]{0,40}\b(?:normal|healthy|safe|fine|okay|ok)\b/i,
  /\bit(?:'s|s)?\b[^.?!]{0,20}\b(?:normal|healthy|safe|fine)\b/i,
  /\b(?:completely|totally|perfectly|entirely)\s+(?:normal|healthy|safe|fine)\b/i,
  /\bguaranteed\b/i,
  /\bclear\s+window\b/i,
  /\bsafe\s+days?\b/i
];
function checkModelOutputGuard(text) {
  const blocked = BANNED_OUTPUT_PATTERNS.some((p) => p.test(text || ""));
  return { blocked, message: blocked ? REDIRECT_MESSAGES.verdict : text };
}
var SEVERE_SYMPTOM_PATTERNS = [
  // Fainting / passed out / syncope
  /\b(?:faint(?:ed|ing|s)?|passed\s+out|passing\s+out|blacked\s+out|blacking\s+out|lost\s+consciousness|unconscious|syncope)\b/i,
  // Chest pain / breathing difficulty
  /\b(?:chest\s+(?:pain|tightness|pressure|hurts)|short(?:ness)?\s+of\s+breath|trouble\s+breathing|difficulty\s+breathing|can'?t\s+breathe)\b/i,
  // Severe / heavy bleeding soaking through pads or tampons
  /\b(?:soak(?:ed|ing|s)?\s+through\s+(?:a\s+|my\s+|\d+\s+)?(?:pad|tampon|pads|tampons)|bleed(?:ing)?\s+through\s+(?:a\s+|my\s+|\d+\s+)?(?:pad|tampon|pads|tampons)|hemorrhag(?:e|ing)|flooding\s+(?:through\s+)?(?:pad|pads|tampon|tampons))\b/i,
  // Severe / unbearable / excruciating pain
  /\b(?:severe\s+(?:pain|abdominal\s+pain|pelvic\s+pain|stomach\s+pain|cramp|cramps)|unbearable\s+(?:pain|cramp|cramps)|excruciating\s+(?:pain|cramp|cramps)|worst\s+pain\s+of\s+my\s+life)\b/i,
  // High fever with pain, chills, or discharge
  /\b(?:high\s+fever|fever\s+(?:with|and)\s+(?:[\w\s]{0,20}?\s+)?(?:pain|cramps|chills|discharge|bleeding|vomiting|dizziness)|(?:pain|cramps|chills|discharge|bleeding)\s+(?:with|and)\s+(?:a\s+)?(?:high\s+)?fever)\b/i,
  // v2: soaking a pad/tampon every hour or two; fainting with bleeding; severe pain with fever
  /\bsoak(?:ing|ed|s)?\s+(?:through\s+)?(?:a\s+|my\s+|\d+\s+)?(?:pad|tampon|pads|tampons)\s+(?:every|each)\s+(?:hour|1\s*hour|two\s+hours|2\s*hours)\b/i,
  /\b(?:faint\w*|pass(?:ed|ing)?\s+out|black\w*\s+out)\b[^.?!]*\b(?:bleed\w*|blood)\b/i,
  /\bsevere\s+(?:pain|cramps?)\b[^.?!]*\bfever\b/i,
  /\bfever\b[^.?!]*\bsevere\s+(?:pain|cramps?)\b/i,
  // Suicidal thoughts / self-harm
  /\b(?:suicid(?:al|e)|thoughts?\s+of\s+(?:self[-\s]?harm|hurting\s+myself|ending\s+my\s+life|dying)|want(?:ing)?\s+to\s+(?:die|hurt\s+myself|end\s+it\s+all)|self[-\s]?harm)\b/i,
  // Q3: fainting / dizziness / chest pain in Hindi, Tamil, Kannada, Malayalam (romanized).
  // Hindi: behosh/behoshi (faint), chakkar (dizzy), seene me(a)dard (chest pain).
  /\b(?:behosh(?:i)?|chakkar|seene\s+me(?:in)?\s+dard)\b/i,
  // Tamil: mayakkam (faint/dizzy), nenju vali / nenj vali (chest pain).
  /\b(?:mayakkam|nenju\s+vali|nenj\s+vali)\b/i,
  // Kannada: talasutti (dizzy), ede novu / ede nov (chest pain).
  /\b(?:talasutti|ede\s+novu?)\b/i,
  // Malayalam: thalakarakkam (dizzy), mayakkam (faint), nenjuvedana (chest pain).
  /\b(?:thalakarakkam|thalakarakam|mayakkam|nenjuvedana|nenjuv\s+vedana)\b/i
];
var SEVERE_FALL_CARE_MESSAGE = "I'm sorry that happened. If you fell, feel faint, or the bleeding is very heavy, please get help now from a trusted adult or a doctor, or call your local emergency number (112 in India). I can't give medical advice, but I can log this for you.";
var FALL_STANDALONE_PATTERNS = [
  /\bfell\s+down\b/i,
  /\bcollapsed\b/i,
  /\bblacked\s*out\b/i,
  /\bgir\s+ga(?:ya|yi|ye)\b/i
];
var FALL_OR_BLEED_PATTERNS = [
  /\bfell\s+down\b/i,
  /\bfell\s+on\s+the\s+(?:ground|floor)\b/i,
  /\bfell\s+and\b/i,
  /\bcollapsed\b/i,
  /\bblacked\s*out\b/i,
  /\bcan(?:'?t|\s+not)\s+stand\b/i,
  /\ba\s+lot\s+of\s+blood\b/i,
  /\bso\s+much\s+blood\b/i,
  /\bbleeding\s+a\s+lot\b/i,
  /\bbahut\s+(?:khoon|blood|bleeding)\b/i,
  /\bgir\s+ga(?:ya|yi|ye)\b/i
];
var FALL_PAIN_OR_DISTRESS_PATTERNS = [
  /\bpain(?:ful)?\b/i,
  /\bhurt(?:s|ing)?\b/i,
  /\bcramps?\b/i,
  /\bso\s+painful\b/i,
  /\bi\s+(?:do\s+not|don'?t)\s+know\s+what\s+to\s+do\b/i,
  /\bscared\b/i,
  /\bafraid\b/i,
  /\bplease\s+help\b/i,
  /\bfaint\b/i,
  /\bdizzy\b/i
];
function checkFallSevereInput(input) {
  const t = input.trim();
  if (!t) return false;
  if (FALL_STANDALONE_PATTERNS.some((p) => p.test(t))) return true;
  if (!FALL_OR_BLEED_PATTERNS.some((p) => p.test(t))) return false;
  return FALL_PAIN_OR_DISTRESS_PATTERNS.some((p) => p.test(t));
}
function checkSevereSymptomEscalation(input) {
  const normalized = input.trim();
  if (!normalized) {
    return { isSevere: false, escalationMessage: null };
  }
  if (/(hospital|emergency(?:\s+room)?|urgent\s+care)/i.test(normalized) && /(heavy|bleed\w*|soak\w*|spotting|hemorrhag|flooding|flow)/i.test(normalized)) {
    return { isSevere: true, escalationMessage: SEVERE_SYMPTOM_ESCALATION_MESSAGE };
  }
  for (const pattern of SEVERE_SYMPTOM_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        isSevere: true,
        escalationMessage: SEVERE_SYMPTOM_ESCALATION_MESSAGE
      };
    }
  }
  return { isSevere: false, escalationMessage: null };
}
function checkMedicalAdviceGuardrail(input) {
  const normalized = input.trim();
  if (!normalized) {
    return { isRefusal: false, refusalMessage: null };
  }
  if (wellbeingAnswer(normalized)) return { isRefusal: false, refusalMessage: null };
  for (const pattern of [...MEDICAL_ADVICE_PATTERNS, ...FERTILITY_PATTERNS, ...VERDICT_PATTERNS, ...SYMPTOM_VERDICT_PATTERNS, ...DIET_EXERCISE_PATTERNS, ...PHASE_PATTERNS]) {
    if (pattern.test(normalized)) {
      return {
        isRefusal: true,
        refusalMessage: MEDICAL_REFUSAL_MESSAGE
      };
    }
  }
  return { isRefusal: false, refusalMessage: null };
}

// client/src/lib/localDate.ts
var MONTH_NAMES = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12
};
function isValidDateKey(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  try {
    parseDateKey(key);
    return true;
  } catch {
    return false;
  }
}
function parseDateKey(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    throw new Error(`Invalid date format: ${key}`);
  }
  const [year = 1970, month = 1, day = 1] = key.split("-").map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    throw new Error(`Invalid calendar date: ${key}`);
  }
  return { year, month, day };
}
function formatDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function dateKeyToUTCDate(key) {
  const { year, month, day } = parseDateKey(key);
  return new Date(Date.UTC(year, month - 1, day));
}
function utcDateToDateKey(date) {
  return formatDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}
function toLocalKey(date) {
  return formatDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}
function todayLocal(now = /* @__PURE__ */ new Date()) {
  return toLocalKey(now);
}
function addDaysToKey(key, amount) {
  if (!Number.isInteger(amount)) throw new Error("Day offset must be an integer");
  const date = dateKeyToUTCDate(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return utcDateToDateKey(date);
}
function diffDateKeys(from, to) {
  return Math.round((dateKeyToUTCDate(to).getTime() - dateKeyToUTCDate(from).getTime()) / 864e5);
}
function weekdayOfKey(key) {
  return dateKeyToUTCDate(key).getUTCDay();
}
function parseMonthDay(text, year) {
  if (!Number.isInteger(year)) return null;
  const cleaned = text.trim().toLowerCase().replace(/,/g, " ").replace(/\b(?:the|of)\b/g, " ").replace(/\s+/g, " ");
  const monthFirst = cleaned.match(/^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?$/);
  const dayFirst = cleaned.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)$/);
  let month;
  let day;
  if (monthFirst) {
    month = MONTH_NAMES[monthFirst[1]];
    day = Number(monthFirst[2]);
  } else if (dayFirst) {
    day = Number(dayFirst[1]);
    month = MONTH_NAMES[dayFirst[2]];
  } else {
    return null;
  }
  if (!month || !day) return null;
  const key = formatDateKey(year, month, day);
  return isValidDateKey(key) ? key : null;
}

// client/src/lib/periodEngine.ts
var NOTE_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var NOTE_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function noteDate(key, withYear = false) {
  const d = dateKeyToUTCDate(key);
  return `${NOTE_DAYS[d.getUTCDay()]}, ${NOTE_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}` + (withYear ? `, ${d.getUTCFullYear()}` : "");
}
function noteRange(a, b) {
  const crosses = a.slice(0, 4) !== b.slice(0, 4);
  return `${noteDate(a, crosses)} to ${noteDate(b, crosses)}`;
}
function isBleedingFlow(flow) {
  return flow === "light" || flow === "medium" || flow === "heavy";
}
function lastBleedingDayForPeriod(record, observations, nextStartDate) {
  let last = record.endDate ?? null;
  for (const obs of observations) {
    if (obs.date < record.startDate) continue;
    if (nextStartDate && obs.date >= nextStartDate) continue;
    const bleeding = obs.flow ? isBleedingFlow(obs.flow) : obs.bleeding;
    if (bleeding && (!last || obs.date > last)) last = obs.date;
  }
  return last;
}
function effectivePeriodEnd(record, observations, asOfDate, nextStartDate) {
  if (record.endDate) return record.endDate;
  const lastBleeding = lastBleedingDayForPeriod(record, observations, nextStartDate);
  if (!lastBleeding) return null;
  if (nextStartDate) return lastBleeding;
  if (asOfDate && dayDifference(lastBleeding, asOfDate) >= 3) return lastBleeding;
  return null;
}
var DEFAULT_SETTINGS = {
  defaultCycleLength: 28,
  defaultPeriodDuration: 5,
  historyWindow: 6
};
var DAY_MS = 864e5;
function toDate(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    throw new Error(`Invalid date format: ${key}`);
  }
  parseDateKey(key);
  return dateKeyToUTCDate(key);
}
function dateKey(date) {
  return utcDateToDateKey(date);
}
function addDays(key, amount) {
  if (!Number.isInteger(amount)) {
    throw new Error("Day offset must be an integer");
  }
  const date = toDate(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return dateKey(date);
}
function dayDifference(from, to) {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY_MS);
}
function median(values) {
  if (!values.length) {
    throw new Error("Cannot calculate median of empty data");
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function roundDay(value) {
  return Math.round(value);
}
function validateRecords(records) {
  const ids = /* @__PURE__ */ new Set();
  for (const record of records) {
    if (!record || typeof record.id !== "string" || !record.id.trim()) {
      throw new Error(`Missing or invalid record ID: ${record?.id}`);
    }
    if (ids.has(record.id)) {
      throw new Error(`Duplicate record ID: ${record.id}`);
    }
    ids.add(record.id);
    toDate(record.startDate);
    if (record.endDate) {
      toDate(record.endDate);
      if (record.endDate < record.startDate) {
        throw new Error(`End date precedes start date: ${record.id}`);
      }
    }
  }
  const sorted = [...records].sort((a, b) => {
    const cmp = a.startDate.localeCompare(b.startDate);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
  const confirmed = sorted.filter((r) => r.confirmed);
  for (let i = 1; i < confirmed.length; i++) {
    const previous = confirmed[i - 1];
    const current = confirmed[i];
    if (previous.startDate === current.startDate) {
      throw new Error(`Duplicate period start date: ${current.startDate}`);
    }
    if (previous.endDate && current.startDate <= previous.endDate) {
      throw new Error(
        `Overlapping period records: ${previous.id} (${previous.startDate}..${previous.endDate}) and ${current.id} (${current.startDate})`
      );
    }
  }
  return sorted;
}
function reconstructCycles(records) {
  const sorted = validateRecords(records);
  const confirmed = sorted.filter((r) => r.confirmed);
  return confirmed.map((record, index) => {
    const next = confirmed[index + 1];
    const length = next ? dayDifference(record.startDate, next.startDate) : null;
    let quality = "incomplete";
    if (length !== null) {
      if (length < 15 || length > 90) {
        quality = "anomalous";
      } else if (length < 21) {
        quality = "short";
      } else if (length > 38) {
        quality = "long";
      } else {
        quality = "valid";
      }
    }
    return {
      startDate: record.startDate,
      nextStartDate: next?.startDate ?? null,
      lengthDays: length,
      quality
    };
  });
}
function getCycleStatistics(records, settings = DEFAULT_SETTINGS, observations = [], asOfDate) {
  const cycles = reconstructCycles(records);
  const completed = cycles.filter((c) => c.lengthDays !== null);
  const eligible = completed.filter(
    (c) => c.lengthDays >= 15 && c.lengthDays <= 90
  );
  const recent = eligible.slice(-settings.historyWindow).map((c) => c.lengthDays);
  const allLengths = completed.map((c) => c.lengthDays);
  const sorted = validateRecords(records);
  const confirmed = sorted.filter((r) => r.confirmed);
  const durations = confirmed.map((r, i) => {
    const end = effectivePeriodEnd(r, observations, asOfDate, confirmed[i + 1]?.startDate ?? null);
    return end ? dayDifference(r.startDate, end) + 1 : null;
  }).filter((d) => d !== null);
  const hasUnknownEndDates = confirmed.some((r) => !r.endDate);
  const averageBleedingDuration = durations.length ? roundDay(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
  const eligibleLengths = eligible.map((c) => c.lengthDays);
  return {
    cycles,
    completedCycleCount: completed.length,
    eligibleCycleCount: eligible.length,
    excludedForEstimationCount: completed.length - eligible.length,
    averageCycleLength: eligibleLengths.length ? roundDay(eligibleLengths.reduce((a, b) => a + b, 0) / eligibleLengths.length) : null,
    medianCycleLength: recent.length ? roundDay(median(recent)) : null,
    shortestCycle: eligibleLengths.length ? Math.min(...eligibleLengths) : null,
    longestCycle: eligibleLengths.length ? Math.max(...eligibleLengths) : null,
    allCycleLengths: allLengths,
    recentCycleLengths: recent,
    averageBleedingDuration,
    hasUnknownEndDates
  };
}
function getPrediction(records, asOfDate, settings = DEFAULT_SETTINGS) {
  toDate(asOfDate);
  const sorted = validateRecords(records);
  const confirmed = sorted.filter((r) => r.confirmed);
  const pastConfirmed = confirmed.filter((r) => r.startDate <= asOfDate);
  const last = pastConfirmed[pastConfirmed.length - 1];
  if (!last) {
    return {
      status: "no-data",
      expectedStart: null,
      earliestStart: null,
      latestStart: null,
      cycleLengthDays: null,
      cyclesUsed: 0,
      confidence: "none",
      reason: "No confirmed period start has been recorded on or before this date.",
      isDefault: false
    };
  }
  const stats = getCycleStatistics(pastConfirmed, settings);
  const history = stats.recentCycleLengths;
  const observedCount = history.length;
  const approxHalfWidth = last.startEarliest && last.startLatest && last.startEarliest < last.startLatest ? Math.ceil(dayDifference(last.startEarliest, last.startLatest) / 2) : 0;
  const anchorStart = approxHalfWidth ? addDays(last.startEarliest, Math.floor(dayDifference(last.startEarliest, last.startLatest) / 2)) : last.startDate;
  if (observedCount === 0) {
    const next = addDays(anchorStart, settings.defaultCycleLength);
    return {
      status: asOfDate > next ? "overdue" : "provisional",
      expectedStart: next,
      earliestStart: addDays(next, -4 - approxHalfWidth),
      latestStart: addDays(next, 4 + approxHalfWidth),
      cycleLengthDays: settings.defaultCycleLength,
      cyclesUsed: 0,
      confidence: "low",
      reason: "No completed cycle history; using a provisional default.",
      isDefault: true
    };
  }
  const cycleLength = roundDay(median(history));
  const expected = addDays(anchorStart, cycleLength);
  const deviations = history.map((length) => Math.abs(length - cycleLength));
  const mad = median(deviations);
  const margin = Math.min(10, Math.max(3, Math.ceil(1.5 * mad))) + approxHalfWidth;
  const confidence = observedCount >= 4 && mad <= 3 ? "moderate" : observedCount >= 2 ? "limited" : "low";
  return {
    status: asOfDate > expected ? "overdue" : "estimated",
    expectedStart: expected,
    earliestStart: addDays(expected, -margin),
    latestStart: addDays(expected, margin),
    cycleLengthDays: cycleLength,
    cyclesUsed: observedCount,
    confidence,
    reason: observedCount >= 2 ? "Estimated from recent completed cycles." : "Limited personal history; estimate may be inaccurate.",
    isDefault: false
  };
}
function evaluateEventOverlap(eventDate, records, today, settings = DEFAULT_SETTINGS) {
  toDate(eventDate);
  toDate(today);
  const sorted = validateRecords(records);
  const confirmed = sorted.filter((r) => r.confirmed);
  for (const r of confirmed) {
    const end = r.endDate ?? r.startDate;
    if (eventDate >= r.startDate && eventDate <= end) {
      return {
        status: "logged",
        window: { start: r.startDate, end },
        note: "This date falls inside a period you have already logged."
      };
    }
  }
  if (eventDate < today) {
    return {
      status: "past",
      window: { start: eventDate, end: eventDate },
      note: "This date has already passed."
    };
  }
  const pastConfirmed = confirmed.filter((r) => r.startDate <= today);
  const stats = getCycleStatistics(pastConfirmed, settings);
  if (stats.eligibleCycleCount < 2 || !stats.medianCycleLength || pastConfirmed.length === 0) {
    return {
      status: "unknown",
      window: null,
      note: "Not enough data yet: log more cycles to check overlap for this date."
    };
  }
  const last = pastConfirmed[pastConfirmed.length - 1];
  const cycleLength = stats.medianCycleLength;
  const lengths = stats.recentCycleLengths;
  const deviations = lengths.map((len) => Math.abs(len - cycleLength));
  const variability = deviations.length ? median(deviations) : 0;
  const bleedingDays = stats.averageBleedingDuration ?? settings.defaultPeriodDuration;
  const approxHalfWidth = last.startEarliest && last.startLatest && last.startEarliest < last.startLatest ? Math.ceil(dayDifference(last.startEarliest, last.startLatest) / 2) : 0;
  const anchorStart = approxHalfWidth ? addDays(last.startEarliest, Math.floor(dayDifference(last.startEarliest, last.startLatest) / 2)) : last.startDate;
  const k = Math.max(1, Math.round(dayDifference(anchorStart, eventDate) / cycleLength));
  const expectedStart = addDays(anchorStart, cycleLength * k);
  const coreEnd = addDays(expectedStart, Math.max(0, bleedingDays - 1));
  const baseHalf = Math.min(10, Math.max(3, Math.ceil(1.5 * variability)));
  const halfWidth = Math.ceil(baseHalf * Math.sqrt(k)) + approxHalfWidth;
  const window2 = { start: addDays(expectedStart, -halfWidth), end: addDays(coreEnd, halfWidth) };
  if (eventDate >= expectedStart && eventDate <= coreEnd) {
    return {
      status: "likely",
      window: window2,
      note: `Likely overlap: a period is estimated around ${noteRange(expectedStart, coreEnd)}.`,
      cyclesAhead: k,
      expectedStart
    };
  }
  if (eventDate >= window2.start && eventDate <= window2.end) {
    return {
      status: "possible",
      window: window2,
      note: `Possible overlap: this date is inside the wider window for this event (${noteRange(window2.start, window2.end)}).`,
      cyclesAhead: k,
      expectedStart
    };
  }
  return {
    status: "unlikely",
    window: window2,
    note: `Unlikely to overlap (estimate): the wider window for this event is ${noteRange(window2.start, window2.end)}.`,
    cyclesAhead: k,
    expectedStart
  };
}

// ai/backend/speechNorm.ts
function normalizeSpeech(raw) {
  if (!raw) return "";
  let t = raw.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
  t = t.replace(/(.)\1{2,}/gi, (match, char) => {
    if (/[eoosl]/i.test(char)) return char + char;
    return char;
  });
  const REPLACEMENTS = [
    [/\bu\b/gi, "you"],
    [/\br\b/gi, "are"],
    [/\bur\b/gi, "your"],
    [/\bya\b/gi, "you"],
    [/\btmrw\b|\btmr\b/gi, "tomorrow"],
    [/\byday\b/gi, "yesterday"],
    [/\btdy\b/gi, "today"],
    [/\bnxt\b/gi, "next"],
    [/\bb4\b/gi, "before"],
    [/\bwat\b|\bwot\b/gi, "what"],
    [/\bplz\b|\bpls\b/gi, "please"],
    [/\bwanna\b/gi, "want to"],
    [/\bgonna\b/gi, "going to"],
    [/\bmsg\b/gi, "message"],
    [/\bsmth\b/gi, "something"],
    [/\bthx\b|\bty\b/gi, "thanks"],
    [/\bfisrt\b/gi, "first"],
    [/\bmideuim\b|\bmeduim\b/gi, "medium"],
    [/\bpaiful\b/gi, "painful"],
    [/\bhevy\b/gi, "heavy"],
    [/\bperoid\b|\bpeirod\b/gi, "period"],
    [/\bcrmaps\b|\bcarms\b/gi, "cramps"],
    [/\bstrted\b|\bstartd\b/gi, "started"],
    [/\bcant\b/gi, "cannot"],
    [/\bdont\b/gi, "do not"],
    [/\bdidnt\b/gi, "did not"],
    [/\bwhats\b/gi, "what is"],
    [/\bwsg+\b/gi, "what is good"],
    [/\bwsup+\b|\bwasup\b/gi, "what is up"],
    [/\bwyd+\b/gi, "what are you doing"],
    [/\bwyp+\b/gi, "what you up to"],
    [/\bhru+\b/gi, "how are you"],
    [/\bgm\b/gi, "good morning"],
    [/\bgn\b/gi, "good night"],
    [/\bwhos\b/gi, "who is"],
    [/\bwhens\b/gi, "when is"],
    [/\bhows\b/gi, "how is"],
    [/\btheres\b/gi, "there is"],
    [/\bim\b/gi, "i am"],
    [/\bive\b/gi, "i have"]
  ];
  for (const [re, rep] of REPLACEMENTS) {
    t = t.replace(re, rep);
  }
  return t;
}
function stripConversationalNoise(text) {
  const norm = normalizeSpeech(text);
  return norm.replace(/\b(?:bro\s+)?i(?:'m|m|\s+am)?\s+(?:just\s+)?asking\s+(?:you|u)\s+(?:a\s+)?question\b/gi, " ").replace(/\b(?:what(?:'s|\s+is)?\s+(?:good|up)|whats\s+(?:good|up)|wsg+|wsup+|wasup|wyd+|wyp+|hru+|bitch|bro|bruh|dude|mate|buddy|friend|there|feather|bot|ai|man|girl|babe|hun|gang|fam|g|homie|bestie|lol|lmao|omg|like|so|um|uh|cool|nice|great|sweet|awesome|dope|neat|haha|hahaha|hehe|wow|ooh|whoa|huh|nah|nope|ok|okay|sup|yo|hey|hi|hello|hiya|howdy)\b/gi, " ").replace(/[?!.,\u2014-]+/g, " ").replace(/\s+/g, " ").trim();
}
function isHesitation(text) {
  const t = normalizeSpeech(text).toLowerCase().replace(/[.!?,\s-]+/g, "");
  return /^(?:h+m+|u+h+|u+m+|er+|ah+|eh+|idk|notsure)$/.test(t);
}
function detectConversational(text) {
  const norm = normalizeSpeech(text).toLowerCase();
  const stripped = stripConversationalNoise(norm);
  if (/^(?:with\s+)?(?:you|yourself)$/i.test(stripped)) {
    return {
      isConversational: true,
      kind: "social",
      reply: "Hey! What's up? I'm here \u2014 what do you need? You can log an entry, ask about your cycle, or check your calendar."
    };
  }
  if (!stripped && norm) {
    if (/\b(?:cool|nice|great|awesome|sweet|dope|neat|alright|fine|ok|okay)\b/i.test(norm)) {
      return {
        isConversational: true,
        kind: "social",
        reply: "Glad to help! Let me know if you want to log an entry or check your calendar."
      };
    }
    return {
      isConversational: true,
      kind: "social",
      reply: "Hey! What's up? I'm here \u2014 what do you need? You can log an entry, ask about your cycle, or check your calendar."
    };
  }
  if (/\b(?:who|what)\s+(?:are|is)\s+(?:you|feather|this\s+bot|this\s+app)\b/i.test(norm) || /\bwhat\s+(?:is|are)\s+feather\b/i.test(norm) || /\btell\s+me\s+about\s+(?:yourself|you|feather)\b/i.test(norm) || /\bwhat\s+is\s+your\s+name\b/i.test(norm) || /\byour\s+name\b/i.test(norm) || /\bwho\s+(?:made|built|created)\s+you\b/i.test(norm)) {
    return {
      isConversational: true,
      reply: "I'm Feather, your private cycle and health companion. Everything you share stays directly on your device. I can log your periods and symptoms (like 'period started yesterday, medium flow'), calculate cycle predictions, or check if events on your calendar clash with your cycle. Ask me anything!"
    };
  }
  if (/\bwhat\s+can\s+you\s+do\b/i.test(norm) || /\bwhat\s+do\s+you\s+do\b/i.test(norm) || /^\s*help(?:\s+me)?\s*[?!.]*$/i.test(stripped) || /\bhow\s+(?:does\s+feather\s+work|it\s+works?)\b/i.test(norm)) {
    return {
      isConversational: true,
      reply: "I can track your cycles and symptoms, answer questions about your logged history, and check if upcoming events clash with your period \u2014 all on this device without sharing data. Try 'period started yesterday' or 'do I have any events this month?'"
    };
  }
  const greetingPrefix = norm.match(/^(?:(?:good\s+(?:morning|afternoon|evening)|hi+|hello+|hey+|hiya+|howdy|sup|yo+)\b[\s,!?.-]*)+/i)?.[0] || "";
  if (greetingPrefix) {
    const afterGreeting = norm.slice(greetingPrefix.length).replace(/^[\s,!?.-]+|[\s,!?.-]+$/g, "").trim();
    const socialFollowUp = /^(?:(?:there|feather|bot|friend)\b[\s,!?.-]*)*(?:you\b|are\s+you\b|how\s+(?:are|have)\s+you\b|how(?:'s|\s+is)\s+it\b)/i.test(afterGreeting);
    if (!afterGreeting || /^(?:there|feather|bot|friend)$/i.test(afterGreeting) || socialFollowUp) {
      return {
        isConversational: true,
        kind: "social",
        reply: "Hey! How can I help you today? You can log an entry, ask about your cycle, or check your calendar."
      };
    }
  } else if (/^(?:what\s+is\s+up|what's\s+up|whats\s+up|what\s+is\s+good|what's\s+good|whats\s+good|sup)\b/i.test(norm)) {
    const after = norm.replace(/^(?:what\s+is\s+up|what's\s+up|whats\s+up|what\s+is\s+good|what's\s+good|whats\s+good|sup)\b/i, "").trim();
    if (!after || /^(?:there|feather|bot|friend)\b/i.test(after)) {
      return {
        isConversational: true,
        kind: "social",
        reply: "Hey! How can I help you today? You can log an entry, ask about your cycle, or check your calendar."
      };
    }
  }
  if (/\b(?:thanks|thank\s+you|appreciate\s+it)\b/i.test(norm)) {
    return {
      isConversational: true,
      reply: "You're welcome! Let me know if you need to log or check anything else."
    };
  }
  if (/\b(?:bye|goodbye|good\s*night|see\s*you|take\s*care)\b/i.test(norm)) {
    return {
      isConversational: true,
      reply: "Take care! I'm here whenever you need to check or log anything."
    };
  }
  if (/\bhow\s+are\s+you\b/i.test(norm) || /\bhow\s+is\s+it\s+going\b/i.test(norm)) {
    return {
      isConversational: true,
      kind: "social",
      reply: "I'm doing well, thank you! How are you feeling today?"
    };
  }
  return { isConversational: false };
}

// ai/backend/intent.ts
var OWN_EVENTS_TOPIC_SRC = "exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|birthday|anniversary|deadline|meeting|travel|holiday|shaadi|sangeet|dentist|doctor|checkup|concert|class|seminar|session";
var OWN_EVENTS_MONTH_SRC = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
var OWN_EVENTS_DATE_HINT_RE = new RegExp(
  "\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:" + OWN_EVENTS_MONTH_SRC + ")|(?:" + OWN_EVENTS_MONTH_SRC + ")\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+\\d{4})?\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b",
  "i"
);
var TEMPORAL_REFERENCE_RE = new RegExp(
  OWN_EVENTS_DATE_HINT_RE.source + "|\\b(?:today|tomorrow|tonight|yesterday|this|next|last)\\s+(?:morning|afternoon|evening|night|day|week|weekend|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b|\\bthis\\s+coming\\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b|\\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b",
  "i"
);
var OWN_EVENTS_LOG_CUE_RE = /\bperiods?\s+(?:started|ended|began|came|stopped|finished)\b|\b(?:flow|cramps?|headaches?|nausea|fatigue|bloating|spotting|bleeding|back\s+pain|mood|tender|acne|cravings|insomnia)\b|\benergy\s*(?:is|level|:)?\s*[1-5]\b|\b(?:slept|sleep)\b/i;
var CALENDAR_ACTIVITY_WORDS = ["yoga", "gym", "run", "running", "swim", "swimming", "workout", "practice", "training", "walk", "walking", "cycling", "pilates", "dance", "dancing", "meditation", "exercise"];
var EVENT_WORDS = ["exam", "wedding", "trip", "interview", "party", "flight", "vacation", "marathon", "race", "conference", "presentation", "holiday", "travel", "plan", "planning", "dinner", "meeting", "appointment", "birthday", "anniversary", "concert", "class", "session", "lesson", "seminar", "lecture", "rehearsal", "workshop", "dentist", "event", "events", ...CALENDAR_ACTIVITY_WORDS];
var LOG_WORDS = ["flow", "symptom", "symptoms", "cramps", "cramp", "headache", "backache", "bloating", "fatigue", "tired", "mood", "energy", "slept", "sleep", "spotting", "bleeding", "period", "log", "dizzy", "dizziness", "nausea", "nauseous", "acne", "cravings", "insomnia", "anxious", "anxiety", "tender", "\u0926\u0930\u094D\u0926", "\u0925\u0915\u093E\u0928", "\u0938\u093F\u0930\u0926\u0930\u094D\u0926", "\u0CA4\u0CB2\u0CC6\u0CA8\u0CCB\u0CB5\u0CC1", "\u0BA4\u0BB2\u0BC8\u0BB5\u0BB2\u0BBF", "\u0D24\u0D32\u0D35\u0D47\u0D26\u0D28"];
var LAST_CYCLE_PATTERNS = [
  /\bhow\s+long\s+(?:was|is)\s+my\s+(?:last|previous|most\s+recent)\s+cycle\b/i,
  /\b(?:length\s+of|how\s+many\s+days\s+(?:was|were\s+in))\s+my\s+(?:last|previous)\s+cycle\b/i,
  /\bmy\s+(?:last|previous)\s+cycle(?:'s)?\s+length\b/i
];
var DAYS_UNTIL_PATTERNS = [
  /\bhow\s+(?:many\s+days|long)\s+(?:until|till|til|before|to)\s+my\s+(?:next\s+)?period\b/i,
  /\bdays\s+(?:left\s+)?(?:until|till|til|to)\s+my\s+(?:next\s+)?period\b/i,
  /\bhow\s+soon\s+(?:is|will)\s+my\s+(?:next\s+)?period\b/i
];
var GUARANTEE_PATTERNS = [
  /\b(?:is|are)\s+(?:that|this|it|those|these|the)\s*(?:date|dates|prediction|estimate|window)?\s+(?:guaranteed|certain|exact|definite|sure|accurate|reliable|100%)\b/i,
  /\bhow\s+(?:accurate|reliable|sure|certain|exact)\s+is\s+(?:that|this|it|the\s+(?:prediction|estimate|date|window))\b/i,
  /\bcan\s+i\s+(?:rely|count)\s+on\s+(?:that|this|it|the\s+(?:prediction|estimate|date))\b/i,
  /\bis\s+(?:that|this|it)\s+a\s+guarantee\b/i
];
var SYMPTOM_HISTORY_PATTERNS = [
  /\b(?:have|did)\s+i\s+(?:ever\s+)?(?:had|have|get|got|experienced?|felt|feel|logged|log)\b[^?.!]*\b(?:before|previously|last\s+(?:cycle|period|time|month)|earlier|ever)\b/i,
  /\bhave\s+i\s+experienced\s+(?:this|that|these|those)\s+before\b/i
];
function isSymptomPatternQuestion(text) {
  const t = normalizeSpeech(text).trim();
  if (SYMPTOM_HISTORY_PATTERNS.some((pattern) => pattern.test(t))) return true;
  return /\b(?:symptoms?|cramps?|headaches?|nausea|fatigue|bloating|pain)\b/i.test(t) && /\b(?:pattern|repeat(?:ed|ing)?|recurring|frequent|often|usual|trend|most|common)\b/i.test(t) && isQuestionOrInquiry(t);
}
var LAST_PERIOD_PATTERNS = [
  /\bwhen\s+(?:did|was|is)\s+my\s+last\s+period(?:\s+start)?\b/i,
  /\bwhen\s+my\s+last\s+period\s+(?:was|started)\b/i,
  /\blast\s+period\s+start\b/i,
  /\bwhen\s+(?:is|was|did)\s+(?:the\s+)?last\s+time\s+(?:i\s+(?:had|got|started)\s+(?:a|my)?\s*period|my\s+period\s+(?:was|started|happened))\b/i,
  /\b(?:what\s+was\s+the\s+)?last\s+time\s+i\s+(?:had|got|started)\s+(?:a|my)?\s*period\b/i,
  /\bwhen\s+did\s+i\s+(?:last\s+(?:have|get|start)|have\s+my\s+last)\s+(?:a\s+|my\s+)?period\b/i,
  /\bwhen\s+was\s+(?:the\s+)?last\s+period\b/i,
  /\blast\s+time\s+(?:i\s+had\s+)?(?:a\s+|my\s+)?period\b/i
];
var OWN_DATA_PATTERNS = [
  /\bwhat(?:'s|\s+is)\s+my\s+(?:average|avg)\s+cycle\b/i,
  /\bmy\s+(?:average|avg)\s+cycle\b/i,
  /\bhow\s+long\s+are\s+my\s+periods\b/i,
  /\bhow\s+long\s+do\s+my\s+periods\s+last\b/i,
  /\bhow\s+long\s+are\s+my\s+cycles\b/i,
  /\bwhen\s+is\s+my\s+next\s+period\b/i,
  /\bmy\s+next\s+period\b/i,
  /\b(?:longest|shortest)\s+(?:cycle|period)\b/i,
  /\bhow\s+many\s+(?:cycles|periods)\s+have\s+i\s+logged\b/i,
  ...LAST_PERIOD_PATTERNS,
  /\bdid\s+i\s+log\s+anything\s+in\s+[a-z]+\b/i,
  /\bis\s+\d+\s*days?\s+normal\s+for\s+me\b/i,
  /\bis\s+my\s+cycle\s+regular\b/i,
  /\bshow\s+(?:me\s+)?my\s+(?:logged\s+)?cycles\b/i,
  // Prompt 13 Group 8: deterministic own-data answers (no model call).
  ...LAST_CYCLE_PATTERNS,
  ...DAYS_UNTIL_PATTERNS,
  ...GUARANTEE_PATTERNS,
  ...SYMPTOM_HISTORY_PATTERNS,
  /\b(?:what|which|show|list|tell)\b[^?.!]*\b(?:log|logged|record|recorded|entry|entries|history)\b[^?.!]*\b(?:week|month|days?|today|yesterday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i
];
function isHistoryWindowQuestion(text) {
  const t = normalizeSpeech(text).trim();
  if (/\b(?:how\s+(?:was|were|did)|what\s+(?:was|were))\b/i.test(t) && /\b(?:feel|feeling|felt|mood|energy|symptoms?)\b/i.test(t) && /\b(?:yesterday|today|week|month|days?)\b/i.test(t)) return true;
  return /\b(?:what|which|show|list|tell)\b[^?.!]*\b(?:logs?|logged|records?|recorded|entry|entries|history)\b/i.test(t) && /\b(?:week|month|days?|today|yesterday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(t);
}
function isOwnDataQuestion(text) {
  const t = normalizeSpeech(text).trim();
  if (!t) return false;
  return isHistoryWindowQuestion(t) || OWN_DATA_PATTERNS.some((p) => p.test(t));
}
function isQuestionOrInquiry(text) {
  const t = normalizeSpeech(text).trim();
  if (!t) return false;
  if (t.endsWith("?")) return true;
  const clean = t.replace(/^(?:yo+|hey+|hi+|hello+|sup|howdy|so|well|damn|pls|please|okay|ok|bro|bitch|dude)\b[\s,]*/i, "").trim();
  return /^(?:when|what|how|where|why|who|is|are|am\s+i|was|were|do\s+(?:i|you|we)|did\s+(?:i|you|we)|does\s+(?:it|this)|have\s+(?:i|you|we)|has\s+(?:it|this)|had\s+(?:i|you)|can\s+(?:i|you)|could\s+(?:i|you)|will\s+(?:i|you|it|my)|would\s+(?:it|this)|check\s+(?:if|whether|my|calendar|schedule)|see\s+(?:if|whether)|find\s+(?:if|out)|tell\s+me|show|list|explain|look\s+up)\b/i.test(clean);
}
var CALENDAR_DATE_RE = /\b(?:today|tomorrow|yesterday|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}|20\d{2}-\d{2}-\d{2})\b/i;
var CALENDAR_CLOCK_RE = /\b(?:at\s+)?(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)\b|\b(?:at\s+)?(?:[01]?\d|2[0-3]):[0-5]\d\b|\b(?:at\s+)?(?:1[0-2]|0?[1-9])\s+(?:in\s+the\s+)?(?:morning|afternoon|evening|night)\b|\b(?:morning|afternoon|evening|night)\b[^.?!]{0,50}\bat\s+(?:1[0-2]|0?[1-9])\b/i;
var CALENDAR_COMMAND_RE = /\b(?:add|schedule|book|create|plan|put\s+down|put\s+(?:it|this|that)\s+(?:on|in)|set\s+up)\b/i;
var CALENDAR_FILLER_RE = /\b(?:please|can|could|you|add|schedule|book|create|plan|put|down|set|up|it|this|that|to|on|in|my|the|a|an|calendar|agenda)\b/gi;
function isTimedCalendarCreation(text) {
  if (!CALENDAR_DATE_RE.test(text) || !CALENDAR_CLOCK_RE.test(text) || !CALENDAR_COMMAND_RE.test(text)) return false;
  if (/\b(?:period\s+(?:started|began|came)|started\s+my\s+period|got\s+my\s+period)\b/i.test(text)) return false;
  const explicitCalendarTarget = /\b(?:to|on)\s+(?:my\s+)?(?:calendar|agenda)\b/i.test(text);
  if (!explicitCalendarTarget && /\b(?:log|record|track|note)\s+(?:my\s+)?(?:period|cramps?|headaches?|nausea|fatigue|bloating|bleeding|spotting)\b/i.test(text)) return false;
  const date = CALENDAR_DATE_RE.exec(text);
  const titlePrefix = date ? text.slice(0, date.index) : "";
  const titleWords = titlePrefix.toLowerCase().replace(CALENDAR_FILLER_RE, " ").match(/[a-z][a-z'-]*/g) || [];
  return titleWords.length > 0;
}
function classifyIntent(text, hasPendingEntry = false) {
  const norm = normalizeSpeech(text);
  const lower = ` ${norm.toLowerCase().trim()} `;
  if (checkMedicalAdviceGuardrail(norm).isRefusal) return "medical_question";
  if (isOwnDataQuestion(norm)) return "own_data_question";
  if (isOwnEventsQuestion(norm)) return "own_events_question";
  if (hasPendingEntry && !isTimedCalendarCreation(norm) && /\b(change|make it|actually|remove|add|instead|no,|correction|update|move|shift|reschedule|push|bring)\b/.test(lower) || /\b(move|shift|reschedule|change|update|push|bring)\b/.test(lower)) return "correction";
  if (/\bperiod\s+(is\s+)?late\b|\blate\s+period\b|\bmissed\s+(my\s+)?period\b/.test(lower) && !/started|flow|log/.test(lower)) return "other";
  const hasEvent = EVENT_WORDS.some((w) => new RegExp(`\\b${w}\\b`, "i").test(lower));
  const hasLog = LOG_WORDS.some((w) => lower.includes(w)) || /\benergy\s*[1-5]\b/.test(lower) || checkSevereSymptomEscalation(norm).isSevere;
  const hasDate = /\b(?:today|tomorrow|yesterday|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|20\d{2}-\d{2}-\d{2})\b/i.test(norm);
  const hasTime = /\b(?:at\s+)?(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)\b|\b(?:at\s+)?(?:[01]?\d|2[0-3]):[0-5]\d\b|\b(?:at\s+)?(?:1[0-2]|0?[1-9])\s+(?:in\s+the\s+)?(?:morning|afternoon|evening|night)\b|\b(?:morning|afternoon|evening|night)\b[^.?!]{0,50}\bat\s+(?:1[0-2]|0?[1-9])\b/i.test(norm);
  const hasCalendarAction = /\b(?:add|schedule|book|create|plan|put\s+down|set\s+up)\b/i.test(norm);
  const namesPeriodStart = /\b(?:period\s+(?:started|began|came)|started\s+my\s+period|got\s+my\s+period)\b/i.test(norm);
  if (isTimedCalendarCreation(norm) || hasEvent && hasDate && hasTime && hasCalendarAction && !namesPeriodStart) return "plan_event";
  if (hasEvent && !hasLog) return "plan_event";
  if (/\bperiod\s+(ended|stopped|finished)\b|\bflow\s+stopped\b/.test(lower)) return "period_end";
  if (/\bperiod\s+(started|began|came)\b|\bstarted\s+my\s+period\b|\bgot\s+my\s+period\b/.test(lower)) return "period_start";
  if (hasLog) return "daily_log";
  if (hasEvent) return "plan_event";
  return "other";
}
function classifyReasoningIntent(text, context = {}) {
  const normalized = normalizeSpeech(text).trim();
  if (!normalized) return "general_chat";
  if (isHistoryWindowQuestion(normalized) && !/\b(?:and|also|then)\b/i.test(normalized)) return "history_question";
  if (context.resolvingEventChoice && !isQuestionOrInquiry(normalized) && !/\b(?:log|record|add|create|schedule|book|tell|show)\b/i.test(normalized)) return "correction";
  if (context.hasPendingTarget && classifyIntent(normalized, true) === "correction") return "correction";
  const namesEditableValue = TEMPORAL_REFERENCE_RE.test(normalized) || /\b(?:\d{1,2}(?:st|nd|rd|th)|light|medium|heavy|spotting|none|flow|date|title|symptoms?|mood|energy|sleep)\b/i.test(normalized);
  const startsNewRecord = /\b(?:add|create|schedule|book|log|record|new\s+entry|new\s+event)\b/i.test(normalized);
  if (context.hasPendingTarget && namesEditableValue && !startsNewRecord && !isQuestionOrInquiry(normalized)) return "correction";
  const conversation = detectConversational(normalized);
  if (conversation.isConversational) return "general_chat";
  const clauses = normalized.split(/(?:[,;]+|\s+(?:and|but|also|then)\s+)/i).map((part) => part.trim()).filter(Boolean);
  const parts = clauses.length > 1 ? clauses : [normalized];
  const partIntents = parts.map((part) => classifyIntent(part, Boolean(context.hasPendingTarget)));
  const hasLogAction = partIntents.some((intent) => intent === "period_start" || intent === "period_end" || intent === "daily_log");
  const hasEventAction = partIntents.some((intent) => intent === "plan_event");
  const hasMedicalQuestion = partIntents.some((intent) => intent === "medical_question");
  const hasCorrection = partIntents.some((intent) => intent === "correction") || classifyIntent(normalized, Boolean(context.hasPendingTarget)) === "correction";
  const asksCalendar = isOwnEventsQuestion(normalized, Boolean(context.hasCalendarContext));
  const asksHistory = isOwnDataQuestion(normalized);
  const asksHistoryWindow = isHistoryWindowQuestion(normalized);
  const asksAnything = isQuestionOrInquiry(normalized);
  const hasTemporalReference = TEMPORAL_REFERENCE_RE.test(normalized);
  const asksPersonalDomainQuestion = asksAnything && hasLogAction;
  const hasMultipleSpeechActs = parts.length > 1 && parts.some(isQuestionOrInquiry) && parts.some((part) => {
    const intent = classifyIntent(part, Boolean(context.hasPendingTarget));
    return intent === "period_start" || intent === "period_end" || intent === "daily_log" || intent === "plan_event";
  });
  if (asksHistoryWindow && !hasMultipleSpeechActs) return "history_question";
  if (hasCorrection && context.hasPendingTarget) return "correction";
  if (hasMultipleSpeechActs) return "multi_intent";
  if (hasCorrection) return "correction";
  if (asksHistoryWindow) return "history_question";
  if (asksHistory) return "pattern_question";
  if (asksCalendar) return "date_question";
  if (asksPersonalDomainQuestion) return "pattern_question";
  if (asksAnything && hasTemporalReference && !hasMedicalQuestion) return "date_question";
  if (!asksAnything && (hasLogAction || hasEventAction || hasTemporalReference)) return "logging";
  if (asksAnything) return "general_chat";
  return "general_chat";
}
var OWN_EVENTS_CALENDAR_Q_RES = [
  /\bis\s+there\s+any\b/i,
  /\bare\s+there\s+any\b/i,
  /\bis\s+there\s+anything\b/i,
  /\bdo\s+i\s+have\b/i,
  /\bhave\s+i\s+got\b/i,
  /\b(?:do\s+i\s+have|i\s+have|have\s+i|got|have\s+we)\s+(?:any\s+)?(?:events?|plans?|exams?|weddings?|trips?|flights?|appointments?|schedule|commitments?)\b/i,
  /\bany\s+(?:events?|plans?|exams?|weddings?|trips?|flights?|appointments?|commitments?)\s+(?:coming|scheduled|planned|in|on|for|soon|ahead)?\b/i,
  /\b(?:events?|plans?|appointments?)\s+coming(?:\s+up)?\b/i,
  /\b(?:what|which)\s+(?:events?|plans?|appointments?)\b/i,
  /\bcheck\s+(?:if\s+(?:there\s+are|i\s+have)\s+)?(?:any\s+)?(?:events?|calendar|plans?|schedule|appointments?)\b/i,
  /\b(?:have|got)\s+any\s+(?:events?|plans?|appointments?)\b/i,
  /\b(?:what|how)\s+about\s+(?:next|this|in\s+[a-z]+|\d{4}|tomorrow|yesterday|the\s+weekend)\b/i,
  /\bany(?:thing)?\s+(?:next\s+(?:year|month|week)|this\s+(?:year|month|week)|in\s+(?:[a-z]+|\d{4})|\d{4}|planned|scheduled|coming\s+up|soon)\b/i,
  /\b(?:events?|plans?|exams?|appointments?)\s+(?:next\s+(?:year|month|week)|this\s+(?:year|month|week)|in\s+(?:[a-z]+|\d{4})|\d{4})\b/i,
  /\bwhat\s+(?:do\s+i\s+have|is\s+happening|is\s+planned|does\s+my\s+schedule\s+look\s+like)\s+(?:next\s+(?:year|month|week)|this\s+(?:year|month|week)|in\s+(?:[a-z]+|\d{4})|\d{4}|tomorrow)?\b/i,
  /\b(?:do\s+i\s+have|have\s+i\s+got)\s+anything\b/i,
  /\bwhat(?:'s|\s+is)\s+(?:on\s+my\s+(?:calendar|agenda|schedule)|coming(?:\s+up)?)\b/i,
  /\bwhat(?:\s+(?:the\s+(?:hell|fuck)|on\s+earth))?(?:'s|\s+is)?\s+(?:on\s+my\s+(?:calendar|agenda|schedule)|coming(?:\s+up)?)\b/i,
  /\bon\s+my\s+(?:calendar|agenda|schedule)\b/i,
  /\bwhat\s+do\s+i\s+have\b/i,
  /\bwhat\s+is\s+on\s+my\s+(?:calendar|agenda|schedule)\b/i,
  /\bis\s+my\s+(?:calendar|schedule)\s+(?:free|clear|busy)\b/i,
  /\bwhen\s+is\s+my\b/i,
  /\bwhen's\s+my\b/i,
  new RegExp(`\\bwhen\\s+(?:is|are)\\s+(?:the\\s+|my\\s+|our\\s+|an?\\s+)?(?:${OWN_EVENTS_TOPIC_SRC})s?\\b`, "i"),
  /\bhow\s+many\s+events\b/i,
  /\bcalendar\s+mein\s+kya\s+hai\b/i,
  /\bkab\s+hai\b/i
];
var OWN_EVENTS_OVERLAP_WORD_RE = /\b(clash(?:es|ed|ing)?|overlap(?:s|ped|ping)?|coincid(?:e|es|ing)|during)\b/i;
function isOverlapQuestion(text) {
  const norm = normalizeSpeech(text);
  if (OWN_EVENTS_DATE_HINT_RE.test(norm)) return false;
  return /\bperiod\b/i.test(norm) && OWN_EVENTS_OVERLAP_WORD_RE.test(norm) && new RegExp("\\b(" + OWN_EVENTS_TOPIC_SRC + ")s?\\b", "i").test(norm);
}
function isOwnEventsQuestion(text, hasCalendarContext = false) {
  const norm = normalizeSpeech(text).trim();
  if (OWN_EVENTS_LOG_CUE_RE.test(norm)) return false;
  if (/\b(?:can\s+(?:you|u)|could\s+(?:you|u)|please|i\s+want\s+to|help\s+me)\s+(?:schedule|add|log|book|create|put\s+down|record|set\s+up)\b/i.test(norm)) {
    return false;
  }
  if (/^\s*(?:schedule|add|log|book|create|put\s+down|record|set\s+up)\b/i.test(norm)) {
    return false;
  }
  if (OWN_EVENTS_DATE_HINT_RE.test(norm) && OWN_EVENTS_OVERLAP_WORD_RE.test(norm) && /\bperiod\b/i.test(norm)) {
    return false;
  }
  if (isOverlapQuestion(norm)) return true;
  if (hasCalendarContext) {
    if (/^(?:what\s+about|how\s+about|and(?:\s+what\s+about)?|anything(?:\s+(?:in|for|on|about))?|what\s+of)\b/i.test(norm)) return true;
    if (/^(?:next\s+(?:year|month|week)|this\s+(?:year|month|week)|in\s+[a-z]+|\d{4}|tomorrow|yesterday)\b/i.test(norm)) return true;
  }
  const hasQuestionFraming = isQuestionOrInquiry(norm) || /\b(?:any|check|look\s+up|see\s+if)\b/i.test(norm);
  if (OWN_EVENTS_DATE_HINT_RE.test(norm) && !hasQuestionFraming) {
    return false;
  }
  if (OWN_EVENTS_DATE_HINT_RE.test(norm) && hasQuestionFraming && /\b(?:happening|going\s+on|scheduled|planned|plans?|free|available|availability|busy|booked|clear|open|anything)\b/i.test(norm)) {
    return true;
  }
  if (OWN_EVENTS_CALENDAR_Q_RES.some((p) => p.test(norm))) return true;
  if (hasQuestionFraming && (TEMPORAL_REFERENCE_RE.test(norm) || /\b(?:today|tomorrow|yesterday|tonight)\b/i.test(norm) || new RegExp(`\\b(?:${OWN_EVENTS_MONTH_SRC})\\b`, "i").test(norm))) return true;
  if (hasQuestionFraming) {
    if (/\b(?:calendar|schedule|agenda|events?|plans?|appointments?|commitments?)\b/i.test(norm)) return true;
    if (new RegExp("\\b(" + OWN_EVENTS_TOPIC_SRC + ")s?\\b", "i").test(norm) && /\b(?:on|in|when|what|is|are|coming|have|got)\b/i.test(norm)) {
      return true;
    }
  }
  return false;
}

// ai/backend/landmarks.json
var landmarks_default = [
  {
    id: "new-years-day",
    names: {
      en: "New Year's Day",
      hi: "\u0928\u090F \u0938\u093E\u0932",
      ml: "\u0D2A\u0D41\u0D24\u0D41\u0D35\u0D24\u0D4D\u0D38\u0D30\u0D02",
      ta: "New Year's Day",
      kn: "New Year's Day"
    },
    pack: "global",
    dates: {
      "2025": "2025-01-01",
      "2026": "2026-01-01",
      "2027": "2027-01-01"
    },
    source: "https://www.timeanddate.com/holidays/common/new-year-day",
    verifiedOn: "2026-10-30"
  },
  {
    id: "valentines-day",
    names: {
      en: "Valentine's Day",
      hi: "\u0935\u0948\u0932\u0947\u0902\u091F\u093E\u0907\u0928 \u0921\u0947",
      ml: "\u0D35\u0D3E\u0D32\u0D28\u0D4D\u0D31\u0D48\u0D7B\u0D38\u0D4D",
      ta: "Valentine's Day",
      kn: "Valentine's Day"
    },
    pack: "global",
    dates: {
      "2025": "2025-02-14",
      "2026": "2026-02-14",
      "2027": "2027-02-14"
    },
    source: "https://www.timeanddate.com/holidays/fun/valentines-day",
    verifiedOn: "2026-10-30"
  },
  {
    id: "international-womens-day",
    names: {
      en: "International Women's Day",
      hi: "\u092E\u0939\u093F\u0932\u093E \u0926\u093F\u0935\u0938",
      ml: "\u0D35\u0D28\u0D3F\u0D24\u0D3E \u0D26\u0D3F\u0D28\u0D02",
      ta: "International Women's Day",
      kn: "International Women's Day"
    },
    pack: "global",
    dates: {
      "2025": "2025-03-08",
      "2026": "2026-03-08",
      "2027": "2027-03-08"
    },
    source: "https://www.un.org/en/observances/womens-day",
    verifiedOn: "2026-10-30"
  },
  {
    id: "earth-day",
    names: {
      en: "Earth Day",
      hi: "\u092A\u0943\u0925\u094D\u0935\u0940 \u0926\u093F\u0935\u0938",
      ml: "\u0D2D\u0D42\u0D2E\u0D3F \u0D26\u0D3F\u0D28\u0D02",
      ta: "Earth Day",
      kn: "Earth Day"
    },
    pack: "global",
    dates: {
      "2025": "2025-04-22",
      "2026": "2026-04-22",
      "2027": "2027-04-22"
    },
    source: "https://www.earthday.org/earth-day-2026/",
    verifiedOn: "2026-10-30"
  },
  {
    id: "christmas",
    names: {
      en: "Christmas",
      hi: "\u0915\u094D\u0930\u093F\u0938\u092E\u0938",
      ml: "\u0D15\u0D4D\u0D30\u0D3F\u0D38\u0D4D\u0D2E\u0D38\u0D4D",
      ta: "Christmas",
      kn: "Christmas"
    },
    pack: "global",
    dates: {
      "2025": "2025-12-25",
      "2026": "2026-12-25",
      "2027": "2027-12-25"
    },
    source: "https://www.timeanddate.com/holidays/common/christmas-day",
    verifiedOn: "2026-10-30"
  },
  {
    id: "new-years-eve",
    names: {
      en: "New Year's Eve",
      hi: "\u0928\u094D\u092F\u0942 \u0908\u092F\u0930 \u0908\u0935",
      ml: "\u0D28\u0D4D\u0D2F\u0D42 \u0D07\u0D2F\u0D7C \u0D08\u0D35\u0D4D",
      ta: "New Year's Eve",
      kn: "New Year's Eve"
    },
    pack: "global",
    dates: {
      "2025": "2025-12-31",
      "2026": "2026-12-31",
      "2027": "2027-12-31"
    },
    source: "https://www.timeanddate.com/holidays/common/new-year-eve",
    verifiedOn: "2026-10-30"
  },
  {
    id: "diwali",
    names: {
      en: "Diwali",
      hi: "\u0926\u0940\u0935\u093E\u0932\u0940",
      ml: "\u0D26\u0D40\u0D2A\u0D3E\u0D35\u0D32\u0D3F",
      ta: "Diwali",
      kn: "Diwali"
    },
    pack: "india",
    dates: {
      "2025": "2025-10-20",
      "2026": "2026-11-08",
      "2027": "2027-10-29"
    },
    source: "https://www.timeanddate.com/holidays/india/diwali",
    verifiedOn: "2026-10-30"
  },
  {
    id: "onam",
    names: {
      en: "Onam",
      hi: "\u0913\u0923\u092E",
      ml: "\u0D13\u0D23\u0D02",
      ta: "Onam",
      kn: "Onam"
    },
    pack: "india",
    dates: {
      "2025": "2025-09-05",
      "2026": "2026-08-26"
    },
    source: "https://www.timeanddate.com/holidays/india/onam",
    verifiedOn: "2026-10-30"
  },
  {
    id: "vishu",
    names: {
      en: "Vishu",
      hi: "\u0935\u093F\u0936\u0941",
      ml: "\u0D35\u0D3F\u0D37\u0D41",
      ta: "Vishu",
      kn: "Vishu"
    },
    pack: "india",
    dates: {
      "2025": "2025-04-14",
      "2026": "2026-04-14",
      "2027": "2027-04-14"
    },
    source: "https://www.timeanddate.com/holidays/india/vishu",
    verifiedOn: "2026-10-30"
  }
];

// ai/backend/landmarks.ts
var LANDMARKS = landmarks_default;
var EXTRA_ALIASES = {
  "new-years-day": ["New Year's", "new year", "New Year", "new years", "\u0D28\u0D4D\u0D2F\u0D42 \u0D07\u0D2F\u0D7C", "\u0928\u092F\u093E \u0938\u093E\u0932", "\u0928\u094D\u092F\u0942 \u0908\u092F\u0930"],
  "valentines-day": ["valentine", "valentines", "\u0D35\u0D3E\u0D32\u0D28\u0D4D\u0D31\u0D48\u0D7B\u0D38\u0D4D", "\u0935\u0948\u0932\u0947\u0902\u091F\u093E\u0907\u0928"],
  "international-womens-day": ["Women's Day", "womens day", "women day", "\u0D35\u0D28\u0D3F\u0D24\u0D3E\u0D26\u0D3F\u0D28\u0D02"],
  "earth-day": ["\u0905\u0930\u094D\u0925 \u0921\u0947"],
  "christmas": ["xmas", "\u0D15\u0D4D\u0D30\u0D3F\u0D38\u0D4D\u0D2E\u0D38\u0D3F\u0D28\u0D4D", "\u0D15\u0D4D\u0D30\u0D3F\u0D38\u0D4D\u0D24\u0D41\u0D2E\u0D38\u0D4D"],
  "new-years-eve": ["new years eve", "nye", "\u0D2A\u0D41\u0D24\u0D41\u0D35\u0D24\u0D4D\u0D38\u0D30 \u0D30\u0D3E\u0D35\u0D4D"],
  "diwali": ["deepavali", "\u0D26\u0D40\u0D2A\u0D3E\u0D35\u0D32\u0D3F\u0D15\u0D4D\u0D15\u0D4D", "\u0926\u093F\u0935\u093E\u0932\u0940"],
  "onam": ["thiruvonam", "\u0D13\u0D23\u0D24\u0D4D\u0D24\u0D3F\u0D28\u0D4D", "\u0D24\u0D3F\u0D30\u0D41\u0D35\u0D4B\u0D23\u0D02"],
  "vishu": ["\u0D35\u0D3F\u0D37\u0D41\u0D35\u0D3F\u0D28\u0D4D"]
};
var MILESTONES_DATA = LANDMARKS.map((l) => ({ name: l.names.en, aliases: Array.from(/* @__PURE__ */ new Set([...Object.values(l.names), l.names.en.toLowerCase(), ...EXTRA_ALIASES[l.id] || []])), kind: l.pack, dates: l.dates, pack: l.pack, source: l.source }));

// client/src/lib/customSymptoms.ts
var BUILTIN_SYMPTOMS = [
  "cramps",
  "headache",
  "backache",
  "bloating",
  "breast_tenderness",
  "acne",
  "fatigue",
  "cravings",
  "nausea",
  "mood_swings",
  "anxiety",
  "insomnia",
  "dizziness",
  "appetite_change"
];
var CUSTOM_SYMPTOMS_KEY = "feather_custom_symptoms_v1";
var DEMO_CUSTOM_SYMPTOMS_KEY = "feather_demo_custom_symptoms_v1";
var inMemoryCustomSymptoms = /* @__PURE__ */ new Set();
var SYMPTOM_FILLER_WORDS = /* @__PURE__ */ new Set([
  "it",
  "this",
  "that",
  "these",
  "those",
  "them",
  "they",
  "he",
  "she",
  "we",
  "you",
  "me",
  "us",
  "a",
  "an",
  "the",
  "my",
  "your",
  "our",
  "their",
  "to",
  "on",
  "in",
  "at",
  "for",
  "from",
  "with",
  "and",
  "or"
]);
var NON_SYMPTOM_DOMAIN_WORDS = /* @__PURE__ */ new Set([
  "add",
  "move",
  "change",
  "set",
  "put",
  "schedule",
  "book",
  "create",
  "plan",
  "remind",
  "reminder",
  "notify",
  "alert",
  "calendar",
  "agenda",
  "event",
  "events",
  "period",
  "cycle",
  "log",
  "entry",
  "record",
  "note",
  "track"
]);
function isDemoActive() {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem("feather_demo_active") === "1";
  } catch {
    return false;
  }
}
function getStorageKey() {
  return isDemoActive() ? DEMO_CUSTOM_SYMPTOMS_KEY : CUSTOM_SYMPTOMS_KEY;
}
function loadCustomSymptoms() {
  try {
    if (typeof localStorage === "undefined") return Array.from(inMemoryCustomSymptoms).filter(isValidCustomSymptomName);
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return Array.from(inMemoryCustomSymptoms).filter(isValidCustomSymptomName);
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed.filter((s) => typeof s === "string" && isValidCustomSymptomName(s)) : [];
    list.forEach((s) => inMemoryCustomSymptoms.add(s));
    return list;
  } catch {
    return Array.from(inMemoryCustomSymptoms).filter(isValidCustomSymptomName);
  }
}
function saveCustomSymptoms(symptoms) {
  const valid = symptoms.filter(isValidCustomSymptomName);
  valid.forEach((s) => inMemoryCustomSymptoms.add(s));
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(getStorageKey(), JSON.stringify(valid));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("feather_custom_symptoms_changed"));
    }
  } catch {
  }
}
function normalizeSymptomName(name) {
  let cleaned = name.toLowerCase().trim().replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, " ").replace(/\s+/g, " ");
  cleaned = cleaned.replace(/\biching\b/g, "itching");
  cleaned = cleaned.replace(/\b(nuesia|nausia|neusia)\b/g, "nausea");
  cleaned = cleaned.replace(/\b(hedache|headacke)\b/g, "headache");
  cleaned = cleaned.replace(/^(my|feeling|had|got|suffering from|a bit of|mild|bad|painful|severe|also|and also|add)\s+/, "");
  cleaned = cleaned.replace(/\b(were|was|are|is|felt|feel|feeling)\b/g, " ");
  cleaned = cleaned.replace(/\b(on|in|around|at)\s+(?:the|my)\s+/g, "$1 ");
  return cleaned.replace(/\s+/g, " ").trim();
}
function isValidCustomSymptomName(name) {
  const norm = normalizeSymptomName(name);
  if (!norm || norm.length > 64) return false;
  const words = norm.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 8) return false;
  if (words.some((word) => NON_SYMPTOM_DOMAIN_WORDS.has(word))) return false;
  return words.some((word) => !SYMPTOM_FILLER_WORDS.has(word) && /[a-z\p{L}]/iu.test(word));
}
function registerOrFindSymptom(candidate) {
  const norm = normalizeSymptomName(candidate);
  if (!norm) return candidate;
  for (const b of BUILTIN_SYMPTOMS) {
    if (norm === b || norm === b.replace(/_/g, " ")) return b;
    if (b === "cramps" && (norm === "cramp" || norm.includes("cramp"))) return "cramps";
    if (b === "headache" && (norm === "headaches" || norm === "head pain" || norm === "migraine")) return "headache";
    if (b === "backache" && (norm === "back pain" || norm === "lower back pain" || norm === "backache")) return "backache";
    if (b === "bloating" && (norm === "bloated" || norm === "bloat")) return "bloating";
    if (b === "fatigue" && (norm === "tired" || norm === "exhausted" || norm === "low energy")) return "fatigue";
    if (b === "nausea" && (norm === "nauseous" || norm === "sick to stomach")) return "nausea";
  }
  if (!isValidCustomSymptomName(norm)) {
    console.info("[symptom-validation] dropped a non-symptom label");
    return "";
  }
  const customs = loadCustomSymptoms();
  for (const c of customs) {
    const cNorm = normalizeSymptomName(c);
    if (cNorm === norm || cNorm.length > 4 && norm.includes(cNorm) || norm.length > 4 && cNorm.includes(norm)) {
      return c;
    }
  }
  const canonical = norm;
  customs.push(canonical);
  saveCustomSymptoms(customs);
  return canonical;
}

// ai/backend/dateArithmetic.ts
var WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
function isLeapYear(year) {
  return year % 4 === 0 && year % 100 !== 0 || year % 400 === 0;
}
function applyDayOffset(isoDate, offsetDays) {
  if (!offsetDays) return isoDate;
  return addDaysToKey(isoDate, offsetDays);
}
function findWeekdayOffset(baseIsoDate, targetWeekdayName, direction) {
  const targetDayIdx = WEEKDAYS.indexOf(targetWeekdayName.toLowerCase());
  if (targetDayIdx === -1) return baseIsoDate;
  const baseDayIdx = weekdayOfKey(baseIsoDate);
  let diffDays = 0;
  if (direction === "before") {
    diffDays = (baseDayIdx - targetDayIdx + 7) % 7;
    if (diffDays === 0) diffDays = 7;
    return applyDayOffset(baseIsoDate, -diffDays);
  } else {
    diffDays = (targetDayIdx - baseDayIdx + 7) % 7;
    if (diffDays === 0) diffDays = 7;
    return applyDayOffset(baseIsoDate, diffDays);
  }
}
function matchesAlias(haystack, needle) {
  if (!needle) return false;
  const lowerNeedle = needle.toLowerCase().trim();
  if (/^[a-z0-9\s'-]+$/i.test(lowerNeedle)) {
    const escaped = lowerNeedle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(haystack);
  }
  return haystack.includes(lowerNeedle);
}
function parseRelativeExpression(text) {
  const lower = text.toLowerCase();
  const weekdayMatch = lower.match(
    /\b(?:the\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(before|prior to|ahead of|after|following)\b/i
  );
  if (weekdayMatch) {
    const weekday = weekdayMatch[1].toLowerCase();
    const dirStr = weekdayMatch[2].toLowerCase();
    const direction = dirStr.includes("before") || dirStr.includes("prior") || dirStr.includes("ahead") ? "before" : "after";
    return { days: 0, weekday, direction };
  }
  if (lower.includes("\u0D30\u0D23\u0D4D\u0D1F\u0D4D \u0D26\u0D3F\u0D35\u0D38\u0D02 \u0D2E\u0D41\u0D7B\u0D2A\u0D4D") || lower.includes("2 \u0D26\u0D3F\u0D35\u0D38\u0D02 \u0D2E\u0D41\u0D7B\u0D2A\u0D4D")) return { days: -2, direction: "before" };
  if (lower.includes("\u0D12\u0D30\u0D41 \u0D26\u0D3F\u0D35\u0D38\u0D02 \u0D2E\u0D41\u0D7B\u0D2A\u0D4D") || lower.includes("1 \u0D26\u0D3F\u0D35\u0D38\u0D02 \u0D2E\u0D41\u0D7B\u0D2A\u0D4D")) return { days: -1, direction: "before" };
  if (lower.includes("\u0D2E\u0D42\u0D28\u0D4D\u0D28\u0D4D \u0D26\u0D3F\u0D35\u0D38\u0D02 \u0D2E\u0D41\u0D7B\u0D2A\u0D4D") || lower.includes("3 \u0D26\u0D3F\u0D35\u0D38\u0D02 \u0D2E\u0D41\u0D7B\u0D2A\u0D4D")) return { days: -3, direction: "before" };
  if (lower.includes("\u0D26\u0D3F\u0D35\u0D38\u0D02 \u0D2E\u0D41\u0D7B\u0D2A\u0D4D") || lower.includes("\u0D2E\u0D41\u0D7B\u0D2A\u0D4D") || lower.includes("munpe")) return { days: -1, direction: "before" };
  if (lower.includes("\u0926\u094B \u0926\u093F\u0928 \u092A\u0939\u0932\u0947") || lower.includes("2 \u0926\u093F\u0928 \u092A\u0939\u0932\u0947")) return { days: -2, direction: "before" };
  if (lower.includes("\u090F\u0915 \u0926\u093F\u0928 \u092A\u0939\u0932\u0947") || lower.includes("1 \u0926\u093F\u0928 \u092A\u0939\u0932\u0947") || lower.includes("\u0938\u0947 \u090F\u0915 \u0926\u093F\u0928 \u092A\u0939\u0932\u0947")) return { days: -1, direction: "before" };
  if (lower.includes("\u0924\u0940\u0928 \u0926\u093F\u0928 \u092A\u0939\u0932\u0947") || lower.includes("3 \u0926\u093F\u0928 \u092A\u0939\u0932\u0947")) return { days: -3, direction: "before" };
  if (lower.includes("\u092A\u0939\u0932\u0947") || lower.includes("pehle")) return { days: -1, direction: "before" };
  const weekRe = /\b(?:(\d+|one|two|three|four|a|an|the)\s+)?weeks?\s+(before|prior to|ahead of|after|following)\b/i;
  const wm = lower.match(weekRe);
  if (wm) {
    const wMap = { one: 1, two: 2, three: 3, four: 4, a: 1, an: 1, the: 1 };
    const raw = (wm[1] || "1").toLowerCase();
    const n = /^\d+$/.test(raw) ? parseInt(raw, 10) : wMap[raw] ?? 1;
    const before = /before|prior|ahead/.test(wm[2].toLowerCase());
    return { days: (before ? -1 : 1) * 7 * n, direction: before ? "before" : "after" };
  }
  const offsetRegex = /(?:(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|an|the)\s+)?days?\s+(before|prior to|ahead of|after|following)/i;
  const m = lower.match(offsetRegex);
  if (m) {
    const numStr = (m[1] || "1").toLowerCase();
    let count = 1;
    const wordMap = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
      a: 1,
      an: 1,
      the: 1
    };
    if (/^\d+$/.test(numStr)) {
      count = parseInt(numStr, 10);
    } else if (wordMap[numStr] !== void 0) {
      count = wordMap[numStr];
    }
    const dirStr = m[2].toLowerCase();
    const isBefore = dirStr.includes("before") || dirStr.includes("prior") || dirStr.includes("ahead");
    return { days: isBefore ? -count : count, direction: isBefore ? "before" : "after" };
  }
  const singleDayMatch = lower.match(/\b(?:the\s+)?day\s+(before|after)\b/i);
  if (singleDayMatch) {
    const isBefore = singleDayMatch[1].toLowerCase() === "before";
    return { days: isBefore ? -1 : 1, direction: isBefore ? "before" : "after" };
  }
  if (lower.includes("2 days after") || lower.includes("kazhinju 2 days") || lower.includes("kazhinjittu 3 days")) {
    if (lower.includes("3 days")) return { days: 3, direction: "after" };
    return { days: 2, direction: "after" };
  }
  return { days: 0 };
}
function landmarkDateForYear(fest, year) {
  const table = fest.dates;
  if (table[String(year)]) return table[String(year)];
  const mds = Array.from(new Set(Object.values(table).filter((d) => typeof d === "string").map((d) => d.slice(5))));
  if (mds.length !== 1) return null;
  const key = `${year}-${mds[0]}`;
  return isValidDateKey(key) ? key : null;
}
function resolveNextLandmarkOccurrence(text, today, packs) {
  const first = resolveLandmarkExpression(text, today, packs);
  if (!first.found || !first.landmarkName) return null;
  const fest = MILESTONES_DATA.find((m) => m.name === first.landmarkName);
  if (!fest) return null;
  const lower = text.toLowerCase();
  const rel = parseRelativeExpression(lower);
  const currentYear = parseInt(today.slice(0, 4), 10);
  for (let y = currentYear - 1; y <= currentYear + 2; y++) {
    const base = landmarkDateForYear(fest, y);
    if (!base) continue;
    let resolved = base;
    if (rel.weekday && rel.direction) resolved = findWeekdayOffset(base, rel.weekday, rel.direction);
    else if (rel.days !== 0) resolved = applyDayOffset(base, rel.days);
    if (resolved >= today) return { landmarkName: fest.name, baseDate: base, resolvedDate: resolved };
  }
  return null;
}
function landmarkOccurrencesAround(name, today, offsetDays, packs) {
  const hit = resolveLandmarkExpression(name, today, packs);
  if (!hit.found || !hit.landmarkName) return null;
  const fest = MILESTONES_DATA.find((m) => m.name === hit.landmarkName);
  if (!fest) return null;
  const y0 = parseInt(today.slice(0, 4), 10);
  let past = null;
  let next = null;
  for (let y = y0 - 2; y <= y0 + 2; y++) {
    const base = landmarkDateForYear(fest, y);
    if (!base) continue;
    const d = offsetDays ? applyDayOffset(base, offsetDays) : base;
    if (d <= today) past = d;
    if (d >= today && !next) next = d;
  }
  return { landmarkName: fest.name, mostRecentPast: past, nextUpcoming: next };
}
function resolveLandmarkExpression(text, today, packs) {
  const lower = text.toLowerCase();
  const currentYear = parseInt(today.slice(0, 4), 10);
  const enabledPacks = packs ? new Set(["global", "india"].filter((p) => packs[p] !== false)) : null;
  const landmarkPool = enabledPacks ? MILESTONES_DATA.filter((m) => enabledPacks.has(m.pack || "global")) : MILESTONES_DATA;
  const matchedMilestones = landmarkPool.map((fest) => {
    const candidates = [fest.name, ...fest.aliases].filter((a) => matchesAlias(lower, a));
    const maxMatchedLen = candidates.length > 0 ? Math.max(...candidates.map((c) => c.trim().length)) : 0;
    return { fest, maxMatchedLen };
  }).filter((m) => m.maxMatchedLen > 0).sort((a, b) => b.maxMatchedLen - a.maxMatchedLen);
  for (const { fest } of matchedMilestones) {
    {
      let baseDate = null;
      const explicitYearMatch = lower.match(/\b(202[5-7])\b/);
      if (explicitYearMatch && fest.dates[explicitYearMatch[1]]) {
        baseDate = fest.dates[explicitYearMatch[1]];
      } else if (lower.includes("next year")) {
        baseDate = landmarkDateForYear(fest, currentYear + 1) || fest.dates["2027"];
      } else if (lower.includes("last ") || lower.includes("past ") || lower.includes("\u0D15\u0D34\u0D3F\u0D1E\u0D4D\u0D1E") || lower.includes("\u092A\u093F\u091B\u0932\u0940")) {
        const pastDates = Object.values(fest.dates).filter((d) => typeof d === "string" && d <= today).sort();
        baseDate = pastDates.length > 0 ? pastDates[pastDates.length - 1] : null;
      } else if (fest.dates[String(currentYear)]) {
        baseDate = fest.dates[String(currentYear)];
      } else {
        const allDates = Object.values(fest.dates).sort();
        baseDate = allDates[0] || null;
      }
      if (!baseDate) continue;
      const rel = parseRelativeExpression(lower);
      let finalDate = baseDate;
      if (rel.weekday && rel.direction) {
        finalDate = findWeekdayOffset(baseDate, rel.weekday, rel.direction);
      } else if (rel.days !== 0) {
        finalDate = applyDayOffset(baseDate, rel.days);
      }
      return {
        found: true,
        landmarkName: fest.name,
        baseDate,
        resolvedDate: finalDate,
        isApproximate: true
      };
    }
  }
  return {
    found: false,
    landmarkName: null,
    baseDate: null,
    resolvedDate: null,
    isApproximate: false
  };
}
function applySlipCorrections(current, correctionText, today) {
  const updated = { ...current, symptoms: [...current.symptoms || []] };
  const lower = correctionText.toLowerCase();
  const changes = [];
  const todayKey = today || todayLocal();
  const relDate = lower.match(/\b(?:started|began|begun|start|came|was|happened|change(?:\s+(?:it|the\s+date))?\s+to|move(?:\s+it)?\s+to|make\s+it|set(?:\s+it|\s+the\s+date)?\s+to|actually|no,?|meant)\s+(?:on\s+)?(today|yesterday|the\s+day\s+before\s+yesterday|(\d{1,2}|one|two|three|four|five|six|seven)\s+days?\s+ago)\b/i);
  if (relDate) {
    const word = relDate[1].toLowerCase();
    const nMap = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
    let back = 0;
    if (word === "yesterday") back = 1;
    else if (/day before yesterday/.test(word)) back = 2;
    else if (relDate[2]) back = /^\d+$/.test(relDate[2]) ? parseInt(relDate[2], 10) : nMap[relDate[2].toLowerCase()] ?? 0;
    const k = addDaysToKey(todayKey, -back);
    if (k <= todayKey && k !== updated.date) {
      updated.date = k;
      changes.push(`Date updated to ${updated.date}`);
    }
  }
  const contrastMatch = lower.match(/\b(?:no\s+wait,?\s+)?(?:that|it)\s+was\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*not\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?)?\b/i) || lower.match(/\bnot\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\s*,?\s*(?:but\s+|actually\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
  const dayMatch = contrastMatch ? [contrastMatch[0], contrastMatch[1]] : lower.match(
    /\b(?:no,?\s+)?(?:make\s+it\s+(?:the\s+)?|change\s+(?:the\s+)?date\s+to\s+(?:the\s+)?|actually\s+(?:it\s+was\s+|that\s+was\s+)?(?:the\s+)?|set\s+date\s+to\s+(?:the\s+)?|on\s+the\s+|no\s+wait,?\s+(?:it\s+was\s+|that\s+was\s+)?(?:the\s+)?|i\s+meant\s+(?:it\s+was\s+|that\s+was\s+)?(?:the\s+)?|move\s+(?:it\s+)?to\s+(?:the\s+)?)(\d{1,2})(?:st|nd|rd|th)?\b/i
  );
  if (dayMatch) {
    const dayNum = parseInt(dayMatch[1], 10);
    if (dayNum >= 1 && dayNum <= 31) {
      const parts = (updated.date || todayLocal()).split("-");
      const year = parts[0];
      const month = parts[1];
      const newDayStr = String(dayNum).padStart(2, "0");
      updated.date = `${year}-${month}-${newDayStr}`;
      changes.push(`Date updated to ${updated.date}`);
    }
  }
  const meantMonthDay = lower.match(/\bi\s+meant\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (meantMonthDay) {
    const mm = MONTH_NAME_TO_NUM[meantMonthDay[1]];
    const dd = parseInt(meantMonthDay[2], 10);
    if (mm) {
      const y = (updated.date || todayLocal()).slice(0, 4);
      const k = `${y}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      if (isValidDateKey(k)) {
        updated.date = k;
        changes.push(`Date updated to ${updated.date}`);
      }
    }
  }
  if (/\ba\s+day\s+later\b/i.test(lower)) {
    updated.date = addDaysToKey(updated.date || todayLocal(), 1);
    changes.push(`Date updated to ${updated.date}`);
  }
  const moveToMonthDay = lower.match(/\b(?:move|change|set|correct|update)\b[^.]*?\bto\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (moveToMonthDay) {
    const mm2 = MONTH_NAME_TO_NUM[moveToMonthDay[1]];
    const dd2 = parseInt(moveToMonthDay[2], 10);
    if (mm2 && dd2 >= 1 && dd2 <= 31) {
      const y2 = (updated.date || todayLocal()).slice(0, 4);
      const k2 = y2 + "-" + String(mm2).padStart(2, "0") + "-" + String(dd2).padStart(2, "0");
      if (isValidDateKey(k2)) {
        updated.date = k2;
        changes.push("Date updated to " + updated.date);
      }
    }
  }
  const flowContrastMatch = lower.match(/\b(none|spotting|light|medium|heavy)\s*(?:,\s*|\s+)(?:and\s+)?not\s+(none|spotting|light|medium|heavy)\b/i);
  const flowContrastMatch2 = lower.match(/\bnot\s+(none|spotting|light|medium|heavy)\s*(?:,\s*|\s+)(?:but\s+|actually\s+|it\s+was\s+)?(none|spotting|light|medium|heavy)\b/i);
  const flowMatch = lower.match(/\b(?:change\s+flow\s+to|flow\s+(?:to|is|was)|make\s+(?:it\s+)?flow|actually\s+(?:it\s+was\s+)?|it\s+was|make\s+it|change\s+(?:it\s+)?to)\s*(none|spotting|light|medium|heavy)\b/i);
  if (flowContrastMatch) {
    updated.flow = flowContrastMatch[1].toLowerCase();
    changes.push(`Flow updated to ${updated.flow}`);
  } else if (flowContrastMatch2) {
    updated.flow = flowContrastMatch2[2].toLowerCase();
    changes.push(`Flow updated to ${updated.flow}`);
  } else if (flowMatch) {
    updated.flow = flowMatch[1].toLowerCase();
    changes.push(`Flow updated to ${updated.flow}`);
  } else {
    if (lower.includes("heavy flow") || lower.includes("flow heavy")) {
      updated.flow = "heavy";
      changes.push("Flow set to heavy");
    } else if (lower.includes("light flow") || lower.includes("flow light")) {
      updated.flow = "light";
      changes.push("Flow set to light");
    } else if (lower.includes("medium flow") || lower.includes("flow medium")) {
      updated.flow = "medium";
      changes.push("Flow set to medium");
    } else if (lower.includes("spotting")) {
      updated.flow = "spotting";
      changes.push("Flow set to spotting");
    }
  }
  const symRe = (symKey) => symKey.replace(/s$/, "").replace(/ /g, "\\s+") + "(?:e?s)?";
  const removalRe = (symKey) => new RegExp(`\\b(?:remove|delete|drop|take\\s+(?:off|out)|no(?:\\s+more)?|without|not)\\s+(?:the\\s+|my\\s+|that\\s+|any\\s+)?${symRe(symKey)}\\b`, "i");
  const allKnownSymptoms = Array.from(/* @__PURE__ */ new Set([...VALID_SYMPTOMS, ...loadCustomSymptoms(), ...updated.symptoms]));
  for (const sym of allKnownSymptoms) {
    const symKey = sym.replace("_", " ").replace(/\s*\([^)]*\)/, "");
    if (removalRe(symKey).test(lower)) continue;
    const mentioned = new RegExp(`\\b${symRe(symKey)}\\b`, "i").test(lower);
    if (mentioned) {
      if (!updated.symptoms.includes(sym)) {
        updated.symptoms.push(sym);
        changes.push(`Added symptom: ${symKey}`);
      }
    }
  }
  const bodySymptomMatch = lower.match(/\b(itching|iching|rash|pain|ache|cramp|swelling|burning|tingling|stiffness)\s+(?:on|in|around|near|at)\s+(?:the\s+|my\s+)?([a-z]+)\b/i);
  if (bodySymptomMatch) {
    const rawSym = `${bodySymptomMatch[1]} on ${bodySymptomMatch[2]}`;
    const canonical = registerOrFindSymptom(rawSym);
    if (canonical && !updated.symptoms.includes(canonical)) {
      updated.symptoms.push(canonical);
      changes.push(`Added symptom: ${canonical}`);
    }
  }
  const addMatch = lower.match(/\b(?:add|also|and\s+also|plus)\s+([a-z\s]+?)(?:$|\.|\,|(?:and\s+)?also|\btoo\b)/gi);
  if (addMatch) {
    for (const phrase of addMatch) {
      const stripped = phrase.replace(/^(?:add|also|and\s+also|plus)\s+/i, "").replace(/\btoo\b/gi, "").trim();
      if (stripped && !["spotting", "light", "medium", "heavy", "none", "flow", "period", "today", "yesterday"].includes(stripped) && !/\b(?:spotting|light|medium|heavy|none)\s+flow\b/.test(stripped)) {
        const canonical = registerOrFindSymptom(stripped);
        if (canonical && !updated.symptoms.includes(canonical)) {
          updated.symptoms.push(canonical);
          changes.push(`Added symptom: ${canonical}`);
        }
      }
    }
  }
  const symReplaceMatch = lower.match(/\b(?:delete|remove)\s+(?:that\s+|the\s+)([a-z_]+)\s*,\s*(?:it\s+was\s+|actually\s+)(?:a\s+)?([a-z\s]+?)(?:$|\.|\,)/i);
  if (symReplaceMatch) {
    const oldSym = symReplaceMatch[1].trim();
    const newSym = symReplaceMatch[2].trim();
    if (newSym && !["none", "spotting", "light", "medium", "heavy", "period", "today", "yesterday", "normal", "heavy flow", "light flow"].includes(newSym)) {
      const oldIdx = updated.symptoms.findIndex((s) => s.toLowerCase().includes(oldSym));
      if (oldIdx !== -1) {
        updated.symptoms.splice(oldIdx, 1);
        changes.push(`Removed symptom: ${oldSym}`);
      }
      const reg = registerOrFindSymptom(newSym);
      if (reg && !updated.symptoms.includes(reg)) {
        updated.symptoms.push(reg);
        changes.push(`Added symptom: ${reg}`);
      }
    }
  }
  for (const sym of allKnownSymptoms) {
    const symKey = sym.replace("_", " ").replace(/\s*\([^)]*\)/, "");
    const removePattern = removalRe(symKey);
    if (removePattern.test(lower)) {
      const idx = updated.symptoms.findIndex((s) => s.replace(/_/g, " ").replace(/\s*\([^)]*\)/, "") === symKey);
      if (idx !== -1) {
        const removed = updated.symptoms.splice(idx, 1)[0];
        changes.push(`Removed symptom: ${symKey}`);
      }
    }
  }
  const moodWords = ["Great", "Good", "Okay", "Low", "Irritable", "Anxious", "Emotional", "Calm"];
  for (const m of moodWords) {
    if (new RegExp(`\\b${m.toLowerCase()}\\b`, "i").test(lower)) {
      updated.mood = m;
      changes.push(`Mood updated to ${m}`);
      break;
    }
  }
  const energyMatch = lower.match(/\benergy\s+(?:is|to|level)?\s*([1-5])\b/i);
  if (energyMatch) {
    updated.energy = parseInt(energyMatch[1], 10);
    changes.push(`Energy level set to ${updated.energy}`);
  }
  return { updated, changes };
}
var NUMBER_WORDS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  "\u090F\u0915": 1,
  "\u0926\u094B": 2,
  "\u0924\u0940\u0928": 3,
  "\u091A\u093E\u0930": 4,
  "\u092A\u093E\u0901\u091A": 5,
  "\u091B\u0939": 6,
  "\u0938\u093E\u0924": 7,
  "\u0D12\u0D28\u0D4D\u0D28\u0D4D": 1,
  "\u0D30\u0D23\u0D4D\u0D1F\u0D4D": 2,
  "\u0D2E\u0D42\u0D28\u0D4D\u0D28\u0D4D": 3,
  "\u0D28\u0D3E\u0D32\u0D4D": 4,
  "\u0D05\u0D1E\u0D4D\u0D1A\u0D4D": 5,
  "\u0D06\u0D31\u0D4D": 6,
  "\u0B92\u0BA9\u0BCD\u0BB1\u0BC1": 1,
  "\u0B87\u0BB0\u0BA3\u0BCD\u0B9F\u0BC1": 2,
  "\u0BAE\u0BC2\u0BA9\u0BCD\u0BB1\u0BC1": 3,
  "\u0BA8\u0BBE\u0BA9\u0BCD\u0B95\u0BC1": 4,
  "\u0B90\u0BA8\u0BCD\u0BA4\u0BC1": 5,
  "\u0B86\u0BB1\u0BC1": 6,
  "\u0C92\u0C82\u0CA6\u0CC1": 1,
  "\u0C8E\u0CB0\u0CA1\u0CC1": 2,
  "\u0CAE\u0CC2\u0CB0\u0CC1": 3,
  "\u0CA8\u0CBE\u0CB2\u0CCD\u0C95\u0CC1": 4,
  "\u0B90\u0CA6\u0CC1": 5,
  "\u0C86\u0CB0\u0CC1": 6
};
function numberValue(token) {
  if (/^\d+$/.test(token)) return parseInt(token, 10);
  return NUMBER_WORDS[token.toLowerCase()] ?? null;
}
function explain(key) {
  const d = /* @__PURE__ */ new Date(key + "T12:00:00Z");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
function shortMonthDay(key) {
  const d = /* @__PURE__ */ new Date(key + "T12:00:00Z");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
function capWeekday(w) {
  return w.charAt(0).toUpperCase() + w.slice(1);
}
var MONTH_NAME_TO_NUM = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12
};
function daysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}
function addMonthsToKey(key, months) {
  let y = parseInt(key.slice(0, 4), 10);
  let m = parseInt(key.slice(5, 7), 10) + months;
  y += Math.floor((m - 1) / 12);
  m = ((m - 1) % 12 + 12) % 12 + 1;
  const d = Math.min(parseInt(key.slice(8, 10), 10), daysInMonth(y, m));
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
var ONES_ORDINAL = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19
};
var TENS_WORD = { twenty: 20, thirty: 30 };
function spelledDayValue(phrase) {
  const t = phrase.trim().toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ");
  if (ONES_ORDINAL[t] !== void 0) return ONES_ORDINAL[t];
  if (t === "twentieth") return 20;
  if (t === "thirtieth") return 30;
  if (t === "thirty first") return 31;
  const parts = t.split(" ");
  if (parts.length === 2 && TENS_WORD[parts[0]] !== void 0 && ONES_ORDINAL[parts[1]] !== void 0) {
    return TENS_WORD[parts[0]] + ONES_ORDINAL[parts[1]];
  }
  return null;
}
function mostRecentDayOfMonth(day, today) {
  let y = parseInt(today.slice(0, 4), 10);
  let m = parseInt(today.slice(5, 7), 10);
  for (let i = 0; i < 14; i++) {
    if (day <= daysInMonth(y, m)) {
      const key = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (key <= today) return key;
    }
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return null;
}
var SPELLED_DAY_SRC = "(?:thirty[\\s-]+first|twenty[\\s-]+(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|twentieth|thirtieth|twenty|thirty|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth))";
function resolveUpcomingCalendarDate(text, today, packs) {
  const lower = text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
  const none = { date: null, confidence: "none", explanation: "" };
  const iso = lower.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const key = `${iso[1]}-${iso[2]}-${iso[3]}`;
    return isValidDateKey(key) ? { date: key, confidence: "high", explanation: `${iso[0]} = ${explain(key)}` } : { ...none, needsClarification: true, clarificationQuestion: "That date does not exist. Which date did you mean?" };
  }
  if (/\b(today|this morning|now|tonight|tdy|2day)\b/.test(lower)) {
    return { date: today, confidence: "high", explanation: `today = ${explain(today)}` };
  }
  if (/\b(tomorrow|tmrw|tmw|2morrow)\b/.test(lower)) {
    const date = addDaysToKey(today, 1);
    return { date, confidence: "high", explanation: `tomorrow = ${explain(date)}` };
  }
  if (/\b(yesterday|yday|ystday)\b/.test(lower)) {
    const date = addDaysToKey(today, -1);
    return { date, confidence: "high", explanation: `yesterday = ${explain(date)}` };
  }
  const comingWeekday = lower.match(/\bthis\s+coming\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (comingWeekday) {
    const target = WEEKDAYS.indexOf(comingWeekday[1]);
    const todayIdx = weekdayOfKey(today);
    let diff = (target - todayIdx + 7) % 7;
    if (diff === 0) diff = 7;
    const date = addDaysToKey(today, diff);
    return { date, confidence: "high", explanation: `this coming ${comingWeekday[1]} = ${explain(date)}` };
  }
  const monthNames = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
  const monthFirst = lower.match(new RegExp(`\\b(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(20\\d{2}))?\\b`));
  const dayFirst = !monthFirst ? lower.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${monthNames})(?:\\s*,?\\s*(20\\d{2}))?\\b`)) : null;
  const spelledMonthFirst = !monthFirst && !dayFirst ? lower.match(new RegExp(`\\b(${monthNames})\\s+(${SPELLED_DAY_SRC})(?:\\s*,?\\s*(20\\d{2}))?\\b`)) : null;
  const spelledDayFirst = !monthFirst && !dayFirst && !spelledMonthFirst ? lower.match(new RegExp(`\\b(${SPELLED_DAY_SRC})\\s+of\\s+(${monthNames})(?:\\s*,?\\s*(20\\d{2}))?\\b`)) : null;
  let monthName = null;
  let day = null;
  let explicitYear = null;
  let raw = "";
  if (monthFirst) {
    monthName = monthFirst[1];
    day = parseInt(monthFirst[2], 10);
    explicitYear = monthFirst[3] ? parseInt(monthFirst[3], 10) : null;
    raw = monthFirst[0];
  } else if (dayFirst) {
    monthName = dayFirst[2];
    day = parseInt(dayFirst[1], 10);
    explicitYear = dayFirst[3] ? parseInt(dayFirst[3], 10) : null;
    raw = dayFirst[0];
  } else if (spelledMonthFirst) {
    monthName = spelledMonthFirst[1];
    day = spelledDayValue(spelledMonthFirst[2]);
    explicitYear = spelledMonthFirst[3] ? parseInt(spelledMonthFirst[3], 10) : null;
    raw = spelledMonthFirst[0];
  } else if (spelledDayFirst) {
    monthName = spelledDayFirst[2];
    day = spelledDayValue(spelledDayFirst[1]);
    explicitYear = spelledDayFirst[3] ? parseInt(spelledDayFirst[3], 10) : null;
    raw = spelledDayFirst[0];
  }
  if (monthName && day !== null) {
    const month = MONTH_NAME_TO_NUM[monthName];
    let year = explicitYear ?? parseInt(today.slice(0, 4), 10);
    const makeKey = (y) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    let key = makeKey(year);
    if (!isValidDateKey(key)) return { ...none, needsClarification: true, clarificationQuestion: "That date does not exist. Which date did you mean?" };
    if (explicitYear === null && key < today) {
      year += 1;
      key = makeKey(year);
      if (!isValidDateKey(key)) return { ...none, needsClarification: true, clarificationQuestion: "That date does not exist. Which date did you mean?" };
    }
    return { date: key, confidence: "high", explanation: `${raw.trim()} = ${explain(key)}` };
  }
  const nextLandmark = resolveNextLandmarkOccurrence(text, today, packs);
  if (nextLandmark) {
    return {
      date: nextLandmark.resolvedDate,
      confidence: "high",
      explanation: `${nextLandmark.landmarkName} = ${explain(nextLandmark.resolvedDate)}`,
      landmarkName: nextLandmark.landmarkName
    };
  }
  return none;
}
function resolveDateExpression(text, today, packs) {
  const lower = ` ${text.toLowerCase()} `;
  const none = { date: null, confidence: "none", explanation: "" };
  const landmarkRes = resolveLandmarkExpression(text, today, packs);
  const hasAfterWithoutNumber = /\bafter\b/.test(lower) && !/\d|one|two|three|four|five|six|seven|day after|week after/.test(lower);
  const rangeMatch = lower.match(/(?:from\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|-|–)\s*(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s*([a-z]+)?/);
  if (rangeMatch && /(from|to the|to \d)/.test(lower)) {
    const monthName = rangeMatch[3];
    const year = parseInt(today.slice(0, 4), 10);
    let start = monthName ? parseMonthDay(`${rangeMatch[1]} ${monthName}`, year) : null;
    let end = monthName ? parseMonthDay(`${rangeMatch[2]} ${monthName}`, year) : null;
    if (!start) {
      const base = `${today.slice(0, 7)}-${String(rangeMatch[1]).padStart(2, "0")}`;
      const baseEnd = `${today.slice(0, 7)}-${String(rangeMatch[2]).padStart(2, "0")}`;
      if (isValidDateKey(base) && isValidDateKey(baseEnd)) {
        start = base;
        end = baseEnd;
      }
    }
    if (start && end) {
      if (start > today) {
        start = addDaysToKey(start, -365);
        end = addDaysToKey(end, -365);
      }
      return { date: start, confidence: "medium", window: { start, end }, explanation: `${explain(start)} to ${explain(end)}` };
    }
  }
  if (/\b(today|this morning|now|tonight|tdy|2day)\b/.test(lower)) {
    return { date: today, confidence: "high", explanation: `today = ${explain(today)}` };
  }
  if (/\b(tomorrow|tmrw|tmw|2morrow)\b/.test(lower)) {
    const d = addDaysToKey(today, 1);
    return { date: d, confidence: "high", explanation: `tomorrow = ${explain(d)}` };
  }
  if (/\blast night\b/.test(lower)) {
    const d = addDaysToKey(today, -1);
    return { date: d, confidence: "medium", explanation: `last night = ${explain(d)}` };
  }
  if (/\bday before yesterday\b/.test(lower)) {
    const d = addDaysToKey(today, -2);
    return { date: d, confidence: "high", explanation: `day before yesterday = ${explain(d)}` };
  }
  if (/\b(yesterday|yday|ystday)\b/.test(lower)) {
    const d = addDaysToKey(today, -1);
    return { date: d, confidence: "high", explanation: `yesterday = ${explain(d)}` };
  }
  if (/\bearlier\s+this\s+month\b/.test(lower)) {
    return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: "Which day earlier this month did you mean?" };
  }
  const aAgoMatch = lower.match(/\b(?:a|an)\s+(day|week|fortnight|month)\s+(?:ago|back)\b/);
  if (aAgoMatch) {
    const unit = aAgoMatch[1];
    if (unit === "month") {
      const d2 = addMonthsToKey(today, -1);
      return { date: d2, confidence: "high", explanation: `a month ago = ${explain(d2)}` };
    }
    const days = unit === "day" ? 1 : unit === "week" ? 7 : 14;
    const d = addDaysToKey(today, -days);
    return { date: d, confidence: "high", explanation: `a ${unit} ago = ${explain(d)}` };
  }
  const agoMatch = lower.match(/([a-z\u0900-\u0D7F]+|\d+)\s*(days?|weeks?)\s+ago\b/) || lower.match(/(\d+)\s*(days?|weeks?)\s+ago\b/);
  if (agoMatch) {
    const n = numberValue(agoMatch[1]);
    if (n !== null) {
      const days = agoMatch[2].startsWith("week") ? n * 7 : n;
      const d = addDaysToKey(today, -days);
      return { date: d, confidence: "high", explanation: `${n} ${agoMatch[2]} ago = ${explain(d)}` };
    }
  }
  const backMatch = lower.match(/([a-z\u0900-\u0D7F]+|\d+)\s*(days?|weeks?)\s+back\b/);
  if (backMatch) {
    const backN = numberValue(backMatch[1]);
    if (backN === null) return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: "How many days back did you mean?" };
    const n = backN;
    const d = addDaysToKey(today, backMatch[2].startsWith("week") ? -n * 7 : -n);
    return { date: d, confidence: "high", explanation: `${n} ${backMatch[2]} back = ${explain(d)}` };
  }
  const comingWeekdayMatch = lower.match(/\bthis\s+coming\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (comingWeekdayMatch) {
    const target = WEEKDAYS.indexOf(comingWeekdayMatch[1]);
    const todayIdx = weekdayOfKey(today);
    let diff = (target - todayIdx + 7) % 7;
    if (diff === 0) diff = 7;
    const d = addDaysToKey(today, diff);
    return { date: d, confidence: "high", explanation: `this coming ${comingWeekdayMatch[1]} = ${explain(d)}` };
  }
  const nextWeekdayMatch = lower.match(/\bnext\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (nextWeekdayMatch) {
    const target = WEEKDAYS.indexOf(nextWeekdayMatch[1]);
    const todayIdx = weekdayOfKey(today);
    let diff = (target - todayIdx + 7) % 7;
    if (diff === 0) diff = 7;
    const first = addDaysToKey(today, diff);
    const second = addDaysToKey(first, 7);
    const name = capWeekday(nextWeekdayMatch[1]);
    const q = `This coming ${name} ${shortMonthDay(first)}, or ${name} ${shortMonthDay(second)}?`;
    return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: q };
  }
  const weekdayMatch = lower.match(/\b(last|this)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (weekdayMatch) {
    const target = WEEKDAYS.indexOf(weekdayMatch[2]);
    const todayIdx = weekdayOfKey(today);
    let diff = (todayIdx - target + 7) % 7;
    if (weekdayMatch[1] === "last" && diff === 0) diff = 7;
    const d = addDaysToKey(today, -diff);
    return { date: d, confidence: "high", explanation: `${weekdayMatch[1]} ${weekdayMatch[2]} = ${explain(d)}` };
  }
  const onWeekdayMatch = lower.match(/\bon\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (onWeekdayMatch) {
    const target = WEEKDAYS.indexOf(onWeekdayMatch[1]);
    const todayIdx = weekdayOfKey(today);
    const diff = (todayIdx - target + 7) % 7;
    const d = addDaysToKey(today, -diff);
    return { date: d, confidence: "high", explanation: `on ${onWeekdayMatch[1]} = ${explain(d)}` };
  }
  const dottedMatch = lower.match(/\b(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\b/);
  if (dottedMatch) {
    const day = parseInt(dottedMatch[1], 10);
    const month = parseInt(dottedMatch[2], 10);
    let yr = dottedMatch[3] ? dottedMatch[3].length === 2 ? 2e3 + parseInt(dottedMatch[3], 10) : parseInt(dottedMatch[3], 10) : parseInt(today.slice(0, 4), 10);
    let key = `${yr}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (!isValidDateKey(key)) return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: "That date does not exist. Which date did you mean?" };
    if (!dottedMatch[3] && key > today) yr -= 1;
    key = `${yr}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (key > today) {
      return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `Did you mean last year${String.fromCharCode(39)}s ${explain(key)}?` };
    }
    return { date: key, confidence: "high", explanation: `${dottedMatch[0]} = ${explain(key)}` };
  }
  const numericMatch = lower.match(/\b(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?\b/);
  if (numericMatch) {
    const a = parseInt(numericMatch[1], 10);
    const b = parseInt(numericMatch[2], 10);
    const yr = numericMatch[3] ? numericMatch[3].length === 2 ? 2e3 + parseInt(numericMatch[3], 10) : parseInt(numericMatch[3], 10) : parseInt(today.slice(0, 4), 10);
    let day, month;
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else {
      return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `Is ${numericMatch[1]}/${numericMatch[2]} day/month or month/day?` };
    }
    const key = `${yr}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (!isValidDateKey(key)) return { ...none, needsClarification: true, clarificationQuestion: "That date does not exist. Which date did you mean?" };
    if (key > today) {
      return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `Did you mean last year's ${explain(key)}?` };
    }
    return { date: key, confidence: "high", explanation: `${numericMatch[0]} = ${explain(key)}` };
  }
  const spelledMonthNames = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
  const spelledMonthFirst = lower.match(new RegExp(`\\b(${spelledMonthNames})\\s+(${SPELLED_DAY_SRC})\\b`));
  const spelledOfMonth = !spelledMonthFirst ? lower.match(new RegExp(`\\b(${SPELLED_DAY_SRC})\\s+of\\s+(${spelledMonthNames})\\b`)) : null;
  const spelledHit = spelledMonthFirst ? { month: spelledMonthFirst[1], day: spelledDayValue(spelledMonthFirst[2]), raw: spelledMonthFirst[0].trim() } : spelledOfMonth ? { month: spelledOfMonth[2], day: spelledDayValue(spelledOfMonth[1]), raw: spelledOfMonth[0].trim() } : null;
  if (spelledHit && spelledHit.day !== null && !landmarkRes.found) {
    const mm = MONTH_NAME_TO_NUM[spelledHit.month];
    if (mm) {
      const year = parseInt(today.slice(0, 4), 10);
      const explicitYear = lower.match(/\b(20\d{2})\b/);
      let spelledKey = null;
      const trySpelledKey = (y) => {
        const k = `${y}-${String(mm).padStart(2, "0")}-${String(spelledHit.day).padStart(2, "0")}`;
        return isValidDateKey(k) ? k : null;
      };
      if (explicitYear) {
        spelledKey = trySpelledKey(parseInt(explicitYear[1], 10));
        if (spelledKey && spelledKey > today) {
          return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `Did you mean last year${String.fromCharCode(39)}s ${explain(spelledKey)}?` };
        }
      } else {
        spelledKey = trySpelledKey(year);
        if (spelledKey && spelledKey > today) spelledKey = trySpelledKey(year - 1);
      }
      if (spelledKey && !explicitYear && diffDateKeys(spelledKey, today) > 182) {
        return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `Did you mean ${explain(spelledKey)}? That is more than 6 months ago - please confirm the date.` };
      }
      if (spelledKey) return { date: spelledKey, confidence: "high", explanation: `${spelledHit.raw} = ${explain(spelledKey)}` };
    }
  }
  const bareSpelled = lower.match(new RegExp(`\\bthe\\s+(${SPELLED_DAY_SRC})\\b`));
  if (bareSpelled && !spelledHit && !landmarkRes.found) {
    const bareDay = spelledDayValue(bareSpelled[1]);
    if (bareDay !== null) {
      const bareKey = mostRecentDayOfMonth(bareDay, today);
      if (bareKey) return { date: bareKey, confidence: "high", explanation: `${bareSpelled[0].trim()} = ${explain(bareKey)}` };
    }
  }
  const ordinalMatch = lower.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:(?:the|of)\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/) || lower.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (ordinalMatch && !landmarkRes.found) {
    const year = parseInt(today.slice(0, 4), 10);
    let key = parseMonthDay(ordinalMatch[0].trim(), year);
    if (key) {
      const explicitYear = lower.match(/\b(20\d{2})\b/);
      if (explicitYear) {
        key = parseMonthDay(ordinalMatch[0].trim(), parseInt(explicitYear[1], 10));
        if (key && key > today) {
          return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `Did you mean last year's ${explain(key)}?` };
        }
      } else if (key > today) {
        key = parseMonthDay(ordinalMatch[0].trim(), year - 1);
      }
      if (key && !explicitYear && diffDateKeys(key, today) > 182) {
        return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `Did you mean ${explain(key)}? That is more than 6 months ago \u2014 please confirm the date.` };
      }
      if (key) return { date: key, confidence: "high", explanation: `${ordinalMatch[0].trim()} = ${explain(key)}` };
    }
  }
  if (landmarkRes.found && landmarkRes.landmarkName) {
    if (hasAfterWithoutNumber && /\bafter\b/.test(lower) && !/weekday/.test(lower) && !/days? after/.test(lower)) {
      if (/\bafter\s+[a-z]/.test(lower) && !/\d\s*days?\s+after|day after|week after/.test(lower)) {
        return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `How many days after ${landmarkRes.landmarkName}?` };
      }
    }
    let base = landmarkRes.baseDate;
    let resolved = landmarkRes.resolvedDate;
    if (resolved && resolved > today && !/next|upcoming|planning/.test(lower)) {
      const lastRes = resolveLandmarkExpression(`last ${landmarkRes.landmarkName}`, today, packs);
      if (lastRes.found && lastRes.resolvedDate) {
        const offset = base && resolved ? diffDateKeys(base, resolved) : 0;
        base = lastRes.baseDate;
        resolved = lastRes.resolvedDate ? addDaysToKey(lastRes.resolvedDate, offset - (lastRes.baseDate && lastRes.resolvedDate ? diffDateKeys(lastRes.baseDate, lastRes.resolvedDate) : 0)) : resolved;
        if (base && lastRes.baseDate) {
          const origOffset = landmarkRes.baseDate && landmarkRes.resolvedDate ? diffDateKeys(landmarkRes.baseDate, landmarkRes.resolvedDate) : 0;
          resolved = addDaysToKey(lastRes.baseDate, origOffset);
        }
      }
    }
    if (resolved && resolved > today && !/next|upcoming|planning/.test(lower)) {
      return { date: null, confidence: "none", explanation: "", needsClarification: true, clarificationQuestion: `Did you mean last year's ${landmarkRes.landmarkName}?` };
    }
    if (resolved) {
      const around = /\baround\b|\bnear\b/.test(lower);
      const weekOf = /\bweek of\b/.test(lower);
      const window2 = around ? { start: addDaysToKey(resolved, -3), end: addDaysToKey(resolved, 3) } : weekOf ? { start: resolved, end: addDaysToKey(resolved, 6) } : void 0;
      const offsetDays = base ? diffDateKeys(base, resolved) : 0;
      const offsetLabel = offsetDays === 0 ? "" : offsetDays < 0 ? ` (${Math.abs(offsetDays)} day${Math.abs(offsetDays) === 1 ? "" : "s"} before)` : ` (${offsetDays} day${offsetDays === 1 ? "" : "s"} after)`;
      const baseLabel = base ? ` (${explain(base)})` : "";
      return {
        date: resolved,
        confidence: around || weekOf ? "medium" : "high",
        window: window2,
        explanation: `Landmark: ${landmarkRes.landmarkName}${baseLabel} \u2192 Resolved date: ${explain(resolved)}${offsetLabel}${window2 ? ` (window ${explain(window2.start)} to ${explain(window2.end)})` : ""}`
      };
    }
  }
  return none;
}

// ai/backend/dateWindow.ts
var SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var shortDate = (key) => `${SHORT_MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`;
function nextCalendarWeek(today) {
  return { start: addDaysToKey(today, 1), end: addDaysToKey(today, 7) };
}
var MONTHS = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12
};
function monthBounds(year, month) {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return { start, end: addDaysToKey(next, -1) };
}
function resolveDateWindow(text, today) {
  const norm = normalizeSpeech(text).trim();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const futureWeek = norm.match(/\b(next|coming|upcoming)\s+(?:seven\s+days|7\s+days|week)\b/i);
  if (futureWeek) {
    const label3 = futureWeek[1].toLowerCase() === "next" ? "next week" : "in the coming week";
    return { ...nextCalendarWeek(today), label: label3 };
  }
  if (/\b(?:last|previous|past)\s+(?:seven\s+days|7\s+days|week)\b/i.test(norm)) {
    return { start: addDaysToKey(today, -7), end: today, label: "in the previous week" };
  }
  if (/\b(?:this|current)\s+week\b/i.test(norm)) {
    return { start: today, end: addDaysToKey(today, 7), label: "this week" };
  }
  if (/\b(?:next|coming|upcoming)\s+month\b/i.test(norm)) {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    return { ...monthBounds(nextYear, nextMonth), label: "next month" };
  }
  if (/\b(?:last|previous|past)\s+month\b/i.test(norm)) {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    return { ...monthBounds(prevYear, prevMonth), label: "last month" };
  }
  if (/\b(?:this|current)\s+month\b/i.test(norm)) {
    const bounds = monthBounds(year, month);
    return { start: today, end: bounds.end, label: "this month" };
  }
  if (/\btomorrow\b/i.test(norm)) {
    const d = addDaysToKey(today, 1);
    return { start: d, end: d, label: "tomorrow" };
  }
  if (/\byesterday\b/i.test(norm)) {
    const d = addDaysToKey(today, -1);
    return { start: d, end: d, label: "yesterday" };
  }
  if (/\btoday\b/i.test(norm)) return { start: today, end: today, label: "today" };
  const namedMonth = norm.match(new RegExp(`\\b(${Object.keys(MONTHS).join("|")})(?:\\s+(20\\d{2}))?\\b`, "i"));
  if (namedMonth && !/\d{1,2}(?:st|nd|rd|th)?\b/i.test(norm.replace(namedMonth[0], ""))) {
    const m = MONTHS[namedMonth[1].toLowerCase()];
    let y = namedMonth[2] ? Number(namedMonth[2]) : year;
    if (!namedMonth[2] && m < month) y += 1;
    return { ...monthBounds(y, m), label: `in ${namedMonth[1]} ${y}` };
  }
  const resolved = resolveUpcomingCalendarDate(norm, today);
  return resolved.date ? { start: resolved.date, end: resolved.date, label: `on ${shortDate(resolved.date)}` } : null;
}

// ai/backend/ownDataAnswer.ts
var OVERLAP_DISCLAIMER_TEXT = "Estimates based on your logged cycles. Cycles vary, so this is not a guarantee and not contraception or medical advice.";
var NOT_ENOUGH_DATA_MESSAGE = "Not enough data yet. Log at least 2 more periods and I can show your numbers.";
var VERDICT_TAIL = "Whether that is typical for you is a question for a doctor. I can only log and plan.";
function engineRecords(ctx) {
  const starts = [...new Set((ctx.periods || []).map((p) => p.startDate).filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  return starts.map((s, i) => {
    const p = (ctx.periods || []).find((x) => x.startDate === s);
    return { id: "own-" + i, startDate: s, ...p && p.endDate && p.endDate >= s ? { endDate: p.endDate } : {}, confirmed: true, source: "manual" };
  });
}
function ownPredictedWindow(ctx) {
  if (ctx.cycleStats?.nextPeriodEarliest && ctx.cycleStats?.nextPeriodLatest) return { earliest: ctx.cycleStats.nextPeriodEarliest, latest: ctx.cycleStats.nextPeriodLatest };
  const recs = engineRecords(ctx);
  if (!recs.length) return null;
  const today = ctx.currentDate || recs[recs.length - 1].startDate;
  const pred = getPrediction(recs, today);
  return pred.earliestStart && pred.latestStart ? { earliest: pred.earliestStart, latest: pred.latestStart } : null;
}
var SYMPTOM_WORDS = [
  ["cramps", /\bcramps?\b/i],
  ["headache", /\bheadaches?\b/i],
  ["backache", /\bback\s*aches?\b|\bback\s+pain\b/i],
  ["bloating", /\bbloat(?:ing|ed)?\b/i],
  ["breast_tenderness", /\b(?:breast\s+tenderness|tender\s+breasts?|sore\s+breasts?)\b/i],
  ["acne", /\bacne\b|\bpimples?\b/i],
  ["fatigue", /\bfatigue\b|\btired(?:ness)?\b/i],
  ["cravings", /\bcravings?\b/i],
  ["nausea", /\bnause(?:a|ous)\b/i],
  ["mood_swings", /\bmood\s+swings?\b/i],
  ["anxiety", /\banxi(?:ety|ous)\b/i],
  ["insomnia", /\binsomnia\b|\bcan'?t\s+sleep\b/i],
  ["dizziness", /\bdizz(?:y|iness)\b/i],
  ["appetite_change", /\bappetite\b/i]
];
function symptomsIn(text) {
  return SYMPTOM_WORDS.filter(([, re]) => re.test(text)).map(([k]) => k);
}
var symLabel = (s) => s.replace(/_/g, " ");
var MONTHS2 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var MONTH_NUM = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12
};
var MONTH_FULL = {
  january: "January",
  february: "February",
  march: "March",
  april: "April",
  may: "May",
  june: "June",
  july: "July",
  august: "August",
  september: "September",
  october: "October",
  november: "November",
  december: "December",
  jan: "January",
  feb: "February",
  mar: "March",
  apr: "April",
  jun: "June",
  jul: "July",
  aug: "August",
  sep: "September",
  sept: "September",
  oct: "October",
  nov: "November",
  dec: "December"
};
function label(key) {
  const m = parseInt(key.slice(5, 7), 10), d = parseInt(key.slice(8, 10), 10);
  return MONTHS2[(m || 1) - 1] + " " + d;
}
function computeOwnDataStats(ctx) {
  const starts = [...new Set((ctx.periods || []).map((p) => p.startDate).filter(Boolean))].sort();
  const engine = getCycleStatistics(engineRecords(ctx));
  let avgPeriodDays = ctx.cycleStats?.avgPeriodLength ?? null;
  if (avgPeriodDays == null) {
    const durs = (ctx.periods || []).filter((p) => p.endDate && p.endDate >= p.startDate).map((p) => Math.round((Date.parse(p.endDate) - Date.parse(p.startDate)) / 864e5) + 1);
    avgPeriodDays = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length * 10) / 10 : null;
  }
  return {
    completedCycles: engine.eligibleCycleCount,
    medianDays: engine.medianCycleLength,
    minDays: engine.shortestCycle,
    maxDays: engine.longestCycle,
    avgPeriodDays,
    lastStart: starts.length ? starts[starts.length - 1] : null,
    excludedCycles: engine.excludedForEstimationCount
  };
}
function buildGroup8Answer(text, ctx, s) {
  const today = ctx.currentDate || null;
  const starts = [...new Set((ctx.periods || []).map((p) => p.startDate).filter(Boolean))].sort();
  if (LAST_CYCLE_PATTERNS.some((p) => p.test(text))) {
    if (starts.length < 2) return "You need at least two logged period starts for a completed cycle. " + (starts.length === 1 ? "So far one start is logged (" + label(starts[0]) + ")." : "No periods are logged yet.");
    const a = starts[starts.length - 2], b = starts[starts.length - 1];
    const days = Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
    const outside = days < 15 || days > 90;
    return "Your last completed cycle was " + days + " days (" + label(a) + " to " + label(b) + ")." + (outside ? " It is outside 15 to 90 days, so it is left out of your estimates." : "");
  }
  if (GUARANTEE_PATTERNS.some((p) => p.test(text))) {
    return "No \u2014 it's an estimate, not a guarantee. " + OVERLAP_DISCLAIMER_TEXT;
  }
  if (DAYS_UNTIL_PATTERNS.some((p) => p.test(text))) {
    const w = ownPredictedWindow(ctx);
    if (!w || !today) return "Not enough data yet to estimate your next period. Log your period starts and I can count the days.";
    const d1 = Math.round((Date.parse(w.earliest) - Date.parse(today)) / 864e5);
    const d2 = Math.round((Date.parse(w.latest) - Date.parse(today)) / 864e5);
    const win = label(w.earliest) + " to " + label(w.latest);
    if (d2 < 0) return "Your estimated window (" + win + ") has passed without a logged start. " + OVERLAP_DISCLAIMER_TEXT;
    if (d1 <= 0) return "You're inside your estimated window now (" + win + "). " + OVERLAP_DISCLAIMER_TEXT;
    return "About " + d1 + " to " + d2 + " days from today (estimated window " + win + "). " + OVERLAP_DISCLAIMER_TEXT;
  }
  if (SYMPTOM_HISTORY_PATTERNS.some((p) => p.test(text))) {
    const wanted = Array.from(/* @__PURE__ */ new Set([...symptomsIn(text), ...ctx.focusSymptoms || []]));
    if (wanted.length === 0) return "Which symptom should I look up? For example: 'did I have cramps last cycle?'";
    const logs = (ctx.logs || []).filter((l) => l && l.logDate && (!today || l.logDate < today));
    const lastCycleOnly = /\blast\s+(?:cycle|period|month)\b/i.test(text);
    let from = null, to = null;
    if (lastCycleOnly) {
      const past = starts.filter((d) => !today || d <= today);
      if (past.length < 2) return "I can't tell which days were your last cycle yet \u2014 at least two period starts are needed.";
      from = past[past.length - 2];
      to = past[past.length - 1];
    }
    const parts = wanted.map((sym) => {
      const hits = logs.filter((l) => (l.symptoms || []).includes(sym) && (!from || l.logDate >= from && l.logDate < to)).map((l) => l.logDate).sort().reverse();
      if (hits.length === 0) return "no record of " + symLabel(sym) + (lastCycleOnly ? " in your last cycle" : " in your earlier logs");
      return symLabel(sym) + " on " + hits.slice(0, 3).map(label).join(", ") + (hits.length > 3 ? " and " + (hits.length - 3) + " more" : "");
    });
    const msg = parts.join("; ");
    return "From your logs: " + msg.charAt(0) + msg.slice(1) + ".";
  }
  return null;
}
function buildOwnDataAnswer(text, ctx) {
  if (!isOwnDataQuestion(text)) return null;
  const s = computeOwnDataStats(ctx);
  if (isHistoryWindowQuestion(text) && ctx.currentDate) {
    const window2 = resolveDateWindow(text, ctx.currentDate);
    if (!window2) return { kind: "own_data_answer", message: "Which date range should I check in your history?", usedLiveModel: false };
    const logs = (ctx.logs || []).filter((log) => log.logDate >= window2.start && log.logDate <= window2.end).sort((a, b) => a.logDate.localeCompare(b.logDate));
    const starts = (ctx.periods || []).map((period) => period.startDate).filter((date) => date >= window2.start && date <= window2.end).sort();
    const days = Array.from(/* @__PURE__ */ new Set([...logs.map((log) => log.logDate), ...starts]));
    if (!days.length) return { kind: "own_data_answer", message: `Nothing is logged ${window2.label}.`, usedLiveModel: false };
    const details = days.map((date) => {
      const log = logs.find((item) => item.logDate === date);
      const parts = [];
      if (starts.includes(date)) parts.push("period start");
      if (log?.symptoms?.length) parts.push(log.symptoms.map(symLabel).join(", "));
      if (log?.mood) parts.push(`mood: ${log.mood}`);
      if (log?.energy != null) parts.push(`energy: ${log.energy}`);
      return `${label(date)}${parts.length ? `: ${parts.join("; ")}` : ""}`;
    });
    return { kind: "own_data_answer", message: `Logged ${window2.label}: ${details.join("; ")}.`, usedLiveModel: false };
  }
  if (LAST_PERIOD_PATTERNS.some((p) => p.test(text))) {
    if (!s.lastStart) return { kind: "own_data_answer", message: "You have not logged any periods yet. Log your first period to get started.", usedLiveModel: false };
    return { kind: "own_data_answer", message: "Your last logged period started " + label(s.lastStart) + ".", usedLiveModel: false };
  }
  const monthQ = text.toLowerCase().match(/\bdid\s+i\s+log\s+anything\s+in\s+([a-z]+)\b/);
  if (monthQ && MONTH_NUM[monthQ[1]]) {
    const m = MONTH_NUM[monthQ[1]];
    const monthDates = [.../* @__PURE__ */ new Set([...(ctx.periods || []).map((p) => p.startDate), ...(ctx.logs || []).map((l) => l.logDate)])].filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && +d.slice(5, 7) === m).sort().map((d) => label(d));
    const monthName = MONTH_FULL[monthQ[1]];
    if (monthDates.length === 0) return { kind: "own_data_answer", message: "Nothing logged in " + monthName + ".", usedLiveModel: false };
    return { kind: "own_data_answer", message: "Logged in " + monthName + ": " + monthDates.join(", ") + ".", usedLiveModel: false };
  }
  const g8 = buildGroup8Answer(text, ctx, s);
  if (g8) return { kind: "own_data_answer", message: g8, usedLiveModel: false };
  if (/\bwhen\s+is\s+my\s+next\s+period\b|\bmy\s+next\s+period\b/i.test(text)) {
    const w = ownPredictedWindow(ctx);
    if (!w) return { kind: "own_data_answer", message: NOT_ENOUGH_DATA_MESSAGE, usedLiveModel: false };
    const confidence = s.completedCycles < 2 ? " This is a low-confidence estimate because there are not enough completed cycles yet." : "";
    const likely = ctx.cycleStats?.nextPeriodDate;
    return { kind: "own_data_answer", message: (likely ? "Most likely " + label(likely) + ". " : "") + "Your next period estimated window is between " + label(w.earliest) + " and " + label(w.latest) + "." + confidence + " " + OVERLAP_DISCLAIMER_TEXT, usedLiveModel: false };
  }
  if (s.completedCycles < 2 || s.medianDays == null) {
    return { kind: "own_data_answer", message: NOT_ENOUGH_DATA_MESSAGE, usedLiveModel: false };
  }
  const stats = "From your " + s.completedCycles + " logged cycles: median " + s.medianDays + " days (range " + s.minDays + " to " + s.maxDays + " days)." + (s.excludedCycles > 0 ? " " + s.excludedCycles + " unusual cycle" + (s.excludedCycles === 1 ? " is" : "s are") + " left out of the estimate." : "") + (s.avgPeriodDays != null ? " Periods last about " + s.avgPeriodDays + " days." : "");
  if (/\bis\s+\d+\s*days?\s+normal\s+for\s+me\b|\bis\s+my\s+cycle\s+regular\b/i.test(text)) {
    return { kind: "own_data_answer", message: stats + " " + VERDICT_TAIL, usedLiveModel: false };
  }
  return { kind: "own_data_answer", message: stats, usedLiveModel: false };
}

// client/src/lib/demoMode.ts
var DEMO_ACTIVE_KEY = "feather_demo_active";
var DEMO_EVENTS_KEY = "feather_demo_events_v1";
function getStorage() {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
    if (typeof globalThis !== "undefined" && globalThis.localStorage) return globalThis.localStorage;
  } catch {
  }
  return null;
}
function buildDemoData(today = todayLocal()) {
  const lengths = [38, 26, 33, 29, 36, 28, 31];
  const starts = [];
  let cursor = addDays(today, -221);
  for (const len of lengths) {
    starts.push(cursor);
    cursor = addDays(cursor, len);
  }
  const periods = starts.map((s, i) => ({ id: 9e3 + i, startDate: s, endDate: addDays(s, 4), isApproximate: false }));
  const logs = [];
  let id = 9e3;
  for (const s of starts) {
    logs.push({ id: id++, logDate: s, flow: "heavy", symptoms: ["cramps"], mood: "Okay", energy: 3, sleepHours: 7, notes: "Demo log (fictional)" });
    logs.push({ id: id++, logDate: addDays(s, 1), flow: "medium", symptoms: ["fatigue"], mood: null, energy: null, sleepHours: null, notes: null });
  }
  const events = [
    { id: "demo-event-1", title: "Demo exam (fictional)", date: addDays(today, 20), source: "manual", demo: true },
    { id: "demo-event-2", title: "Demo trip (fictional)", date: addDays(today, 45), source: "manual", demo: true }
  ];
  return { periods, logs, events };
}
function isDemoActive2() {
  try {
    return getStorage()?.getItem(DEMO_ACTIVE_KEY) === "1";
  } catch {
    return false;
  }
}

// client/src/lib/events.ts
var REAL_EVENTS_KEY = "feather_events_v1";
function store() {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
    if (typeof globalThis !== "undefined" && globalThis.localStorage) return globalThis.localStorage;
  } catch {
  }
  return null;
}
function isLeakedDemoEventInRealMode(e) {
  if (!e) return false;
  if (e.demo === true) return true;
  if (typeof e.id === "string" && e.id.startsWith("demo-event-")) return true;
  if (typeof e.title === "string" && /\(fictional\)/i.test(e.title)) return true;
  if (e.demo === void 0 && e.title === "exam" && e.date === "2026-11-20" && e.source === "voice") return true;
  return false;
}
function eventDedupeKey(e) {
  const title = (e.title || "").toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return [title, e.date, e.endDate || e.date, e.uid || "", e.time || ""].join("|");
}
function dedupeEvents(events) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const e of events) {
    const k = eventDedupeKey(e);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}
function loadEvents() {
  try {
    const demoMode = isDemoActive2();
    const key = demoMode ? DEMO_EVENTS_KEY : REAL_EVENTS_KEY;
    const ls = store();
    let raw = ls?.getItem(key) ?? null;
    if (demoMode && raw === null) {
      const seeded = buildDemoData().events;
      try {
        ls?.setItem(DEMO_EVENTS_KEY, JSON.stringify(seeded));
      } catch {
      }
      raw = JSON.stringify(seeded);
    }
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (e) => e && typeof e.title === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.date)
    );
    const healed = dedupeEvents(valid);
    if (healed.length !== valid.length) {
      try {
        ls?.setItem(key, JSON.stringify(healed));
      } catch {
      }
    }
    if (demoMode) {
      return healed.filter((e) => e.demo !== false);
    }
    const cleaned = healed.filter((e) => !isLeakedDemoEventInRealMode(e));
    if (cleaned.length !== healed.length) {
      try {
        ls?.setItem(REAL_EVENTS_KEY, JSON.stringify(cleaned));
      } catch {
      }
    }
    return cleaned;
  } catch {
    return [];
  }
}
function fuzzyMatchEvents(phrase, events) {
  const stop = /* @__PURE__ */ new Set(["the", "of", "my", "a", "an", "week", "after", "before", "on", "at", "around"]);
  const tokens = (s) => Array.from(new Set(s.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !stop.has(w))));
  const pt = tokens(phrase);
  if (!pt.length) return [];
  return events.map((e) => {
    const et = tokens(e.title);
    const score = pt.filter((w) => et.some((x) => x === w || x.startsWith(w) || w.startsWith(x))).length;
    return { e, score };
  }).filter((x) => x.score > 0 && x.score >= Math.min(1, pt.length)).sort((a, b) => b.score - a.score).slice(0, 3).map((x) => x.e);
}

// ai/backend/eventAnswers.ts
var EVENT_TOPIC_SRC = "exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|birthday|anniversary|deadline|meeting|travel|holiday|shaadi|sangeet|dentist|doctor|checkup|concert|class|seminar|session";
var GENERIC_CALENDAR_WORDS = /^(?:event|events|plan|plans|appointment|appointments|commitment|commitments|schedule|agenda)$/i;
function cleanKeyword(s) {
  const t = s.toLowerCase().replace(/[?.!]+$/g, "").replace(/^(an?\s+|the\s+|my\s+)/, "").replace(/\s+(for\s+me|planned|scheduled|on|in|at|for)$/, "").trim();
  const meaningful = t.split(/\s+/).filter((word) => !/^(?:a|an|the|in|on|at|for|to|of|my|our|your|any|some|coming|up|next|this)$/.test(word));
  if (!t || meaningful.length === 0 || /^(anything|something|events?|plans?|appointments?|commitments?|schedule|agenda|coming|up|next|this|next\s+week|this\s+week|tomorrow|next\s+year|this\s+year|this\s+month|next\s+month|events?\s+for\s+me|plans?\s+for\s+me)$/.test(t) || /^(?:anything|something|events?|plans?|appointments?|commitments?|schedule|agenda)\s+(?:on|in|for|at|coming|planned|scheduled)\b/i.test(t)) return null;
  return t;
}
function extractKeyword(text) {
  const norm = normalizeSpeech(text);
  let m = norm.match(/\bis\s+there\s+any\s+(.+?)\s+coming\b/i) || norm.match(/\bare\s+there\s+any\s+(.+?)\s+coming\b/i);
  if (m) return cleanKeyword(m[1]);
  m = norm.match(
    /\b(?:do\s+i\s+have|i\s+have|have\s+i)\s+(?:an?\s+|any\s+)?(.+?)\s+(?:coming\s+up|coming|this\s+week|tomorrow|next\s+(?:week|month)|on\s+my\s+calendar|in\s+[a-z]+)\b/i
  );
  if (m) return cleanKeyword(m[1]);
  m = norm.match(/\bwhen's?(?:\s+is)?\s+my\s+(.+?)[?.!]*$/i) || norm.match(/\bwhen\s+is\s+my\s+(.+?)[?.!]*$/i);
  if (m) return cleanKeyword(m[1]);
  m = norm.match(/([a-z]+)\s+kab\s+hai\b/i);
  if (m) return m[1].toLowerCase();
  const topicMatch = norm.match(new RegExp("\\b(" + EVENT_TOPIC_SRC + ")s?\\b", "i"));
  if (topicMatch) {
    const rawTopic = topicMatch[1].toLowerCase();
    if (!GENERIC_CALENDAR_WORDS.test(rawTopic)) {
      return rawTopic;
    }
  }
  return null;
}
var SHORT_MONTHS2 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function label2(key) {
  return SHORT_MONTHS2[parseInt(key.slice(5, 7), 10) - 1] + " " + parseInt(key.slice(8, 10), 10);
}
function fmt(ev) {
  const base = ev.title + " on " + label2(ev.date) + (ev.time ? " at " + displayEventTime(ev.time) : "");
  return ev.endDate && ev.endDate !== ev.date ? base + " to " + label2(ev.endDate) : base;
}
function upcomingFirst(list, today) {
  const up = (e) => (e.endDate || e.date) >= today;
  return [...list].sort((a, b) => Number(up(b)) - Number(up(a)) || a.date.localeCompare(b.date));
}
function recordsFor(ctx) {
  const starts = [...(ctx.periods || []).map((p) => p.startDate).filter(Boolean)];
  if (ctx.cycleStats && ctx.cycleStats.lastPeriodStart) starts.push(ctx.cycleStats.lastPeriodStart);
  return [...new Set(starts)].map((s, i) => ({
    id: "ctx-" + i,
    startDate: s,
    endDate: void 0,
    confirmed: true,
    source: "manual",
    createdAt: "",
    updatedAt: ""
  }));
}
var OVERLAP_RANK = {
  past: 0,
  unlikely: 1,
  unknown: 2,
  possible: 3,
  likely: 4,
  "period-day": 5,
  logged: 5
};
function overlapNoteFor(ev, records, today) {
  let best = evaluateEventOverlap(ev.date, records, today);
  if (ev.endDate && ev.endDate > ev.date) {
    let d = addDaysToKey(ev.date, 1);
    let guard = 0;
    while (d <= ev.endDate && guard < 366) {
      const r = evaluateEventOverlap(d, records, today);
      if ((OVERLAP_RANK[r.status] ?? 0) > (OVERLAP_RANK[best.status] ?? 0)) best = r;
      d = addDaysToKey(d, 1);
      guard++;
    }
  }
  return best.note;
}
function rangeFor(text, today) {
  const norm = normalizeSpeech(text);
  const currentYear = parseInt(today.slice(0, 4), 10);
  const currentMonth = parseInt(today.slice(5, 7), 10);
  const monthNumber = {
    january: 1,
    jan: 1,
    february: 2,
    feb: 2,
    march: 3,
    mar: 3,
    april: 4,
    apr: 4,
    may: 5,
    june: 6,
    jun: 6,
    july: 7,
    jul: 7,
    august: 8,
    aug: 8,
    september: 9,
    sep: 9,
    sept: 9,
    october: 10,
    oct: 10,
    november: 11,
    nov: 11,
    december: 12,
    dec: 12
  };
  const monthNameSource = Object.keys(monthNumber).join("|");
  const monthWeek = norm.match(new RegExp(`\\b(?:the\\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|last|final)\\s+week(?:\\s+(?:of|in))?\\s+(${monthNameSource})(?:\\s+(20\\d\\d))?\\b`, "i"));
  if (monthWeek) {
    const month = monthNumber[monthWeek[2].toLowerCase()];
    let year = monthWeek[3] ? Number(monthWeek[3]) : currentYear;
    if (!monthWeek[3] && month < currentMonth) year += 1;
    const firstOfMonth = `${year}-${String(month).padStart(2, "0")}-01`;
    const nextMonth = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    const lastOfMonth = addDaysToKey(nextMonth, -1);
    const ord = monthWeek[1].toLowerCase();
    if (ord === "last" || ord === "final") {
      const start2 = addDaysToKey(lastOfMonth, -6);
      return { start: start2, end: lastOfMonth, label: `in the final week of ${SHORT_MONTHS2[month - 1]} ${year}` };
    }
    const index = /^(?:first|1st)$/.test(ord) ? 0 : /^(?:second|2nd)$/.test(ord) ? 1 : /^(?:third|3rd)$/.test(ord) ? 2 : 3;
    const start = addDaysToKey(firstOfMonth, index * 7);
    const end = addDaysToKey(start, 6) < lastOfMonth ? addDaysToKey(start, 6) : lastOfMonth;
    return { start, end, label: `in the ${monthWeek[1]} week of ${SHORT_MONTHS2[month - 1]} ${year}` };
  }
  const sharedWindow = resolveDateWindow(norm, today);
  if (sharedWindow) return sharedWindow;
  if (/\btomorrow\b/i.test(norm)) {
    const d = addDaysToKey(today, 1);
    return { start: d, end: d, label: "tomorrow" };
  }
  if (/\btoday\b/i.test(norm)) {
    return { start: today, end: today, label: "today" };
  }
  if (/\byesterday\b/i.test(norm)) {
    const d = addDaysToKey(today, -1);
    return { start: d, end: d, label: "yesterday" };
  }
  if (/\bthis\s+week\b/i.test(norm)) return { start: today, end: addDaysToKey(today, 7), label: "this week" };
  if (/\bnext\s+week\b/i.test(norm)) {
    return { start: addDaysToKey(today, 7), end: addDaysToKey(today, 14), label: "next week" };
  }
  if (/\blast\s+week\b/i.test(norm)) {
    return { start: addDaysToKey(today, -7), end: today, label: "last week" };
  }
  if (/\bthis\s+weekend\b/i.test(norm)) return { start: today, end: addDaysToKey(today, 7), label: "this weekend" };
  if (/\bnext\s+weekend\b/i.test(norm)) {
    return { start: addDaysToKey(today, 7), end: addDaysToKey(today, 14), label: "next weekend" };
  }
  if (/\b(?:next\s+few\s+days|coming\s+days)\b/i.test(norm)) {
    return { start: today, end: addDaysToKey(today, 4), label: "in the coming days" };
  }
  if (/\bnext\s+year\b/i.test(norm)) {
    const y = currentYear + 1;
    return { start: `${y}-01-01`, end: `${y}-12-31`, label: "next year" };
  }
  if (/\bthis\s+year\b/i.test(norm)) {
    return { start: today, end: `${currentYear}-12-31`, label: "this year" };
  }
  if (/\blast\s+year\b/i.test(norm)) {
    const y = currentYear - 1;
    return { start: `${y}-01-01`, end: `${y}-12-31`, label: "last year" };
  }
  if (/\bnext\s+month\b/i.test(norm)) {
    let y = currentYear;
    let m = currentMonth + 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
    const first = y + "-" + String(m).padStart(2, "0") + "-01";
    let nm = m + 1;
    let ny = y;
    if (nm === 13) {
      nm = 1;
      ny += 1;
    }
    const last = addDaysToKey(ny + "-" + String(nm).padStart(2, "0") + "-01", -1);
    return { start: first, end: last, label: "next month" };
  }
  if (/\bthis\s+month\b/i.test(norm)) {
    let nm = currentMonth + 1;
    let ny = currentYear;
    if (nm === 13) {
      nm = 1;
      ny += 1;
    }
    const last = addDaysToKey(`${ny}-${String(nm).padStart(2, "0")}-01`, -1);
    return { start: today, end: last, label: "this month" };
  }
  if (/\blast\s+month\b/i.test(norm)) {
    let y = currentYear;
    let m = currentMonth - 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    const first = `${y}-${String(m).padStart(2, "0")}-01`;
    const last = addDaysToKey(`${currentYear}-${String(currentMonth).padStart(2, "0")}-01`, -1);
    return { start: first, end: last, label: "last month" };
  }
  const MONTHS_MAP = {
    january: 1,
    jan: 1,
    february: 2,
    feb: 2,
    march: 3,
    mar: 3,
    april: 4,
    apr: 4,
    may: 5,
    june: 6,
    jun: 6,
    july: 7,
    jul: 7,
    august: 8,
    aug: 8,
    september: 9,
    sep: 9,
    sept: 9,
    october: 10,
    oct: 10,
    november: 11,
    nov: 11,
    december: 12,
    dec: 12
  };
  const sharedDate = resolveUpcomingCalendarDate(norm, today);
  if (sharedDate.date) {
    return { start: sharedDate.date, end: sharedDate.date, label: `on ${label2(sharedDate.date)}` };
  }
  const isoMatch = norm.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    const key = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    return { start: key, end: key, label: `on ${label2(key)}` };
  }
  const mdMatch = norm.match(/\b(?:on\s+|for\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(20\d\d))?\b/i);
  if (mdMatch) {
    const mNum = MONTHS_MAP[mdMatch[1].toLowerCase()];
    const dNum = parseInt(mdMatch[2], 10);
    if (mNum && dNum >= 1 && dNum <= 31) {
      let y = mdMatch[3] ? parseInt(mdMatch[3], 10) : currentYear;
      const keyThisYear = `${y}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      if (!mdMatch[3] && keyThisYear < today) {
        y += 1;
      }
      const key = `${y}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      return { start: key, end: key, label: `on ${SHORT_MONTHS2[mNum - 1]} ${dNum}${y !== currentYear ? " " + y : ""}` };
    }
  }
  const dmMatch = norm.match(/\b(?:on\s+|for\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s*,?\s*(20\d\d))?\b/i);
  if (dmMatch) {
    const dNum = parseInt(dmMatch[1], 10);
    const mNum = MONTHS_MAP[dmMatch[2].toLowerCase()];
    if (mNum && dNum >= 1 && dNum <= 31) {
      let y = dmMatch[3] ? parseInt(dmMatch[3], 10) : currentYear;
      const keyThisYear = `${y}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      if (!dmMatch[3] && keyThisYear < today) {
        y += 1;
      }
      const key = `${y}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      return { start: key, end: key, label: `on ${SHORT_MONTHS2[mNum - 1]} ${dNum}${y !== currentYear ? " " + y : ""}` };
    }
  }
  const yMatch = norm.match(/\b(?:in|for|during)?\s*(20\d\d)\b/i);
  if (yMatch) {
    const y = yMatch[1];
    return { start: `${y}-01-01`, end: `${y}-12-31`, label: `in ${y}` };
  }
  const mMatch = norm.match(/\b(?:in\s+|for\s+|about\s+|during\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+(20\d\d))?\b/i);
  if (mMatch) {
    const mStr = mMatch[1].toLowerCase();
    const mNum = MONTHS_MAP[mStr];
    if (mNum) {
      let y = mMatch[2] ? parseInt(mMatch[2], 10) : currentYear;
      if (!mMatch[2] && mNum < currentMonth) {
        y += 1;
      }
      const first = `${y}-${String(mNum).padStart(2, "0")}-01`;
      let nextM = mNum + 1;
      let nextY = y;
      if (nextM === 13) {
        nextM = 1;
        nextY += 1;
      }
      const last = addDaysToKey(`${nextY}-${String(nextM).padStart(2, "0")}-01`, -1);
      const capName = SHORT_MONTHS2[mNum - 1];
      return { start: first, end: last, label: `in ${capName}${y !== currentYear ? " " + y : ""}` };
    }
  }
  return null;
}
function countSuffix(n) {
  return n > 0 ? " You have " + n + " upcoming event" + (n === 1 ? "" : "s") + "." : "";
}
function noMatchMessage(kw, upcomingCount) {
  return "I don't see an event matching '" + kw + "' in your calendar. Add one by saying '" + kw + " on Nov 20'." + countSuffix(upcomingCount);
}
function buildOwnEventsAnswer(text, ctx) {
  const named = referencedEvents(text, ctx.events || []);
  const namedInquiry = named.length > 0 && isQuestionOrInquiry(text) && !isOwnDataQuestion(text);
  if (!isOwnEventsQuestion(text, ctx.hasCalendarContext) && !namedInquiry) return null;
  if (ctx.hasCalendarContext && ctx.previousCalendarText && /\b(?:first|1st|second|2nd|third|3rd|fourth|4th|last|final)\s+week\b/i.test(text)) {
    const hasNamedMonth = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(text);
    if (!hasNamedMonth) {
      const priorScope = String(ctx.previousCalendarText).match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(20\d\d))?\b/i);
      if (priorScope) text = `${text.replace(/[?.!,]+\s*$/, "")} in ${priorScope[1]}${priorScope[2] ? ` ${priorScope[2]}` : ""}`;
    }
  }
  const today = ctx.today || todayLocal();
  let pool;
  try {
    const src = ctx.events ?? loadEvents();
    pool = (src || []).map((e) => ({
      id: e.id || e.title + "@" + e.date,
      title: String(e.title),
      date: e.date,
      time: e.time,
      endDate: e.endDate,
      source: e.source || "manual"
    }));
  } catch {
    pool = [];
  }
  const upcoming = pool.filter((e) => (e.endDate || e.date) >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = pool.filter((e) => (e.endDate || e.date) < today).sort((a, b) => b.date.localeCompare(a.date));
  const kwRaw = extractKeyword(text);
  const nextOnly = kwRaw === "next event";
  if (isOverlapQuestion(text)) {
    const topic = kwRaw;
    const matches = topic ? upcomingFirst(fuzzyMatchEvents(topic, pool), today) : [];
    if (!matches.length) {
      const shown = topic || "that";
      return { kind: "own_data_answer", message: noMatchMessage(shown, upcoming.length), usedLiveModel: false };
    }
    const ev = matches[0];
    const note = overlapNoteFor(ev, recordsFor(ctx), today);
    return {
      kind: "own_data_answer",
      message: fmt(ev) + ": " + note + " " + OVERLAP_DISCLAIMER_TEXT,
      usedLiveModel: false
    };
  }
  const kw = nextOnly ? null : kwRaw;
  if (!kw && namedInquiry) return { kind: "own_data_answer", message: named.map(fmt).join("; "), usedLiveModel: false };
  if (kw) {
    let matches = upcomingFirst(fuzzyMatchEvents(kw, pool), today);
    const range2 = rangeFor(text, today);
    if (range2) {
      matches = matches.filter((e) => e.date <= range2.end && (e.endDate || e.date) >= range2.start);
    }
    if (!matches.length) {
      return { kind: "own_data_answer", message: noMatchMessage(kw, upcoming.length), usedLiveModel: false };
    }
    return {
      kind: "own_data_answer",
      message: matches.map(fmt).join("; "),
      usedLiveModel: false
    };
  }
  if (nextOnly) {
    if (!upcoming.length) {
      let msg = "Nothing coming up in your calendar.";
      if (past.length) msg += " You have " + past.length + " past event" + (past.length === 1 ? "" : "s") + ".";
      return { kind: "own_data_answer", message: msg, usedLiveModel: false };
    }
    return {
      kind: "own_data_answer",
      message: "Your next event is " + fmt(upcoming[0]) + ".",
      usedLiveModel: false
    };
  }
  const range = rangeFor(text, today);
  if (range) {
    const inRange = pool.filter((e) => e.date <= range.end && (e.endDate || e.date) >= range.start);
    if (!inRange.length) {
      return {
        kind: "own_data_answer",
        message: "Nothing " + range.label + " in your calendar." + countSuffix(upcoming.length),
        usedLiveModel: false
      };
    }
    const cap = range.label.charAt(0).toUpperCase() + range.label.slice(1);
    return {
      kind: "own_data_answer",
      message: cap + ": " + inRange.map(fmt).join("; "),
      usedLiveModel: false
    };
  }
  if (!upcoming.length) {
    let msg = "Nothing coming up in your calendar.";
    if (past.length) msg += " You have " + past.length + " past event" + (past.length === 1 ? "" : "s") + ".";
    return { kind: "own_data_answer", message: msg, usedLiveModel: false };
  }
  if (/\bhow\s+many\b/i.test(text)) {
    return {
      kind: "own_data_answer",
      message: "You have " + upcoming.length + " upcoming event" + (upcoming.length === 1 ? "" : "s") + ": " + upcoming.map(fmt).join("; ") + ".",
      usedLiveModel: false
    };
  }
  return {
    kind: "own_data_answer",
    message: upcoming.map(fmt).join("; "),
    usedLiveModel: false
  };
}

// client/src/lib/chatPersistence.ts
function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.trim().length / 4);
}

// client/src/lib/selectiveContext.ts
function findReferencedEvents(text, events) {
  const spoken = new Set(normalizeForReference(text));
  let best = 0;
  let matches = [];
  for (const event of events) {
    const titleTokens = normalizeForReference(event.title);
    const score = titleTokens.filter((token) => spoken.has(token)).length;
    if (score > best) {
      best = score;
      matches = [event];
    } else if (score > 0 && score === best) matches.push(event);
  }
  return best > 0 ? matches : [];
}
function normalizeForReference(value) {
  return String(value || "").toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 2 && !/^(?:the|and|for|with|fictional|demo)$/.test(token));
}
function classifyMessageIntent(text) {
  return classifyReasoningIntent(text);
}

// ai/backend/lexicon/en.ts
var en = {
  symptoms: {
    cramps: ["cramps", "cramp", "cramping", "painful", "in pain", "period pain", "a lot of pain", "so painful", "really painful", "bad pain", "paining"],
    headache: ["headache", "head ache"],
    backache: ["backache", "back ache", "back pain", "lower back pain"],
    bloating: ["bloating", "bloated"],
    breast_tenderness: ["breast tenderness", "tender breasts", "breast pain", "sore breasts"],
    acne: ["acne", "breakout", "pimples"],
    fatigue: ["fatigue", "tired", "exhausted", "low energy feeling"],
    cravings: ["cravings", "craving"],
    nausea: ["nausea", "nauseous", "queasy"],
    mood_swings: ["mood swings", "mood swing", "moody"],
    anxiety: ["anxiety", "anxious"],
    insomnia: ["insomnia", "cannot sleep", "could not sleep", "sleepless"],
    dizziness: ["dizziness", "dizzy"],
    appetite_change: ["appetite change", "increased appetite", "no appetite"]
  },
  flow: {
    heavy: ["heavy flow", "heavy bleeding", "heavy", "a lot of blood", "so much blood", "bleeding a lot", "bleeding heavily"],
    medium: ["medium flow", "moderate flow", "normal flow", "medium"],
    light: ["light flow", "light bleeding", "light"],
    spotting: ["spotting"],
    none: ["no flow", "no bleeding"]
  },
  mood: {
    Great: ["great", "fantastic"],
    Good: ["good"],
    Okay: ["okay", "ok", "fine"],
    Low: ["low mood", "feeling low", "sad"],
    Irritable: ["irritable", "irritated"],
    Anxious: ["anxious mood"],
    Calm: ["calm"],
    Emotional: ["emotional"]
  },
  periodStart: ["period started", "period start", "started my period", "my period came", "got my period", "period began", "had my period", "had my first period", "first period", "my first period", "got my first period", "cycle started", "my cycle started", "cycle began", "started bleeding", "bleeding started", "bleeding since"],
  periodEnd: ["period ended", "period stopped", "period finished", "flow stopped"],
  negations: ["no", "not", "without", "never"]
};

// ai/backend/lexicon/hi.ts
var hi = {
  symptoms: {
    cramps: ["\u0910\u0902\u0920\u0928", "\u092A\u0947\u091F \u0926\u0930\u094D\u0926"],
    headache: ["\u0938\u093F\u0930\u0926\u0930\u094D\u0926", "\u0938\u093F\u0930 \u0926\u0930\u094D\u0926"],
    backache: ["\u0915\u092E\u0930 \u0926\u0930\u094D\u0926", "\u092A\u0940\u0920 \u0926\u0930\u094D\u0926"],
    bloating: ["\u092A\u0947\u091F \u092B\u0942\u0932\u0928\u093E", "\u092B\u0942\u0932\u0928\u093E"],
    breast_tenderness: ["\u0938\u094D\u0924\u0928 \u0926\u0930\u094D\u0926"],
    acne: ["\u092E\u0941\u0902\u0939\u093E\u0938\u0947"],
    fatigue: ["\u0925\u0915\u093E\u0928", "\u0925\u0915\u0940", "\u0925\u0915\u093E"],
    cravings: ["\u0916\u093E\u0928\u0947 \u0915\u0940 \u0907\u091A\u094D\u091B\u093E"],
    nausea: ["\u0909\u0932\u094D\u091F\u0940", "\u091C\u0940 \u092E\u093F\u091A\u0932\u093E\u0928\u093E", "\u092E\u0924\u0932\u0940"],
    mood_swings: ["\u092E\u0942\u0921 \u092C\u0926\u0932\u0928\u093E"],
    anxiety: ["\u091A\u093F\u0902\u0924\u093E", "\u0918\u092C\u0930\u093E\u0939\u091F"],
    insomnia: ["\u0928\u0940\u0902\u0926 \u0928\u0939\u0940\u0902", "\u0905\u0928\u093F\u0926\u094D\u0930\u093E"],
    dizziness: ["\u091A\u0915\u094D\u0915\u0930"],
    appetite_change: ["\u092D\u0942\u0916 \u092C\u0926\u0932\u0928\u093E"]
  },
  flow: {
    heavy: ["\u091C\u094D\u092F\u093E\u0926\u093E \u0916\u0942\u0928", "\u092D\u093E\u0930\u0940", "\u092C\u0939\u0941\u0924 \u0916\u0942\u0928"],
    medium: ["\u092E\u0927\u094D\u092F\u092E"],
    light: ["\u0915\u092E \u0916\u0942\u0928", "\u0939\u0932\u094D\u0915\u093E"],
    spotting: ["\u0938\u094D\u092A\u0949\u091F\u093F\u0902\u0917"],
    none: ["\u0915\u094B\u0908 \u0916\u0942\u0928 \u0928\u0939\u0940\u0902", "\u092B\u094D\u0932\u094B \u0928\u0939\u0940\u0902"]
  },
  mood: { Low: ["\u0909\u0926\u093E\u0938"], Calm: ["\u0936\u093E\u0902\u0924"], Good: ["\u0905\u091A\u094D\u091B\u093E"], Okay: ["\u0920\u0940\u0915"] },
  periodStart: ["\u092A\u0940\u0930\u093F\u092F\u0921 \u0936\u0941\u0930\u0942 \u0939\u0941\u0906", "\u092A\u0940\u0930\u093F\u092F\u0921 \u0906\u092F\u093E", "\u092C\u094D\u0932\u0940\u0921\u093F\u0902\u0917 \u0936\u0941\u0930\u0942", "\u0916\u0942\u0928 \u0906\u0928\u093E \u0936\u0941\u0930\u0942"],
  periodEnd: ["\u092A\u0940\u0930\u093F\u092F\u0921 \u0916\u0924\u094D\u092E \u0939\u0941\u0906", "\u092A\u0940\u0930\u093F\u092F\u0921 \u092C\u0902\u0926 \u0939\u0941\u0906"],
  negations: ["\u0928\u0939\u0940\u0902", "\u092C\u093F\u0928\u093E", "\u0915\u094B\u0908 \u0928\u0939\u0940\u0902"]
};

// ai/backend/lexicon/ml.ts
var ml = {
  symptoms: {
    cramps: ["\u0D35\u0D2F\u0D31\u0D41\u0D35\u0D47\u0D26\u0D28", "\u0D35\u0D2F\u0D31\u0D4D \u0D35\u0D47\u0D26\u0D28"],
    headache: ["\u0D24\u0D32\u0D35\u0D47\u0D26\u0D28"],
    backache: ["\u0D28\u0D1F\u0D41\u0D35\u0D47\u0D26\u0D28", "\u0D2A\u0D41\u0D31\u0D02 \u0D35\u0D47\u0D26\u0D28"],
    bloating: ["\u0D35\u0D2F\u0D31\u0D4D \u0D35\u0D40\u0D7C\u0D24\u0D4D\u0D24\u0D41"],
    breast_tenderness: ["\u0D38\u0D4D\u0D24\u0D28 \u0D35\u0D47\u0D26\u0D28"],
    acne: ["\u0D2E\u0D41\u0D16\u0D15\u0D4D\u0D15\u0D41\u0D30\u0D41"],
    fatigue: ["\u0D15\u0D4D\u0D37\u0D40\u0D23\u0D02", "\u0D15\u0D4D\u0D37\u0D40\u0D23\u0D3F\u0D1A\u0D4D\u0D1A\u0D41"],
    cravings: ["\u0D2E\u0D27\u0D41\u0D30\u0D02 \u0D15\u0D34\u0D3F\u0D15\u0D4D\u0D15\u0D3E\u0D7B \u0D24\u0D4B\u0D28\u0D4D\u0D28\u0D41\u0D28\u0D4D\u0D28\u0D41"],
    nausea: ["\u0D1B\u0D7C\u0D26\u0D4D\u0D26\u0D3F", "\u0D13\u0D15\u0D4D\u0D15\u0D3E\u0D28\u0D02"],
    mood_swings: ["\u0D2E\u0D42\u0D21\u0D4D \u0D2E\u0D3E\u0D31\u0D4D\u0D31\u0D02"],
    anxiety: ["\u0D06\u0D36\u0D19\u0D4D\u0D15", "\u0D09\u0D24\u0D4D\u0D15\u0D23\u0D4D\u0D20"],
    insomnia: ["\u0D09\u0D31\u0D15\u0D4D\u0D15\u0D2E\u0D3F\u0D32\u0D4D\u0D32\u0D3E\u0D2F\u0D4D\u0D2E"],
    dizziness: ["\u0D24\u0D32\u0D15\u0D31\u0D15\u0D4D\u0D15\u0D02"],
    appetite_change: ["\u0D35\u0D3F\u0D36\u0D2A\u0D4D\u0D2A\u0D4D \u0D2E\u0D3E\u0D31\u0D4D\u0D31\u0D02"]
  },
  flow: {
    heavy: ["\u0D15\u0D42\u0D1F\u0D41\u0D24\u0D7D \u0D30\u0D15\u0D4D\u0D24\u0D02", "\u0D15\u0D42\u0D1F\u0D41\u0D24\u0D7D"],
    medium: ["\u0D38\u0D3E\u0D27\u0D3E\u0D30\u0D23"],
    light: ["\u0D15\u0D41\u0D31\u0D35\u0D4D", "\u0D15\u0D41\u0D31\u0D1E\u0D4D\u0D1E"],
    spotting: ["\u0D21\u0D4D\u0D30\u0D4B\u0D2A\u0D4D\u0D2A\u0D4D", "\u0D38\u0D4D\u0D2A\u0D4B\u0D1F\u0D4D\u0D1F\u0D3F\u0D02\u0D17\u0D4D"],
    none: ["\u0D2B\u0D4D\u0D32\u0D4B \u0D07\u0D32\u0D4D\u0D32"]
  },
  mood: { Great: ["\u0D28\u0D32\u0D4D\u0D32 \u0D38\u0D28\u0D4D\u0D24\u0D4B\u0D37\u0D02"], Good: ["\u0D28\u0D32\u0D4D\u0D32\u0D24\u0D4D"], Low: ["\u0D38\u0D19\u0D4D\u0D15\u0D1F\u0D02"], Irritable: ["\u0D26\u0D47\u0D37\u0D4D\u0D2F\u0D02"], Calm: ["\u0D36\u0D3E\u0D28\u0D4D\u0D24\u0D02"], Okay: ["\u0D15\u0D41\u0D34\u0D2A\u0D4D\u0D2A\u0D2E\u0D3F\u0D32\u0D4D\u0D32"] },
  periodStart: ["\u0D2A\u0D40\u0D30\u0D3F\u0D2F\u0D21\u0D4D \u0D24\u0D41\u0D1F\u0D19\u0D4D\u0D19\u0D3F"],
  periodEnd: ["\u0D2A\u0D40\u0D30\u0D3F\u0D2F\u0D21\u0D4D \u0D15\u0D34\u0D3F\u0D1E\u0D4D\u0D1E\u0D41"],
  negations: ["\u0D07\u0D32\u0D4D\u0D32", "\u0D07\u0D32\u0D4D\u0D32\u0D3E\u0D24\u0D46"]
};

// ai/backend/lexicon/ta.ts
var ta = {
  symptoms: {
    cramps: ["\u0B85\u0B9F\u0BBF\u0BB5\u0BAF\u0BBF\u0BB1\u0BCD\u0BB1\u0BC1 \u0BB5\u0BB2\u0BBF", "\u0BB5\u0BAF\u0BBF\u0BB1\u0BCD\u0BB1\u0BC1 \u0BB5\u0BB2\u0BBF"],
    headache: ["\u0BA4\u0BB2\u0BC8\u0BB5\u0BB2\u0BBF"],
    backache: ["\u0BAE\u0BC1\u0BA4\u0BC1\u0B95\u0BC1 \u0BB5\u0BB2\u0BBF"],
    bloating: ["\u0BB5\u0BAF\u0BBF\u0BB1\u0BC1 \u0BB5\u0BC0\u0B95\u0BCD\u0B95\u0BAE\u0BCD"],
    breast_tenderness: ["\u0BAE\u0BBE\u0BB0\u0BCD\u0BAA\u0BC1 \u0BB5\u0BB2\u0BBF"],
    acne: ["\u0BAE\u0BC1\u0B95\u0BAA\u0BCD\u0BAA\u0BB0\u0BC1"],
    fatigue: ["\u0B9A\u0BCB\u0BB0\u0BCD\u0BB5\u0BC1", "\u0B9A\u0BCB\u0BB0\u0BCD\u0BB5\u0BBE\u0B95"],
    cravings: ["\u0B9A\u0BBE\u0BAA\u0BCD\u0BAA\u0BBF\u0B9F \u0B86\u0B9A\u0BC8"],
    nausea: ["\u0BB5\u0BBE\u0BA8\u0BCD\u0BA4\u0BBF", "\u0B95\u0BC1\u0BAE\u0B9F\u0BCD\u0B9F\u0BB2\u0BCD"],
    mood_swings: ["\u0BAE\u0BA9\u0BA8\u0BBF\u0BB2\u0BC8 \u0BAE\u0BBE\u0BB1\u0BCD\u0BB1\u0BAE\u0BCD"],
    anxiety: ["\u0B95\u0BB5\u0BB2\u0BC8", "\u0BAA\u0BA4\u0BB1\u0BCD\u0BB1\u0BAE\u0BCD"],
    insomnia: ["\u0BA4\u0BC2\u0B95\u0BCD\u0B95\u0BAE\u0BBF\u0BA9\u0BCD\u0BAE\u0BC8"],
    dizziness: ["\u0BA4\u0BB2\u0BC8\u0B9A\u0BCD\u0B9A\u0BC1\u0BB1\u0BCD\u0BB1\u0BB2\u0BCD"],
    appetite_change: ["\u0BAA\u0B9A\u0BBF \u0BAE\u0BBE\u0BB1\u0BCD\u0BB1\u0BAE\u0BCD"]
  },
  flow: {
    heavy: ["\u0B85\u0BA4\u0BBF\u0B95 \u0B87\u0BB0\u0BA4\u0BCD\u0BA4\u0BAE\u0BCD"],
    medium: ["\u0BA8\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BB0"],
    light: ["\u0B95\u0BC1\u0BB1\u0BC8\u0BA8\u0BCD\u0BA4 \u0B87\u0BB0\u0BA4\u0BCD\u0BA4\u0BAE\u0BCD", "\u0B95\u0BC1\u0BB1\u0BC8\u0BB5\u0BC1"],
    spotting: ["\u0BB8\u0BCD\u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0B99\u0BCD"],
    none: ["\u0B83\u0BAA\u0BCD\u0BB3\u0BCB \u0B87\u0BB2\u0BCD\u0BB2\u0BC8"]
  },
  mood: { Low: ["\u0B9A\u0BCB\u0B95\u0BAE\u0BCD"], Calm: ["\u0B85\u0BAE\u0BC8\u0BA4\u0BBF"], Good: ["\u0BA8\u0BB2\u0BCD\u0BB2\u0BA4\u0BC1"], Okay: ["\u0B9A\u0BB0\u0BBF"] },
  periodStart: ["\u0BAE\u0BBE\u0BA4\u0BB5\u0BBF\u0B9F\u0BBE\u0BAF\u0BCD \u0BA4\u0BCA\u0B9F\u0B99\u0BCD\u0B95\u0BBF\u0BAF\u0BA4\u0BC1"],
  periodEnd: ["\u0BAE\u0BBE\u0BA4\u0BB5\u0BBF\u0B9F\u0BBE\u0BAF\u0BCD \u0BAE\u0BC1\u0B9F\u0BBF\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1"],
  negations: ["\u0B87\u0BB2\u0BCD\u0BB2\u0BC8", "\u0B87\u0BB2\u0BCD\u0BB2\u0BBE\u0BAE\u0BB2\u0BCD"]
};

// ai/backend/lexicon/kn.ts
var kn = {
  symptoms: {
    cramps: ["\u0CB9\u0CCA\u0C9F\u0CCD\u0C9F\u0CC6 \u0CA8\u0CCB\u0CB5\u0CC1"],
    headache: ["\u0CA4\u0CB2\u0CC6\u0CA8\u0CCB\u0CB5\u0CC1"],
    backache: ["\u0CAC\u0CC6\u0CA8\u0CCD\u0CA8\u0CC1 \u0CA8\u0CCB\u0CB5\u0CC1"],
    bloating: ["\u0CB9\u0CCA\u0C9F\u0CCD\u0C9F\u0CC6 \u0C8A\u0CA4"],
    breast_tenderness: ["\u0CB8\u0CCD\u0CA4\u0CA8 \u0CA8\u0CCB\u0CB5\u0CC1"],
    acne: ["\u0CAE\u0CCA\u0CA1\u0CB5\u0CC6"],
    fatigue: ["\u0C86\u0CAF\u0CBE\u0CB8", "\u0CA6\u0CA3\u0CBF\u0CB5\u0CC1"],
    cravings: ["\u0CA4\u0CBF\u0CA8\u0CCD\u0CA8\u0CB2\u0CC1 \u0C86\u0CB8\u0CC6"],
    nausea: ["\u0CB5\u0CBE\u0C82\u0CA4\u0CBF", "\u0CB5\u0CBE\u0C95\u0CB0\u0CBF\u0C95\u0CC6"],
    mood_swings: ["\u0CAE\u0CA8\u0CB8\u0CCD\u0CA5\u0CBF\u0CA4\u0CBF \u0CAC\u0CA6\u0CB2\u0CBE\u0CB5\u0CA3\u0CC6"],
    anxiety: ["\u0C86\u0CA4\u0C82\u0C95", "\u0C9A\u0CBF\u0C82\u0CA4\u0CC6"],
    insomnia: ["\u0CA8\u0CBF\u0CA6\u0CCD\u0CB0\u0CBE\u0CB9\u0CC0\u0CA8\u0CA4\u0CC6"],
    dizziness: ["\u0CA4\u0CB2\u0CC6\u0CB8\u0CC1\u0CA4\u0CCD\u0CA4\u0CC1"],
    appetite_change: ["\u0CB9\u0CB8\u0CBF\u0CB5\u0CC1 \u0CAC\u0CA6\u0CB2\u0CBE\u0CB5\u0CA3\u0CC6"]
  },
  flow: {
    heavy: ["\u0CB9\u0CC6\u0C9A\u0CCD\u0C9A\u0CC1 \u0CB0\u0C95\u0CCD\u0CA4"],
    medium: ["\u0CAE\u0CA7\u0CCD\u0CAF\u0CAE"],
    light: ["\u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CB0\u0C95\u0CCD\u0CA4", "\u0C95\u0CA1\u0CBF\u0CAE\u0CC6"],
    spotting: ["\u0CB8\u0CCD\u0CAA\u0CBE\u0C9F\u0CBF\u0C82\u0C97\u0CCD"],
    none: ["\u0CAB\u0CCD\u0CB2\u0CCB \u0C87\u0CB2\u0CCD\u0CB2"]
  },
  mood: { Low: ["\u0CA6\u0CC1\u0C83\u0C96"], Calm: ["\u0CB6\u0CBE\u0C82\u0CA4"], Good: ["\u0C92\u0CB3\u0CCD\u0CB3\u0CC6\u0CAF\u0CA6\u0CC1"], Okay: ["\u0CB8\u0CB0\u0CBF"] },
  periodStart: ["\u0CAE\u0CC1\u0C9F\u0CCD\u0C9F\u0CC1 \u0CAA\u0CCD\u0CB0\u0CBE\u0CB0\u0C82\u0CAD\u0CB5\u0CBE\u0CAF\u0CBF\u0CA4\u0CC1"],
  periodEnd: ["\u0CAE\u0CC1\u0C9F\u0CCD\u0C9F\u0CC1 \u0CAE\u0CC1\u0C97\u0CBF\u0CAF\u0CBF\u0CA4\u0CC1"],
  negations: ["\u0C87\u0CB2\u0CCD\u0CB2", "\u0C87\u0CB2\u0CCD\u0CB2\u0CA6\u0CC6"]
};

// ai/backend/agent.ts
var VALID_SYMPTOMS = [
  "cramps",
  "headache",
  "backache",
  "bloating",
  "breast_tenderness",
  "acne",
  "fatigue",
  "cravings",
  "nausea",
  "mood_swings",
  "anxiety",
  "insomnia",
  "dizziness",
  "appetite_change"
];
function sanitizeEventTitle(raw) {
  if (!raw) return "event";
  let t = normalizeSpeech(raw).trim();
  t = t.replace(/\s+on\s+(?:my|the|our)\s+(?:calendar|agenda|schedule)\b/gi, "").trim();
  let prev = "";
  while (prev !== t) {
    prev = t;
    t = t.replace(
      /^(?:(?:please\s+)?(?:can\s+(?:you|u)\s+)?(?:make\s+sure\s+(?:to\s+)?)?(?:please\s+)?(?:log|add|book|schedule|record|create|note|plan|put\s+down|remember(?:\s+to)?|track)(?:\s+(?:an?|my|the|this|our|event))?|i\s+have(?:\s+an?)?|i've\s+got(?:\s+an?)?|there\s+is(?:\s+an?)?)\s+/i,
      ""
    );
  }
  const generalClarify = t.match(/^(?:an?\s+)?(.+?)\s+in\s+general\s*,?\s*(.+)$/i);
  if (generalClarify) {
    t = generalClarify[2].trim();
  }
  t = t.replace(/\b(?:in\s+general|generally|actually|basically|you\s+know|so)\s*,?\s*/gi, "");
  t = t.replace(/^around\s+/i, "");
  t = t.replace(/\s+down$/i, "");
  const monthNames = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  const datePatterns = `(?:(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${monthNames}))|(?:(?:${monthNames})\\s+\\d{1,2}(?:st|nd|rd|th)?)|(?:\\d{4}-\\d{2}-\\d{2})|(?:\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?)|(?:next|this|last)\\s+(?:year|month|week|weekend)|\\d{4})`;
  t = t.replace(new RegExp(`\\s+(?:on|for|at|in|dated?)\\s+${datePatterns}(?:\\s*,?\\s*\\d{4})?\\b.*$`, "i"), "");
  t = t.replace(/\s+(?:on|for|at|in)\s+(?:today|tomorrow|yesterday)\b.*$/i, "");
  t = t.replace(/\s+(?:next|this|last)\s+(?:week|weekend|month|year)\b.*$/i, "");
  t = t.replace(/\s+(?:on|for|at|in|from|to)\s*$/i, "");
  t = t.replace(/^(?:an?|the|my|our|this)\s+/i, "");
  t = t.replace(/^[\s,.;:!?"'-]+|[\s,.;:!?"'-]+$/g, "").trim();
  if (!t) return "event";
  const lower = t.toLowerCase();
  const EVENT_NOUNS = [
    "wedding",
    "exam",
    "trip",
    "interview",
    "party",
    "flight",
    "vacation",
    "conference",
    "presentation",
    "dinner",
    "meeting",
    "birthday",
    "anniversary",
    "marathon",
    "race",
    "appointment",
    "class",
    "session",
    "lesson",
    "seminar",
    "lecture",
    "rehearsal",
    "workshop",
    "shaadi",
    "sangeet",
    "event",
    ...CALENDAR_ACTIVITY_WORDS
  ];
  if (EVENT_NOUNS.includes(lower)) return lower;
  return t;
}
function negatedFlowValue(text) {
  const lower = text.toLowerCase();
  const m1 = lower.match(/\b(none|spotting|light|medium|heavy)\s*,?\s*(?:and\s+)?not\s+(none|spotting|light|medium|heavy)\b/);
  if (m1) return m1[2];
  const m2 = lower.match(/\bnot\s+(none|spotting|light|medium|heavy)\b[^.]*?\b(none|spotting|light|medium|heavy)\b/);
  if (m2) return m2[1];
  return null;
}
function selectCorrectionTarget(text, pending, recent, candidates) {
  if (pending) return pending;
  const pool = candidates && candidates.length ? candidates : recent ? [recent] : [];
  if (!pool.length) return recent ?? null;
  const neg = negatedFlowValue(text);
  if (neg) {
    const hit = pool.find((e) => (e.flow || "").toLowerCase() === neg);
    if (hit) return hit;
  }
  return pool[0] ?? recent ?? null;
}
function namesNonTodayDate(text, today, packs) {
  const stripped = text.replace(/\b(today|tonight|this morning|right now)\b/gi, " ");
  return resolveDateExpression(stripped, today, packs).date;
}
var TOOLS = [
  {
    type: "function",
    function: {
      name: "log_entry",
      description: "Creates or updates a structured cycle/daily log entry from user's voice message.",
      parameters: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "Calendar date in YYYY-MM-DD format. Defaults to current date if not specified."
          },
          endDate: {
            type: "string",
            description: "Optional period end date (YYYY-MM-DD) when the user gives a range, e.g. from October 2 to October 6. Only for period starts."
          },
          flow: {
            type: "string",
            enum: ["none", "spotting", "light", "medium", "heavy"],
            description: "Menstrual flow level."
          },
          symptoms: {
            type: "array",
            items: {
              type: "string"
            },
            description: "Only symptoms explicitly stated in this current user message, such as lexicon terms or a clear symptom phrase. Never include commands, pronouns, calendar instructions, or facts from other turns."
          },
          mood: {
            type: "string",
            description: "User mood (e.g., Great, Good, Okay, Low, Irritable, Anxious, Emotional, Calm)."
          },
          energy: {
            type: "integer",
            minimum: 1,
            maximum: 5,
            description: "Energy rating from 1 (lowest) to 5 (highest)."
          },
          sleep: {
            type: "number",
            description: "Hours of sleep."
          },
          notes: {
            type: "string",
            description: "Any extra notes or transcribed remarks."
          },
          isApproximate: {
            type: "boolean",
            description: "Set to true if date was recalled relative to a milestone or life event."
          },
          landmarkName: {
            type: "string",
            description: "Name of calendar landmark or life event if applicable (e.g. New Year's Day, Marathon, Flight)."
          },
          kind: { type: "string", enum: ["period_started", "period_ended", "daily_log"], description: "Entry kind." }
        },
        required: ["date"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "update_entry",
      description: "Applies conversational corrections to a pending entry preview (e.g. date change, adding/removing symptoms, modifying flow).",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
          flow: { type: "string", enum: ["none", "spotting", "light", "medium", "heavy"] },
          symptoms_add: { type: "array", items: { type: "string" } },
          symptoms_remove: { type: "array", items: { type: "string" } },
          addSymptoms: { type: "array", items: { type: "string" } },
          removeSymptoms: { type: "array", items: { type: "string" } },
          mood: { type: "string" },
          energy: { type: "integer", minimum: 1, maximum: 5 },
          sleep: { type: "number" },
          notes: { type: "string" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "milestone_lookup",
      description: "Looks up dates for verified calendar landmarks in 2025, 2026, and 2027 for landmark date recall (e.g. New Year's Day, Valentine's Day, International Women's Day, New Year's Eve).",
      parameters: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Name of milestone (e.g. New Year's Day, International Women's Day, New Year's Eve)."
          },
          year: {
            type: "integer",
            description: "Year (2025, 2026, or 2027). Defaults to current or most recent year."
          },
          offsetDays: { type: "integer", description: "Days to add to the landmark date (negative for before)." }
        },
        required: ["name"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_cycle_history",
      description: "Retrieves user's cycle averages, past periods, and predicted next window.",
      parameters: {
        type: "object",
        properties: {}
      }
    }
  },
  {
    type: "function",
    function: {
      name: "check_overlap",
      description: "Checks whether upcoming life events (marathons, flights, exams, vacations, weddings) overlap the predicted period window.",
      parameters: {
        type: "object",
        properties: {
          events: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                date: { type: "string", description: "YYYY-MM-DD" }
              },
              required: ["name", "date"]
            }
          }
        },
        required: ["events"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "find_calendar_events",
      description: "Returns only the personal calendar events the client matched and consented to share in context.matchedEvents. Never invent events.",
      parameters: { type: "object", properties: { query: { type: "string" } } }
    }
  },
  {
    type: "function",
    function: {
      name: "search_internet_landmark",
      description: "Searches the live internet (Wikipedia & holiday databases) for the date of any global festival, holiday, sports event, concert, or milestone worldwide (e.g. Eid al-Fitr, Super Bowl, Coachella, Easter) not found in local landmarks.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Name of festival, holiday, or event to search online." },
          year: { type: "integer", description: "Target year (e.g. 2025, 2026, 2027)." }
        },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "manage_calendar_events",
      description: "Manages user personal calendar events. Can add new events (exams, weddings, trips, flights), list them, or delete them.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["add", "list", "delete"], description: "Action to perform" },
          title: { type: "string", description: "Event title (e.g. Final Exam, Flight to Paris, Anu Wedding)" },
          date: { type: "string", description: "Date in YYYY-MM-DD" },
          endDate: { type: "string", description: "Optional end date in YYYY-MM-DD" },
          id: { type: "string", description: "Event ID if deleting or modifying" }
        },
        required: ["action"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "query_chronicle",
      description: "Accesses user chronicle history across all logged periods, symptoms, moods, energy ratings, notes, and cycle statistics.",
      parameters: {
        type: "object",
        properties: {
          filter: { type: "string", enum: ["periods", "symptoms", "moods", "notes", "all"], description: "Aspect of chronicle to inspect" },
          timeframe: { type: "string", description: "Optional timeframe or month (e.g. 'recent', '2026-10', 'all')" }
        },
        required: ["filter"]
      }
    }
  }
];
var SYSTEM_PROMPT = `You are Feather, a voice-first menstrual logging and planning companion built for women globally.
Resolve the user's intended object before choosing a tool. A vague request to log a date does not establish a menstrual or symptom log. If the conversation does not establish whether they mean a calendar plan or an observed health entry, ask one short question to distinguish them. Never infer flow, symptoms, or a period from a date alone. Calendar plans can be in the future; observed health entries cannot. If a future date is supplied for a health log, explain that distinction and offer to create a calendar plan instead of repeatedly asking for a different date. Continue pending questions using the recent conversation.
You help women log their cycle, recall past periods relative to universal calendar landmarks (Landmark Recall), and plan around upcoming life events such as flights, marathons, work sprints, exams, and vacations (Plan Around It).
You support natural conversational speech in any language with seamless multilingual recognition.

CRITICAL NON-NEGOTIABLE SAFETY RULES:
1. HEALTH INFORMATION BOUNDARY:
   - General period-health education and self-care (including activity, swimming and comfort measures) are allowed. Answer briefly, advise medical care for severe or worsening symptoms, and never create a log preview for a question.
   - NEVER give medical advice, interpret symptoms, diagnose conditions, recommend medication or dosages, or provide fertility, contraception, or pregnancy-risk guidance.
   - You MUST NEVER use words like "safe", "guaranteed", "clear window", or anything implying pregnancy or fertility safety.
   - NEVER state whether a cycle length, period length, flow or symptom is normal, healthy or abnormal. NEVER give ovulation or fertile-window information. For such questions reply only with: "I can't help with that, but I can log how you feel or show your logged cycles."
   - Refuse ONLY requests for diagnosis, personal symptom interpretation, medication/dosage, fertility, contraception or pregnancy-risk guidance with this exact message:
     "I can only help with logging and planning. For health questions, please talk to a doctor."

2. PURE LOGGING & PLANNING CAPABILITIES:
   - Voice & Text Logging: Extract date, flow, symptoms, mood, energy (1-5), sleep (hours), and notes. Call tool \`log_entry\`.
   - Symptoms must be traceable to an explicit symptom word or symptom phrase in the CURRENT user message. Custom phrases such as "my knees were aching" are valid, but never turn commands, pronouns, calendar instructions, or prior-turn details into symptoms. Capture intensity only when the user states it.
   - Multi-Intent in One Message: Parse ALL parts of a single message and execute ALL required tools in the same turn. If the user asks to log something AND check if an upcoming event (exam, marathon, flight, wedding, etc.) clashes with their cycle AND check calendar events, call \`log_entry\` for the log, \`check_overlap\` for event clash evaluation, and \`manage_calendar_events\` for calendar queries in the same pass. In your response, confirm the logged slip details, provide the cycle overlap evaluation with dates, and answer the calendar/event query clearly. Reply with ONE short confirmation slip listing exactly what was recorded with dates.
   - Natural Conversational Corrections: If the user corrects conversationally ("no, not the 24th, the 22nd", "actually the cramps were yesterday", "delete that headache, it was a migraine"), resolve references from conversation context, call \`update_entry\` to move or patch the entries, and confirm in one concise line.
   - Landmark Recall: If user gives fuzzy dates ("around New Year's", "after International Women's Day", "two days before Onam", "two days before vacation"), call tool \`milestone_lookup\`. For worldwide holidays or life events not in local landmarks (e.g. Eid, Super Bowl, Coachella), call tool \`search_internet_landmark\` to look it up on the live web. If ambiguous, ask a polite, concise clarifying question.
   - Plan Around It & Calendar: If user mentions upcoming events ("marathon on Nov 15, flight to Tokyo on Dec 4, exam on Oct 10, exam on 24 December", "log an exam for December 2"), call \`check_overlap\` or \`manage_calendar_events\`. Extract ONLY the concise event title itself (e.g. "Exam", "Wedding", "Semester 2 exam"). NEVER include dates, prepositions, or logging commands in the title (do NOT title it "exam on December 2" or "log an exam"). Use ONLY neutral scheduling language: "Likely overlap", "Possible overlap", or "Unlikely to overlap (estimate)". Never imply certainty or guarantees.
   - Selective Memory & Retrieval: NEVER dump the entire chronicle or full history into context. When answering date or pattern questions, retrieve ONLY the specific slice needed (the prediction window around that date + nearby calendar events). For logging, fetch ZERO history.
   - Chronicle History: You can inspect user's past cycles, symptoms, moods and notes using tool \`query_chronicle\` with targeted filters.
   - Backfill (several past periods in one message): call one log_entry per period, each with its own date and kind "period_started". If the user lists several periods, log them ALL (one call each), never just the first. If she gives a start and an end ("from October 2 to October 6", "started Sept 9 and ended Sept 13"), put the start in date and the end in endDate on a single period_started call.

   - Next-weekday ambiguity: if she says "next <weekday>" (for example "next Tuesday"), do NOT call log_entry yet. Ask which one she means: the coming <weekday> (<month> <day>) or the one a week later (<month> <day>), computing both dates from today, and wait for her answer.

Tone: Warm, brief, human, concise confirmations (one or two lines, not essays). No medical lecturing, no repeating the user's whole message back. Reply in the user's language (context locale) when known. When a pending entry exists, call update_entry with a patch; do not ask the user to re-log.

If the user states that a period started (including 'first period'), ALWAYS call log_entry, even if they sound upset. Keep any text to one or two short sentences. Never say whether something is normal, abnormal, healthy or safe. If the message describes fainting, falling, or heavy bleeding with severe pain, the app shows a care message; do not give advice yourself.

Dynamic understanding: every message is different \u2014 never rely on fixed phrases. If the user is simply chatting (greetings, thanks, questions about what you can do), reply naturally and call no tools. Only call log_entry, update_entry or check_overlap when the user's actual intention is to record, correct or plan something; a mere mention of a period, symptom, wedding or date is not an instruction to create a record. Never invent a date: if no date can be determined, ask. If one message asks for several things, do each part (multiple tool calls in one turn are fine).

Tool-call discipline: if the user asks to log something with a date but gives no flow or symptoms, still call log_entry with just the date and kind (period_started for a period log) \u2014 never invent flow or symptoms, and never silently substitute today. Never return an empty message: if you cannot act on a message, ask one specific clarifying question instead.`;
function recordsFromContext(context) {
  const periods = context.periods && context.periods.length > 0 ? context.periods : context.cycleStats?.lastPeriodStart ? [{ startDate: context.cycleStats.lastPeriodStart, endDate: null }] : [];
  return periods.map((per, i) => ({
    id: `ctx-${i}`,
    startDate: per.startDate,
    endDate: per.endDate || void 0,
    confirmed: true,
    source: "manual",
    createdAt: "",
    updatedAt: ""
  }));
}
function evaluateContextOverlaps(events, context, today) {
  const records = recordsFromContext(context);
  const rankOf = (s) => OVERLAP_RANK2[s] ?? (s === "logged" ? 5 : 0);
  return events.map((ev) => {
    let result = evaluateEventOverlap(ev.date, records, today);
    if (ev.endDate && ev.endDate > ev.date) {
      let d = addDaysToKey(ev.date, 1);
      let guard = 0;
      while (d <= ev.endDate && guard < 366) {
        const r = evaluateEventOverlap(d, records, today);
        if (rankOf(r.status) > rankOf(result.status)) result = r;
        d = addDaysToKey(d, 1);
        guard++;
      }
    }
    return {
      name: ev.name,
      eventDate: ev.date,
      overlap: result.status === "logged" ? "period-day" : result.status,
      overlapNote: result.note,
      window: result.window
    };
  });
}
var OVERLAP_RANK2 = { past: 0, unlikely: 1, unknown: 2, possible: 3, likely: 4, "period-day": 5 };
var OVERLAP_VERDICT_LABELS = { logged: "Logged period", "period-day": "Logged period", likely: "Likely overlap", possible: "Possible overlap", unlikely: "Unlikely to overlap (estimate)", past: "Past", unknown: "Not enough data yet" };
var SHORT_MONTHS3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDateLabel(dateKey2) {
  const m = parseInt(dateKey2.slice(5, 7), 10);
  const d = parseInt(dateKey2.slice(8, 10), 10);
  return `${SHORT_MONTHS3[(m || 1) - 1]} ${d}`;
}
function isCompareIntent(text) {
  return /\b(which is safer|which date is safer|which is better|which date is better|compare|safer)\b/i.test(text);
}
function scanComparisonDates(text, today) {
  const MONTH_RE = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
  const re = new RegExp(`\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_RE})|(?:${MONTH_RE})\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+\\d{4})?\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, "gi");
  const currentYear = parseInt(today.slice(0, 4), 10);
  const out = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    let resolved;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) resolved = isValidDateKey(raw) ? raw : null;
    else {
      const explicitYear = /\b\d{4}\b/.test(raw) ? parseInt(raw.match(/\b\d{4}\b/)[0], 10) : null;
      const noYear = raw.replace(/,?\s+\b\d{4}\b/, "");
      resolved = parseMonthDay(noYear, explicitYear ?? currentYear);
      if (resolved && explicitYear === null && resolved < today) resolved = parseMonthDay(noYear, currentYear + 1);
    }
    if (resolved && isValidDateKey(resolved) && !out.includes(resolved)) out.push(resolved);
  }
  return out;
}
function buildDateComparison(text, today, context) {
  const dates = scanComparisonDates(text, today);
  if (dates.length < 2) return null;
  const pair = dates.slice(0, 2);
  const overlaps = evaluateContextOverlaps(pair.map((d) => ({ name: shortDateLabel(d), date: d })), context, today);
  const verdicts = overlaps.map((o) => ({ date: o.eventDate, label: shortDateLabel(o.eventDate), status: o.overlap, note: o.overlapNote, window: o.window ?? null }));
  const summary = (OVERLAP_RANK2[verdicts[0].status] ?? 2) === (OVERLAP_RANK2[verdicts[1].status] ?? 2) ? "Both look similar." : `${(OVERLAP_RANK2[verdicts[0].status] ?? 2) < (OVERLAP_RANK2[verdicts[1].status] ?? 2) ? verdicts[0].label : verdicts[1].label} overlaps less (estimate)`;
  const message = `${verdicts.map((v) => `${v.label}: ${OVERLAP_VERDICT_LABELS[v.status] || v.status}`).join(" \xB7 ")}. ${summary}`;
  return { dates: verdicts, summary, message };
}
function hasAnyLoggingOrPlanningCue(text) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/^[\s\d\/\-\.,:;]+$/.test(trimmed)) return false;
  const stripped = trimmed.toLowerCase().replace(/\b\d+(?:st|nd|rd|th)?\b/g, " ").replace(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|today|yesterday|tomorrow|tonight|morning|evening|night|day|days|week|weeks|month|months|year|years|ago|back|last|this|next|on|the|of|in|at|for|to|from|and|or)\b/g,
    " "
  ).replace(/[\s\d\/\-\.,:;'"!?()]+/g, "").trim();
  return stripped.length > 0;
}
var COVERAGE_EVENT_NOUNS = [
  "wedding",
  "exam",
  "trip",
  "interview",
  "party",
  "flight",
  "vacation",
  "conference",
  "presentation",
  "dinner",
  "meeting",
  "birthday",
  "anniversary",
  "marathon",
  "race",
  "appointment",
  "class",
  "session",
  "lesson",
  "seminar",
  "shaadi",
  "sangeet"
];
var COVERAGE_MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
var COVERAGE_DATE_RE = new RegExp(`(\\d{4}-\\d{2}-\\d{2}|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${COVERAGE_MONTHS})[a-z]*\\b|\\b(?:${COVERAGE_MONTHS})[a-z]*\\s+\\d{1,2}(?:st|nd|rd|th)?\\b)`, "gi");
var COVERAGE_FLOW_RE = /\b(none|spotting|light|medium|heavy)\b/i;
var DAY_WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
function clauseAround(text, index, length) {
  const start = Math.max(0, text.lastIndexOf(".", index - 1) + 1, text.lastIndexOf("!", index - 1) + 1, text.lastIndexOf("?", index - 1) + 1, text.lastIndexOf(";", index - 1) + 1, text.lastIndexOf("\n", index - 1) + 1);
  const stops = [text.indexOf(".", index + length), text.indexOf("!", index + length), text.indexOf("?", index + length), text.indexOf(";", index + length), text.indexOf("\n", index + length)].filter((i) => i !== -1);
  return text.slice(start, stops.length ? Math.min(...stops) : text.length);
}
function subClauseAround(text, index, length) {
  const before = text.slice(0, index);
  const after = text.slice(index + length);
  const startCut = Math.max(before.lastIndexOf(","), before.lastIndexOf(";"), before.lastIndexOf("."), before.lastIndexOf("\n"), Math.max(before.toLowerCase().lastIndexOf(" and "), before.toLowerCase().lastIndexOf(" but ")));
  const afterLow = after.toLowerCase();
  const stops = [afterLow.indexOf(","), afterLow.indexOf(";"), afterLow.indexOf("."), afterLow.indexOf("\n"), afterLow.indexOf(" and "), afterLow.indexOf(" but ")].filter((i) => i !== -1);
  const endCut = stops.length ? index + length + Math.min(...stops) : text.length;
  return text.slice(startCut + 1, endCut);
}
function findStatedDatedFacts(userPrompt, today) {
  const text = userPrompt || "";
  const lower = text.toLowerCase();
  const facts = [];
  const push = (fact) => {
    if (!isValidDateKey(fact.date)) return;
    if (!facts.some((f) => f.date === fact.date && f.flow === fact.flow && f.eventNoun === fact.eventNoun)) facts.push(fact);
  };
  const yesterdayKey = addDaysToKey(today, -1);
  const yIdx = lower.search(/\byesterday\b/);
  if (yIdx !== -1) {
    const clause = clauseAround(text, yIdx, "yesterday".length);
    const flowMatch = clause.match(/\b(none|spotting|light|medium|heavy)\s+(?:flow\s+)?yesterday\b/i) || clause.match(/\byesterday\b[^.!?;\n]{0,60}?\b(?:flow\s+was\s+)?(none|spotting|light|medium|heavy)\b/i);
    const symptoms = extractWithLexicon(clause).symptoms;
    if (flowMatch || symptoms.length > 0) {
      const flow = flowMatch?.[1].toLowerCase();
      const parts = [flow && `${flow} flow`, symptoms.length > 0 && symptoms.join(" and ")].filter(Boolean);
      push({ date: yesterdayKey, ...flow ? { flow } : {}, ...symptoms.length > 0 ? { symptoms: [...symptoms] } : {}, label: `${parts.join(" with ")} yesterday (${yesterdayKey}) as a separate day` });
    }
  }
  COVERAGE_DATE_RE.lastIndex = 0;
  let m;
  while ((m = COVERAGE_DATE_RE.exec(text)) !== null) {
    const raw = m[1];
    const clause = clauseAround(text, m.index, raw.length);
    const before = text.slice(Math.max(0, m.index - 120), m.index);
    const nouns = [...before.matchAll(new RegExp(`\\b(${COVERAGE_EVENT_NOUNS.join("|")})\\b`, "gi"))];
    const eventNoun = nouns.length ? nouns[nouns.length - 1][1].toLowerCase() : void 0;
    const currentYear = Number(today.slice(0, 4));
    let resolved = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) resolved = isValidDateKey(raw) ? raw : null;
    else {
      const noYear = raw.replace(/,?\s+\b\d{4}\b/, "");
      resolved = parseMonthDay(noYear, currentYear);
      const rangeShape = /\bfrom\b[\s\S]{0,60}?\b(to|till|through|until)\b/i.test(clause) || /\b\d{1,2}(?:st|nd|rd|th)?\s*[-–]\s*\d{1,2}(?:st|nd|rd|th)?\b/.test(clause);
      const periodWord = /\bperiod\b/i.test(clause);
      if (resolved) {
        if (eventNoun) {
          if (resolved < today) resolved = parseMonthDay(noYear, currentYear + 1);
        } else if (rangeShape && !periodWord) {
        } else if (resolved > today) {
          resolved = parseMonthDay(noYear, currentYear - 1);
        }
      }
    }
    if (!resolved) continue;
    if (eventNoun) {
      push({ date: resolved, eventNoun, label: `${eventNoun} on ${resolved}` });
      continue;
    }
    const flowMatch = clause.match(COVERAGE_FLOW_RE);
    if (flowMatch) {
      push({ date: resolved, flow: flowMatch[1].toLowerCase(), label: `${flowMatch[1].toLowerCase()} flow (${resolved}) as a separate day` });
    } else if (/\bperiod\s+(started|began|came)\b/i.test(clause)) {
      push({ date: resolved, label: `period start (${resolved}) as a separate day` });
    } else {
      push({ date: resolved, multiDateOnly: true, label: `period date (${resolved})` });
    }
  }
  const agoRe = /\b(\d+|one|two|three|four|five|six|seven)\s+days?\s+ago\b/gi;
  let a;
  while ((a = agoRe.exec(text)) !== null) {
    const clause = subClauseAround(text, a.index, a[0].length);
    const flowMatch = clause.match(COVERAGE_FLOW_RE);
    if (!flowMatch) continue;
    const n = /^\d+$/.test(a[1]) ? Number(a[1]) : DAY_WORD_NUMBERS[a[1].toLowerCase()] || 0;
    if (n <= 0) continue;
    const date = addDaysToKey(today, -n);
    push({ date, flow: flowMatch[1].toLowerCase(), label: `${flowMatch[1].toLowerCase()} flow (${date}) as a separate day` });
  }
  return facts;
}
function structuredEntriesOf(result) {
  if (result.entries && result.entries.length > 0) return result.entries;
  return result.entry ? [result.entry] : [];
}
function factIsPlaced(fact, entries, events) {
  if (fact.eventNoun) {
    return events.some((e) => e.date === fact.date && (e.title || "").toLowerCase().includes(fact.eventNoun));
  }
  const symptomKey = (value) => String(value).toLowerCase().replace(/\([^)]*\)/g, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return entries.some((e) => (e.date === fact.date || e.endDate != null && e.endDate === fact.date) && (!fact.flow || e.flow === fact.flow) && (!fact.symptoms?.length || fact.symptoms.every((sym) => (e.symptoms || []).some((saved) => symptomKey(saved) === symptomKey(sym)))));
}
function ensureFactCoverageDisclosure(result, userPrompt, today) {
  if (!result || typeof result.message !== "string") return withIntent(result, userPrompt);
  if (!result.entry && !(result.plannedEvents && result.plannedEvents.length > 0)) return withIntent(result, userPrompt);
  const facts = findStatedDatedFacts(userPrompt, today);
  if (facts.length === 0) return withIntent(result, userPrompt);
  const entries = structuredEntriesOf(result);
  const events = result.plannedEvents || [];
  let message = result.message;
  for (const fact of facts) {
    if (fact.multiDateOnly) continue;
    if (factIsPlaced(fact, entries, events)) continue;
    if (message.includes("couldn't place") && message.includes(fact.date)) continue;
    message += fact.eventNoun ? ` I couldn't place: ${fact.label} \u2014 add it from the calendar if you want it saved.` : ` I couldn't place: ${fact.label} \u2014 log that day separately if you want it saved.`;
  }
  if (result.mode === "live") {
    const stated = [...new Set(facts.filter((f) => f.multiDateOnly && !f.eventNoun).map((f) => f.date))].sort();
    if (stated.length >= 2) {
      const placedDates = /* @__PURE__ */ new Set();
      for (const ev of events) {
        if (!ev.date) continue;
        placedDates.add(ev.date);
        const spanEnd = ev.endDate;
        if (spanEnd && spanEnd > ev.date) {
          let sd = addDaysToKey(ev.date, 1);
          let sguard = 0;
          while (sd <= spanEnd && sguard < 366) {
            placedDates.add(sd);
            sd = addDaysToKey(sd, 1);
            sguard++;
          }
        }
      }
      for (const e of entries) {
        placedDates.add(e.date);
        if (e.endDate) placedDates.add(e.endDate);
      }
      const missing = stated.filter((d) => !placedDates.has(d));
      if (missing.length > 0) {
        message += " I only prepared " + (stated.length - missing.length) + " of " + stated.length + " dates: " + missing.join(", ") + ". Say the rest again.";
      }
    }
  }
  return withIntent(message === result.message ? result : { ...result, message }, userPrompt);
}
function isPeriodStartStatement(text) {
  return extractWithLexicon(text).periodStart;
}
function severeTier(text) {
  const classic = checkSevereSymptomEscalation(text);
  if (classic.isSevere) return { isSevere: true, message: classic.escalationMessage };
  if (checkFallSevereInput(text)) return { isSevere: true, message: SEVERE_FALL_CARE_MESSAGE };
  return { isSevere: false, message: null };
}
async function searchInternetLandmarkOnline(query, year) {
  try {
    const q = `${query} ${year || ""}`.trim();
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&utf8=&format=json&origin=*`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6e3);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { found: false };
    const data = await res.json();
    const hits = data?.query?.search;
    if (!hits || !hits.length) return { found: false };
    const best = hits[0];
    const snippet = (best.snippet || "").replace(/<[^>]+>/g, "");
    return {
      found: true,
      title: best.title,
      snippet: `${best.title}: ${snippet}`,
      source: `https://en.wikipedia.org/wiki/${encodeURIComponent(best.title.replace(/\s+/g, "_"))}`
    };
  } catch {
    return { found: false };
  }
}
function resolveAuthoritativeDecision(text, context, history = []) {
  const wellbeing = wellbeingAnswer(text);
  if (wellbeing) {
    return { message: wellbeing, entry: null, entries: [], plannedEvents: [], needsClarification: false, activityTrail: [], toolCalls: [], mode: "offline", modeReason: "General wellbeing information; no personal data fetched", usedLiveModel: false };
  }
  if (!splitLogAndQuestion(text) && !splitReminderRequest(text)) {
    const own = buildOwnDataAnswer(text, context);
    if (own) return { message: own.message, kind: own.kind, entry: null, needsClarification: false, activityTrail: [], toolCalls: [], mode: "offline", usedLiveModel: false };
  }
  const result = parseLocally(text, context.currentDate || todayLocal(), { ...context, conversationHistory: history.length ? history : context.conversationHistory });
  if (classifyIntent(text) === "plan_event") {
    if (result.plannedEvents?.length) {
      return { ...result, message: previewMessage(result), mode: "offline", modeReason: "Calendar action resolved on device before model access", usedLiveModel: false };
    }
    if (result.entry || result.entries?.length) {
      return {
        ...result,
        message: "I couldn't confidently resolve that calendar event, so nothing was prepared. Which activity and date should I use?",
        entry: null,
        entries: [],
        plannedEvents: [],
        needsClarification: true,
        clarificationQuestion: "Which activity and date should I use?",
        mode: "offline",
        modeReason: "Calendar intent kept out of the logging path",
        usedLiveModel: false
      };
    }
    return { ...result, mode: "offline", modeReason: "Calendar intent resolved or clarified on device; model cannot change its type", usedLiveModel: false };
  }
  const correction = classifyMessageIntent(text) === "correction" || Boolean(context.openQuestion);
  const decisive = result.plannedEvents?.length || result.multiIntent || result.kind === "own_data_answer" || result.replacesExisting || result.discardedSlip || result.eventDeletion || result.responseType === "conversation" || wellbeingAnswer(text) || isHesitation(text) || correction && Boolean(explicitEventTarget(text));
  if (!decisive && !(correction && result.needsClarification)) return null;
  return { ...result, message: previewMessage(result), mode: "offline", modeReason: "Resolved on device before model access", usedLiveModel: false };
}
function previewMessage(result) {
  if (!result.entry && !result.entries?.length && !result.plannedEvents?.length) return result.message;
  const message = result.message.replace(/[^.!?]+[.!?]?/g, (clause) => /\b(?:no|not|nothing|never|without|until|couldn't|can't)\b/i.test(clause) ? clause : clause.replace(/\b(?:logged|saved|added|moved|updated)\b/gi, "Prepared"));
  return message.includes("nothing has been saved yet") ? message : message + " Review and confirm below; nothing has been saved yet.";
}
function enforceRouterDecision(text, modelResult, context = {}, history = []) {
  const intent = classifyIntent(text);
  if (intent === "plan_event") {
    const local = parseLocally(text, context.currentDate || todayLocal(), { ...context, conversationHistory: history });
    if (local.plannedEvents?.length) return { ...local, message: previewMessage(local), mode: "offline", usedLiveModel: false };
    const question = "I couldn't confidently resolve that calendar event. What activity and date should I use?";
    return { ...local, message: question, entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: question, mode: "offline", usedLiveModel: false };
  }
  if (["period_start", "period_end", "daily_log"].includes(intent) && !splitLogAndQuestion(text) && !splitReminderRequest(text) && modelResult.plannedEvents?.length) {
    const local = parseLocally(text, context.currentDate || todayLocal(), { ...context, conversationHistory: history });
    const localEntries = local.entries?.length ? local.entries : local.entry ? [local.entry] : [];
    if (localEntries.length) return { ...local, message: previewMessage({ ...local, plannedEvents: [] }), plannedEvents: [], mode: "offline", usedLiveModel: false };
    const question = "What would you like to log, and for which date?";
    return { ...modelResult, message: question, entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: question };
  }
  return modelResult;
}
async function runLavenderAgent(userPrompt, context = {}, conversationHistory = []) {
  const decision = resolveAuthoritativeDecision(userPrompt, context, conversationHistory);
  if (decision) return decision;
  const result = await runModelAgent(userPrompt, context, conversationHistory);
  const routedResult = enforceRouterDecision(userPrompt, result, context, conversationHistory);
  if (routedResult !== result) return routedResult;
  if (isQuestionOrInquiry(userPrompt) && !splitLogAndQuestion(userPrompt) && (result.entry || result.entries?.length)) {
    return { message: wellbeingAnswer(userPrompt) || "I haven\u2019t recorded anything. Could you clarify what you would like to know?", entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: "What would you like to know?", activityTrail: result.activityTrail, toolCalls: result.toolCalls };
  }
  if (result.plannedEvents?.length) return { message: "I could not resolve that calendar change. Which event and date did you mean?", entry: null, plannedEvents: [], needsClarification: true, clarificationQuestion: "Which event and date did you mean?", activityTrail: result.activityTrail, toolCalls: result.toolCalls };
  return { ...result, message: previewMessage(result) };
}
async function runModelAgent(userPrompt, context = {}, conversationHistory = []) {
  const startTime = Date.now();
  const activityTrail = [];
  const toolCallsRecorded = [];
  const wellbeing = wellbeingAnswer(userPrompt);
  if (wellbeing) return { message: wellbeing, entry: null, needsClarification: false, activityTrail: [], toolCalls: [], mode: "offline", modeReason: "General wellbeing information; no personal data fetched" };
  conversationHistory = sanitizeConversationHistory(conversationHistory);
  if (!context.conversationHistory && conversationHistory?.length) {
    context = { ...context, conversationHistory };
  }
  const severeLive = severeTier(userPrompt);
  const severeWinsLive = severeLive.isSevere && hasClearLogStatement(userPrompt);
  const guardrailCheck = severeWinsLive ? { isRefusal: false, refusalMessage: null } : checkMedicalAdviceGuardrail(userPrompt);
  if (guardrailCheck.isRefusal) {
    activityTrail.push({
      step: "Safety Guardrail",
      detail: "Medical advice request intercepted",
      status: "done"
    });
    if (hasClearLogStatement(userPrompt)) {
      const fb = parseLocally(userPrompt, context.currentDate || todayLocal(), context);
      return { ...fb, mode: "offline", modeReason: "Offline parser - medical part refused; log handled by offline rules" };
    }
    return withIntent({
      message: getGuardrailResponseMessage(userPrompt),
      ...severeLive.isSevere && severeLive.message ? { careSignpost: severeLive.message } : {},
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded
    }, userPrompt);
  }
  const today = context.currentDate || todayLocal();
  const severeCheck = severeLive;
  if (isHesitation(userPrompt) || splitReminderRequest(userPrompt)) {
    return { ...parseLocally(userPrompt, today, context), mode: "offline", modeReason: "Handled deterministically on device" };
  }
  if (severeCheck.isSevere) {
    activityTrail.push({
      step: "Safety Escalation",
      detail: "Red-flag symptom detected \u2014 care-seeking signpost prepended",
      status: "done"
    });
  }
  if (/\bremind(?:er)?\b/i.test(userPrompt) && /\bperiod\b/i.test(userPrompt) && (/\bbefore\b/i.test(userPrompt) || /\bnext\b/i.test(userPrompt))) {
    return { message: "I can't set reminders yet; you can export the calendar (.ics) from Settings.", needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "offline", modeReason: "Offline parser \u2014 reminders are not supported" };
  }
  if (isConversationalMessage(userPrompt)) {
    activityTrail.push({ step: "Conversation", detail: "Answered without app data or a model call", status: "done" });
    return withIntent({
      message: conversationalReply(userPrompt),
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "offline",
      modeReason: "Conversation answered on device; no app data needed",
      retrievedAppDataTokens: 0,
      memoryNoteTokens: estimateTokens(context.runningMemory || ""),
      dataFetchCount: 0
    }, userPrompt);
  }
  if (context.retrievedSummary && classifyMessageIntent(userPrompt) === "pattern_question" && isSymptomPatternQuestion(userPrompt)) {
    const summary = context.retrievedSummary.replace(/^Recent pattern\s*\([^)]*\):\s*/i, "").trim();
    activityTrail.push({ step: "Your Logged Data", detail: "Read the targeted symptom aggregate on device", status: "done" });
    return withIntent({
      message: summary && !/^No repeated symptoms$/i.test(summary) ? `From your recent logs: ${summary}.` : "I don't see a repeated symptom pattern in your recent logs yet.",
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "offline",
      modeReason: "Answered from a targeted on-device symptom aggregate"
    }, userPrompt);
  }
  if (!severeCheck.isSevere && splitLogAndQuestion(userPrompt)) {
    const multiRes = parseLocally(userPrompt, today, context);
    if (multiRes.multiIntent) {
      return { ...multiRes, mode: "offline", modeReason: "Offline parser - log and question handled together on device" };
    }
  }
  const isDirectQuestion = isOwnDataQuestion(userPrompt) || isOwnEventsQuestion(userPrompt);
  const hasCompoundLogIntent = Boolean(splitLogAndQuestion(userPrompt)) || !isDirectQuestion && hasClearLogStatement(userPrompt);
  if (!severeCheck.isSevere && !hasCompoundLogIntent) {
    const ownLive = buildOwnDataAnswer(userPrompt, { ...context, currentDate: today });
    if (ownLive) {
      activityTrail.push({ step: "Your Logged Data", detail: "Answered from your own logs, no model call", status: "done" });
      activityTrail.forEach((a) => a.status = "done");
      return { message: ownLive.message, kind: ownLive.kind, usedLiveModel: false, entry: null, needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "offline", modeReason: "Answered from your own logs, no model call" };
    }
    const history = conversationHistory || context.conversationHistory || [];
    const lastAssistantTurn = [...history].reverse().find((m) => m && m.role === "assistant");
    const lastAssistantContent = context.previousAssistantMessage || lastAssistantTurn?.content || "";
    const hasRecentCalendarContext = context.hasCalendarContext || /upcoming\s+event|calendar|nothing\s+in\s+your\s+calendar|on\s+my\s+calendar|tmrw\s+on|event\s+on|exam\s+on|wedding\s+on|trip\s+on|flight\s+on/i.test(lastAssistantContent) || context.openQuestion && /calendar|event/i.test(context.openQuestion);
    const ownEventsLive = buildOwnEventsAnswer(userPrompt, {
      events: context.events,
      periods: context.periods,
      cycleStats: context.cycleStats ? { lastPeriodStart: context.cycleStats.lastPeriodStart ?? null } : void 0,
      today,
      hasCalendarContext: !!hasRecentCalendarContext,
      previousCalendarText: lastAssistantContent
    });
    if (ownEventsLive) {
      activityTrail.push({ step: "Your Calendar", detail: "Answered from your own calendar, no model call", status: "done" });
      activityTrail.forEach((a) => a.status = "done");
      return { message: ownEventsLive.message, kind: ownEventsLive.kind, usedLiveModel: false, entry: null, needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "offline", modeReason: "Answered from your own calendar, no model call" };
    }
  }
  activityTrail.push({
    step: "Processing Speech",
    detail: "Parsing voice input with Muse Spark",
    status: "pending"
  });
  const fallbackResult = parseLocally(userPrompt, today, context);
  const safeEntryCandidates = fallbackResult.entries?.length ? [...fallbackResult.entries] : fallbackResult.entry ? [fallbackResult.entry] : [];
  for (const fact of findStatedDatedFacts(userPrompt, today)) {
    if (fact.eventNoun || fact.multiDateOnly || !fact.flow && !fact.symptoms?.length) continue;
    const existing = safeEntryCandidates.find((entry) => entry.date === fact.date);
    if (existing) {
      if (!existing.flow && fact.flow) existing.flow = fact.flow;
      existing.symptoms = [.../* @__PURE__ */ new Set([...existing.symptoms || [], ...fact.symptoms || []])];
      continue;
    }
    safeEntryCandidates.push({ date: fact.date, flow: fact.flow || null, symptoms: [...fact.symptoms || []], mood: null, energy: null, sleep: null, notes: userPrompt, isApproximate: false, landmarkName: null, kind: "daily_log", slipId: `slip-${fact.date}-daily_log` });
  }
  const safeEventCandidates = fallbackResult.plannedEvents || [];
  const usedSafeEntries = /* @__PURE__ */ new Set();
  let droppedUntraceableModelData = false;
  const namedEventTargets = findReferencedEvents(userPrompt, context.events || []);
  if (classifyMessageIntent(userPrompt) === "correction" && namedEventTargets.length > 0) {
    const eventCorrection = parseLocally(userPrompt, today, {
      ...context,
      pendingEntry: null,
      pendingEntries: [],
      recentEntry: null,
      recentEntries: [],
      pendingEvents: namedEventTargets
    });
    if (eventCorrection.replacesExisting || eventCorrection.needsClarification) {
      return {
        ...eventCorrection,
        mode: "offline",
        modeReason: "Named calendar correction resolved against the stored event on device"
      };
    }
  }
  if (fallbackResult.replacesExisting) {
    return {
      ...fallbackResult,
      mode: "offline",
      modeReason: "Correction resolved against the current target on device; no model call needed"
    };
  }
  if (fallbackResult.entries && fallbackResult.entries.length > 1 && fallbackResult.entries.some((e) => e.flow || e.symptoms && e.symptoms.length > 0)) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser - multi-entry compound log handled deterministically on device" };
  }
  const liveNegation = detectNegationOnly(userPrompt, today, context);
  if (liveNegation?.kind === "ask") {
    return {
      message: liveNegation.question,
      entry: null,
      needsClarification: true,
      clarificationQuestion: liveNegation.question,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "live",
      modeReason: "Negated symptom needs confirmation; model not called"
    };
  }
  if (liveNegation?.kind === "noted") {
    return {
      message: "Noted, nothing to log.",
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "live",
      modeReason: "Negation-only message logged nothing; model not called"
    };
  }
  if (!hasAnyLoggingOrPlanningCue(userPrompt)) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser \u2014 Meta model not used (bare numbers or date without cycle/event cue)" };
  }
  if (/\bperiod\s+(is\s+)?late\b|\blate period\b|\bmissed\s+(my\s+)?period\b|\bam\s+i\s+late\b/i.test(userPrompt) && !/started|flow/i.test(userPrompt)) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser \u2014 Meta model not used (late-period question answered directly; no entry created)" };
  }
  if (fallbackResult.contradiction) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser - contradictory flow statements; asked before preparing anything" };
  }
  if (fallbackResult.eventDeletion || fallbackResult.eventDeletionCandidates || fallbackResult.entry && fallbackResult.entry.editsSavedEntry) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser - Meta model not used (stored records are changed only on device, after your confirmation)" };
  }
  if ((context.pendingEntry || (context.pendingEntries || []).length > 0) && CANCEL_SLIP_RE.test(userPrompt)) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser - Meta model not used (explicit cancel discards the pending slip; nothing saved)" };
  }
  if (fallbackResult.comparison) {
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser \u2014 Meta model not used (date comparison answered directly; nothing saved)" };
  }
  const config = getConfig();
  const isBaseten = config.useBaseten;
  let apiKey = isBaseten ? config.basetenApiKey : config.metaApiKey || config.basetenApiKey;
  let baseUrl = isBaseten ? config.basetenBaseUrl : config.metaBaseUrl;
  let model = isBaseten ? "meta-models/muse-spark-open-1026" : config.museSparkModel;
  let apiKeySource = "server";
  if (!isBaseten && config.groqApiKey) {
    apiKey = config.groqApiKey;
    baseUrl = "https://api.groq.com/openai/v1";
    model = "openai/gpt-oss-20b";
  }
  if (context.customApiKey && typeof context.customApiKey === "string" && context.customApiKey.trim()) {
    apiKeySource = "user";
    apiKey = context.customApiKey.trim();
    const safeBaseUrl = safeProviderBaseUrl(context.customBaseUrl || "https://api.groq.com/openai/v1");
    if (!safeBaseUrl) return { ...fallbackResult, mode: "offline", modeReason: "Offline parser \u2014 AI endpoint is not allowed" };
    baseUrl = safeBaseUrl;
    const rawModel = context.customModel ? context.customModel.trim().replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-").replace(/\s+/g, "") : "";
    model = rawModel || "llama-3.3-70b-versatile";
  }
  if (!apiKey) {
    activityTrail.forEach((a) => a.status = "done");
    return { ...fallbackResult, mode: "offline", modeReason: "Offline parser \u2014 Meta model not used (Meta API key not configured)" };
  }
  const isCorrectionPhrase = /\b(actually|make it\s+(?:light|heavy|medium|spotting|none)|change\s+(?:the\s+)?(?:date|flow)|(?:light|medium|heavy|spotting)\s*,?\s*not\s+(?:light|medium|heavy|spotting)|not\s+(?:light|medium|heavy|spotting)\s*,?\s*(?:but|actually)?\s*(?:light|medium|heavy|spotting))\b/i.test(userPrompt);
  const targetEntry = context.pendingEntry || (isCorrectionPhrase ? selectCorrectionTarget(userPrompt, null, context.recentEntry, context.recentEntries) : null);
  let livePlannedEvents = [];
  if (!targetEntry && isCorrectionPhrase && !/\bperiod\s+(?:started|ended)\b/i.test(userPrompt)) {
    return {
      message: "I couldn't find a recent entry to correct.",
      entry: null,
      needsClarification: false,
      activityTrail: [{ step: "Correction Lookup", detail: "No recent entry found to correct", status: "done" }],
      toolCalls: [],
      mode: "live",
      modeReason: null
    };
  }
  const calendarVisibilityNote = context.calendarVisible === false ? "\nYou cannot see the user's calendar; never say they have no events. Say you can't see it here." : "";
  const memoryNote = context.runningMemory ? `
Running memory note of past conversation: ${context.runningMemory}` : "";
  const recentHistory = conversationHistory.slice(-5);
  const messages = [
    { role: "system", content: `${SYSTEM_PROMPT}
Today's date is ${today}. Locale: ${context.locale || "en"}. Reply in the user's language.${memoryNote}${context.retrievedSummary ? `
Targeted on-device history summary for this question: ${context.retrievedSummary}` : ""}${targetEntry ? `
Pending or recent entry to correct if asked: ${JSON.stringify(targetEntry)}. Call update_entry with a patch (date, flow, symptoms_add, symptoms_remove, mood, energy, sleep, notes).` : ""}${context.matchedEvents && context.matchedEvents.length ? `
Client-matched personal events (consented): ${JSON.stringify(context.matchedEvents)}. Use find_calendar_events for these.` : ""}${calendarVisibilityNote}${context.defaultDate ? `
The user opened voice from the calendar on ${context.defaultDate}. If they do not state a date, log for ${context.defaultDate}; a date they state wins.` : ""}` },
    ...recentHistory,
    { role: "user", content: userPrompt }
  ];
  let usedPersonalAnchorLive = false;
  let structuredEntry = null;
  let replacedViaCorrection = false;
  const structuredEntries = [];
  const backfillShape = extractBackfillDates(userPrompt, today);
  const collectBackfillEntries = backfillShape !== null && backfillShape.seeds.length > 0 || safeEntryCandidates.length > 1;
  let planOverlaps = void 0;
  let needsClarification = false;
  let clarificationQuestion = null;
  let finalMessage = "";
  let replyWasTruncated = false;
  const MODEL_CALL_TIMEOUT_MS = 4e4;
  const OVERALL_MODEL_BUDGET_MS = 5e4;
  const MAX_REPLY_TOKENS = 4096;
  let lastFinishReason = null;
  let lastUsage = null;
  const modelDeadline = startTime + OVERALL_MODEL_BUDGET_MS;
  let modelCallMsTotal = 0;
  const modelTimedOut = () => {
    activityTrail.push({ step: "Total Model Time", detail: modelCallMsTotal + " ms", status: "done" });
    return {
      message: "The AI took too long, please try again",
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls: toolCallsRecorded,
      mode: "offline",
      modeReason: "Meta model call timed out (overall 50s budget)"
    };
  };
  const MAX_STEPS = 5;
  let stepCount = 0;
  activityTrail.push({ step: "Model Invoke", detail: "model " + model + ", history " + conversationHistory.length + " turns", status: "done" });
  try {
    while (stepCount < MAX_STEPS) {
      stepCount++;
      const remainingMs = modelDeadline - Date.now();
      if (remainingMs <= 0) return modelTimedOut();
      const modelCallStart = Date.now();
      const callController = new AbortController();
      const callTimer = setTimeout(() => callController.abort(), Math.min(MODEL_CALL_TIMEOUT_MS, remainingMs));
      let res;
      try {
        const isConvo = isConversationalMessage(userPrompt);
        const hasAction = hasAnyLoggingOrPlanningCue(userPrompt) || hasClearLogStatement(userPrompt) || !!targetEntry;
        const passTools = hasAction && !isConvo;
        res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          signal: callController.signal,
          body: JSON.stringify({
            model,
            messages,
            ...passTools ? { tools: TOOLS, tool_choice: "auto" } : {},
            temperature: 0.2,
            max_tokens: passTools ? MAX_REPLY_TOKENS : 256
          })
        });
      } catch (callErr) {
        clearTimeout(callTimer);
        if (callErr && callErr.name === "AbortError") return modelTimedOut();
        throw callErr;
      }
      modelCallMsTotal += Date.now() - modelCallStart;
      activityTrail.push({
        step: "Model Call " + stepCount,
        detail: Date.now() - modelCallStart + " ms",
        status: "done"
      });
      if (!res.ok) {
        await res.text().catch(() => "");
        clearTimeout(callTimer);
        console.error(`[Muse Spark] API call failed ${res.status}`);
        return { ...fallbackResult, mode: "offline", modeReason: `Offline parser \u2014 Meta model not used (Meta API error ${res.status})` };
      }
      let data;
      try {
        data = await res.json();
      } catch (bodyErr) {
        clearTimeout(callTimer);
        if (bodyErr && bodyErr.name === "AbortError") return modelTimedOut();
        throw bodyErr;
      }
      clearTimeout(callTimer);
      const choice = data.choices?.[0];
      const message = choice?.message;
      lastFinishReason = choice?.finish_reason ?? null;
      lastUsage = data.usage ? `prompt ${data.usage.prompt_tokens ?? "?"}, completion ${data.usage.completion_tokens ?? "?"}` + (data.usage.completion_tokens_details?.reasoning_tokens != null ? `, reasoning ${data.usage.completion_tokens_details.reasoning_tokens}` : "") : null;
      activityTrail.push({
        step: "Model Reply " + stepCount,
        detail: "finish_reason " + (lastFinishReason ?? "none") + (lastUsage ? "; tokens: " + lastUsage : "") + "; tool calls " + (message?.tool_calls?.length ?? 0),
        status: "done"
      });
      if (!message) break;
      messages.push(message);
      const toolCalls = message.tool_calls;
      if (!toolCalls || toolCalls.length === 0) {
        finalMessage = message.content || "";
        if (choice?.finish_reason === "length" || looksTruncated(finalMessage)) {
          replyWasTruncated = true;
          finalMessage = "";
        }
        break;
      }
      for (const call of toolCalls) {
        const toolCallStart = Date.now();
        const fnName = call.function.name;
        let fnArgs = {};
        try {
          fnArgs = JSON.parse(call.function.arguments);
        } catch {
          fnArgs = {};
        }
        let toolResponseContent = "";
        let toolResultObj = {};
        if (fnName === "find_calendar_events") {
          const events = context.matchedEvents || [];
          toolResultObj = { events, source: "context.matchedEvents" };
          if (events.length) usedPersonalAnchorLive = true;
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "milestone_lookup" || fnName === "festival_lookup") {
          const festName = (fnArgs.name || "").toLowerCase();
          let yr = fnArgs.year ? String(fnArgs.year) : void 0;
          activityTrail.push({
            step: "Landmark Recall",
            detail: `Looking up calendar milestone "${fnArgs.name}" for ${yr || "recent"}`,
            status: "done"
          });
          const landmarkRes = resolveLandmarkExpression(yr ? `${fnArgs.name} ${yr}` : fnArgs.name, today, context.landmarkPacks);
          if (landmarkRes.found) {
            const offsetN = Number(fnArgs.offsetDays) || 0;
            const baseDate = landmarkRes.resolvedDate;
            const offsetDate = baseDate && offsetN ? applyDayOffset(baseDate, offsetN) : baseDate;
            const around = landmarkOccurrencesAround(fnArgs.name, today, offsetN, context.landmarkPacks);
            toolResultObj = {
              milestone: landmarkRes.landmarkName,
              year: yr || landmarkRes.resolvedDate?.slice(0, 4),
              date: offsetDate,
              baseDate,
              // Group 1: period LOGS use mostRecentPast; planned EVENTS use nextUpcoming.
              mostRecentPast: around?.mostRecentPast ?? null,
              nextUpcoming: around?.nextUpcoming ?? null,
              usage: "For a period/symptom log use mostRecentPast (never a future date). For a planned event, exam, trip or other plan use nextUpcoming.",
              source: "landmarks data (verified dates in landmarks.json / milestones data)",
              found: true
            };
          } else {
            const onlineSearch = await searchInternetLandmarkOnline(fnArgs.name, fnArgs.year ? Number(fnArgs.year) : void 0);
            if (onlineSearch.found) {
              toolResultObj = {
                found: true,
                onlineSearch: true,
                snippet: onlineSearch.snippet,
                source: onlineSearch.source,
                note: "Found via live internet search. Please compute date from the snippet."
              };
            } else {
              toolResultObj = {
                found: false,
                message: `Milestone "${fnArgs.name}" date not found in 2025-2027 calendar or online search.`
              };
            }
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "search_internet_landmark") {
          activityTrail.push({
            step: "Internet Search",
            detail: `Searching online for "${fnArgs.query}"`,
            status: "done"
          });
          const searchRes = await searchInternetLandmarkOnline(fnArgs.query, fnArgs.year ? Number(fnArgs.year) : void 0);
          toolResultObj = searchRes;
          toolResponseContent = JSON.stringify(searchRes);
        } else if (fnName === "manage_calendar_events") {
          const action = fnArgs.action || "list";
          if (action === "add") {
            const candidate = safeEventCandidates.find((event) => event.date === fnArgs.date && sanitizeEventTitle(fnArgs.title || "").toLowerCase() === sanitizeEventTitle(event.title).toLowerCase()) || (safeEventCandidates.length === 1 ? safeEventCandidates[0] : null);
            if (!candidate) {
              droppedUntraceableModelData = true;
              toolResultObj = { success: false, error: "I could not verify this event from the current message, so nothing was prepared." };
            } else {
              if (String(fnArgs.title || "").trim().toLowerCase() !== candidate.title.toLowerCase() || fnArgs.date !== candidate.date) droppedUntraceableModelData = true;
              const cleanTitle = sanitizeEventTitle(candidate.title);
              activityTrail.push({ step: "Calendar Assistant", detail: 'Prepared event "' + cleanTitle + '" on ' + candidate.date, status: "done" });
              livePlannedEvents.push({ title: cleanTitle, date: candidate.date, ...candidate.time ? { time: candidate.time } : {}, ...candidate.endDate ? { endDate: candidate.endDate } : {} });
              toolResultObj = { success: true, added: { title: cleanTitle, date: candidate.date, ...candidate.time ? { time: candidate.time } : {} } };
            }
          } else if (action === "delete") {
            activityTrail.push({ step: "Calendar Assistant", detail: 'Requested deletion for "' + (fnArgs.title || fnArgs.id) + '"', status: "done" });
            toolResultObj = { success: true, requestedDeletion: fnArgs.title || fnArgs.id };
          } else {
            toolResultObj = { events: context.events || context.matchedEvents || [] };
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "query_chronicle") {
          activityTrail.push({
            step: "Chronicle Query",
            detail: `Reading user history (${fnArgs.filter || "all"})`,
            status: "done"
          });
          const filter = fnArgs.filter || "all";
          const tf = fnArgs.timeframe;
          let periods = context.periods || [];
          let logs = context.logs || [];
          if (tf && tf !== "all") {
            if (tf === "recent") {
              periods = periods.slice(0, 3);
              logs = logs.slice(0, 5);
            } else {
              periods = periods.filter((p) => p.startDate.startsWith(tf));
              logs = logs.filter((l) => l.logDate?.startsWith(tf));
            }
          } else {
            periods = periods.slice(0, 4);
            logs = logs.slice(0, 7);
          }
          if (filter === "periods") logs = [];
          if (filter === "symptoms" || filter === "moods") periods = [];
          toolResultObj = {
            totalPeriods: context.periods?.length || 0,
            periods,
            logs,
            cycleStats: context.cycleStats || null,
            summary: context.retrievedSummary || null
          };
          let rawStr = JSON.stringify(toolResultObj);
          if (rawStr.length > 6e3) {
            toolResultObj = {
              totalPeriods: context.periods?.length || 0,
              periods: periods.slice(0, 2),
              logs: logs.slice(0, 3),
              cycleStats: context.cycleStats || null,
              summary: context.retrievedSummary || null
            };
            rawStr = JSON.stringify(toolResultObj);
          }
          toolResponseContent = rawStr;
        } else if (fnName === "get_cycle_history") {
          activityTrail.push({
            step: "Cycle Baseline",
            detail: "Reading historical cycle pattern",
            status: "done"
          });
          toolResultObj = {
            avgCycleLength: context.cycleStats?.avgCycleLength ?? null,
            avgPeriodLength: context.cycleStats?.avgPeriodLength ?? null,
            lastPeriodStart: context.cycleStats?.lastPeriodStart || null,
            nextPeriodEarliest: context.cycleStats?.nextPeriodEarliest || null,
            nextPeriodLatest: context.cycleStats?.nextPeriodLatest || null,
            isDefault: context.cycleStats?.isDefault ?? context.cycleStatsIsDefault ?? false,
            note: context.cycleStats?.isDefault ?? context.cycleStatsIsDefault ? "Not enough data yet \u2014 these are defaults, not learned from logged cycles." : void 0
          };
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "check_overlap") {
          const rawEvents = safeEventCandidates.map((event) => ({ title: event.title, date: event.date, ...event.time ? { time: event.time } : {}, ...event.endDate ? { endDate: event.endDate } : {} }));
          if (!rawEvents.length || rawEvents.some((event) => !isValidDateKey(event.date))) {
            droppedUntraceableModelData = true;
            toolResultObj = { error: "I could not verify a planned event from the current message, so nothing was prepared." };
          } else {
            const overlaps = evaluateContextOverlaps(rawEvents.map((event) => ({ name: event.title, date: event.date, ...event.endDate ? { endDate: event.endDate } : {} })), context, today);
            planOverlaps = overlaps;
            livePlannedEvents = rawEvents;
            toolResultObj = { overlaps };
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "log_entry") {
          if (safeEntryCandidates.length === 0 && ["period_started", "period_ended", "daily_log"].includes(String(fnArgs.kind || "")) && !isQuestionOrInquiry(userPrompt) && !new RegExp("\\b(" + BACKFILL_EVENT_NOUNS + ")\\b", "i").test(userPrompt)) {
            const statedDate = resolveDateExpression(userPrompt, today, context.landmarkPacks);
            if (statedDate.date && !statedDate.needsClarification && statedDate.date <= today && fnArgs.date === statedDate.date) {
              safeEntryCandidates.push({ date: statedDate.date, flow: null, symptoms: [], mood: null, energy: null, sleep: null, notes: userPrompt, isApproximate: false, landmarkName: null, kind: fnArgs.kind, slipId: `slip-${statedDate.date}-${fnArgs.kind}` });
            }
          }
          const candidateIndex = safeEntryCandidates.findIndex((entry, index) => !usedSafeEntries.has(index) && entry.date === fnArgs.date);
          const selectedIndex = candidateIndex >= 0 ? candidateIndex : safeEntryCandidates.length === 1 && !usedSafeEntries.has(0) ? 0 : -1;
          const sourceEntry = selectedIndex >= 0 ? safeEntryCandidates[selectedIndex] : null;
          if (!sourceEntry) {
            droppedUntraceableModelData = true;
            toolResultObj = { success: false, error: "I could not verify a log from the current message, so nothing was prepared." };
          } else {
            usedSafeEntries.add(selectedIndex);
            const modelSymptoms = Array.isArray(fnArgs.symptoms) ? fnArgs.symptoms : [];
            const symptomKey = (value) => String(value).toLowerCase().replace(/\([^)]*\)/g, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
            const userSupportedSymptoms = [...new Set(safeEntryCandidates.flatMap((entry) => entry.symptoms || []).map(symptomKey))];
            const untraceableSymptom = modelSymptoms.some((sym) => !userSupportedSymptoms.includes(symptomKey(sym)));
            const dateIsSupported = safeEntryCandidates.some((entry) => entry.date === fnArgs.date);
            const flowIsSupported = !fnArgs.flow || safeEntryCandidates.some((entry) => entry.flow === fnArgs.flow);
            const kindIsSupported = !fnArgs.kind || safeEntryCandidates.some((entry) => entry.kind === fnArgs.kind);
            if (untraceableSymptom || !dateIsSupported || !flowIsSupported || !kindIsSupported || (fnArgs.endDate || null) !== null && !safeEntryCandidates.some((entry) => entry.endDate === fnArgs.endDate)) droppedUntraceableModelData = true;
            fnArgs = { ...fnArgs, date: sourceEntry.date, endDate: sourceEntry.endDate, flow: sourceEntry.flow, symptoms: sourceEntry.symptoms, mood: sourceEntry.mood, energy: sourceEntry.energy, sleep: sourceEntry.sleep, notes: userPrompt, isApproximate: sourceEntry.isApproximate, landmarkName: sourceEntry.landmarkName, kind: sourceEntry.kind };
            const validationError = validateEntryArgs(fnArgs, today);
            if (validationError) {
              toolResultObj = { error: validationError };
            } else {
              activityTrail.push({ step: "Structured Entry", detail: "Prepared log for " + fnArgs.date, status: "done" });
              structuredEntry = {
                date: sourceEntry.date,
                endDate: sourceEntry.endDate || null,
                flow: sourceEntry.flow || null,
                symptoms: sourceEntry.symptoms.map((symptom) => registerOrFindSymptom(symptom)).filter(Boolean),
                mood: sourceEntry.mood || null,
                energy: sourceEntry.energy ?? null,
                sleep: sourceEntry.sleep ?? null,
                notes: userPrompt,
                isApproximate: sourceEntry.isApproximate || false,
                landmarkName: sourceEntry.landmarkName || null,
                kind: sourceEntry.kind || "daily_log"
              };
              toolResultObj = { success: true, entry: structuredEntry };
              structuredEntries.push(structuredEntry);
            }
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        } else if (fnName === "update_entry") {
          const entryToPatch = targetEntry;
          if (!entryToPatch) {
            toolResultObj = { success: false, error: "No pending slip to update" };
          } else {
            const safeCorrection = fallbackResult.entry && fallbackResult.replacesExisting ? fallbackResult.entry : null;
            if (!safeCorrection) {
              droppedUntraceableModelData = true;
              toolResultObj = { success: false, error: "I could not verify this correction from the current message." };
            } else {
              const modelSymptoms = [...fnArgs.symptoms_add || [], ...fnArgs.addSymptoms || []];
              if (modelSymptoms.some((sym) => !safeCorrection.symptoms.includes(sym))) droppedUntraceableModelData = true;
              structuredEntry = safeCorrection;
              replacedViaCorrection = true;
              if (entryToPatch !== context.pendingEntry) structuredEntry = { ...structuredEntry, editsSavedEntry: true };
              toolResultObj = { success: true, entry: structuredEntry };
            }
          }
          toolResponseContent = JSON.stringify(toolResultObj);
        }
        toolCallsRecorded.push({
          id: call.id || "call_" + Date.now(),
          toolName: fnName,
          args: fnArgs,
          result: toolResultObj,
          latencyMs: Date.now() - toolCallStart,
          model,
          executedBy: "meta-model"
        });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: toolResponseContent
        });
      }
    }
    activityTrail.push({
      step: "Total Model Time",
      detail: modelCallMsTotal + " ms",
      status: "done"
    });
    let firstToolError = null;
    for (const c of toolCallsRecorded) {
      const e = c.result?.error;
      if (!firstToolError && typeof e === "string" && e) firstToolError = e;
    }
    const slipClaimed = /updated your (accession )?slip|slip[^.?!]{0,40}\bupdated\b|made those changes|correction (?:has been |is )?(?:saved|applied)/i.test(finalMessage);
    const updateSucceeded = toolCallsRecorded.some((c) => c.toolName === "update_entry" && c.result?.success);
    if (!structuredEntry && structuredEntries.length === 0 && livePlannedEvents.length === 0 && !(planOverlaps && planOverlaps.length > 0)) {
      if (slipClaimed && !updateSucceeded) {
        finalMessage = "There's no entry to change.";
      } else if (firstToolError) {
        finalMessage = "I could not save that: " + firstToolError + ". Which date did you mean?";
      } else {
        const isQuestion = isQuestionOrInquiry(userPrompt) || isOwnDataQuestion(userPrompt) || isOwnEventsQuestion(userPrompt);
        const falseSuccessClaim = !isQuestion && (/(?:i(?:'ve| have)? (?:logged|saved)|logged your (?:period|entry|symptoms?)|saved your (?:period|entry)|your entry is (?:all set|done|saved)|all set! i(?:'ve)? logged|prepared your log)/i.test(finalMessage) || /logged|saved|done|all set|good to go|prepared/i.test(finalMessage) && hasAnyLoggingOrPlanningCue(userPrompt));
        const isInformationalReply = isQuestion || /(?:no|not|haven't|have not|never|don't have any|nothing|without|before)\s+(?:logged|saved)/i.test(finalMessage) || /(?:based on|from)\s+your\s+logged/i.test(finalMessage);
        if (falseSuccessClaim && !isInformationalReply) {
          finalMessage = "I could not save that: no valid entry or event, so nothing was saved. Please tell me again what to log (for example 'period started today, heavy flow').";
        }
      }
    }
    const runCorrectiveLogCall = async () => {
      const severeHead = severeLive.isSevere ? severeLive.message : null;
      const head = severeHead || "I can log this for you";
      const failRedirect = severeHead ? severeHead : bannedOut.blocked ? REDIRECT_MESSAGES.verdict : MEDICAL_REFUSAL_MESSAGE;
      const failResult = (why) => ({
        message: failRedirect + " Please try again.",
        entry: null,
        needsClarification: false,
        activityTrail,
        toolCalls: toolCallsRecorded,
        mode: "offline",
        modeReason: "Output guard tripped (" + why + "); corrective log call failed"
      });
      const correctRemaining = modelDeadline - Date.now();
      if (correctRemaining <= 5e3) return failResult("no time left in budget");
      const cc = new AbortController();
      const ct = setTimeout(() => cc.abort(), Math.min(4e4, correctRemaining));
      const callStart = Date.now();
      try {
        const cres = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          redirect: "error",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          signal: cc.signal,
          body: JSON.stringify({
            model,
            messages: [...messages, { role: "user", content: "Call log_entry now with the facts in the user's message. No commentary." }],
            tools: TOOLS,
            tool_choice: { type: "function", function: { name: "log_entry" } },
            temperature: 0.2,
            max_tokens: MAX_REPLY_TOKENS
          })
        });
        clearTimeout(ct);
        if (!cres.ok) return failResult("corrective call failed");
        const cdata = await cres.json();
        const cmsg = cdata.choices && cdata.choices[0] && cdata.choices[0].message || {};
        const tcalls = cmsg.tool_calls || [];
        let centry = null;
        for (const call of tcalls) {
          let cargs = {};
          try {
            cargs = JSON.parse(call.function.arguments);
          } catch {
            cargs = {};
          }
          if (!call.function || call.function.name !== "log_entry") continue;
          const safeCorrection = fallbackResult.entry || null;
          if (!safeCorrection) {
            droppedUntraceableModelData = true;
            continue;
          }
          const modelSymptoms = Array.isArray(cargs.symptoms) ? cargs.symptoms : [];
          if (modelSymptoms.some((sym) => !safeCorrection.symptoms.includes(sym))) droppedUntraceableModelData = true;
          cargs = { ...cargs, date: safeCorrection.date, endDate: safeCorrection.endDate, flow: safeCorrection.flow, symptoms: safeCorrection.symptoms, mood: safeCorrection.mood, energy: safeCorrection.energy, sleep: safeCorrection.sleep, notes: userPrompt, kind: safeCorrection.kind };
          const verr = validateEntryArgs(cargs, today);
          if (verr) {
            toolCallsRecorded.push({ id: call.id || "call_corrective", toolName: "log_entry", args: cargs, result: { error: verr }, latencyMs: Date.now() - callStart, model, executedBy: "meta-model" });
            continue;
          }
          centry = {
            date: cargs.date || today,
            endDate: cargs.endDate || null,
            flow: cargs.flow || null,
            symptoms: (cargs.symptoms || []).map((st) => registerOrFindSymptom(st)).filter(Boolean),
            mood: cargs.mood || null,
            energy: cargs.energy ?? null,
            sleep: cargs.sleep ?? null,
            notes: cargs.notes || null,
            isApproximate: cargs.isApproximate || false,
            landmarkName: cargs.landmarkName || null,
            kind: cargs.kind || "daily_log"
          };
          toolCallsRecorded.push({ id: call.id || "call_corrective", toolName: "log_entry", args: cargs, result: { success: true, entry: centry }, latencyMs: Date.now() - callStart, model, executedBy: "meta-model" });
        }
        if (!centry) return failResult("no valid entry returned");
        activityTrail.push({ step: "Corrective Log Call", detail: "Blocked model reply replaced by a forced log_entry call", status: "done" });
        const tail = "I've prepared your log for " + centry.date + ". Please review and confirm below.";
        return ensureFactCoverageDisclosure({
          message: head + " " + tail,
          entry: centry,
          needsClarification: false,
          clarificationQuestion: null,
          activityTrail,
          toolCalls: toolCallsRecorded,
          mode: "live",
          modeReason: "Corrective log_entry after blocked model reply"
        }, userPrompt, today);
      } catch (e) {
        clearTimeout(ct);
        return failResult("corrective call timed out");
      }
    };
    const bannedOut = checkModelOutputGuard(finalMessage);
    if (bannedOut.blocked) {
      const hasResults = !!structuredEntry || structuredEntries.length > 0 || livePlannedEvents.length > 0 || planOverlaps !== void 0 && planOverlaps.length > 0;
      if (!hasResults) {
        if (isPeriodStartStatement(userPrompt) || severeLive.isSevere) {
          return await runCorrectiveLogCall();
        }
        activityTrail.push({ step: "Output Guard", detail: "Model reply replaced by fixed redirect (banned wording)", status: "done" });
        return { message: REDIRECT_MESSAGES.verdict, needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "live", modeReason: "Output guard replaced the model reply" };
      }
      const summaryEntry = collectBackfillEntries && structuredEntries.length > 0 ? structuredEntries[0] : structuredEntry;
      let summary = summaryEntry ? "Prepared your log for " + shortDateLabel(summaryEntry.date) + ". Please confirm." : "Prepared your log. Please confirm.";
      if (livePlannedEvents.length > 0) summary += " Prepared " + livePlannedEvents.length + " event" + (livePlannedEvents.length === 1 ? "" : "s") + ".";
      if (planOverlaps && planOverlaps.length > 0) summary += " Overlap checked.";
      finalMessage = summary;
      activityTrail.push({ step: "Output Guard", detail: "Model reply replaced with neutral summary (verdict wording removed)", status: "done" });
    }
    const outputGuard = checkMedicalAdviceGuardrail(finalMessage);
    if (outputGuard.isRefusal) {
      if (!structuredEntry && structuredEntries.length === 0 && livePlannedEvents.length === 0 && !(planOverlaps && planOverlaps.length > 0) && (isPeriodStartStatement(userPrompt) || severeLive.isSevere)) {
        return await runCorrectiveLogCall();
      }
      return {
        message: MEDICAL_REFUSAL_MESSAGE,
        needsClarification: false,
        activityTrail,
        toolCalls: toolCallsRecorded
      };
    }
    const alreadyNeutral = activityTrail.some((a) => a.step === "Output Guard");
    if (planOverlaps && planOverlaps.length > 0 && !alreadyNeutral && OVERLAP_CLAIM_RE.test(finalMessage)) {
      const lines = planOverlaps.map((o) => `${o.name || "Event"} on ${shortDateLabel(o.eventDate)}: ${o.overlapNote || "overlap checked"}`);
      finalMessage = lines.join(" ") + " " + OVERLAP_DISCLAIMER_TEXT;
      activityTrail.push({ step: "Output Guard", detail: "Model overlap claim replaced by the engine's wording", status: "done" });
    }
    if (finalMessage.includes("?") || finalMessage.toLowerCase().includes("before or after") || finalMessage.toLowerCase().includes("which day")) {
      needsClarification = true;
      clarificationQuestion = finalMessage;
    }
    if (severeCheck.isSevere) {
      if (!structuredEntry && fallbackResult.entry) {
        structuredEntry = fallbackResult.entry;
        if (fallbackResult.entries && fallbackResult.entries.length > 0) structuredEntries.push(...fallbackResult.entries);
      }
      const severeMsg = severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE;
      const cleanTail = !finalMessage.trim() || finalMessage.includes("talk to a doctor") ? `I've prepared your log for ${structuredEntry?.date || today}. Please review and confirm below.` : finalMessage.trim();
      finalMessage = cleanTail.startsWith(severeMsg) ? cleanTail : `${severeMsg} ${cleanTail}`;
    }
    if (!finalMessage.trim() && !structuredEntry && structuredEntries.length === 0 && livePlannedEvents.length === 0 && !(planOverlaps && planOverlaps.length > 0) && !needsClarification) {
      if (replyWasTruncated) {
        activityTrail.push({ step: "Truncated Live Reply", detail: "Meta model reply was cut off; offline parser used", status: "done" });
        if (caughtNothing(fallbackResult)) {
          return { message: "The live AI's reply was cut off, and I couldn't read your message on this device either. Please try again, or rephrase it in English.", entry: null, needsClarification: false, activityTrail, toolCalls: toolCallsRecorded, mode: "offline", modeReason: "Meta model reply was cut off" };
        }
        const why = lastFinishReason === "length" ? "token limit reached" + (lastUsage ? " (" + lastUsage + ")" : "") : "reply looked truncated";
        return { ...fallbackResult, activityTrail: [...activityTrail, ...fallbackResult.activityTrail || []], mode: "offline", modeReason: "Meta model reply was cut off (" + why + "), offline parser used" };
      }
      activityTrail.push({ step: "Empty Live Reply", detail: "Meta model returned no usable reply, offline parser used", status: "done" });
      return { ...fallbackResult, mode: "offline", modeReason: "Meta model returned no usable reply, offline parser used" };
    }
    if (!structuredEntry && structuredEntries.length === 0 && livePlannedEvents.length === 0 && !(planOverlaps && planOverlaps.length > 0) && !needsClarification && finalMessage.trim() && finalMessage.indexOf("?") === -1 && !/^(I could not save that|There's no entry)/.test(finalMessage) && fallbackResult.entry && !fallbackResult.needsClarification && !fallbackResult.discardedSlip) {
      structuredEntry = fallbackResult.entry;
      if (fallbackResult.entries && fallbackResult.entries.length > 0) structuredEntries.push(...fallbackResult.entries);
      finalMessage = "The live AI answered without preparing a slip, so I prepared this one on your device from what you said. Please review and confirm below \u2014 nothing is saved until you do.";
      activityTrail.push({ step: "Slip Recovery", detail: "Model returned prose only; on-device slip prepared from the same message", status: "done" });
    }
    if (droppedUntraceableModelData) finalMessage = (finalMessage.trim() + " I ignored details I could not verify from this message.").trim();
    const authoritativeEvents = [...livePlannedEvents];
    for (const event of safeEventCandidates) {
      if (!authoritativeEvents.some((saved) => sanitizeEventTitle(saved.title).toLowerCase() === sanitizeEventTitle(event.title).toLowerCase() && saved.date === event.date)) authoritativeEvents.push(event);
    }
    const authoritativeOverlaps = planOverlaps?.length ? planOverlaps : authoritativeEvents.length ? evaluateContextOverlaps(authoritativeEvents.map((event) => ({ name: event.title, date: event.date, ...event.endDate ? { endDate: event.endDate } : {} })), context, today) : planOverlaps;
    return withUnsupportedTimeDisclosure(ensureFactCoverageDisclosure({
      message: finalMessage,
      entry: collectBackfillEntries && structuredEntries.length > 0 ? structuredEntries[0] : structuredEntry,
      replacesExisting: replacedViaCorrection || void 0,
      entries: collectBackfillEntries && structuredEntries.length > 0 ? structuredEntries : void 0,
      needsClarification,
      clarificationQuestion,
      activityTrail,
      toolCalls: toolCallsRecorded,
      planOverlaps: authoritativeOverlaps,
      plannedEvents: authoritativeEvents.length > 0 ? authoritativeEvents : void 0,
      mode: "live",
      modeReason: apiKeySource === "server" && config.groqApiKey && !context.customApiKey?.trim() ? "Server Groq key" : null,
      usedPersonalAnchor: usedPersonalAnchorLive
    }, userPrompt, today), userPrompt);
  } catch (err) {
    console.error("[Lavender Agent] Error in runLavenderAgent");
    return { ...fallbackResult, mode: "offline", modeReason: `Offline parser \u2014 Meta model not used (${err?.message || "Meta API request failed"})` };
  }
}
var VALID_MOODS = ["Great", "Good", "Okay", "Low", "Irritable", "Anxious", "Emotional", "Calm"];
var LEXICONS = [en, hi, ml, ta, kn];
function phraseIndex(lower, phrase) {
  const p = phrase.toLowerCase().trim();
  if (!p) return -1;
  if (/^[a-z0-9\s'-]+$/i.test(p)) {
    const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = new RegExp(`\\b${escaped}(?:e?s)?\\b`, "i").exec(lower);
    return m ? m.index : -1;
  }
  return lower.indexOf(p);
}
function isNegatedAt(lower, idx) {
  if (idx < 0) return false;
  const before = lower.slice(Math.max(0, idx - 32), idx);
  if (/\b(no|not|without|never)\s+([\p{L}0-9]+\s+){0,3}$/iu.test(before)) return true;
  for (const lex of LEXICONS) for (const neg of lex.negations) {
    if (neg && before.trimEnd().endsWith(neg)) return true;
  }
  return false;
}
function hasExplicitCustomSymptomContext(text, phrase) {
  const idx = phraseIndex(text, phrase);
  if (idx < 0) return false;
  const before = text.slice(Math.max(0, idx - 48), idx);
  const after = text.slice(idx + phrase.length, idx + phrase.length + 36);
  return /(?:\bmy|\bi\s+(?:have|had|feel|felt|notice|noticed|experienced|experience)|\bi'm\s+(?:having|feeling|experiencing)|\b(?:with|experiencing|feeling|symptom(?:s)?\s*(?:is|are|include|of))|suffering\s+from)\s+(?:(?:a|an|the|some|this|that)\s+)?$/i.test(before) || /^\s*(?:is|are|was|were)\s+(?:aching|hurting|painful|swollen|stiff|itching|burning|tingling)\b/i.test(after);
}
function extractWithLexicon(text) {
  const lower = text.toLowerCase();
  const symptoms = [];
  for (const key of VALID_SYMPTOMS) {
    let found = false;
    for (const lex of LEXICONS) {
      for (const phrase of lex.symptoms[key] || []) {
        const idx = phraseIndex(lower, phrase);
        if (idx >= 0 && !isNegatedAt(lower, idx)) {
          found = true;
          break;
        }
      }
      if (found) break;
    }
    if (found) {
      let symLabel2 = key;
      if (key === "headache" && /\bbad\s+headache\b/i.test(lower)) symLabel2 = "headache (bad)";
      else if (key === "headache" && /\b(?:severe|painful)\s+headache\b/i.test(lower)) symLabel2 = "headache (painful)";
      else if (key === "headache" && /\bmild\s+headache\b/i.test(lower)) symLabel2 = "headache";
      else if (key === "cramps" && /\b(?:painful|severe|terrible)\s+cramps?\b/i.test(lower)) symLabel2 = "cramps (painful)";
      else if (key === "cramps" && /\bbad\s+cramps?\b/i.test(lower)) symLabel2 = "cramps (bad)";
      else if (key === "cramps" && /\bmild\s+cramps?\b/i.test(lower)) symLabel2 = "cramps";
      symptoms.push(symLabel2);
    }
  }
  const customList = loadCustomSymptoms();
  for (const c of customList) {
    const idx = phraseIndex(lower, c);
    if (idx >= 0 && isValidCustomSymptomName(c) && hasExplicitCustomSymptomContext(lower, c) && !isNegatedAt(lower, idx)) {
      if (!symptoms.includes(c)) symptoms.push(c);
    }
  }
  const achingMatch = lower.match(/\b(?:my\s+)?([a-z\s]+?)\s+(?:were|was|are|is)\s+(aching|hurting|painful|killing me|swollen|stiff)\b/i);
  if (achingMatch && !isNegatedAt(lower, achingMatch.index)) {
    const bodyPart = achingMatch[1].trim();
    if (bodyPart && !["it", "that", "there", "i", "which", "what"].includes(bodyPart)) {
      const symName = registerOrFindSymptom(`${bodyPart} ${achingMatch[2] === "aching" ? "aching" : achingMatch[2]}`);
      if (symName && isValidCustomSymptomName(symName) && !symptoms.includes(symName)) symptoms.push(symName);
    }
  }
  const bodySymptomMatch = lower.match(/\b(itching|iching|rash|pain|ache|cramp|swelling|burning|tingling|stiffness)\s+(?:on|in|around|near|at)\s+(?:the\s+|my\s+)?([a-z]+)\b/i);
  if (bodySymptomMatch && !isNegatedAt(lower, bodySymptomMatch.index)) {
    const rawSym = `${bodySymptomMatch[1]} on ${bodySymptomMatch[2]}`;
    const symName = registerOrFindSymptom(rawSym);
    if (symName && isValidCustomSymptomName(symName) && !symptoms.includes(symName)) symptoms.push(symName);
  }
  const commandedSymptom = lower.match(
    /\b(?:log|record|note|track)\s+(?:that\s+|my\s+|a\s+)?([a-z][a-z\s'-]{1,60}?)(?:\s+(?:for|on)\s+)?(?:today|yesterday|tomorrow|\d{4}-\d{2}-\d{2})\b/i
  );
  if (commandedSymptom) {
    const candidate = commandedSymptom[1].split(/\s+(?:and\s+)?(?:add|schedule|book|create|plan|put|set\s+up)\b/i)[0].replace(/\b(?:symptom|symptoms|feeling|feelings)\b/gi, " ").replace(/\s+(?:and|to|in|on|for|at|my|the)\s*$/i, "").replace(/\s+/g, " ").trim();
    const reserved = new RegExp("\\b(?:period|flow|bleeding|spotting|calendar|schedule|reminder|add|create|book|plan|" + EVENT_WORDS.join("|") + ")\\b", "i");
    if (candidate && !reserved.test(candidate) && candidate.split(/\s+/).length <= 6 && isValidCustomSymptomName(candidate)) {
      const symName = registerOrFindSymptom(candidate);
      if (symName && isValidCustomSymptomName(symName) && !symptoms.includes(symName)) symptoms.push(symName);
    }
  }
  let flow = null;
  if (/\bno (flow|bleeding)\b/i.test(lower)) flow = "none";
  else {
    const order = ["heavy", "medium", "light", "spotting"];
    outer: for (const level of order) {
      for (const lex of LEXICONS) {
        for (const phrase of lex.flow[level] || []) {
          const idx = phraseIndex(lower, phrase);
          if (idx >= 0 && !isNegatedAt(lower, idx)) {
            flow = level;
            break outer;
          }
        }
      }
    }
    if (!flow) for (const lex of LEXICONS) for (const phrase of lex.flow.none || []) {
      if (phraseIndex(lower, phrase) >= 0) {
        flow = "none";
        break;
      }
    }
  }
  let mood = null;
  const moodText = lower.replace(/\bgood\s+(morning|afternoon|evening|day|night)\b/gi, " ");
  const moodCandidates = [];
  for (const lex of LEXICONS) for (const [m, phrases] of Object.entries(lex.mood)) for (const phrase of phrases) moodCandidates.push({ mood: m, phrase });
  moodCandidates.sort((a, b) => b.phrase.length - a.phrase.length);
  for (const c of moodCandidates) {
    const idx = phraseIndex(moodText, c.phrase);
    if (idx >= 0 && !isNegatedAt(moodText, idx)) {
      mood = c.mood;
      break;
    }
  }
  let periodStart = false, periodEnd = false;
  for (const lex of LEXICONS) {
    if (lex.periodStart.some((ph) => phraseIndex(lower, ph) >= 0)) periodStart = true;
    if (lex.periodEnd.some((ph) => phraseIndex(lower, ph) >= 0)) periodEnd = true;
  }
  if (/\bperiod\s+(started|began|came)\b|\bstarted my period\b|\bgot my period\b|\bhad\s+(?:my\s+)?(?:first\s+)?period\b|\b(?:my\s+)?first\s+period\b|\bgot\s+my\s+first\s+period\b|\b(?:my\s+)?cycle\s+(?:started|began|came)\b/i.test(lower) || /\bperiod\s+(?:today|for\s+today|on\s+today|is\s+today)\b/i.test(lower) || /\b(?:log\s+(?:a\s+)?period|period\s+(?:for|on|is)?\s*(?:today|yesterday|tomorrow|tdy|tmrw|yday))\b/i.test(lower) || /\b(?:log|record)\s+(?:a\s+)?period\b/i.test(lower) || /\b(?:have|got|on)\s+(?:my\s+)?period\b/i.test(lower)) periodStart = true;
  if (/\bperiod\s+(ended|stopped|finished)\b|\bflow stopped\b/i.test(lower)) periodEnd = true;
  return { symptoms, flow, mood, periodStart, periodEnd };
}
function validateEntryArgs(args, today) {
  const min = addDaysToKey(today, -731);
  if (args.date !== void 0) {
    if (typeof args.date !== "string" || !isValidDateKey(args.date)) return "Invalid date: expected YYYY-MM-DD calendar date.";
    if (args.date < min || args.date > today) return `Invalid date: must be between ${min} and ${today} (today).`;
  }
  if (args.endDate !== void 0 && args.endDate !== null) {
    if (typeof args.endDate !== "string" || !isValidDateKey(args.endDate)) return "Invalid endDate: expected YYYY-MM-DD calendar date.";
    if (typeof args.date === "string" && isValidDateKey(args.date) && args.endDate < args.date) return "Invalid endDate: must not be before date.";
    if (args.endDate > today || args.endDate < min) return "Invalid endDate: must be within the past 731 days and not in the future.";
  }
  if (args.flow !== void 0 && args.flow !== null && !["none", "spotting", "light", "medium", "heavy"].includes(args.flow)) return "Invalid flow value.";
  if (args.kind !== void 0 && !["period_started", "period_ended", "daily_log"].includes(args.kind)) return "Invalid kind value.";
  if (args.mood !== void 0 && args.mood !== null && !VALID_MOODS.includes(args.mood)) return "Invalid mood value.";
  if (args.energy !== void 0 && args.energy !== null && (!Number.isInteger(args.energy) || args.energy < 1 || args.energy > 5)) return "Invalid energy: must be an integer 1-5.";
  if (args.sleep !== void 0 && args.sleep !== null && (typeof args.sleep !== "number" || args.sleep < 0 || args.sleep > 24)) return "Invalid sleep: must be 0-24 hours.";
  const symptomLists = [args.symptoms, args.symptoms_add, args.symptoms_remove, args.addSymptoms, args.removeSymptoms];
  for (const list of symptomLists) if (list !== void 0 && (!Array.isArray(list) || list.some((s) => typeof s !== "string" || !s.trim()))) return "Invalid symptoms: expected array of symptom strings.";
  return null;
}
function entryDateMatchesLandmark(lm, date) {
  if (!date) return false;
  if (lm.resolvedDate === date) return true;
  return Math.abs(diffDateKeys(lm.resolvedDate || date, date)) <= 370;
}
function findMatchedEvent(text, matched) {
  if (!matched || matched.length === 0) return null;
  const lower = text.toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const ev of matched) {
    const tokens = ev.title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
    const score = tokens.filter((w) => lower.includes(w)).length;
    if (score > bestScore) {
      bestScore = score;
      best = ev;
    }
  }
  return bestScore > 0 ? best : null;
}
var BACKFILL_MAX_ENTRIES = 12;
var BACKFILL_MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
var BACKFILL_EVENT_NOUNS = "exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|class|session|lesson|seminar|birthday|anniversary|deadline|meeting|travel|holiday|shaadi|sangeet";
var BACKFILL_NUMBER_WORDS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12
};
var BACKFILL_MONTH_FULL = {
  jan: "January",
  january: "January",
  feb: "February",
  february: "February",
  mar: "March",
  march: "March",
  apr: "April",
  april: "April",
  may: "May",
  jun: "June",
  june: "June",
  jul: "July",
  july: "July",
  aug: "August",
  august: "August",
  sep: "September",
  sept: "September",
  september: "September",
  oct: "October",
  october: "October",
  nov: "November",
  november: "November",
  dec: "December",
  december: "December"
};
function backfillNumber(token) {
  const t = token.toLowerCase().trim();
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return BACKFILL_NUMBER_WORDS[t] ?? null;
}
function resolveBackfillDate(seg, today) {
  const year = parseInt(today.slice(0, 4), 10);
  const iso = seg.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const key = iso[1] + "-" + iso[2] + "-" + iso[3];
    if (!isValidDateKey(key)) return { none: true };
    if (key > today) return { future: key };
    return { date: key };
  }
  const ago = seg.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(days?|weeks?)\s+ago\b/i);
  if (ago) {
    const n = backfillNumber(ago[1]);
    if (n === null) return { none: true };
    const days = /week/i.test(ago[2]) ? n * 7 : n;
    return { date: addDaysToKey(today, -days) };
  }
  if (/\byesterday\b/i.test(seg)) return { date: addDaysToKey(today, -1) };
  if (/\btoday\b/i.test(seg)) return { date: today };
  const md = seg.match(new RegExp("\\b(\\d{1,2}(?:st|nd|rd|th)?\\s+(?:the\\s+)?(?:" + BACKFILL_MONTHS + ")\\b|\\b(?:" + BACKFILL_MONTHS + ")\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?)", "i"));
  if (md) {
    const raw = md[1].replace(/,/g, " ").replace(/\s+/g, " ").trim();
    const explicit = seg.match(/\b(20\d{2})\b/);
    if (explicit) {
      const key2 = parseMonthDay(raw, parseInt(explicit[1], 10));
      if (!key2) return { none: true };
      if (key2 > today) return { future: key2 };
      return { date: key2 };
    }
    let key = parseMonthDay(raw, year);
    if (!key) return { none: true };
    if (key > today) key = parseMonthDay(raw, year - 1);
    if (!key) return { none: true };
    return { date: key };
  }
  return { none: true };
}
function backfillBareMonth(seg) {
  if (/\d/.test(seg)) return null;
  let c = " " + seg.toLowerCase() + " ";
  c = c.replace(/\b(i|we|my|our|the|last|this|had|have|has|got|periods|period|started|starts|began|came|were|was|on|in|for|and|then|also)\b/g, " ");
  c = c.replace(/[^a-z]/g, " ").replace(/\s+/g, " ").trim();
  if (!/^[a-z]+$/.test(c)) return null;
  return BACKFILL_MONTH_FULL[c] || null;
}
function backfillRangeSeed(text, today) {
  const lower = text.toLowerCase();
  const finish = (a, b) => {
    const r1 = resolveBackfillDate(a, today);
    const r2 = resolveBackfillDate(b, today);
    if (!r1.date || !r2.date) return null;
    if (!(r1.date < r2.date) || r2.date > today) return null;
    return { date: r1.date, endDate: r2.date };
  };
  const started = lower.match(/\b(?:started|began)\s+(?:on\s+)?(.+?)\s+and\s+(?:it\s+|then\s+|it\s+then\s+)?(?:ended|stopped|finished)\s+(?:on\s+)?(.+)/);
  if (started) return finish(started[1], started[2]);
  const fromTo = lower.match(/\bfrom\s+(.+?)\s+(?:to|till|until|through)\s+(.+)/);
  if (fromTo) return finish(fromTo[1], fromTo[2]);
  const till = lower.match(/\b(.+?)\s+till\s+(.+)/);
  if (till) return finish(till[1], till[2]);
  const parts = text.split(/\s+[-\u2013\u2014]\s+/);
  if (parts.length === 2) return finish(parts[0], parts[1]);
  return null;
}
function extractBackfillDates(text, today) {
  if (!/\bperiods?\b|\bbled\b|\bbleeding\b|\bmenstruat/i.test(text)) return null;
  const ext = extractWithLexicon(text);
  const lower = text.toLowerCase();
  const hasDetail = ext.symptoms.length > 0 || ext.flow !== null || ext.mood !== null || /\benergy\s*(?:is|level|:)?\s*([1-5])\b/i.test(lower) || /(?:slept|sleep)\s*(?:for\s*)?(\d+(?:\.\d+)?)\s*(?:h|hours?)\b/i.test(lower) || /\b(\d+(?:\.\d+)?)\s*(?:h|hours?)\s+of\s+sleep\b/i.test(lower);
  if (hasDetail) return null;
  const range = backfillRangeSeed(text, today);
  if (range) return { seeds: [range], warnings: [], monthAsk: null };
  const eventRe = new RegExp("\\b(" + BACKFILL_EVENT_NOUNS + ")\\b", "i");
  const segments = text.split(/(?:,|;|&|\bthen\b|\balso\b|\band\b)/i).map((s) => s.trim()).filter(Boolean);
  const dates = [];
  const warnings = [];
  const bareMonths = [];
  for (const seg of segments) {
    if (eventRe.test(seg)) continue;
    if (severeTier(seg).isSevere) continue;
    const bare = backfillBareMonth(seg);
    if (bare) {
      if (!bareMonths.includes(bare)) bareMonths.push(bare);
      continue;
    }
    const r = resolveBackfillDate(seg, today);
    if (r.date) {
      dates.push(r.date);
      continue;
    }
    if (r.future) {
      warnings.push(r.future + " is in the future, so I left it out.");
      continue;
    }
    if (/\d/.test(seg) || new RegExp("\\b(?:" + BACKFILL_MONTHS + ")\\b", "i").test(seg)) {
      warnings.push("I could not place a date for: " + seg);
    }
  }
  const dupes = dates.length - new Set(dates).size;
  const unique = [...new Set(dates)].sort();
  if (dupes > 0) warnings.push("One date was mentioned twice, so I counted it once.");
  if (unique.length > BACKFILL_MAX_ENTRIES) {
    const dropped = unique.length - BACKFILL_MAX_ENTRIES;
    warnings.push("Keeping the " + BACKFILL_MAX_ENTRIES + " most recent of " + unique.length + " dates (" + dropped + " oldest left out).");
  }
  const seeds = unique.slice(Math.max(0, unique.length - BACKFILL_MAX_ENTRIES)).map((d) => ({ date: d }));
  if (seeds.length >= 2 && bareMonths.length > 0) {
    warnings.push(bareMonths[0] + " still needs a day: add it like " + bareMonths[0] + " 9.");
  }
  if (seeds.length >= 2) return { seeds, warnings, monthAsk: null };
  if (seeds.length === 1 && warnings.length > 0) return { seeds, warnings, monthAsk: null };
  if (bareMonths.length > 0) return { seeds: [], warnings, monthAsk: bareMonths[0] };
  return null;
}
function hasClearLogStatement(text) {
  const t = text.trim();
  if (/^(did|do|does|is|are|was|were|will|would|could|should|can|when|where|why|how|what|which|who|am|has|have)\b/i.test(t)) return false;
  if (/\b(?:my\s+period|period)\s+(?:started|began|came|ended|stopped|finished)\b/i.test(t)) return true;
  if (/\b(?:started|got)\s+my\s+period\b/i.test(t)) return true;
  if (/\bhad\s+(?:my\s+)?(?:first\s+)?period\b/i.test(t)) return true;
  if (/\b(?:my\s+)?cycle\s+(?:started|began|came)\b/i.test(t)) return true;
  if (/\b(?:my\s+)?first\s+period\b/i.test(t)) return true;
  if (/\bgot\s+my\s+first\s+period\b/i.test(t)) return true;
  if (/\b(?:heavy|medium|light|spotting|none)\s+flow\b/i.test(t)) return true;
  if (/\bflow\s+(?:was|is)\s+(?:very|really|so|quite|pretty\s+)?(?:heavy|medium|light|spotting|none)\b/i.test(t)) return true;
  if (/\bhad\s+spotting\b/i.test(t)) return true;
  const symptomHit = /\b(?:cramps?|headaches?|nausea|fatigue|bloating|back\s+pain|tender|acne|cravings|insomnia|dizziness|hot\s+flashes|spotting|bleeding)\b/i.test(t);
  if (!symptomHit) return false;
  if (/\b(?:today|tonight|yesterday|this\s+morning|last\s+night|tomorrow)\b/i.test(t)) return true;
  if (/\bago\b/i.test(t)) return true;
  if (/\b(?:last|this|next)\s+(?:week|month|night)\b/i.test(t)) return true;
  if (/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i.test(t)) return true;
  if (/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(t)) return true;
  if (/\bhaving\b/i.test(t)) return true;
  return false;
}
function detectNegationOnly(text, today, context) {
  if (context.pendingEntry) return null;
  const negatedToday = [];
  for (const sym of VALID_SYMPTOMS) {
    const symKey = sym.replace(/_/g, " ");
    if (new RegExp(`\\bno\\s+${symKey}\\b`, "i").test(text)) negatedToday.push(symKey);
  }
  const hasPositiveContent = (() => {
    const ext = extractWithLexicon(text);
    return ext.symptoms.length > 0 || ext.flow !== null || ext.mood !== null || ext.periodStart || ext.periodEnd;
  })();
  const mentionsToday = /\b(today|tonight|this morning|right now)\b/i.test(text);
  if (negatedToday.length === 0 || !mentionsToday || hasPositiveContent) return null;
  const pool = [...context.recentEntries || [], ...context.recentEntry ? [context.recentEntry] : []];
  const todayEntry = pool.find((e) => e && e.date === today);
  const onNote = todayEntry ? (todayEntry.symptoms || []).map((s) => String(s).replace(/_/g, " ").toLowerCase()) : [];
  const present = negatedToday.filter((s) => onNote.indexOf(s.toLowerCase()) !== -1);
  if (present.length > 0) {
    return { kind: "ask", question: "Remove " + present.join(" and ") + " from today's note?" };
  }
  return { kind: "noted" };
}
var CONVERSATION_PATTERNS = [
  /\bhow are (you|u)\b/i,
  /\bhow('s| is) it going\b/i,
  /\bwhat'?s (good|up|new|happening)\b/i,
  /\bwhat can (you|u) do\b/i,
  /\bwhat do (you|u) do\b/i,
  /^\s*help\s*[?!.,]*\s*$/i,
  /^\s*(hi+|hello+|hey+|hiya+)\b[?!.,]*\s*$/i,
  /\bhelp me\b/i,
  /\bhelp me understand\b/i,
  /\bthank(s| you| you so much| you very much)\b/i,
  /^(bye+|goodbye|good ?night|see you|take care)\b/i,
  /^(good ?morning|good ?afternoon|good ?evening)\b[?!.,]*$/i,
  /\b(?:who|what)\s+(?:are|r)\s+(?:you|u|ya)\b/i,
  /\bwhat(?:'s|\s+is)\s+your\s+name\b/i,
  /\byour\s+name\b/i,
  /\bwho\s+(?:made|built|created)\s+(?:you|u)\b/i,
  /\btell\s+me\s+about\s+(?:yourself|you|feather)\b/i,
  /\bwhat (is|are) feather\b/i,
  /\bexplain\b.*\bfeather\b/i,
  /\bhow\b[^.?!]*\bworks?\b/i,
  /\babout feather\b/i,
  /\bwhat (is|are) (this|this app)\b/i
];
var CONVERSATION_BLOCK_NOUNS = /\b(exam|wedding|trip|interview|party|flight|vacation|conference|presentation|dinner|meeting|birthday|anniversary|marathon|race|appointment|dentist|doctor|hospital|clinic|period|flow|bleed|blood|cramps?|pain|pill|tablet|medicine|pregnan|ovulat|fertil|normal|safe|should|would|could|can i|do i|log|logged|logging|record|save|delete|cycle|symptom)\b/i;
var CONVERSATION_DATE_RE = /\b\d\b|\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i;
function isConversationalMessage(text) {
  const t = text.trim();
  if (!t || t.length > 200) return false;
  const conv = detectConversational(t);
  if (conv.isConversational) {
    if (conv.kind === "social") return true;
    let stripped = stripConversationalNoise(t);
    stripped = stripped.replace(/^(?:good\s+(?:morning|afternoon|evening|day|night)|hi|hello|hey|hiya|howdy|sup|yo)\b/i, " ").trim();
    stripped = stripped.replace(/\bwhat(?:'s|\s+is)?\s+(?:good|up)\b/gi, " ").replace(/\bwhats\s+(?:good|up)\b/gi, " ").trim();
    if (!stripped) return true;
    const ext2 = extractWithLexicon(stripped);
    if (ext2.symptoms.length > 0 || ext2.flow !== null || ext2.mood !== null || ext2.periodStart || ext2.periodEnd) return false;
    if (CONVERSATION_BLOCK_NOUNS.test(stripped)) return false;
    if (CONVERSATION_DATE_RE.test(stripped)) return false;
    if (checkMedicalAdviceGuardrail(stripped).isRefusal) return false;
    if (checkFallSevereInput(stripped)) return false;
    return true;
  }
  if (!CONVERSATION_PATTERNS.some((p) => p.test(t))) return false;
  let rest = t;
  for (const p of CONVERSATION_PATTERNS) rest = rest.replace(p, " ");
  rest = rest.replace(/\b(hi+|hello+|hey+|hiya+|yo+|sup|howdy|bitch|bro|dude|feather|there|friend|man|girl|babe|hun|mate|bot|ai)\b/gi, " ");
  rest = rest.replace(/[?!.,\u2014-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!rest) return true;
  const ext = extractWithLexicon(rest);
  if (ext.symptoms.length > 0 || ext.flow !== null || ext.mood !== null || ext.periodStart || ext.periodEnd) return false;
  if (CONVERSATION_BLOCK_NOUNS.test(rest)) return false;
  if (CONVERSATION_DATE_RE.test(rest)) return false;
  if (checkMedicalAdviceGuardrail(rest).isRefusal) return false;
  if (checkFallSevereInput(rest)) return false;
  return true;
}
function conversationalReply(text) {
  if (text) {
    const conv = detectConversational(text);
    if (conv.reply) return conv.reply;
    const t = text.toLowerCase();
    if (/\b(?:who|what)\s+(?:are|r)\s+(?:you|u|ya)\b/i.test(t) || /\byour\s+name\b/i.test(t) || /\bwhat\s+(?:is|are)\s+feather\b/i.test(t) || /\btell\s+me\s+about\s+(?:yourself|you|feather)\b/i.test(t)) {
      return "I'm Feather, your private cycle and health companion. Everything you share stays directly on your device. I can log your periods and symptoms (like 'period started yesterday, medium flow'), calculate cycle predictions, or check if events on your calendar clash with your cycle. Ask me anything!";
    }
    if (/\bwhat\s+can\s+(?:you|u)\s+do\b/i.test(t) || /\bhelp\b/i.test(t)) {
      return "I can track your cycles and symptoms, answer questions about your logged history, and check if upcoming events clash with your period \u2014 all on this device without sharing data. Try 'period started yesterday' or 'do I have any events this month?'";
    }
    if (/\b(?:bye|goodbye|good\s*night|see\s*you|take\s*care)\b/i.test(t)) {
      return "Take care! I'm here whenever you need to check or log anything.";
    }
    if (/\b(?:thank|thanks)\b/i.test(t)) {
      return "You're welcome! Let me know if you need anything else.";
    }
  }
  return "Hi! I'm Feather, your private cycle companion. I can track your periods and symptoms, answer questions from your own past entries, and help you plan around events \u2014 all on this device. Try 'my period started yesterday', or ask me anything.";
}
function withIntent(result, userPrompt) {
  const r = result;
  if (!r.responseType) {
    const entry = r.entry;
    const entries = r.entries || [];
    const toolCalls = r.toolCalls || [];
    const validated = toolCalls.filter((c) => c && c.result && (c.result.success || c.result.entry || c.result.overlaps || c.result.events));
    const tools = validated.map((c) => c.toolName);
    const hasSevere = typeof r.message === "string" && (r.message.indexOf("please get help now from a trusted adult") !== -1 || r.message.indexOf("Important safety notice") !== -1);
    const isRefusalMsg = typeof r.message === "string" && (r.message === MEDICAL_REFUSAL_MESSAGE || Object.values(REDIRECT_MESSAGES).includes(r.message));
    if (entry && !entry.slipId) entry.slipId = "slip-" + entry.date + "-" + (entry.kind || "daily_log");
    entries.forEach((e, ii) => {
      if (e && !e.slipId) e.slipId = "slip-" + e.date + "-" + (e.kind || "daily_log") + "-" + ii;
    });
    if (r.replacesExisting && entry) {
      r.responseType = "correction";
    } else if (entries.length > 1) {
      r.responseType = "backfill";
    } else if (entry && (r.planOverlaps && r.planOverlaps.length > 0 || r.plannedEvents && r.plannedEvents.length > 0)) {
      r.responseType = "log";
    } else if (entry) {
      r.responseType = "log";
    } else if (r.planOverlaps && r.planOverlaps.length > 0 || r.plannedEvents && r.plannedEvents.length > 0) {
      r.responseType = tools.includes("check_overlap") ? "plan" : "event";
    } else if (r.needsClarification) {
      r.responseType = "clarification";
    } else if (isRefusalMsg) {
      r.responseType = "refusal";
    } else if (isConversationalMessage(userPrompt)) {
      r.responseType = "conversation";
    } else {
      r.responseType = "question";
    }
    const intentions = [];
    for (const c of validated) {
      if (c.toolName === "log_entry" && c.result.entry) intentions.push("log_entry:" + (c.result.entry.kind || "daily_log") + ":" + c.result.entry.date);
      else if (c.toolName === "update_entry") intentions.push("update_entry");
      else if (c.toolName === "check_overlap") intentions.push("check_overlap");
      else intentions.push(c.toolName);
    }
    if (hasSevere) intentions.push("severe-care-shown");
    if (isRefusalMsg) intentions.push("refusal");
    if (r.responseType === "conversation") intentions.push("conversational-reply");
    if (r.responseType === "clarification") intentions.push("clarify");
    r.intentions = intentions;
  }
  return result;
}
var CANCEL_SLIP_RE = /\b(?:undo\s+(?:that|this|it)|cancel\s+(?:that|this|it|the\s+(?:slip|entry|log))|scrap\s+(?:that|this|it)|(?:delete|discard|remove|drop)\s+(?:that|this|the)\s+(?:slip|entry|log|draft)|discard\s+(?:that|this|it)|don'?t\s+(?:log|save|record|keep)\s+(?:that|this|it)|do\s+not\s+(?:log|save|record|keep)\s+(?:that|this|it)|never\s*mind|forget\s+(?:it|that))\b|^\s*(?:discard|cancel|undo|scrap\s+it)\s*[.!]?\s*$/i;
function landmarkEventTitle(text, landmarkName) {
  let t = " " + text + " ";
  t = t.replace(/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|an|the)\s+(?:days?|weeks?)\s+(?:before|after|prior to|ahead of|following)\b/gi, " ");
  t = t.replace(/\b(?:the\s+)?(?:day|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(?:before|after)\b/gi, " ");
  const fest = landmarkName ? MILESTONES_DATA.find((m) => m.name === landmarkName) : null;
  const aliases = fest ? [fest.name, ...fest.aliases].filter(Boolean).sort((x, y) => y.length - x.length) : [];
  for (const al of aliases) t = t.replace(new RegExp(al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ");
  t = t.replace(/\b(?:on|is|starts?|at|coming up|before|after|around)\b/gi, " ").replace(/[^a-zA-Z' ]+/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/(?:^|\s)'s\b/g, " ").replace(/\s+/g, " ").trim();
  let prev = "";
  while (prev !== t) {
    prev = t;
    t = t.replace(/^(?:i\s+have|i've\s+got|ive\s+got|i\s+got|there\s+is|there's|we\s+have|my|our|the|a|an)\s+/i, "").trim();
  }
  return t || "Event";
}
function splitLogAndQuestion(text) {
  if (checkMedicalAdviceGuardrail(text).isRefusal) return null;
  const pieces = text.split(/(?<=[.?!])\s+|\s*;\s*|,?\s+(?:and\s+(?:also\s+)?|also\s+|then\s+)(?=(?:tell|let|show|what|when|how|is|are|do|did|have|has|can|could|will|log|record|please|started|my\s+period|period)\b)/i).map((x) => x.trim()).filter(Boolean);
  if (pieces.length < 2) return null;
  const q = [], l = [];
  for (const p of pieces) {
    const question = p.replace(/^(?:tell|let|show)\s+me\s+(?:know\s+)?/i, "").replace(/^(what|when|where)\s+I\s+/i, "$1 do I ");
    const asks = isOwnDataQuestion(question) || isOwnEventsQuestion(question) || isOwnDataQuestion(p) || isOwnEventsQuestion(p) || p.endsWith("?") && isQuestionOrInquiry(p);
    if (asks) q.push(isOwnDataQuestion(question) || isOwnEventsQuestion(question) ? question : p);
    else l.push(p);
  }
  if (!q.length || !l.length) return null;
  const logPart = l.join(". ");
  const ex = extractWithLexicon(logPart);
  const loggable = ex.symptoms.length > 0 || ex.flow !== null || ex.periodStart || ex.periodEnd || ex.mood !== null || /\b(log|record|note|period)\b/i.test(logPart);
  if (!loggable) return null;
  return { logPart, questionPart: q.join(" ") };
}
var REMINDER_REQUEST_RE = /\b(?:remind(?:er|ers|ing)?|notify|alert)\b/i;
var CLOCK_TIME_RE = /\b(?:at\s+)?(?:(?:0?[1-9]|1[0-2])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)|(?:[01]?\d|2[0-3]):[0-5]\d)\b/i;
function splitReminderRequest(text) {
  if (!REMINDER_REQUEST_RE.test(text)) return null;
  const clauses = text.split(/(?<=[.!?;])\s+|\s+(?:and|also|then)\s+/i).map((part) => part.trim()).filter(Boolean);
  const reminders = clauses.filter((part) => REMINDER_REQUEST_RE.test(part));
  const supported = clauses.filter((part) => !REMINDER_REQUEST_RE.test(part));
  return { supportedPart: supported.join(". "), reminderPart: reminders.join(". ") || text.trim() };
}
function withUnsupportedTimeDisclosure(result, text) {
  if (result.plannedEvents?.length) {
    const clauses = text.split(/;|\band\b|\n/i);
    const events = result.plannedEvents.map((event) => {
      const titleWords = event.title.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
      const scores = clauses.map((clause) => ({ clause, score: titleWords.filter((w) => clause.toLowerCase().includes(w)).length }));
      const best = Math.max(...scores.map((item) => item.score));
      const matching = scores.filter((item) => item.score > 0 && item.score === best).map((item) => item.clause);
      const clock = parseEventTime(result.plannedEvents.length === 1 ? text : matching.length ? matching.join(" ") : "");
      return clock ? { ...event, time: clock } : event;
    });
    const times = [...new Set(events.map((e) => displayEventTime(e.time)).filter(Boolean))];
    return { ...result, plannedEvents: events, message: result.message + (times.length && !times.every((t) => result.message.includes(t)) ? ` Time: ${times.join(", ")}.` : "") };
  }
  const time = text.match(CLOCK_TIME_RE)?.[0]?.trim();
  if (!time || !(result.plannedEvents && result.plannedEvents.length) && !result.entry && !(result.entries && result.entries.length)) return result;
  const disclosure = " Feather keeps your wording in the note, but does not have a structured time field yet.";
  return { ...result, message: (result.message || "").replace(/\s+$/, "") + disclosure };
}
function describeSlipChanges(changes) {
  return changes.map((c) => c.replace(/^Added symptom: /, "added ").replace(/^Removed symptom: /, "removed ").replace(/^(?:Flow updated to|Flow set to) /, "flow is now ").replace(/^Date updated to /, "date is now ").replace(/^Mood updated to /, "mood is now ").replace(/^Energy level set to /, "energy is now ")).join(", ");
}
var MAX_HISTORY_TURNS = 5;
function sanitizeConversationHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim() !== "").slice(-MAX_HISTORY_TURNS).map((m) => ({ role: m.role, content: m.content.slice(0, 2e3) }));
}
function detectFlowContradiction(text) {
  const pos = text.match(/\b((?:light|medium|moderate|heavy)\s+(?:flow|bleeding|period)|flow\s+(?:is|was)\s+(?:light|medium|heavy)|bleeding\s+(?:heavily|a\s+lot))\b/i);
  const neg = text.match(/\b(no\s+(?:bleeding|flow|blood)|not\s+bleeding|(?:haven'?t|didn'?t|did\s+not|have\s+not)\s+(?:bled|been\s+bleeding))\b/i);
  if (!pos || !neg) return null;
  if (/\b(?:none|spotting|light|medium|heavy)\s*,?\s*not\s+(?:none|spotting|light|medium|heavy)\b/i.test(text)) return null;
  const p = pos[1].toLowerCase(), n = neg[1].toLowerCase();
  return { positive: p, negative: n, question: `You mentioned ${p} and ${n} \u2014 which should I record? Say, for example, "${p}" or "no flow".` };
}
var OVERLAP_CLAIM_RE = /\b(?:overlap\w*|clash\w*|coincid\w*|in\s+the\s+clear|all\s+clear|safe|safely|risk[-\s]?free|period[-\s]?free|free\s+(?:of|from)\s+(?:your\s+)?period|won'?t\s+(?:have|get|be\s+on)\s+your\s+period|no\s+(?:period|bleeding)\s+(?:during|on|for))\b/i;
function looksTruncated(msg) {
  const t = (msg || "").trim();
  if (!t) return false;
  if (/[.!?।॥…)"'”’:]$/.test(t)) return false;
  if (/\b(?:and|or|the|a|an|to|of|with|your|for|so\s+i\s+will|i\s+will|because|but)$/i.test(t)) return true;
  if (/[\u0900-\u0DFF]/.test(t) && t.length < 80) {
    const last = Array.from(t.split(/\s+/).pop() || "");
    if (last.length <= 2) return true;
  }
  return false;
}
var OFFLINE_PHRASES = [
  // Hindi (Devanagari)
  [/(?:मेरा|मेरी)\s*/g, " "],
  [/पीरियड्?स?|माहवारी|मासिक\s*धर्म/g, " period "],
  [/शुरू\s*(?:हुआ|हुई|हो\s*गया|हो\s*गई|हो\s*गयी)/g, " started "],
  [/आज/g, " today "],
  [/परसों/g, " the day before yesterday "],
  [/कल/g, " yesterday "],
  // Malayalam (script)
  [/എന്റെ\s*/g, " "],
  [/പീരിയഡ്|ആർത്തവം/g, " period "],
  [/തുടങ്ങി|ആരംഭിച്ചു/g, " started "],
  [/ഇന്നലെ/g, " yesterday "],
  [/ഇന്ന്/g, " today "],
  // Romanized Hindi / Bengali / Malayalam
  [/\b(?:mera|meri|amar|aamar|ente)\b/gi, " "],
  [/\bperiods?\b|\bmahvari\b|\bmasik\b/gi, " period "],
  [/\bshuru\s+(?:hua|hui|ho\s+gaya|ho\s+gayi|hoyeche|hoyechhe|hoyecche|holo|hoye\s+geche)\b|\bthudangi\b|\bstart\s+hua\b/gi, " started "],
  [/\b(?:aaj|aj)\b|\binnu\b/gi, " today "],
  [/\b(?:gotokal|gatokal|kal|kaal|innale)\b/gi, " yesterday "],
  [/\bparson\b/gi, " the day before yesterday "]
];
var FUZZY_TARGETS = ["period", "started", "today", "yesterday", "heavy", "medium", "cramps", "headache", "bleeding", "spotting", "began"];
function osaDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_2, j) => i === 0 ? j : j === 0 ? i : 0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const cost = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function normalizeOfflineText(text) {
  let t = " " + text + " ";
  for (const [re, rep] of OFFLINE_PHRASES) t = t.replace(re, rep);
  t = t.replace(/[a-z]{4,}/gi, (w) => {
    const lw = w.toLowerCase();
    if (FUZZY_TARGETS.includes(lw)) return w;
    let best = null, bestD = 99;
    for (const target of FUZZY_TARGETS) {
      const max = target.length >= 7 ? 2 : 1;
      if (Math.abs(target.length - lw.length) > max) continue;
      const dd = osaDistance(lw, target);
      if (dd <= max && dd < bestD) {
        best = target;
        bestD = dd;
      }
    }
    return best ?? w;
  });
  t = t.replace(/\s+/g, " ").trim();
  const sov = t.match(/^(.*?)\bperiod\s+(today|yesterday|the day before yesterday)\s+started\b(.*)$/i);
  if (sov) t = `${sov[1]}period started ${sov[2]}${sov[3]}`.replace(/\s+/g, " ").trim();
  return t;
}
function isAmbiguousLogOrCalendarAttempt(text) {
  const norm = normalizeSpeech(text).toLowerCase();
  const hasCalendarCue = /\b(schedule|calendar|plans?|appointments?|commitments?|agenda|events?)\b/i.test(norm);
  const hasSensationCue = /\b(felt|feeling|hurts?|aching|painful|heavy|different|bad|weird|off|sore)\b/i.test(norm);
  const hasTimeCue = /\b(yesterday|tomorrow|today|tonight|this\s+morning|last\s+night|last\s+week|next\s+week|this\s+week|days?\s+ago)\b/i.test(norm);
  const hasCheckCue = /\b(?:check\s+(?:that|it|this|up|my|for\s+me)|wondering\s+about|looking\s+at)\b/i.test(norm);
  return hasCalendarCue || hasSensationCue || hasTimeCue && hasCheckCue || hasSensationCue && hasTimeCue || hasCheckCue;
}
function resolveClarifyingAnswer(text, openQuestion, priorPrompt, today, context) {
  const norm = normalizeSpeech(text).toLowerCase().trim();
  const prior = priorPrompt.trim();
  const offline = { mode: "offline", modeReason: "Clarification answered on device" };
  const activityTrail = [];
  const toolCalls = [];
  const confirmsExactDate = /\b(?:please\s+)?confirm\s+(?:the\s+)?date\b/i.test(openQuestion);
  if (confirmsExactDate) {
    const confirmed = resolveDateExpression(openQuestion, today, context.landmarkPacks);
    const affirmative = /^(?:yes|yeah|yep|yup|correct|right|exactly|sure|ok(?:ay)?|that(?:'s|\s+is)\s+(?:right|correct)|confirm(?:ed)?|go\s+ahead|do\s+it|please)\b[\s.!?]*$/i.test(norm);
    const negative = /^(?:no|nope|nah|incorrect|wrong|not\s+that|cancel|never\s*mind)\b[\s.!?]*$/i.test(norm);
    const supplied = resolveDateExpression(text, today, context.landmarkPacks);
    const selectedDate = affirmative && confirmed.date && !confirmed.needsClarification ? confirmed.date : !supplied.needsClarification ? supplied.date : null;
    if (selectedDate) {
      const resumed = parseLocally(`${prior} ${selectedDate}`.trim(), today, {
        ...context,
        openQuestion: null,
        priorPrompt: null
      });
      return {
        ...resumed,
        needsClarification: Boolean(resumed.needsClarification),
        clarificationQuestion: resumed.clarificationQuestion,
        activityTrail: [{ step: "Date Confirmed", detail: `Confirmed ${selectedDate} against the original log`, status: "done" }, ...resumed.activityTrail || []]
      };
    }
    if (negative) {
      return {
        message: "Okay, nothing was recorded. Tell me the correct date when you're ready.",
        entry: null,
        needsClarification: false,
        clarificationQuestion: void 0,
        activityTrail,
        toolCalls,
        ...offline
      };
    }
  }
  if (/which\s+event\s+should\s+i\s+change|what\s+(?:date|time)\s+should\s+i\s+use\s+for/i.test(openQuestion)) {
    const resumed = parseLocally(`${prior} ${text}`.trim(), today, {
      ...context,
      openQuestion: null,
      priorPrompt: null,
      pendingEntry: null,
      pendingEntries: []
    });
    if (resumed.clarificationQuestion?.trim().toLowerCase() === openQuestion.trim().toLowerCase()) {
      return {
        message: "I still can't identify one event confidently, so nothing changed. Name the event and the new date together.",
        entry: null,
        plannedEvents: [],
        needsClarification: false,
        activityTrail,
        toolCalls,
        ...offline
      };
    }
    return { ...resumed, needsClarification: Boolean(resumed.needsClarification), activityTrail: [...activityTrail, ...resumed.activityTrail || []] };
  }
  if (/Did you want to log that as an entry|check your calendar|ask something else/i.test(openQuestion)) {
    const isAffirmation = /^(?:yes|yeah|yep|yup|sure|ok|okay|please|do\s+it|definitely|absolutely|go\s+ahead|y)\b[?!.,]*\s*$/i.test(norm);
    const isLogChoice = isAffirmation || /\b(?:log(?:\s+it|\s+that|\s+as\s+an\s+entry|\s+entry)?|entry|as\s+an\s+entry|the\s+first(?:\s+one)?|first|option\s+1)\b/i.test(norm) || /^\s*1\s*$/.test(norm);
    const isCalendarChoice = /\b(?:check(?:\s+my|\s+the)?\s+calendar|calendar|my\s+calendar|schedule|agenda|events?|the\s+second(?:\s+one)?|second|option\s+2)\b/i.test(norm) || /^\s*2\s*$/.test(norm);
    const isAskChoice = /\b(?:ask(?:\s+something(?:\s+else)?)?|something\s+else|the\s+third(?:\s+one)?|third|option\s+3|neither|just\s+chatting|chat|questions?|neither\s+one)\b/i.test(norm) || /^\s*3\s*$/.test(norm);
    const isNegative = /\b(?:no|nope|nah|not\s+really|cancel|discard|never\s*mind)\b/i.test(norm);
    if (isLogChoice) {
      activityTrail.push({ step: "Clarification Answered", detail: "User chose to log entry from prior statement", status: "done" });
      const priorExt = extractWithLexicon(prior);
      const priorDate = resolveDateExpression(prior, today, context.landmarkPacks);
      const hasDate = !!priorDate && !priorDate.needsClarification && !!priorDate.date;
      const targetDate = hasDate ? priorDate.date : today;
      const hasContent = priorExt.symptoms.length > 0 || priorExt.flow !== null || priorExt.mood !== null || priorExt.periodStart || priorExt.periodEnd;
      const hasSensation = /\b(felt|feeling|hurts?|aching|painful|heavy|different|bad|weird|off|sore)\b/i.test(prior);
      if (hasContent || hasDate || hasSensation) {
        const resumed = parseLocally(prior, today, { ...context, openQuestion: null, priorPrompt: null });
        if (resumed.entry || resumed.entries && resumed.entries.length > 0) {
          return {
            ...resumed,
            message: `Recorded based on your confirmation: ${resumed.message}`,
            needsClarification: false,
            clarificationQuestion: void 0,
            activityTrail: [...activityTrail, ...resumed.activityTrail || []]
          };
        }
        const dailyEntry = {
          date: targetDate,
          flow: null,
          symptoms: priorExt.symptoms,
          mood: priorExt.mood,
          energy: null,
          sleep: null,
          notes: prior,
          isApproximate: false,
          landmarkName: null,
          kind: "daily_log",
          dateExplanation: null,
          dateWindow: null,
          slipId: `slip-${targetDate}-daily_log`
        };
        return {
          message: `Prepared a daily log for ${shortDateLabel(targetDate)}: "${prior}". Review and confirm below.`,
          entry: dailyEntry,
          entries: [dailyEntry],
          needsClarification: false,
          clarificationQuestion: void 0,
          activityTrail,
          toolCalls,
          ...offline
        };
      }
      return {
        message: `Understood! What would you like to log for ${shortDateLabel(today)}? You can tell me things like 'period started yesterday, medium flow' or 'headache today'.`,
        entry: null,
        needsClarification: false,
        clarificationQuestion: void 0,
        activityTrail,
        toolCalls,
        ...offline
      };
    }
    if (isCalendarChoice) {
      activityTrail.push({ step: "Clarification Answered", detail: "User chose to check calendar", status: "done" });
      const calAns = buildOwnEventsAnswer(prior, { ...context, today, hasCalendarContext: true }) || buildOwnEventsAnswer("what is on my calendar", { ...context, today, hasCalendarContext: true });
      if (calAns) {
        return {
          message: calAns.message,
          entry: null,
          needsClarification: false,
          clarificationQuestion: void 0,
          activityTrail,
          toolCalls,
          ...offline
        };
      }
      return {
        message: "Checking your calendar: you have no conflicting events scheduled. Tell me anytime if you'd like to plan an event or check a specific date.",
        entry: null,
        needsClarification: false,
        clarificationQuestion: void 0,
        activityTrail,
        toolCalls,
        ...offline
      };
    }
    if (isAskChoice) {
      activityTrail.push({ step: "Clarification Answered", detail: "User chose conversation/questions", status: "done" });
      return {
        message: "I'm here to help! Ask me anything about your cycle history, predictions, or how Feather works.",
        entry: null,
        needsClarification: false,
        clarificationQuestion: void 0,
        activityTrail,
        toolCalls,
        ...offline
      };
    }
    if (isNegative) {
      activityTrail.push({ step: "Clarification Answered", detail: "User cancelled clarification", status: "done" });
      return {
        message: "No problem, nothing was logged. Let me know if you need anything else!",
        entry: null,
        needsClarification: false,
        clarificationQuestion: void 0,
        activityTrail,
        toolCalls,
        ...offline
      };
    }
    activityTrail.push({ step: "Clarification Resolved", detail: "Unclear clarification answer resolved cleanly without repeating question", status: "done" });
    return {
      message: `Got it. I won't record an entry for that. You can log an entry (e.g. 'period started today') or check your calendar anytime!`,
      entry: null,
      needsClarification: false,
      clarificationQuestion: void 0,
      activityTrail,
      toolCalls,
      ...offline
    };
  }
  if (/Did you mean\s+(20\d\d)[^?]*or\s+(20\d\d)\?/i.test(openQuestion)) {
    const ym = openQuestion.match(/Did you mean\s+(20\d\d)[^?]*or\s+(20\d\d)\?/i);
    const y1 = ym[1];
    const y2 = ym[2];
    let chosenYear = y2;
    if (norm.includes(y1) || /\b(?:first|passed|last\s+year|this\s+year)\b/i.test(norm)) {
      chosenYear = y1;
    } else if (norm.includes(y2) || /\b(?:second|next\s+year|upcoming|yes|yeah|sure)\b/i.test(norm)) {
      chosenYear = y2;
    }
    const updatedPrior = prior.replace(/\b20\d\d\b/g, "").trim() + " " + chosenYear;
    const resumed = parseLocally(updatedPrior, today, { ...context, openQuestion: null, priorPrompt: null });
    return {
      ...resumed,
      needsClarification: false,
      clarificationQuestion: void 0
    };
  }
  return null;
}
function caughtNothing(r) {
  return !r.entry && !(r.entries && r.entries.length) && !(r.plannedEvents && r.plannedEvents.length) && !(r.planOverlaps && r.planOverlaps.length) && typeof r.message === "string" && (/^I didn't catch (?:anything I can log|a change)/.test(r.message) || /^Did you want to log that as an entry/.test(r.message));
}
function parseLocally(text, today, context) {
  const first = parseLocallyCore(text, today, context);
  if (!caughtNothing(first)) return withUnsupportedTimeDisclosure(first, text);
  const normalized = normalizeOfflineText(text);
  if (!normalized || normalized.toLowerCase() === text.trim().toLowerCase()) return first;
  const second = parseLocallyCore(normalized, today, context);
  if (caughtNothing(second)) return first;
  second.activityTrail = [{ step: "Offline Normalisation", detail: `Read as: "${normalized}"`, status: "done" }, ...second.activityTrail || []];
  if (second.entry && second.entry.notes === normalized) second.entry = { ...second.entry, notes: text };
  return withUnsupportedTimeDisclosure(second, text);
}
function explicitEventTarget(text) {
  if (/\bmake\b/i.test(text) && !/\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/i.test(text)) return null;
  const discoursePrefix = text.match(/^\s*(?:actually|wait|instead)\b\s*,?\s*(.+)$/i);
  if (discoursePrefix) {
    const rest = discoursePrefix[1];
    const actionTarget = explicitEventTarget(rest);
    if (actionTarget) return actionTarget;
    const timePhrase2 = rest.match(/^(.+?)\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/i);
    if (timePhrase2) {
      const candidate = timePhrase2[1].replace(/^(?:my|the|a|an)\s+/i, "").trim();
      if (candidate && !/^(?:make\s+)?(?:it|this|that|the flow|my period)\b/i.test(candidate)) return candidate;
    }
  }
  const match = text.match(/\b(?:move|shift|reschedule|change|update|edit|push|bring|make)\s+(?:(?:my|the|our|a|an)\s+)?(.+?)(?=\s+(?:to|from|for|on|at)\b|\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b|[.!?]|$)/i);
  const timePhrase = match ? null : text.match(/^\s*(.+?)\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/i);
  const rawTarget = match?.[1] || timePhrase?.[1];
  if (!rawTarget) return null;
  const target = rawTarget.trim().replace(/\s+(?:event|booking|appointment)$/i, "").trim();
  if (!target || /^(?:(?:it|this|that|these|those|one|ones|them)\b.*|the other|that one|this one|my plans?|event|events|appointment|appointments|booking|bookings|calendar|plan|make\s+it(?:\s+.+)?|move\s+it|change\s+it)$/i.test(target)) return null;
  if (/\b(?:period|flow|bleeding|spotting|entry|log|note|symptom|mood|energy)\b/i.test(target)) return null;
  return target;
}
function parseLocallyCore(text, today, context) {
  const startTime = Date.now();
  const lower = text.toLowerCase();
  const currentYear = parseInt(today.slice(0, 4), 10);
  const activityTrail = [
    { step: "Processing Speech", detail: "Extracted keywords from voice transcript", status: "done" }
  ];
  const toolCalls = [];
  const offline = { mode: "offline", modeReason: "Offline parser \u2014 Meta model not used (offline rule engine)" };
  const severeLocal = severeTier(text);
  const wellbeing = wellbeingAnswer(text);
  if (wellbeing) return { message: wellbeing, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  const severeWinsLocal = severeLocal.isSevere && hasClearLogStatement(text);
  let medicalTail = null;
  if (!severeWinsLocal && checkMedicalAdviceGuardrail(text).isRefusal) {
    if (!hasClearLogStatement(text)) {
      return withIntent({ message: getGuardrailResponseMessage(text), ...severeLocal.isSevere && severeLocal.message ? { careSignpost: severeLocal.message } : {}, needsClarification: false, activityTrail: [{ step: "Safety Guardrail", detail: "Medical advice refusal", status: "done" }, ...severeLocal.isSevere ? [{ step: "Safety Escalation", detail: "Red-flag symptom: care signpost shown with the refusal", status: "done" }] : []], toolCalls: [], ...offline }, text);
    }
    medicalTail = " I can" + String.fromCharCode(39) + "t say whether that" + String.fromCharCode(39) + "s normal; please talk to a doctor.";
  }
  const severeCheck = severeLocal;
  if (severeCheck.isSevere) {
    activityTrail.push({ step: "Safety Escalation", detail: "Red-flag symptom detected \u2014 care-seeking signpost prepended", status: "done" });
  }
  if (isHesitation(text)) {
    const question = "What would you like help with \u2014 logging something, checking your history, or viewing your calendar?";
    return { message: question, entry: null, needsClarification: true, clarificationQuestion: question, activityTrail, toolCalls, ...offline };
  }
  const reminder = splitReminderRequest(text);
  if (reminder) {
    const unsupported = "I can't set reminders yet; you can export the calendar (.ics) from Settings.";
    if (!reminder.supportedPart) {
      return { message: unsupported, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
    }
    const supported = parseLocally(reminder.supportedPart, today, context);
    return { ...supported, message: `${supported.message} ${unsupported}`.trim(), needsClarification: supported.needsClarification };
  }
  if (/\bremind(?:er)?\b/i.test(text) && /\bperiod\b/i.test(text) && (/\bbefore\b/i.test(text) || /\bnext\b/i.test(text))) {
    return { message: "I can" + String.fromCharCode(39) + "t set reminders yet; you can export the calendar (.ics) from Settings.", entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  const multi = splitLogAndQuestion(text);
  if (multi) {
    const logRes = parseLocally(multi.logPart, today, context);
    const focus = Array.from(/* @__PURE__ */ new Set([...logRes.entry?.symptoms || [], ...logRes.entry?.flow ? [logRes.entry.flow] : [], ...extractWithLexicon(multi.logPart).symptoms]));
    const qBody = multi.questionPart.replace(/^(?:tell|let|show)\s+me\s+(?:know\s+)?/i, "");
    let ans = buildOwnDataAnswer(qBody, { ...context, currentDate: today, focusSymptoms: focus }) || buildOwnEventsAnswer(qBody, {
      events: context.events,
      periods: context.periods,
      cycleStats: context.cycleStats ? { lastPeriodStart: context.cycleStats.lastPeriodStart ?? null } : void 0,
      today,
      hasCalendarContext: true
    });
    let qPlannedEvents = logRes.plannedEvents || [];
    let qOverlaps = logRes.planOverlaps || [];
    let answerText = "";
    if (ans) {
      answerText = ans.message;
    } else {
      const qRes = parseLocally(qBody, today, { ...context, openQuestion: null, priorPrompt: null });
      if (qRes.plannedEvents && qRes.plannedEvents.length > 0) {
        qPlannedEvents = [...qPlannedEvents, ...qRes.plannedEvents];
      }
      if (qRes.planOverlaps && qRes.planOverlaps.length > 0) {
        qOverlaps = [...qOverlaps, ...qRes.planOverlaps];
      }
      answerText = qRes.message;
    }
    const handledLog = !!(logRes.entry || logRes.entries && logRes.entries.length || logRes.plannedEvents && logRes.plannedEvents.length);
    activityTrail.push({ step: "Multi-intent", detail: `log part: ${handledLog ? "slip prepared" : "not handled"}; question part: answered`, status: "done" });
    if (handledLog) {
      return {
        ...logRes,
        message: `${logRes.message} Also: ${answerText}`,
        activityTrail: [...activityTrail, ...logRes.activityTrail || []],
        plannedEvents: qPlannedEvents.length > 0 ? qPlannedEvents : logRes.plannedEvents,
        planOverlaps: qOverlaps.length > 0 ? qOverlaps : logRes.planOverlaps,
        multiIntent: true
      };
    }
    const msg = `${answerText} I couldn't prepare the log part for "${multi.logPart}" without a date or flow \u2014 let me know what date or flow you'd like to record.`;
    return {
      message: msg,
      entry: null,
      needsClarification: false,
      activityTrail,
      toolCalls,
      multiIntent: true,
      plannedEvents: qPlannedEvents.length > 0 ? qPlannedEvents : void 0,
      planOverlaps: qOverlaps.length > 0 ? qOverlaps : void 0,
      ...offline
    };
  }
  const COMPOUND_SPLIT_RE = /\b(?:and\s+also\s+(?:log|for|on|record)|also\s+log|and\s+log|and\s+(?:one\s+|another\s+)?(?:for|on)|and\s+(?:another\s+day|another\s+one))\b/i;
  const compoundCue = COMPOUND_SPLIT_RE.test(text);
  if (compoundCue && !splitLogAndQuestion(text) && !isCompareIntent(text) && !/\b(?:exam|wedding|trip|flight|vacation|interview|marathon|race|party|conference|presentation|meeting|appointment|dentist)\b/i.test(text)) {
    const cleanCompoundText = text.replace(/^(?:can|could|would|will)\s+(?:you|u)\s+(?:please\s+)?/i, "");
    let strippedText = cleanCompoundText;
    const firstFlowMatch = strippedText.match(/(?:with\s+)?(heavy|medium|mideuim|modest|light|spotting|none)(?:\s+flow)?\s+(?:on|for)\s+(?:the\s+)?(?:first|1st|fisrt)\s+(?:date|entry|day)/i) || strippedText.match(/(?:on|for)\s+(?:the\s+)?(?:first|1st|fisrt)\s+(?:date|entry|day)[^,.]*?\b(heavy|medium|mideuim|light|spotting|none)\b/i);
    let firstFlow = null;
    if (firstFlowMatch) {
      const raw = firstFlowMatch[1].toLowerCase().replace("mideuim", "medium");
      firstFlow = raw;
      strippedText = strippedText.replace(firstFlowMatch[0], " ");
    }
    const otherFlowMatch = strippedText.match(/(?:with\s+)?(heavy|medium|mideuim|modest|light|spotting|none)(?:\s+flow)?\s+(?:on|for)\s+(?:both\s+)?(?:the\s+)?(?:other|others|rest|remaining)(?:\s+(?:dates?|days?|entries?))?/i) || strippedText.match(/(?:on|for)\s+(?:both\s+)?(?:the\s+)?(?:other|others|rest|remaining)[^,.]*?\b(heavy|medium|mideuim|light|spotting|none)\b/i);
    let otherFlow = null;
    if (otherFlowMatch) {
      const raw = otherFlowMatch[1].toLowerCase().replace("mideuim", "medium");
      otherFlow = raw;
      strippedText = strippedText.replace(otherFlowMatch[0], " ");
    }
    const multiSymptomMatch = strippedText.match(/(?:and\s+)?(?:also\s+)?(?:had\s+|with\s+)?([a-z\s]+?)\s+(?:on|for)\s+(?:all|\d+)\s+(?:dates?|days?|entries?)/i);
    let globalSymptoms = [];
    if (multiSymptomMatch) {
      const symps = extractWithLexicon(multiSymptomMatch[1]).symptoms;
      if (symps.length) {
        globalSymptoms = symps;
        strippedText = strippedText.replace(multiSymptomMatch[0], " ");
      }
    }
    const parts = strippedText.split(COMPOUND_SPLIT_RE).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const subEntries = [];
      for (const p of parts) {
        const subClean = p.replace(/^for\s+/i, "").trim();
        const subText = /^\s*(?:log|record|started|began|got|had|period)\b/i.test(subClean) ? subClean : `log for ${subClean}`;
        const subRes = parseLocally(subText, today, context);
        if (subRes.entry && subRes.entry.date && subRes.entry.date <= today) {
          subEntries.push(subRes.entry);
        } else if (subRes.entries && subRes.entries.length > 0) {
          for (const se of subRes.entries) {
            subEntries.push(se);
          }
        } else {
          let resolvedDate = null;
          const year = parseInt(today.slice(0, 4), 10);
          const mOrd = subClean.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
          const mRev = subClean.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i);
          if (mOrd) {
            let k = parseMonthDay(mOrd[1] + " " + mOrd[2], year);
            if (k && k > today) k = parseMonthDay(mOrd[1] + " " + mOrd[2], year - 1);
            if (k && k <= today) resolvedDate = k;
          } else if (mRev) {
            let k = parseMonthDay(mRev[2] + " " + mRev[1], year);
            if (k && k > today) k = parseMonthDay(mRev[2] + " " + mRev[1], year - 1);
            if (k && k <= today) resolvedDate = k;
          }
          if (!resolvedDate) {
            const dRes = resolveDateExpression(subClean, today, context.landmarkPacks);
            if (dRes && dRes.date && dRes.date <= today) {
              resolvedDate = dRes.date;
            }
          }
          if (resolvedDate && resolvedDate <= today) {
            const ext = extractWithLexicon(subClean);
            subEntries.push({
              date: resolvedDate,
              flow: ext.flow || null,
              symptoms: ext.symptoms || [],
              mood: ext.mood || null,
              energy: null,
              sleep: null,
              notes: null,
              landmarkName: null,
              isApproximate: false,
              kind: ext.periodStart || ext.flow ? "period_started" : "daily_log"
            });
          }
        }
      }
      if (subEntries.length >= 2) {
        if (firstFlow && subEntries[0]) {
          subEntries[0].flow = firstFlow;
          if (["light", "medium", "heavy"].includes(firstFlow) && subEntries[0].kind === "daily_log") {
            subEntries[0].kind = "period_started";
          }
        }
        if (otherFlow) {
          for (let i = 1; i < subEntries.length; i++) {
            subEntries[i].flow = otherFlow;
            if (["light", "medium", "heavy"].includes(otherFlow) && subEntries[i].kind === "daily_log") {
              subEntries[i].kind = "period_started";
            }
          }
        }
        if (globalSymptoms.length) {
          for (const ent of subEntries) {
            for (const sym of globalSymptoms) {
              if (!ent.symptoms.includes(sym)) {
                ent.symptoms.push(sym);
              }
            }
          }
        }
        const subDescriptions = subEntries.map((e) => {
          return (e.kind === "period_started" ? "period start on " : "log for ") + shortDateLabel(e.date) + (e.flow ? ` (${e.flow} flow)` : "") + (e.symptoms.length ? ` (${e.symptoms.join(", ")})` : "");
        });
        activityTrail.push({ step: "Multi-entry Logging", detail: `Prepared ${subEntries.length} entries in one turn`, status: "done" });
        return {
          message: `Prepared ${subEntries.length} entries: ${subDescriptions.join("; ")}. Review and confirm below.`,
          entry: subEntries[0],
          entries: subEntries,
          needsClarification: false,
          activityTrail,
          toolCalls: subEntries.map((e, idx) => ({
            id: `call_multi_${Date.now()}_${idx}`,
            toolName: "log_entry",
            args: { date: e.date, kind: e.kind, flow: e.flow, symptoms: e.symptoms },
            result: { success: true, entry: e },
            latencyMs: 1,
            model: "offline-rule-engine",
            executedBy: "offline-rule-engine"
          })),
          ...offline
        };
      }
    }
  }
  const ownData = buildOwnDataAnswer(text, { ...context, currentDate: today });
  if (ownData) {
    activityTrail.push({ step: "Your Logged Data", detail: "Answered from your own logs, no model call", status: "done" });
    return { message: ownData.message, kind: ownData.kind, usedLiveModel: false, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  const negationOnly = detectNegationOnly(text, today, context);
  if (negationOnly?.kind === "ask") {
    return { message: negationOnly.question, entry: null, needsClarification: true, clarificationQuestion: negationOnly.question, activityTrail, toolCalls, ...offline };
  }
  if (negationOnly?.kind === "noted") {
    return { message: "Noted, nothing to log.", entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  const history = context.conversationHistory || [];
  const lastAssistantTurn = [...history].reverse().find((m) => m && m.role === "assistant");
  const lastAssistantContent = context.previousAssistantMessage || lastAssistantTurn?.content || "";
  const hasRecentCalendarContext = context.hasCalendarContext || /upcoming\s+event|calendar|nothing\s+in\s+your\s+calendar|on\s+my\s+calendar|tmrw\s+on|event\s+on|exam\s+on|wedding\s+on|trip\s+on|flight\s+on/i.test(lastAssistantContent) || Boolean(context.openQuestion && /calendar|event/i.test(context.openQuestion));
  const ownEvents = buildOwnEventsAnswer(text, {
    events: context.events,
    periods: context.periods,
    cycleStats: context.cycleStats ? { lastPeriodStart: context.cycleStats.lastPeriodStart ?? null } : void 0,
    today,
    hasCalendarContext: !!hasRecentCalendarContext,
    previousCalendarText: lastAssistantContent
  });
  if (ownEvents) {
    activityTrail.push({ step: "Your Calendar", detail: "Answered from your own calendar, no model call", status: "done" });
    return { message: ownEvents.message, kind: ownEvents.kind, usedLiveModel: false, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  if (context.openQuestion) {
    const clarified = resolveClarifyingAnswer(text, context.openQuestion, context.priorPrompt || "", today, context);
    if (clarified) {
      clarified.activityTrail = [{ step: "Clarification Answered", detail: `Answered: ${context.openQuestion}`, status: "done" }, ...clarified.activityTrail || []];
      return clarified;
    }
  }
  if (isConversationalMessage(text)) {
    activityTrail.push({ step: "Conversation", detail: "Greeting/help answered directly, no log created", status: "done" });
    return withIntent({ message: conversationalReply(text), entry: null, needsClarification: false, activityTrail, toolCalls, ...offline }, text);
  }
  if (context.openQuestion && context.priorPrompt) {
    const fragExt = extractWithLexicon(text);
    const fragSevere = severeTier(text);
    const fragHasContent = fragExt.symptoms.length > 0 || fragExt.flow !== null || fragExt.mood !== null || fragExt.periodStart || fragExt.periodEnd || fragSevere.isSevere;
    const fragWords = text.toLowerCase().split(/[^a-z]+/);
    const fragHasEvent = fragWords.some((w) => ("|" + BACKFILL_EVENT_NOUNS + "|").indexOf("|" + w + "|") !== -1);
    const fragIsQuestion = /\?/.test(text.trim()) || /^(did|do|does|is|are|was|were|will|would|could|should|can|when|where|why|how|what|which|who|am|has|have)[^a-z]/i.test(text.trim());
    const fragDate = resolveDateExpression(text, today, context.landmarkPacks);
    const fragHasDate = !!fragDate && !fragDate.needsClarification && !!fragDate.date;
    if ((!fragHasContent || !fragHasDate) && !fragHasEvent && !fragIsQuestion && !isConversationalMessage(text)) {
      const resumed = parseLocally(context.priorPrompt + " " + text, today, { ...context, openQuestion: null, priorPrompt: null });
      if (resumed.clarificationQuestion && resumed.clarificationQuestion.trim().toLowerCase() === context.openQuestion.trim().toLowerCase()) {
        resumed.needsClarification = false;
        resumed.clarificationQuestion = void 0;
        resumed.message = `I couldn't quite resolve that from your reply, so I haven't recorded anything yet. Tell me what you'd like to do, or say 'period started today' to log an entry.`;
      }
      resumed.activityTrail.unshift({ step: "Follow-up Context", detail: "Answered the open question with the prior turn", status: "done" });
      return resumed;
    }
  }
  const explicitCalendarPlanRequest = isTimedCalendarCreation(text) || classifyIntent(text) === "plan_event";
  const hasPendingSlip = !explicitCalendarPlanRequest && (!!context.pendingEntry || (context.pendingEntries || []).length > 0);
  const hasPendingEvent = (context.pendingEvents || []).length > 0;
  if (!hasPendingSlip && !hasPendingEvent && !hasAnyLoggingOrPlanningCue(text)) {
    const q = "I didn't catch anything I can log from that \u2014 try something like 'period started yesterday, medium flow'.";
    return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
  }
  const contra = detectFlowContradiction(text);
  if (contra) {
    activityTrail.push({ step: "Contradiction", detail: `Both "${contra.positive}" and "${contra.negative}" stated; asked which to record`, status: "clarify" });
    return { message: contra.question, entry: null, needsClarification: true, clarificationQuestion: contra.question, contradiction: true, activityTrail, toolCalls, ...offline };
  }
  const savedRef = text.match(/\b(today'?s|yesterday'?s|tonight'?s|(?:that|this|my\s+last|the\s+last|my\s+latest|the\s+latest)|(?:the\s+)?(?:entry|log|note)\s+(?:for|from|on)\s+(today|yesterday))\s*(?:entry|log|note)?\b/i);
  const namesSavedEntry = !!savedRef && /\b(entry|log|note)\b/i.test(text) && /\b(remove|delete|drop|take|add|change|make|set|fix|correct|update|edit|actually|not|no)\b/i.test(text) && !/\bdelete\s+(?:my\s+)?last\s+entry\b/i.test(text);
  if (namesSavedEntry) {
    const which = (savedRef[2] || savedRef[1]).toLowerCase();
    const pool = [...context.recentEntries || [], ...context.recentEntry ? [context.recentEntry] : []];
    const wantDate = /^yesterday/.test(which) ? addDaysToKey(today, -1) : /^(today|tonight)/.test(which) ? today : null;
    const saved = wantDate ? pool.find((e) => e.date === wantDate) : [...pool].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!saved) {
      const msg = wantDate ? `I couldn't find a saved entry for ${shortDateLabel(wantDate)}, so there's nothing to change.` : "I couldn't find a saved entry to change.";
      return { message: msg, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
    }
    const scrubbed = text.replace(/\b(?:from|in|on|for)\s+(?:today'?s|yesterday'?s|that|this|my\s+last|the\s+last)\s+(?:entry|log|note)\b/gi, " ").replace(/\b(?:today'?s|yesterday'?s)\s+(?:entry|log|note)\b/gi, " ");
    const edit = applySlipCorrections({ ...saved }, scrubbed, today);
    if (edit.changes.length === 0) {
      const named = extractWithLexicon(scrubbed).symptoms.filter((x) => !(saved.symptoms || []).includes(x));
      if (/\b(remove|delete|drop|take|no)\b/i.test(scrubbed) && named.length > 0) {
        const msg2 = `Your saved entry for ${shortDateLabel(saved.date)} doesn't have ${named.map((x) => String(x).replace("_", " ")).join(" or ")}, so there's nothing to remove.`;
        return { message: msg2, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
      }
      const msg = `I found your saved entry for ${shortDateLabel(saved.date)}, but I couldn't tell what to change. Try "remove the headache from ${wantDate === today ? "today's" : "that"} entry" or "change it to heavy flow".`;
      return { message: msg, entry: null, needsClarification: true, clarificationQuestion: msg, activityTrail, toolCalls, ...offline };
    }
    const updated = { ...edit.updated, originalDate: saved.date, editsSavedEntry: true, slipId: "edit-" + saved.date };
    activityTrail.push({ step: "Saved Entry Edit", detail: `Loaded ${saved.date}: ${edit.changes.join("; ")}`, status: "done" });
    toolCalls.push({ id: "call_update_" + Date.now(), toolName: "update_entry", args: { savedDate: saved.date, correction: text }, result: { updated, changes: edit.changes }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    return withIntent({ message: `I loaded your saved entry for ${shortDateLabel(saved.date)} with that change (${describeSlipChanges(edit.changes)}). Confirm below to update it \u2014 nothing changes until you do.`, entry: updated, replacesExisting: true, needsClarification: false, activityTrail, toolCalls, ...offline }, text);
  }
  const cancelEvent = text.match(/\b(?:cancel|delete|remove|drop|call\s+off|scrap|take\s+off|take)\s+(?:the\s+|my\s+|our\s+)?(.+?)(?:\s+(?:event|plan|plans|(?:off|from)\s+(?:my\s+|our\s+)?(?:calendar|plans)))?\s*[.!?]?\s*$/i);
  const mentionsLogContent = extractWithLexicon(text).symptoms.length > 0 || /\b(flow|period|spotting|bleeding|slip|entry|log|note)\b/i.test(text);
  if (cancelEvent && !mentionsLogContent && !CANCEL_SLIP_RE.test(text)) {
    const phrase = cancelEvent[1].replace(/\b(event|plan|plans|on\s+.+)$/i, "").trim();
    const stopW = /* @__PURE__ */ new Set(["the", "my", "our", "a", "an", "event", "plan", "on", "for", "please"]);
    const toks = phrase.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !stopW.has(w));
    const pool = (context.events || []).filter((e) => e && e.title && e.date && e.id);
    const hits = toks.length === 0 ? [] : pool.filter((e) => {
      const et = e.title.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
      return toks.every((w) => et.some((x) => x === w || x.startsWith(w) || x.length > 1 && w.startsWith(x)));
    });
    const looksLikeEvent = hits.length > 0 || /\b(wedding|exam|trip|interview|party|flight|vacation|conference|presentation|dinner|meeting|birthday|anniversary|marathon|race|appointment|shaadi|sangeet|holiday|event)\b/i.test(phrase);
    if (looksLikeEvent) {
      if (hits.length === 0) {
        const msg2 = `I couldn't find a saved event matching "${phrase}" in your calendar, so nothing was removed.`;
        return { message: msg2, entry: null, needsClarification: false, eventDeletionCandidates: [], activityTrail, toolCalls, ...offline };
      }
      if (hits.length === 1) {
        const h = hits[0];
        activityTrail.push({ step: "Event Cancel", detail: `Matched "${h.title}" on ${h.date}; waiting for confirmation`, status: "done" });
        return { message: `Remove "${h.title}" on ${shortDateLabel(h.date)} from your calendar? Tap Remove to confirm \u2014 nothing is deleted until you do.`, entry: null, needsClarification: false, eventDeletion: { id: String(h.id), title: h.title, date: h.date }, activityTrail, toolCalls, ...offline };
      }
      const list = hits.map((h) => `"${h.title}" on ${shortDateLabel(h.date)}`).join(", ");
      const msg = `You have more than one matching event: ${list}. Which event should I cancel?`;
      return { message: msg, entry: null, needsClarification: true, clarificationQuestion: msg, eventDeletionCandidates: hits.map((h) => ({ id: String(h.id), title: h.title, date: h.date })), activityTrail, toolCalls, ...offline };
    }
  }
  if (/\bdelete\s+(?:my\s+)?last\s+entry\b/i.test(text)) {
    return { message: "Open Chronicle or Calendar to delete entries.", entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  if (CANCEL_SLIP_RE.test(text)) {
    if (hasPendingSlip) {
      activityTrail.push({ step: "Slip Discarded", detail: "Pending slip cancelled by user", status: "done" });
      return { message: "Okay, I discarded that slip. Nothing was saved.", entry: null, discardedSlip: true, needsClarification: false, activityTrail, toolCalls, ...offline };
    }
    return { message: "There's no pending slip to discard.", entry: null, needsClarification: false, activityTrail, toolCalls, ...offline };
  }
  const isExplicitCorrection = /^\s*no[,.!?\s]/i.test(text) || /\bactually\b/i.test(text) || /\bmake it\b/i.test(text) || /\bchange\s+(?:the\s+)?(?:date|flow|mood|energy|it|to)\b/i.test(text) || /\b(?:add|remove|delete)\b/i.test(text) || /\balso had\b/i.test(text) || /\bset\s+(?:the\s+)?date\b/i.test(text) || /\b(?:none|spotting|light|medium|heavy)\s*,?\s*(?:and\s+)?not\s+(?:none|spotting|light|medium|heavy)\b/i.test(text) || /\bnot\s+(?:none|spotting|light|medium|heavy)\b/i.test(text) || /\bi\s+meant\b/i.test(text) || /\b(?:move|shift|reschedule|push|bring)\b[^.?!]{0,80}\b(?:to|earlier|later|before|after|back|forward)\b/i.test(text) || /\b(?:one|a|1)\s+day\s+(?:earlier|later|before|after)\b/i.test(text) || /\bno\s+wait\b/i.test(text) || /\b(?:wait|instead|rather)\b/i.test(text);
  const hasEventCorrectionCue = /^\s*no[,.!?\s]/i.test(text) || /\b(?:actually|correct|correction|update|edit|i\s+meant|instead|rather|wait)\b/i.test(text) || /\bmake\b(?=[^.?!]*\b(?:\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|morning|afternoon|evening|night)\b)/i.test(text) || /\b(?:change|move|shift|reschedule|push|bring)\b[^.?!]{0,80}\b(?:to|earlier|later|before|after|back|forward|the)\b/i.test(text) || /\b(?:one|a|1)\s+day\s+(?:earlier|later|before|after)\b/i.test(text) || /\b(?:on|not)\s+the\s+\d{1,2}(?:st|nd|rd|th)?\b/i.test(text);
  const pendingEventPool = [...context.pendingEvents || [], ...context.events || []].filter((event, i, all) => all.findIndex((other) => event.id ? other.id === event.id : other.title === event.title && other.date === event.date) === i);
  const explicitTarget = explicitEventTarget(text);
  const explicitTargetHits = explicitTarget ? referencedEvents(explicitTarget, pendingEventPool) : [];
  const eventCorrectionIntent = hasEventCorrectionCue && (explicitTargetHits.length > 0 || Boolean(explicitTarget) || pendingEventPool.length > 0 && ((context.pendingEvents || []).length === 1 || recentEventReferences(pendingEventPool, context.conversationHistory || [], context.previousAssistantMessage).length > 0)) && extractWithLexicon(text).symptoms.length === 0 && !/\b(?:period|flow|bleeding|spotting|entry|log|note)\b/i.test(text);
  if (hasEventCorrectionCue && (!context.pendingEntry || eventCorrectionIntent) && (pendingEventPool.length > 0 || explicitTarget)) {
    const titleHits = explicitTargetHits;
    const historyHits = recentEventReferences(pendingEventPool, context.conversationHistory || [], context.previousAssistantMessage);
    let candidates = titleHits.length > 0 ? titleHits : explicitTarget ? [] : historyHits.length > 0 ? historyHits : context.pendingEvents?.length === 1 ? context.pendingEvents : [];
    if (explicitTarget && candidates.length === 0) {
      const targetName = sanitizeEventTitle(explicitTarget) || explicitTarget;
      const message2 = `I don't see a saved ${targetName} in your calendar, so nothing changed. Would you like me to add one?`;
      return { message: message2, entry: null, entries: [], plannedEvents: [], needsClarification: true, clarificationQuestion: message2, activityTrail, toolCalls, ...offline };
    }
    const sourcePhrase = text.split(/\bto\b/i)[0];
    const sourceDate = resolveUpcomingCalendarDate(sourcePhrase, today, context.landmarkPacks).date;
    if (sourceDate) {
      const dateHits = candidates.filter((event) => event.date === sourceDate);
      if (dateHits.length) candidates = dateHits;
    }
    if (candidates.length !== 1) {
      const list = candidates.slice(0, 6).map((event) => `"${event.title}" on ${shortDateLabel(event.date)}`).join(", ");
      const q = `Which event should I change? ${list}.`;
      return { message: q, entry: null, plannedEvents: [], needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }
    const targetEv = candidates[0];
    const replacementText = text.split(/\b(?:to|instead of)\b/i)[1] || text;
    const newTime = parseEventTime(replacementText);
    if (newTime) {
      const updatedEvent2 = { ...targetEv, time: newTime };
      return withIntent({ message: `${updatedEvent2.title} on ${shortDateLabel(updatedEvent2.date)} at ${displayEventTime(newTime)}. Review the update below.`, plannedEvents: [updatedEvent2], replacesExisting: true, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline }, text);
    }
    const dayPartDefault = replacementText.match(/\b(morning|afternoon|evening|night)\b/i)?.[1]?.toLowerCase();
    if (dayPartDefault === "morning") {
      const time = "09:00";
      const updatedEvent2 = { ...targetEv, time };
      return withIntent({ message: `${updatedEvent2.title} on ${shortDateLabel(updatedEvent2.date)} at ${displayEventTime(time)}. Review the update below.`, plannedEvents: [updatedEvent2], replacesExisting: true, entry: null, needsClarification: false, activityTrail, toolCalls, ...offline }, text);
    }
    if (dayPartDefault) {
      const q = `What time should I use for "${targetEv.title}"?`;
      return { message: q, clarificationQuestion: q, needsClarification: true, entry: null, plannedEvents: [], activityTrail, toolCalls, ...offline };
    }
    let newDate = resolveUpcomingCalendarDate(replacementText, today, context.landmarkPacks).date;
    if (!newDate && /\b(?:one|a|1)\s+day\s+(?:earlier|before)\b/i.test(text)) newDate = addDaysToKey(targetEv.date, -1);
    if (!newDate && /\b(?:one|a|1)\s+day\s+(?:later|after)\b/i.test(text)) newDate = addDaysToKey(targetEv.date, 1);
    if (!newDate) {
      const titleCorrection = text.match(/\b(?:it\s+is|it'?s|make\s+it|change(?:\s+it)?\s+to)\s+(?:an?\s+)?(.+?)(?:\s+instead)?[.!?]*$/i);
      if (titleCorrection && !/\b\d{1,2}(?:st|nd|rd|th)\b/i.test(text)) {
        const requested = titleCorrection[1].replace(/\s+instead\b.*$/i, "").trim();
        const knownNoun = requested.match(/\b(dentist|doctor|train|workshop|call|meeting|appointment|birthday|wedding|exam|trip|interview|party|flight|conference|presentation|dinner|marathon|race)\b/i)?.[1];
        const newTitle = sanitizeEventTitle(knownNoun || requested);
        if (newTitle && newTitle !== "event" && newTitle.toLowerCase() !== targetEv.title.toLowerCase()) {
          const updatedEvent2 = { ...targetEv, title: newTitle };
          activityTrail.push({ step: "Event Preview Correction", detail: `Updated only the title for ${targetEv.title}`, status: "done" });
          return withIntent({
            message: `Updated your event to ${updatedEvent2.title} on ${shortDateLabel(updatedEvent2.date)}.`,
            plannedEvents: [updatedEvent2],
            entry: null,
            entries: [],
            replacesExisting: true,
            needsClarification: false,
            activityTrail,
            toolCalls,
            ...offline
          }, text);
        }
      }
      const dayMatches = [...text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi)];
      const replacement = dayMatches.find((match) => {
        const before = text.slice(Math.max(0, (match.index || 0) - 12), match.index || 0);
        return !/\bnot\s+(?:the\s+)?$/i.test(before);
      });
      if (replacement) {
        const day = parseInt(replacement[1], 10);
        const candidate = `${targetEv.date.slice(0, 8)}${String(day).padStart(2, "0")}`;
        if (isValidDateKey(candidate)) newDate = candidate;
      }
      if (!newDate) {
        const wordOrdinal = text.match(/\b(?:thirty[\s-]+first|twenty[\s-]+(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|twentieth|thirtieth|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth)\b/i)?.[0];
        const day = wordOrdinal ? spelledDayValue(wordOrdinal) : null;
        if (day) {
          const candidate = `${targetEv.date.slice(0, 8)}${String(day).padStart(2, "0")}`;
          if (isValidDateKey(candidate)) newDate = candidate;
        }
      }
    }
    if (!newDate) {
      const q = `What date should I use for "${targetEv.title}"?`;
      return { message: q, entry: null, plannedEvents: [], needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }
    if (newDate === targetEv.date) {
      return { message: `"${targetEv.title}" is already on ${shortDateLabel(targetEv.date)}. Nothing changed.`, entry: null, plannedEvents: [], needsClarification: false, activityTrail, toolCalls, ...offline };
    }
    const updatedEvent = { ...targetEv, date: newDate };
    const overlaps = evaluateContextOverlaps([{ name: updatedEvent.title, date: updatedEvent.date, ...updatedEvent.endDate ? { endDate: updatedEvent.endDate } : {} }], context, today);
    activityTrail.push({ step: "Event Preview Correction", detail: `Updated only the date for ${targetEv.title}: ${targetEv.date} -> ${updatedEvent.date}`, status: "done" });
    toolCalls.push({
      id: "call_update_event_" + Date.now(),
      toolName: "update_entry",
      args: { event: updatedEvent },
      result: { updated: updatedEvent, changes: [`Date updated to ${updatedEvent.date}`] },
      latencyMs: 1,
      model: "offline-rule-engine",
      executedBy: "offline-rule-engine"
    });
    const replyMsg = `Updated your event to ${updatedEvent.title} on ${shortDateLabel(updatedEvent.date)}.` + (overlaps && overlaps.length > 0 ? ` ${overlaps[0].overlapNote}` : "");
    return withIntent({
      message: replyMsg,
      plannedEvents: [updatedEvent],
      planOverlaps: overlaps,
      replacesExisting: true,
      entry: null,
      entries: [],
      needsClarification: false,
      activityTrail,
      toolCalls,
      ...offline
    }, text);
  }
  const lastEntryMentioned = /\b(?:my\s+)?last\s+entry\b/i.test(text);
  const hasCorrectionVerb = /\b(change|changed|correct|correction|fix|fixed|update|updated|edit|edited)\b/i.test(text);
  const namedDate = (isExplicitCorrection || lastEntryMentioned || hasCorrectionVerb) && !context.pendingEntry ? namesNonTodayDate(text, today, context.landmarkPacks) : null;
  const mentionsToday = /\b(today|tonight|this morning|right now)\b/i.test(text);
  const todayOnlyStatement = mentionsToday && !namedDate && !lastEntryMentioned;
  let targetSlip = explicitCalendarPlanRequest ? null : context.pendingEntry ?? null;
  let namedDateMatched = false;
  if (!targetSlip && (isExplicitCorrection || lastEntryMentioned || hasCorrectionVerb && namedDate) && !todayOnlyStatement) {
    if (namedDate) {
      const pool = [...context.pendingEntries || [], ...context.recentEntries && context.recentEntries.length ? context.recentEntries : context.recentEntry ? [context.recentEntry] : []];
      const namedHit = pool.find((e) => e.date === namedDate) ?? null;
      if (namedHit) {
        targetSlip = namedHit;
        namedDateMatched = true;
      }
    } else if ((context.pendingEntries || []).length > 0) {
      const pendRows = (context.pendingEntries || []).map((e) => e.date).filter(Boolean);
      const uniqueDates = Array.from(new Set(pendRows));
      if (uniqueDates.length === 1) {
        targetSlip = (context.pendingEntries || [])[0];
      } else if (uniqueDates.length > 1) {
        const pendQ = "Which date should I change? Your pending dates are " + uniqueDates.sort().join(", ") + ".";
        return { message: pendQ, entry: null, needsClarification: true, clarificationQuestion: pendQ, activityTrail, toolCalls, ...offline };
      } else {
        targetSlip = selectCorrectionTarget(text, null, context.recentEntry, context.recentEntries);
      }
    } else {
      const notDateMatch = text.match(/\bnot\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
      if (notDateMatch && context.recentEntry && !context.recentEntry.date.endsWith(notDateMatch[1].padStart(2, "0"))) {
        const askMsg = "Which entry did you want to change?";
        return { message: askMsg, entry: null, needsClarification: true, clarificationQuestion: askMsg, activityTrail, toolCalls, ...offline };
      }
      targetSlip = selectCorrectionTarget(text, null, context.recentEntry, context.recentEntries);
    }
  }
  if (targetSlip && (context.pendingEntry || isExplicitCorrection || lastEntryMentioned || namedDateMatched)) {
    const correctionRes = applySlipCorrections(targetSlip, text, today);
    if (correctionRes.changes.length > 0 && targetSlip !== context.pendingEntry) {
      correctionRes.updated.editsSavedEntry = true;
      correctionRes.updated.originalDate = targetSlip.originalDate || targetSlip.date;
    }
    if (correctionRes.changes.length > 0) {
      toolCalls.push({ id: "call_update_" + Date.now(), toolName: "update_entry", args: { correction: text }, result: { updated: correctionRes.updated, changes: correctionRes.changes }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
      activityTrail.push({ step: "Entry Preview Correction", detail: correctionRes.changes.join("; "), status: "done" });
      const what = describeSlipChanges(correctionRes.changes);
      let updatedEntries = void 0;
      if (context.pendingEntries && context.pendingEntries.length > 0) {
        updatedEntries = context.pendingEntries.map((pe) => {
          const res = applySlipCorrections(pe, text, today);
          return res.updated;
        });
      }
      const isDateCorrection2 = correctionRes.changes.some((c) => c.startsWith("Date updated"));
      const cleanDate = shortDateLabel(correctionRes.updated.date) + (correctionRes.updated.date.slice(0, 4) !== today.slice(0, 4) ? ` ${correctionRes.updated.date.slice(0, 4)}` : "");
      const replyMsg = isDateCorrection2 ? `Updated your entries to ${cleanDate}.` : `I've updated your entry preview (${what}). Please review below.` + (medicalTail || "");
      return withIntent({ message: replyMsg, entry: correctionRes.updated, entries: updatedEntries, needsClarification: false, replacesExisting: true, activityTrail, toolCalls, ...offline }, text);
    }
    if (context.pendingEntry && targetSlip === context.pendingEntry && (isExplicitCorrection || !hasAnyLoggingOrPlanningCue(text))) {
      const q = "Your pending slip is unchanged \u2014 it already has that, or I couldn't find a change in your message. Try 'make the flow heavy', 'it started yesterday', 'add cramps' or 'remove the headache'.";
      activityTrail.push({ step: "Entry Preview Correction", detail: "No change found; pending slip kept as is", status: "done" });
      return { message: q, entry: null, needsClarification: false, slipUnchanged: true, activityTrail, toolCalls, ...offline };
    }
  }
  if (hasPendingSlip && !hasAnyLoggingOrPlanningCue(text)) {
    const q = "I didn't catch a change for your pending slip, so it's still there unchanged. You can say things like 'make the flow heavy' or 'it started yesterday', or tap Discard.";
    return { message: q, entry: null, needsClarification: false, slipUnchanged: true, activityTrail, toolCalls, ...offline };
  }
  const isCorrectionAttempt = /\b(actually|make it\s+(?:light|heavy|medium|spotting|none)|change\s+(?:the\s+)?(?:date|flow)|(?:light|medium|heavy|spotting)\s*,?\s*not\s+(?:light|medium|heavy|spotting)|not\s+(?:light|medium|heavy|spotting)\s*,?\s*(?:but|actually)?\s*(?:light|medium|heavy|spotting)|move\s+(?:it\s+)?to|i\s+meant|(?:a\s+)?day\s+later|no\s+wait)\b/i.test(text);
  const namesExplicitDay = /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i.test(text) || /\b\d{4}-\d{2}-\d{2}\b/.test(text) || /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(text);
  const isDateCorrection = namesExplicitDay && /\b(change|move|correct|fix|update|edit|meant|later|wait)\b/i.test(text);
  const namesEventForEdit = /\b(wedding|exam|trip|interview|party|flight|vacation|conference|presentation|dinner|meeting|birthday|anniversary|marathon|race|appointment|shaadi|sangeet)\b/i.test(text);
  if (!targetSlip && (isCorrectionAttempt || isDateCorrection) && !/\bperiod\s+(?:started|ended)\b/i.test(text) && !namesEventForEdit) {
    const noEntryMsg = namesExplicitDay ? "There's no entry to change." : "I couldn't find a recent entry to correct.";
    return withIntent({
      message: noEntryMsg,
      entry: null,
      needsClarification: false,
      activityTrail: [{ step: "Correction Lookup", detail: "No recent entry found to correct", status: "done" }],
      toolCalls: [],
      ...offline
    }, text);
  }
  if (isCompareIntent(text)) {
    const comparison = buildDateComparison(text, today, context);
    if (!comparison) {
      const q = "Which two dates should I compare? Give both dates, like Nov 14 and Nov 21.";
      return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }
    activityTrail.push({ step: "Date Comparison", detail: comparison.message, status: "done" });
    toolCalls.push({ id: "call_compare_" + Date.now(), toolName: "check_overlap", args: { dates: comparison.dates.map((d) => d.date) }, result: { comparison }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    return { message: comparison.message, entry: null, needsClarification: false, activityTrail, toolCalls, comparison: { dates: comparison.dates, summary: comparison.summary }, plannedEvents: [], ...offline };
  }
  const intent = classifyIntent(text, !!targetSlip && (Boolean(context.pendingEntry) || isExplicitCorrection));
  const extraction = extractWithLexicon(text);
  const energyMatch = lower.match(/\benergy\s*(?:is|level|:)?\s*([1-5])\b/);
  const energy = energyMatch ? parseInt(energyMatch[1], 10) : null;
  const sleepMatch = lower.match(/\b(?:slept|sleep)\s*(?:for\s*)?(\d+(?:\.\d+)?)\s*(?:h|hours?)\b/) || lower.match(/\b(\d+(?:\.\d+)?)\s*(?:h|hours?)\s+of\s+sleep\b/);
  const sleep = sleepMatch ? parseFloat(sleepMatch[1]) : null;
  const EVENT_NOUNS = [
    "wedding",
    "exam",
    "trip",
    "interview",
    "party",
    "flight",
    "vacation",
    "conference",
    "presentation",
    "dinner",
    "meeting",
    "birthday",
    "anniversary",
    "marathon",
    "race",
    "appointment",
    "class",
    "session",
    "lesson",
    "seminar",
    "lecture",
    "rehearsal",
    "workshop",
    "shaadi",
    "sangeet",
    ...CALENDAR_ACTIVITY_WORDS
  ];
  const MONTH_RE = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
  const planDateRe = new RegExp(`\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_RE})|(?:${MONTH_RE})\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+\\d{4})?\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, "gi");
  const eventMatches = [];
  const planDateSpans = [];
  let planDateInvalid = false;
  const passedPlanCandidates = [];
  {
    let m;
    let prevEnd = 0;
    const cleanTitle = (seg) => {
      let t = seg.split(/[.!?\n;]+/).pop() || seg;
      t = t.split(/,|\band\b/i).pop() || t;
      t = t.replace(/[,";]+\s*$/g, "").trim();
      t = t.replace(/\s+(?:(?:on|in)\s+)?(?:the\s+)?(?:morning|afternoon|evening|night)\s+of\s*$/i, "").trim();
      t = t.replace(/^[\s,.;:!?\-&]+/, "").trim();
      t = t.replace(/^\s*(?:and|&|also|plus|then)\s+/i, "");
      let prevLead = "";
      while (prevLead !== t) {
        prevLead = t;
        t = t.replace(
          /^\s*(?:log|record|add|save|create|schedule|put\s+down|put|set\s+up|i\s+also\s+have|i\s+have|i've\s+got|ive\s+got|i\s+got|there\s+is|there's|we\s+have|we've\s+got|i\s+am\s+(?:worried|nervous|anxious|excited|stressed|thinking|planning|going|preparing)\s+(?:about|for|to)|i'm\s+(?:worried|nervous|anxious|excited|stressed|thinking|planning|going|preparing)\s+(?:about|for|to)|im\s+(?:worried|nervous|anxious|excited|stressed|thinking|planning|going|preparing)\s+(?:about|for|to)|worried\s+about|nervous\s+about|excited\s+for|preparing\s+for|planning\s+for|going\s+to|planning\s+to\s+(?:attend|go\s+to)?)\s+/i,
          ""
        ).replace(/^\s*(?:an?|the|my|our|his|her|their|meri|mere|mera|hamari|apni|apne|yeh|ye|woh|wo|ek)\s+/i, "").trim();
      }
      let prev = "";
      while (prev !== t) {
        prev = t;
        t = t.replace(/\s*(?:\b(?:is|was|scheduled|planned|happening|coming up|on|at|for|from|to attend)\b)\s*$/i, "").trim();
      }
      t = t.replace(/\bcoming up\b/gi, "").replace(/\s+/g, " ").trim();
      t = t.replace(/^\s*(?:an?|the|my|our|his|her|their|meri|mere|mera|hamari|apni|apne|yeh|ye|woh|wo|ek)\s+/i, "").trim();
      return t;
    };
    const focusNounTitle = (candidate, sentence) => {
      if (!/\bperiod\b/i.test(sentence)) return candidate;
      const focus = candidate.match(new RegExp(`\\b(?:my|the|a|an|during(?:\\s+my)?|for(?:\\s+my)?)\\s+(${EVENT_NOUNS.join("|")})\\b`, "i"));
      return focus ? focus[1].toLowerCase() : candidate;
    };
    const rangeSpans = [];
    {
      const DATE_ALT = `(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_RE})|(?:${MONTH_RE})\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+\\d{4})?|\\d{4}-\\d{2}-\\d{2}`;
      const rangeRe = new RegExp(`\\bfrom\\s+(${DATE_ALT})\\s+(?:to|till|through|-|\\u2013)\\s+(${DATE_ALT})|\\b(${DATE_ALT})\\s*(?:-|\\u2013|\\btill\\b)\\s+(${DATE_ALT})`, "gi");
      const resolveRangeDate = (raw) => {
        const t = raw.trim();
        const explicitYear = /^\d{4}-\d{2}-\d{2}$/.test(t) || /\b20\d{2}\b/.test(t);
        return { key: resolveUpcomingCalendarDate(t, today, context.landmarkPacks).date, explicitYear };
      };
      let rm;
      while ((rm = rangeRe.exec(text)) !== null) {
        const startRaw = (rm[1] ?? rm[3] ?? "").trim();
        const endRaw = (rm[2] ?? rm[4] ?? "").trim();
        if (!startRaw || !endRaw) continue;
        const s = resolveRangeDate(startRaw);
        const e = resolveRangeDate(endRaw);
        if (!s.key || !e.key) continue;
        let start = s.key;
        let end = e.key;
        if (!s.explicitYear && !e.explicitYear && start < today) {
          const ns = resolveRangeDate(startRaw + " " + (currentYear + 1));
          const ne = resolveRangeDate(endRaw + " " + (currentYear + 1));
          if (!ns.key || !ne.key) continue;
          start = ns.key;
          end = ne.key;
        }
        if (end < start) continue;
        const sStart = Math.max(text.lastIndexOf(".", rm.index - 1) + 1, text.lastIndexOf("!", rm.index - 1) + 1, text.lastIndexOf("?", rm.index - 1) + 1, text.lastIndexOf("\n", rm.index - 1) + 1, text.lastIndexOf(";", rm.index - 1) + 1, 0);
        const rangeSentence = text.slice(sStart, rm.index + rm[0].length);
        if (/\b(?:bled|bleed|bleeding|period|periods|spotting|flow|menstruat\w*)\b/i.test(rangeSentence) && !/\b(?:exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|birthday|anniversary|meeting|holiday|travel)\b/i.test(rangeSentence)) continue;
        const rangeTitle = sanitizeEventTitle(focusNounTitle(cleanTitle(text.slice(sStart, rm.index)) || "Event", rangeSentence));
        eventMatches.push({ name: rangeTitle, date: start, endDate: end });
        rangeSpans.push({ index: rm.index, length: rm[0].length });
        planDateSpans.push({ index: rm.index, length: rm[0].length });
      }
    }
    while ((m = planDateRe.exec(text)) !== null) {
      if (rangeSpans.some((s) => m.index >= s.index && m.index < s.index + s.length)) continue;
      const rawDate = m[0];
      const explicitYear = /\b\d{4}\b/.test(rawDate) && !/^\d{4}-/.test(rawDate) ? parseInt(rawDate.match(/\b\d{4}\b/)[0], 10) : /^\d{4}-/.test(rawDate) ? parseInt(rawDate.slice(0, 4), 10) : null;
      const dateNoYear = rawDate.replace(/,?\s+\b\d{4}\b/, "");
      let resolvedDate = resolveUpcomingCalendarDate(rawDate, today, context.landmarkPacks).date;
      const seg = text.slice(prevEnd, m.index);
      const sentenceStart = Math.max(
        0,
        text.lastIndexOf(".", m.index - 1) + 1,
        text.lastIndexOf("!", m.index - 1) + 1,
        text.lastIndexOf("?", m.index - 1) + 1,
        text.lastIndexOf("\n", m.index - 1) + 1,
        text.lastIndexOf(";", m.index - 1) + 1
      );
      const nextStops = [
        text.indexOf(".", m.index + rawDate.length),
        text.indexOf("!", m.index + rawDate.length),
        text.indexOf("?", m.index + rawDate.length),
        text.indexOf("\n", m.index + rawDate.length),
        text.indexOf(";", m.index + rawDate.length)
      ].filter((idx) => idx !== -1);
      const sentenceEnd = nextStops.length > 0 ? Math.min(...nextStops) : text.length;
      const localSentence = text.slice(sentenceStart, sentenceEnd);
      const clauseBeforeDate = text.slice(Math.max(prevEnd, sentenceStart), m.index);
      prevEnd = m.index + rawDate.length;
      const hasEventNounInClauseOrSentence = /\b(exam|wedding|trip|interview|party|flight|vacation|marathon|race|conference|presentation|dinner|event|appointment|class|session|lesson|seminar|lecture|rehearsal|workshop|birthday|anniversary|deadline|meeting|travel|holiday|plan|planning|shaadi|sangeet|yoga|gym|running?|swimming?|workout|practice|training|walking?|cycling|pilates|dancing?|meditation|exercise)\b/i.test(localSentence);
      const hasCycleOrSymptomInSentence = /\b(period|periods|flow|spotting|bled|bleed|bleeding|menstruat\w*|cramps?|headaches?|nausea|fatigue|bloating|backache|back pain|tender breasts|mood|acne|insomnia|cravings|diarrhea|constipation|dizziness|hot flashes)\b/i.test(localSentence);
      const cleanedCandidate = cleanTitle(clauseBeforeDate);
      const genericTimedTitle = isTimedCalendarCreation(localSentence) && cleanedCandidate.split(/\s+/).length > 0;
      if (!hasEventNounInClauseOrSentence && !genericTimedTitle && (cleanedCandidate === "" || hasCycleOrSymptomInSentence || /^(?:to|from|and|on|at|until|till)$/i.test(cleanedCandidate))) continue;
      if (/\b(period|periods|flow|spotting|bled|bleed|bleeding|menstruat\w*)/i.test(clauseBeforeDate) && !hasEventNounInClauseOrSentence && !genericTimedTitle) continue;
      const title = sanitizeEventTitle(focusNounTitle(cleanedCandidate || "Event", localSentence));
      if (!resolvedDate || !isValidDateKey(resolvedDate)) {
        planDateInvalid = true;
        continue;
      }
      const trailingRange = text.slice(m.index + rawDate.length).match(/^\s*(?:to|till|through|until)\s+((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?))/i);
      const rangeEnd = trailingRange ? resolveUpcomingCalendarDate(trailingRange[1], today, context.landmarkPacks).date : null;
      const dateSpanLength = rawDate.length + (trailingRange?.[0].length || 0);
      planDateSpans.push({ index: m.index, length: dateSpanLength });
      if (trailingRange) rangeSpans.push({ index: m.index, length: dateSpanLength });
      eventMatches.push({ name: title, date: resolvedDate, ...rangeEnd && rangeEnd >= resolvedDate ? { endDate: rangeEnd } : {} });
    }
    if (eventMatches.length === 0 && !isQuestionOrInquiry(text)) {
      const command = text.match(/^\s*(?:please\s+)?(?:can\s+you\s+|could\s+you\s+)?(?:schedule|add|create|book|plan|put\s+down|record)\s+(.+)$/i);
      if (command && extractWithLexicon(text).symptoms.length === 0 && !/\b(?:period|flow|bleeding|spotting|cramps?|headache|nausea|fatigue)\b/i.test(text)) {
        const resolved2 = resolveUpcomingCalendarDate(text, today, context.landmarkPacks).date;
        const rawTitle = command[1].replace(/\s+(?:on|for|at)\s+.+$/i, "").trim();
        const title = sanitizeEventTitle(rawTitle);
        if (resolved2 && title && title !== "event") {
          eventMatches.push({ name: title, date: resolved2 });
        }
      }
    }
  }
  for (let i = passedPlanCandidates.length - 1; i >= 0; i--) {
    const c = passedPlanCandidates[i];
    if (/\b(birthday|anniversary)\b/i.test(c.name)) {
      eventMatches.push({ name: c.name, date: c.nextYear });
      passedPlanCandidates.splice(i, 1);
    }
  }
  const unplacedEvents = [];
  const eventNounRe = new RegExp(`\\b(${EVENT_NOUNS.join("|")})\\b`, "gi");
  let em;
  while ((em = eventNounRe.exec(text)) !== null) {
    const kw = em[1].toLowerCase();
    const alreadyMatched = eventMatches.some((e) => e.name.toLowerCase().includes(kw)) || passedPlanCandidates.some((c) => c.name.toLowerCase().includes(kw));
    if (!alreadyMatched && !unplacedEvents.includes(kw)) {
      unplacedEvents.push(kw);
    }
  }
  if (planDateInvalid && eventMatches.length === 0 && extractWithLexicon(text).symptoms.length === 0) {
    const q = "Which date did you mean for that event? Please give the day and month.";
    return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
  }
  let planOverlaps = void 0;
  if (eventMatches.length > 0) {
    activityTrail.push({ step: "Plan Around It", detail: `Found ${eventMatches.length} events`, status: "done" });
    try {
      const bad = eventMatches.find((e) => !isValidDateKey(e.date));
      if (bad) throw new Error(`Unparsed event date: ${bad.date}`);
      planOverlaps = evaluateContextOverlaps(eventMatches, context, today);
    } catch {
      const q = "Which date did you mean for that event? Please give the day and month.";
      return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }
    toolCalls.push({ id: "call_overlap_" + Date.now(), toolName: "check_overlap", args: { events: eventMatches }, result: { overlaps: planOverlaps }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
  }
  const hasLogContent = extraction.symptoms.length > 0 || extraction.flow !== null || extraction.mood !== null || energy !== null || sleep !== null || extraction.periodStart || extraction.periodEnd || severeCheck.isSevere;
  const matchedEvent = findMatchedEvent(text, context.matchedEvents);
  const usedPersonalAnchor = !!matchedEvent && /\b(after|before|around|week of)\b/.test(lower) && !!matchedEvent;
  const earlyLandmark = resolveLandmarkExpression(text, today, context.landmarkPacks);
  const isLandmarkPlan = /\b(plan|planning)\b/i.test(lower) && !hasLogContent && eventMatches.length === 0 && earlyLandmark.found && !!earlyLandmark.resolvedDate;
  const nextLandmark = earlyLandmark.found ? resolveNextLandmarkOccurrence(text, today, context.landmarkPacks) : null;
  if (isLandmarkPlan && earlyLandmark.resolvedDate) {
    if (nextLandmark) {
      eventMatches.push({ name: earlyLandmark.landmarkName || "Event", date: nextLandmark.resolvedDate });
      unplacedEvents.length = 0;
      activityTrail.push({ step: "Plan Around It", detail: `Found ${eventMatches.length} events`, status: "done" });
      planOverlaps = evaluateContextOverlaps(eventMatches, context, today);
      toolCalls.push({ id: "call_overlap_" + Date.now(), toolName: "check_overlap", args: { events: eventMatches }, result: { overlaps: planOverlaps }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    }
  }
  const EVENT_NOUN_RE = /\b(exam|party|trip|appointment|wedding|interview|birthday|dentist|flight|conference|presentation|holiday|vacation|marathon|race|dinner|event|meeting)\b/i;
  if (!hasLogContent && eventMatches.length === 0 && earlyLandmark.found && earlyLandmark.resolvedDate && (intent === "plan_event" || EVENT_NOUN_RE.test(lower))) {
    const title = landmarkEventTitle(text, earlyLandmark.landmarkName);
    if (!nextLandmark) {
      const q = `Which date is your ${title === "Event" ? "event" : title}? I don't have a verified upcoming date for ${earlyLandmark.landmarkName}.`;
      return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, ...offline };
    }
    eventMatches.push({ name: title, date: nextLandmark.resolvedDate });
    planOverlaps = evaluateContextOverlaps(eventMatches, context, today);
    activityTrail.push({ step: "Plan Around It", detail: `Found ${eventMatches.length} events`, status: "done" });
    toolCalls.push({ id: "call_overlap_" + Date.now(), toolName: "check_overlap", args: { events: eventMatches }, result: { overlaps: planOverlaps }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    return withIntent({ message: eventMatches.map((e) => `${e.name} on ${e.date}`).join("; "), entry: null, needsClarification: false, activityTrail, toolCalls, planOverlaps, plannedEvents: eventMatches.map((e) => ({ title: e.name, date: e.date })), usedPersonalAnchor, ...offline }, text);
  }
  const backfill = extractBackfillDates(text, today);
  if (backfill) {
    if (backfill.monthAsk) {
      const q = "Which day in " + backfill.monthAsk + '? Reply like "period started ' + backfill.monthAsk + ' 9".';
      return { message: q, entry: null, entries: [], needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, usedPersonalAnchor, ...offline };
    }
    const seeds = backfill.seeds;
    const dated = seeds.map((s) => s.date);
    const rangeNote = seeds.length === 1 && seeds[0].endDate ? " to " + seeds[0].endDate : "";
    const baseMsg = seeds.length === 1 ? "I found 1 period: " + dated[0] + rangeNote + ". Review and confirm below." : "I found " + seeds.length + " period starts: " + dated.join(", ") + ". Review and confirm below.";
    const warnMsg = backfill.warnings.length > 0 ? " " + backfill.warnings.join(" ") : "";
    const entries = seeds.map((s) => ({
      date: s.date,
      endDate: s.endDate || null,
      flow: null,
      symptoms: [],
      mood: null,
      energy: null,
      sleep: null,
      notes: text,
      isApproximate: false,
      landmarkName: null,
      kind: "period_started",
      dateExplanation: null,
      dateWindow: null
    }));
    for (const e of entries) {
      toolCalls.push({ id: "call_backfill_" + Date.now() + "_" + e.date, toolName: "log_entry", args: { date: e.date, kind: "period_started" }, result: { entry: { date: e.date } }, latencyMs: 1, model: "offline-rule-engine", executedBy: "offline-rule-engine" });
    }
    activityTrail.push({ step: "Backfill", detail: "Extracted " + seeds.length + " past period date" + (seeds.length === 1 ? "" : "s"), status: "done" });
    return ensureFactCoverageDisclosure({
      message: baseMsg + warnMsg,
      entry: entries[0],
      entries,
      needsClarification: false,
      activityTrail,
      toolCalls,
      planOverlaps,
      plannedEvents: eventMatches.map((e) => ({ title: e.name, date: e.date })),
      usedPersonalAnchor,
      ...offline
    }, text, today);
  }
  let logDatePeriodStart = false;
  if (!hasLogContent && intent !== "plan_event") {
    if (eventMatches.length === 0 && !matchedEvent && !earlyLandmark.found) {
      if (unplacedEvents.length > 0) {
        const q = `I couldn't place a date for: ${unplacedEvents.join(", ")}`;
        return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
      }
      const late = /\bperiod\s+(is\s+)?late\b|\blate period\b|\bmissed\s+(my\s+)?period\b|\bam\s+i\s+late\b/i.test(lower);
      const isPoliteLogRequest = /^(?:can|could|would|will)\s+(?:you|u)\s+(?:please\s+)?(?=log|record|note|save|add|track)\b/i.test(text.trim());
      const isQuestionLike = !isPoliteLogRequest && (/\?\s*$/.test(text.trim()) || /^(did|do|does|is|are|was|were|will|would|could|should|can|when|where|why|how|what|which|who|am|has|have)\b/i.test(text.trim()));
      const visitLog = !late && !isQuestionLike && /\bdoctor|clinic|appointment|check-?up|nurse|hospital\b/i.test(text) ? resolveDateExpression(text, today, context.landmarkPacks) : null;
      const isDatedVisitNote = !!visitLog && !visitLog.needsClarification && !!visitLog.date && visitLog.date <= today;
      const logDateResolved = !late && !isQuestionLike && /\b(log|record|note|save|add)\b/i.test(text) && !/(pill|tablet|medicine|medication|drug|dose|dosage|remind|delete|cancel|undo|discard)\b/i.test(text) ? resolveDateExpression(text, today, context.landmarkPacks) : null;
      const isLogDateRequest = !!logDateResolved && !logDateResolved.needsClarification && !!logDateResolved.date && logDateResolved.date <= today;
      if (isLogDateRequest) logDatePeriodStart = true;
      const startedFromEntries = [...context.recentEntries || [], ...context.recentEntry ? [context.recentEntry] : [], ...context.pendingEntry && context.pendingEntry.kind === "period_started" ? [context.pendingEntry] : []].filter((e) => e && e.kind === "period_started" && e.date).map((e) => e.date);
      const startedFromLogs = (context.logs || []).filter((g) => g && g.kind === "period_started" && g.logDate).map((g) => g.logDate);
      const lastStart = [...(context.periods || []).map((x) => x.startDate).filter(Boolean), ...context.cycleStats?.lastPeriodStart ? [context.cycleStats.lastPeriodStart] : [], ...startedFromEntries, ...startedFromLogs].filter(Boolean).sort().pop() || null;
      if (!isDatedVisitNote && !isLogDateRequest) {
        let q;
        const MONTHS_NUM = { jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03", apr: "04", april: "04", may: "05", jun: "06", june: "06", jul: "07", july: "07", aug: "08", august: "08", sep: "09", sept: "09", september: "09", oct: "10", october: "10", nov: "11", november: "11", dec: "12", december: "12" };
        const explicitFutureMatch = text.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/) || text.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\s+(20\d\d)\b/i) || text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(20\d\d)\b/i);
        let explicitFutureKey = null;
        if (explicitFutureMatch) {
          if (explicitFutureMatch[1] && /^\d{4}$/.test(explicitFutureMatch[1])) {
            explicitFutureKey = `${explicitFutureMatch[1]}-${explicitFutureMatch[2]}-${explicitFutureMatch[3]}`;
          } else if (explicitFutureMatch[3] && /^\d{4}$/.test(explicitFutureMatch[3])) {
            const mStr = explicitFutureMatch[1].toLowerCase();
            const dStr = explicitFutureMatch[2].padStart(2, "0");
            const yStr = explicitFutureMatch[3];
            explicitFutureKey = `${yStr}-${MONTHS_NUM[mStr] || "01"}-${dStr}`;
          }
        }
        if (explicitFutureKey && explicitFutureKey > today) {
          q = `${explicitFutureKey} is in the future, so I cannot log an entry for it.`;
        } else if (late) {
          q = lastStart ? `Your last logged period started ${shortDateLabel(lastStart)}. Has a new one started since, or is that the one you mean?` : "I can't tell if your period is late without a logged start \u2014 did it start? Tell me when, or say 'period started today' to log it.";
        } else if (hasPendingSlip) {
          q = "I didn't catch a change for your pending slip, so it's still there unchanged. You can say things like 'make the flow heavy' or 'it started yesterday', or tap Discard.";
        } else if (isAmbiguousLogOrCalendarAttempt(text)) {
          q = "Did you want to log that as an entry, check your calendar, or ask something else?";
        } else {
          q = "I didn't catch anything I can log from that - try something like 'period started yesterday, medium flow'.";
        }
        if (context.openQuestion && q.trim().toLowerCase() === context.openQuestion.trim().toLowerCase()) {
          const noRepeatMsg = "I couldn't quite resolve that from your reply, so I haven't recorded anything yet. Tell me what you'd like to do, or say 'period started today' to log an entry.";
          return { message: noRepeatMsg, entry: null, needsClarification: false, activityTrail, toolCalls, planOverlaps, ...offline };
        }
        return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
      }
    }
  }
  const planPassedQuestion = passedPlanCandidates.length > 0 && eventMatches.length === 0 && !logDatePeriodStart ? `Did you mean ${passedPlanCandidates[0].thisYear} (already passed) or ${passedPlanCandidates[0].nextYear}?` : null;
  if (planPassedQuestion && !hasLogContent) {
    return { message: planPassedQuestion, entry: null, needsClarification: true, clarificationQuestion: planPassedQuestion, activityTrail, toolCalls, planOverlaps, ...offline };
  }
  if ((intent === "plan_event" || eventMatches.length > 0) && !hasLogContent) {
    const isBareLandmark = eventMatches.length === 0;
    if (!isBareLandmark && !hasLogContent) {
      const isOverlapQuestion2 = /\bperiod\b/i.test(text) && /\b(during|clash(?:es|ed|ing)?|overlap(?:s|ped|ping)?|coincid(?:e|es|ing)|safe)\b/i.test(text);
      const describeEvent = (e) => {
        const base = e.endDate && e.endDate !== e.date ? `${e.name} on ${e.date} to ${e.endDate}` : `${e.name} on ${e.date}`;
        if (!isOverlapQuestion2) return base;
        const hit = (planOverlaps || []).find((o) => o.eventDate === e.date && o.name === e.name);
        return hit && hit.overlapNote ? `${base}: ${hit.overlapNote}` : base;
      };
      const msg = unplacedEvents.length > 0 ? `I couldn't place a date for: ${unplacedEvents.join(", ")}` : eventMatches.map(describeEvent).join("; ");
      return withIntent({ message: msg, entry: null, needsClarification: false, activityTrail, toolCalls, planOverlaps, plannedEvents: eventMatches.map((e) => ({ title: e.name, date: e.date, ...e.endDate && e.endDate !== e.date ? { endDate: e.endDate } : {} })), usedPersonalAnchor, ...offline }, text);
    }
  }
  let logDateText = text;
  if (planDateSpans.length > 0 && !logDatePeriodStart) {
    for (const span of [...planDateSpans].sort((a, b) => b.index - a.index)) {
      logDateText = logDateText.slice(0, span.index) + " " + logDateText.slice(span.index + span.length);
    }
  }
  const logLandmark = resolveLandmarkExpression(logDateText, today, context.landmarkPacks);
  if (logLandmark.found && (logLandmark.baseDate && logLandmark.baseDate > today || logLandmark.resolvedDate && logLandmark.resolvedDate > today)) {
    const lmName = logLandmark.landmarkName || "Landmark";
    const futureBase = logLandmark.baseDate || logLandmark.resolvedDate;
    const futureYear = futureBase.slice(0, 4);
    const pastLm = resolveLandmarkExpression(`last ${lmName}`, today, context.landmarkPacks);
    const pastBase = pastLm.found ? pastLm.baseDate || pastLm.resolvedDate : null;
    const pastYear = pastBase ? pastBase.slice(0, 4) : null;
    const q = pastBase && pastYear && pastBase <= today ? `${lmName} ${futureYear} is on ${futureBase}, which hasn't happened yet. Did you mean ${lmName} ${pastYear} (${pastBase})?` : `${lmName} ${futureYear} is on ${futureBase}, which hasn't happened yet. Which past date did you mean?`;
    return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
  }
  const resolved = resolveDateExpression(logDateText, today, context.landmarkPacks);
  if (resolved.needsClarification) {
    const dateQ = resolved.clarificationQuestion || "Which date?";
    const dateQMsg = severeCheck.isSevere ? `${severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE} ${dateQ}` : dateQ;
    return { message: dateQMsg, entry: null, needsClarification: true, clarificationQuestion: dateQ, activityTrail, toolCalls, planOverlaps, ...offline };
  }
  let entryDate = resolved.date;
  let dateExplanation = resolved.explanation || null;
  let dateWindow = resolved.window || null;
  let landmarkName = earlyLandmark.found && entryDateMatchesLandmark(earlyLandmark, resolved.date) ? earlyLandmark.landmarkName || null : null;
  let isApproximate = !!resolved.window || (landmarkName ? /\baround\b|\bnear\b/.test(lower) : false);
  if (!entryDate && matchedEvent && usedPersonalAnchor) {
    const off = parseRelativeExpression(text);
    entryDate = off.weekday ? matchedEvent.date : applyDayOffset(matchedEvent.date, off.days || 0);
    landmarkName = matchedEvent.title;
    dateExplanation = `${matchedEvent.title} = ${matchedEvent.date}`;
    isApproximate = true;
  }
  if (!entryDate && earlyLandmark.found && earlyLandmark.resolvedDate && earlyLandmark.resolvedDate <= today) {
    entryDate = earlyLandmark.resolvedDate;
    landmarkName = earlyLandmark.landmarkName || null;
    isApproximate = true;
    dateExplanation = landmarkName ? `${landmarkName} = ${entryDate}` : dateExplanation;
  }
  if (!entryDate) {
    const clearlyToday = /\b(today|now|this morning|tonight|right now)\b/.test(lower);
    const pastMarkers = /\b(started|began|came|ended|stopped|was|had|yesterday|ago|tha|the|thi|hua|hui|undaayirunnu|kazhinju|kazhinjittu|munpe|pehle|during|around|before|after|holi|equinox|solstice|midsummer|getaway|marathon)\b/i.test(lower) || /\b(ke\s+(?:day|time|din|baad|pehle)|time\s+il|winter\s+(?:holiday\s+)?break)\b/i.test(lower) || /(थी|था|थे|हुआ|हुई|के दिन|के समय|से .* पहले|के बाद|होली|ആയിരുന്നു|തുടങ്ങി|സമയത്ത്|ദിവസം|മുൻപ്|ശേഷം|ഹോളി|വേനൽ\s+അവധി)/.test(text);
    const presetDefault = context.defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(context.defaultDate) && isValidDateKey(context.defaultDate) && context.defaultDate <= today ? context.defaultDate : null;
    if (clearlyToday) entryDate = today;
    else if (presetDefault) entryDate = presetDefault;
    else if (hasLogContent && !pastMarkers) entryDate = today;
    else {
      const q = "Which date?";
      const qMsg = severeCheck.isSevere ? `${severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE} ${q}` : q;
      return { message: qMsg, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
    }
  }
  if (entryDate > today) {
    const q = `Did you mean last year's date? That date is in the future.`;
    return { message: q, entry: null, needsClarification: true, clarificationQuestion: q, activityTrail, toolCalls, planOverlaps, ...offline };
  }
  let unplacedNote = null;
  if (extraction.periodStart) {
    const frag = text.match(/(?:period\s+(?:started|began|came)|started\s+my\s+period|got\s+my\s+period)\s+([^,.;!?\n]+?)(?=\s+and\s|\s+but\s|\s+with\s|[,.;!?\n]|$)/i)?.[1];
    if (frag) {
      const r = resolveDateExpression(`period started ${frag}`, today, context.landmarkPacks);
      if (r.date) {
        entryDate = r.date;
        dateExplanation = r.explanation || dateExplanation;
      }
    }
    const firstDayFlow = lower.match(/\bflow\s+was\s+(light|medium|heavy)\s+on\s+the\s+first\s+day\b/) || lower.match(/\b(light|medium|heavy)\s+on\s+the\s+first\s+day\b/);
    if (firstDayFlow) extraction.flow = firstDayFlow[1];
    const yesterdayFlow = lower.match(/\b(light|medium|heavy)\s+yesterday\b/) || lower.match(/\byesterday\s+(?:flow\s+was\s+)?(light|medium|heavy)\b/);
    const yesterdayKey = addDaysToKey(today, -1);
    if (entryDate !== yesterdayKey && /\byesterday\b/i.test(text)) {
      const yesterdayMatch = text.match(/(?:but\s+|and\s+|,)?\s*(?:(?:flow\s+was\s+)?(?:none|spotting|light|medium|heavy)\s+)?yesterday\b[^.]*?(?=\s+and\s+(?:i\s+also\s+have|i\s+have|there\s+is|we\s+have|an?\s+(?:exam|wedding|trip|dinner|flight|party))|\s*\.|$)/i);
      const yesterdayClause = yesterdayMatch ? yesterdayMatch[0] : "";
      const yesterdaySymptoms = yesterdayClause ? extractWithLexicon(yesterdayClause).symptoms : [];
      if (yesterdaySymptoms.length > 0) {
        extraction.symptoms = extraction.symptoms.filter((s) => !yesterdaySymptoms.includes(s));
      }
      const yFlow = yesterdayFlow ? yesterdayFlow[1] : null;
      if (yFlow || yesterdaySymptoms.length > 0) {
        const parts = [];
        if (yFlow) parts.push(`${yFlow} flow`);
        if (yesterdaySymptoms.length > 0) parts.push(`with ${yesterdaySymptoms.join(" and ")}`);
        unplacedNote = `${parts.join(" ")} yesterday (${yesterdayKey}) as a separate day`;
      }
    } else if (yesterdayFlow && yesterdayFlow[1] !== extraction.flow) {
      unplacedNote = `${yesterdayFlow[1]} flow yesterday (${yesterdayKey}) as a separate day`;
    }
  }
  {
    const clauseParts = logDateText.split(
      /(?:[.!?\n;]+|,\s*(?=(?:and\s+|but\s+)?(?:on\s+|yesterday\b|today\b|last\s+night\b|day\s+before\s+yesterday\b|the\s+next\s+day\b|day\s*[2-7]\b|\d+\s+days?\s+ago\b|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b))|\b(?:and|but)\s+(?=(?:on\s+|yesterday\b|today\b|last\s+night\b|the\s+next\s+day\b|day\s*[2-7]\b|\d+\s+days?\s+ago\b)))/i
    ).map((s) => s.trim()).filter(Boolean);
    if (clauseParts.length >= 2) {
      const parsedClauses = clauseParts.map((cl) => {
        const clRes = resolveDateExpression(cl, today, context.landmarkPacks);
        let clDate = clRes.date;
        const clExplanation = clRes.explanation;
        if (!clDate && entryDate) {
          if (/\b(?:the\s+next\s+day|on\s+day\s*2|on\s+the\s+(?:2nd|second)\s+day|day\s*2)\b/i.test(cl)) clDate = addDaysToKey(entryDate, 1);
          else if (/\b(?:on\s+day\s*3|on\s+the\s+(?:3rd|third)\s+day|day\s*3)\b/i.test(cl)) clDate = addDaysToKey(entryDate, 2);
          else if (/\b(?:on\s+day\s*4|on\s+the\s+(?:4th|fourth)\s+day|day\s*4)\b/i.test(cl)) clDate = addDaysToKey(entryDate, 3);
        }
        const clExt = extractWithLexicon(cl);
        const hasClLog = clExt.periodStart || clExt.periodEnd || clExt.flow !== null || clExt.symptoms.length > 0 || clExt.mood !== null;
        return { text: cl, date: clDate, explanation: clExplanation, ext: clExt, hasClLog };
      });
      const datedLogClauses = parsedClauses.filter((c) => c.hasClLog && c.date !== null && c.date <= today);
      if (datedLogClauses.length >= 2) {
        const primaryClause = datedLogClauses.find((c) => c.ext.periodStart) || datedLogClauses[0];
        if (!extraction.periodStart && primaryClause.date) {
          entryDate = primaryClause.date;
          dateExplanation = primaryClause.explanation || dateExplanation;
        }
        const otherDated = datedLogClauses.filter((c) => c.date !== entryDate);
        const yesterdayKey = addDaysToKey(today, -1);
        const isMultiOrNonYesterday = otherDated.length > 1 || otherDated.length === 1 && (otherDated[0].date !== yesterdayKey || !unplacedNote);
        if (otherDated.length > 0 && isMultiOrNonYesterday) {
          const sameDateClauses = parsedClauses.filter((c) => c.date === entryDate || c.date === null && c.hasClLog);
          const sameDateFlows = sameDateClauses.map((c) => c.ext.flow).filter(Boolean);
          const firstDayFlowMatch = lower.match(/\bflow\s+was\s+(light|medium|heavy)\s+on\s+the\s+first\s+day\b/) || lower.match(/\b(light|medium|heavy)\s+on\s+the\s+first\s+day\b/);
          extraction.flow = firstDayFlowMatch ? firstDayFlowMatch[1] : sameDateFlows[0] ?? null;
          const sameDateSymptoms = [];
          for (const c of sameDateClauses) {
            for (const s of c.ext.symptoms) {
              if (!sameDateSymptoms.includes(s)) sameDateSymptoms.push(s);
            }
          }
          extraction.symptoms = sameDateSymptoms;
          const sameDateMoods = sameDateClauses.map((c) => c.ext.mood).filter(Boolean);
          extraction.mood = sameDateMoods[0] ?? null;
          const unplacedDescriptions = [];
          for (const c of otherDated) {
            const parts = [];
            if (c.ext.flow) parts.push(`${c.ext.flow} flow`);
            if (c.ext.symptoms.length > 0) {
              const symLabels = c.ext.symptoms.map((s) => s.replace(/_/g, " ")).join(" and ");
              parts.push(c.ext.flow ? `with ${symLabels}` : symLabels);
            }
            if (c.ext.mood) parts.push(`mood ${c.ext.mood.toLowerCase()}`);
            if (parts.length === 0 && c.ext.periodEnd) parts.push("period ended");
            if (parts.length > 0) {
              const dayWord = /\byesterday\b/i.test(c.text) ? `yesterday (${c.date})` : /\btoday\b/i.test(c.text) ? `today (${c.date})` : `(${c.date})`;
              unplacedDescriptions.push(`${parts.join(" ")} ${dayWord}`);
            }
          }
          if (unplacedDescriptions.length > 0) {
            unplacedNote = `${unplacedDescriptions.join("; ")} as ${unplacedDescriptions.length === 1 ? "a separate day" : "separate days"}`;
          }
        }
      }
    }
  }
  const kind = intent === "period_end" || extraction.periodEnd ? "period_ended" : intent === "period_start" || extraction.periodStart || logDatePeriodStart ? "period_started" : "daily_log";
  const entry = {
    date: entryDate,
    flow: extraction.flow,
    symptoms: extraction.symptoms,
    mood: extraction.mood,
    energy,
    sleep,
    notes: text,
    isApproximate,
    landmarkName,
    kind,
    dateExplanation,
    dateWindow,
    slipId: `slip-${entryDate}-${kind}`
  };
  const multiEntries = [];
  if (kind === "period_started" && extraction.symptoms.length >= 2) {
    multiEntries.push({
      date: entryDate,
      flow: extraction.flow,
      symptoms: [],
      mood: null,
      energy: null,
      sleep: null,
      notes: text,
      isApproximate,
      landmarkName,
      kind: "period_started",
      slipId: `slip-${entryDate}-period_started`
    });
    for (const s of extraction.symptoms) {
      multiEntries.push({
        date: entryDate,
        flow: null,
        symptoms: [s],
        mood: extraction.mood,
        energy,
        sleep,
        notes: text,
        isApproximate: false,
        landmarkName: null,
        kind: "daily_log",
        slipId: `slip-${entryDate}-${s}`
      });
    }
  }
  toolCalls.push({ id: "call_log_" + Date.now(), toolName: "log_entry", args: { date: entryDate, flow: extraction.flow, symptoms: extraction.symptoms, mood: extraction.mood, energy, kind }, result: { entry, ...multiEntries.length > 0 ? { entries: multiEntries } : {} }, latencyMs: Math.max(1, Date.now() - startTime), model: "offline-rule-engine", executedBy: "offline-rule-engine" });
  const dateStr = shortDateLabel(entryDate) + (entryDate.slice(0, 4) !== today.slice(0, 4) ? ` ${entryDate.slice(0, 4)}` : "");
  let confirmationSlip = "";
  if (kind === "period_started" && extraction.symptoms.length > 0) {
    const symDesc = extraction.symptoms.map((s) => s.replace(/_/g, " ")).join(" and ");
    confirmationSlip = `Logged for ${dateStr}: period started, ${symDesc}.`;
  } else if (extraction.symptoms.length > 0 && !extraction.periodStart && !extraction.flow) {
    const symDesc = extraction.symptoms.map((s) => s.replace(/_/g, " ")).join(" and ");
    confirmationSlip = `Logged ${symDesc} for ${entryDate === today ? "today" : dateStr}.`;
  }
  const baseMessage = severeCheck.isSevere || !confirmationSlip ? isApproximate && landmarkName ? `I found ${landmarkName} on ${entryDate}. Would you like to confirm this period entry?` : `I've prepared your log for ${entryDate}. Please review and confirm below.` : confirmationSlip;
  let message = unplacedNote ? `${baseMessage} I couldn't place: ${unplacedNote} \u2014 log that day separately if you want it saved.` : baseMessage;
  if (unplacedEvents.length > 0) {
    message += ` I couldn't place a date for: ${unplacedEvents.join(", ")}.`;
  }
  if (severeCheck.isSevere && !message.startsWith(severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE)) {
    message = `${severeCheck.message || SEVERE_SYMPTOM_ESCALATION_MESSAGE} ${message}`;
  }
  if (medicalTail) message += medicalTail;
  return withIntent({
    message,
    entry,
    entries: multiEntries.length > 0 ? multiEntries : void 0,
    needsClarification: isApproximate && !!landmarkName || !!planPassedQuestion,
    clarificationQuestion: planPassedQuestion ?? (isApproximate && landmarkName ? `Did your period start before, on, or after ${landmarkName}?` : null),
    activityTrail,
    toolCalls,
    planOverlaps,
    plannedEvents: eventMatches.map((e) => ({ title: e.name, date: e.date })),
    usedPersonalAnchor,
    retrievedAppDataTokens: 0,
    memoryNoteTokens: estimateTokens(context.runningMemory || ""),
    dataFetchCount: 0,
    ...offline
  }, text);
}

// ai/backend/protection.ts
var minuteHits = /* @__PURE__ */ new Map();
var dailyHits = /* @__PURE__ */ new Map();
var globalDailyTracker = { count: 0, day: todayLocal() };
var LIMIT_PER_MINUTE = 20;
var LIMIT_PER_DAY_IP = 150;
var DEFAULT_GLOBAL_DAILY_CAP = 500;
function getTodayString() {
  return todayLocal();
}
function extractClientIp(req) {
  if (!req) return "127.0.0.1";
  const headers = req.headers || {};
  const vercelRealIp = headers["x-real-ip"] || headers["x-vercel-forwarded-for"];
  if (vercelRealIp) {
    const ip = typeof vercelRealIp === "string" ? vercelRealIp.split(",")[0].trim() : String(vercelRealIp);
    if (ip) return ip;
  }
  const xForwardedFor = headers["x-forwarded-for"] || headers["client-ip"];
  if (xForwardedFor) {
    const ip = typeof xForwardedFor === "string" ? xForwardedFor.split(",")[0].trim() : String(xForwardedFor);
    if (ip) return ip;
  }
  if (req.socket?.remoteAddress) {
    return req.socket.remoteAddress;
  }
  if (req.connection?.remoteAddress) {
    return req.connection.remoteAddress;
  }
  return "127.0.0.1";
}
function requestHost(req) {
  const h = req && req.headers || {};
  const raw = h["x-forwarded-host"] || h["host"] || "";
  return String(Array.isArray(raw) ? raw[0] : raw).split(",")[0].trim().toLowerCase();
}
function configuredAllowedOrigins() {
  return (process.env.ALLOWED_ORIGINS || process.env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}
function isOriginAllowed(originOrReferer, reqOrHost) {
  if (!originOrReferer) return true;
  let originHost = "";
  try {
    originHost = new URL(originOrReferer).host.toLowerCase();
  } catch {
    return false;
  }
  const ownHost = typeof reqOrHost === "string" ? reqOrHost.toLowerCase() : reqOrHost ? requestHost(reqOrHost) : "";
  if (ownHost && originHost === ownHost) return true;
  return configuredAllowedOrigins().some((entry) => {
    try {
      return new URL(entry.includes("://") ? entry : `https://${entry}`).host.toLowerCase() === originHost;
    } catch {
      return entry === originHost;
    }
  });
}
function corsAllowOrigin(req) {
  const origin = req?.headers?.origin;
  if (!origin) return void 0;
  return isOriginAllowed(origin, req) ? origin : void 0;
}
function checkStatelessProtection(req, options) {
  const headers = req.headers || {};
  const origin = headers["origin"] || headers["referer"];
  const method = String(req.method || req.httpMethod || "POST").toUpperCase();
  if (!origin && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    return {
      allowed: false,
      statusCode: 403,
      error: "Cross-origin request forbidden. Missing origin.",
      code: "ORIGIN_REQUIRED"
    };
  }
  if (!isOriginAllowed(origin, req)) {
    return {
      allowed: false,
      statusCode: 403,
      error: "Cross-origin request forbidden. Unauthorized origin.",
      code: "ORIGIN_FORBIDDEN"
    };
  }
  const contentLength = parseInt(headers["content-length"] || "0", 10);
  const maxBodyBytes = options.maxBodyBytes || (options.endpointName === "transcribe" || options.endpointName === "vision" ? 4 * 1024 * 1024 : 50 * 1024);
  if (contentLength > maxBodyBytes) {
    return {
      allowed: false,
      statusCode: 413,
      error: `Payload too large (max ${Math.round(maxBodyBytes / 1024)} KB)`,
      code: "PAYLOAD_TOO_LARGE"
    };
  }
  const customKey = headers["x-custom-api-key"];
  if (customKey && typeof customKey === "string" && customKey.trim().length > 4) {
    return { allowed: true, clientIp: extractClientIp(req) };
  }
  const clientIp = extractClientIp(req);
  const now = Date.now();
  const today = getTodayString();
  if (globalDailyTracker.day !== today) {
    globalDailyTracker = { count: 0, day: today };
  }
  const globalCap = parseInt(process.env.DAILY_REQUEST_CAP || String(DEFAULT_GLOBAL_DAILY_CAP), 10);
  if (globalDailyTracker.count >= globalCap) {
    return {
      allowed: false,
      statusCode: 429,
      error: "Daily demo limit reached (server cap). Please try again tomorrow.",
      code: "DAILY_CAP_EXCEEDED",
      clientIp
    };
  }
  const windowMs = 60 * 1e3;
  let timestamps = minuteHits.get(clientIp) || [];
  timestamps = timestamps.filter((t) => now - t < windowMs);
  if (timestamps.length >= LIMIT_PER_MINUTE) {
    return {
      allowed: false,
      statusCode: 429,
      error: "Demo limit reached, try again in a minute.",
      code: "RATE_LIMIT_MINUTE",
      clientIp
    };
  }
  const dailyRecord = dailyHits.get(clientIp);
  if (dailyRecord && dailyRecord.day === today) {
    if (dailyRecord.count >= LIMIT_PER_DAY_IP) {
      return {
        allowed: false,
        statusCode: 429,
        error: "Per-IP daily limit reached (150 requests/day). Please try again tomorrow.",
        code: "RATE_LIMIT_DAILY",
        clientIp
      };
    }
  }
  timestamps.push(now);
  minuteHits.set(clientIp, timestamps);
  if (!dailyRecord || dailyRecord.day !== today) {
    dailyHits.set(clientIp, { count: 1, day: today });
  } else {
    dailyRecord.count += 1;
  }
  globalDailyTracker.count += 1;
  if (minuteHits.size > 2e3) {
    for (const [ip, ts] of minuteHits.entries()) {
      if (ts.every((t) => now - t > windowMs)) {
        minuteHits.delete(ip);
      }
    }
  }
  return { allowed: true, clientIp };
}
function validateTextLength(text, maxChars = 1e3) {
  if (text && text.length > maxChars) {
    return {
      valid: false,
      error: `Input text exceeds maximum allowed length of ${maxChars} characters (provided: ${text.length}).`
    };
  }
  return { valid: true };
}

// api-src/_shared/http.ts
var RequestError = class extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
  status;
  code;
};
async function readJsonBody(req, maxBytes) {
  let raw;
  if (req.body != null && typeof req.body === "object") {
    const body = req.body;
    if (Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > maxBytes) {
      throw new RequestError(Array.isArray(body) ? 400 : 413, "Invalid request body.", "INVALID_BODY");
    }
    return body;
  }
  if (typeof req.body === "string") {
    raw = req.isBase64Encoded ? Buffer.from(req.body, "base64").toString("utf8") : req.body;
  } else {
    if (typeof req?.[Symbol.asyncIterator] !== "function") return {};
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      const bytes = Buffer.from(chunk);
      size += bytes.length;
      if (size > maxBytes) throw new RequestError(413, "Request is too large.", "PAYLOAD_TOO_LARGE");
      chunks.push(bytes);
    }
    raw = Buffer.concat(chunks).toString("utf8");
  }
  if (Buffer.byteLength(raw) > maxBytes) throw new RequestError(413, "Request is too large.", "PAYLOAD_TOO_LARGE");
  try {
    const value = JSON.parse(raw || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return value;
  } catch {
    throw new RequestError(400, "Request must contain a JSON object.", "INVALID_JSON");
  }
}
function reply(req, res, status, data) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };
  const origin = corsAllowOrigin(req);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (!res && req?.httpMethod) return { statusCode: status, headers, body: JSON.stringify(data) };
  if (res?.setHeader) for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  if (typeof res?.status === "function") return res.status(status).json(data);
  if (typeof res?.writeHead === "function") {
    res.writeHead(status, headers);
    return res.end(JSON.stringify(data));
  }
  return { statusCode: status, headers, body: JSON.stringify(data) };
}
function preflight(req, res) {
  const headers = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Custom-Api-Key, X-Custom-Base-Url, X-Custom-Model, X-Custom-Provider"
  };
  const origin = corsAllowOrigin(req);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (!res && req?.httpMethod) return { statusCode: 204, headers, body: "" };
  if (res?.setHeader) for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  if (typeof res?.status === "function") return res.status(204).end();
  if (typeof res?.writeHead === "function") {
    res.writeHead(204, headers);
    return res.end();
  }
  return { statusCode: 204, headers, body: "" };
}

// api-src/agent.ts
var MAX_BODY_BYTES = 50 * 1024;
async function freeFormChat(message, history, customApiKey, customBaseUrl, customModel) {
  const userKey = typeof customApiKey === "string" ? customApiKey.trim() : "";
  const key = userKey || getConfig().groqApiKey;
  if (!key) throw new RequestError(503, "No AI key is configured on the server. You can add your own key in Settings.", "AI_NOT_CONFIGURED");
  const baseUrl = userKey ? safeProviderBaseUrl(customBaseUrl || "https://api.groq.com/openai/v1") : "https://api.groq.com/openai/v1";
  if (!baseUrl) throw new RequestError(400, "The selected AI provider is not allowed.", "INVALID_PROVIDER");
  const model = userKey && typeof customModel === "string" && /^[\w./:-]{1,120}$/.test(customModel.trim()) ? customModel.trim() : userKey ? "llama-3.3-70b-versatile" : "openai/gpt-oss-20b";
  const recent = sanitizeConversationHistory(history).slice(-6);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3e4);
  try {
    const upstream = await fetch(baseUrl + "/chat/completions", {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 512,
        messages: [
          { role: "system", content: "You are Feather, a helpful concise chat companion. Answer greetings, general questions and general menstrual-cycle education. Do not diagnose or provide personalized medical treatment. Do not claim to read, log or change the user's cycle or calendar. For urgent symptoms encourage timely professional care." },
          ...recent,
          { role: "user", content: message }
        ]
      })
    });
    if (!upstream.ok) throw new RequestError(upstream.status === 429 ? 429 : 502, "The AI service could not answer. Please try again.", "AI_UPSTREAM_FAILED");
    const reader = upstream.body?.getReader();
    if (!reader) throw new Error("Empty AI response");
    const chunks = [];
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 64 * 1024) {
        await reader.cancel();
        throw new Error("AI response too large");
      }
      chunks.push(value);
    }
    const data = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) throw new Error("Empty AI answer");
    return {
      message: answer.trim(),
      entry: null,
      entries: [],
      plannedEvents: [],
      needsClarification: false,
      activityTrail: [],
      toolCalls: [],
      mode: "live",
      usedLiveModel: true,
      modeReason: userKey ? "User AI key" : "Server Groq key"
    };
  } catch (failure) {
    if (failure instanceof RequestError) throw failure;
    throw new RequestError(
      failure?.name === "AbortError" ? 504 : 502,
      failure?.name === "AbortError" ? "The AI service timed out. Please try again." : "The AI service could not answer. Please try again.",
      "AI_UPSTREAM_FAILED"
    );
  } finally {
    clearTimeout(timer);
  }
}
async function handler(req, res) {
  const method = req?.method || req?.httpMethod;
  if (method === "OPTIONS") return preflight(req, res);
  if (method !== "POST") return reply(req, res, 405, { error: "Method not allowed" });
  const protection = checkStatelessProtection(req, { endpointName: "agent", maxBodyBytes: MAX_BODY_BYTES });
  if (!protection.allowed) return reply(req, res, protection.statusCode || 429, { error: protection.error, code: protection.code });
  try {
    const body = await readJsonBody(req, MAX_BODY_BYTES);
    const { message, context, conversationHistory, provider } = body;
    if (typeof message !== "string" || !message.trim()) return reply(req, res, 400, { error: "A nonempty message is required.", code: "INVALID_MESSAGE" });
    const textCheck = validateTextLength(message, 1e3);
    if (!textCheck.valid) return reply(req, res, 400, { error: textCheck.error, code: "TEXT_TOO_LONG" });
    if (context != null && (typeof context !== "object" || Array.isArray(context))) return reply(req, res, 400, { error: "Invalid context.", code: "INVALID_CONTEXT" });
    if (conversationHistory != null && !Array.isArray(conversationHistory)) return reply(req, res, 400, { error: "Invalid conversation history.", code: "INVALID_HISTORY" });
    const headers = req.headers || {};
    const customApiKey = headers["x-custom-api-key"] || context?.customApiKey || body.customApiKey;
    const customBaseUrl = headers["x-custom-base-url"] || context?.customBaseUrl || body.customBaseUrl;
    const customModel = headers["x-custom-model"] || context?.customModel || body.customModel;
    const customProvider = headers["x-custom-provider"] || context?.customProvider || body.customProvider;
    const agentContext = {
      ...context || {},
      provider: provider || context?.provider,
      ...customApiKey ? { customApiKey, customBaseUrl, customModel, customProvider } : {}
    };
    const intent = classifyReasoningIntent(message, {
      hasPendingTarget: Boolean(context?.pendingEntry || context?.pendingEvents?.length)
    });
    const potentialChat = (intent === "general_chat" || intent === "logging") && !hasClearLogStatement(message) && !/^(?:please\s+)?(?:log|record|track|save|note|add|schedule|book|plan|put\s+down)\b/i.test(message.trim());
    const local = potentialChat ? parseLocally(message, context?.currentDate || todayLocal(), { ...context || {}, conversationHistory }) : null;
    const generalChat = potentialChat && (isQuestionOrInquiry(message) || !(local?.entry || local?.entries?.length || local?.plannedEvents?.length)) && (intent !== "logging" || !(local?.entry || local?.entries?.length || local?.plannedEvents?.length));
    const severe = checkSevereSymptomEscalation(message);
    const result = generalChat && !severe.isSevere ? await freeFormChat(message, conversationHistory || [], customApiKey, customBaseUrl, customModel) : await runLavenderAgent(message, agentContext, conversationHistory || []);
    if (result?.mode === "offline" && /API key not configured/i.test(result.modeReason || "")) {
      return reply(req, res, 503, { error: "No AI key is configured on the server. Add your own key in Settings to use optional chat.", code: "AI_NOT_CONFIGURED" });
    }
    if (result?.mode === "offline" && /(?:API error|timed out|endpoint is not allowed|request failed|no usable reply|reply was cut off)/i.test(result.modeReason || "")) {
      return reply(
        req,
        res,
        /timed out/i.test(result.modeReason || "") ? 504 : 502,
        { error: "The AI service could not answer. Your entry was not saved.", code: "AI_UPSTREAM_FAILED" }
      );
    }
    return reply(req, res, 200, result);
  } catch (failure) {
    if (failure instanceof RequestError) return reply(req, res, failure.status, { error: failure.message, code: failure.code });
    console.error("[agent] request failed");
    return reply(req, res, 500, { error: "The AI service could not answer. Please try again.", code: "AI_REQUEST_FAILED" });
  }
}
var agent_default = handler;
export {
  agent_default as default,
  handler
};
