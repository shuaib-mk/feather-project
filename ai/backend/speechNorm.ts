/**
 * Feather AI Speech & Language Normalization Layer
 * Provides universal handling of slang, texting shorthand, contractions,
 * conversational noise, and intent recognition without brittle per-phrase regexes.
 */

export function normalizeSpeech(raw: string): string {
  if (!raw) return "";
  let t = raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  // Collapse 3+ repeated characters (e.g. "hiiii" -> "hi", "heyyyy" -> "hey", "pleeease" -> "please", "cramppps" -> "cramps")
  t = t.replace(/(.)\1{2,}/gi, (match, char) => {
    // Keep 2 letters if typically doubled (e.g. "too", "feel", "bleed", "week", "soon")
    if (/[eoosl]/i.test(char)) return char + char;
    return char;
  });

  // Expand standard contractions and common texting shorthand
  const REPLACEMENTS: Array<[RegExp, string]> = [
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
    [/\bive\b/gi, "i have"],
  ];

  for (const [re, rep] of REPLACEMENTS) {
    t = t.replace(re, rep);
  }

  return t;
}

/**
 * Strips conversational filler, slang vocatives, and particles from text
 * so downstream semantic logic is not distorted by informal speech.
 */
export function stripConversationalNoise(text: string): string {
  const norm = normalizeSpeech(text);
  return norm
    .replace(/\b(?:bro\s+)?i(?:'m|m|\s+am)?\s+(?:just\s+)?asking\s+(?:you|u)\s+(?:a\s+)?question\b/gi, " ")
    .replace(/\b(?:what(?:'s|\s+is)?\s+(?:good|up)|whats\s+(?:good|up)|wsg+|wsup+|wasup|wyd+|wyp+|hru+|bitch|bro|bruh|dude|mate|buddy|friend|there|feather|bot|ai|man|girl|babe|hun|gang|fam|g|homie|bestie|lol|lmao|omg|like|so|um|uh|cool|nice|great|sweet|awesome|dope|neat|haha|hahaha|hehe|wow|ooh|whoa|huh|nah|nope|ok|okay|sup|yo|hey|hi|hello|hiya|howdy)\b/gi, " ")
    .replace(/[?!.,\u2014-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detects whether the input is random keyboard mash or unpronounceable consonant gibberish
 * e.g. "asdfgh qwerty banana", "qwertyuiop", "zxcvbnm", "asdfghjkl"
 */
export function isGibberish(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t) return false;
  // Specific keyboard mash sequences
  if (/\b(?:asdfgh|qwerty|zxcvbn|hjkl|poiuyt|mnbvc)\b/i.test(t)) return true;
  // Tokens with 5+ consecutive consonants (unpronounceable consonant clusters in English)
  const tokens = t.split(/[^a-z]+/i).filter(Boolean);
  if (tokens.length > 0 && tokens.every((tok) => tok.length >= 5 && !/[aeiouy]/.test(tok))) {
    return true;
  }
  return false;
}

/** Non-lexical hesitation carries no domain instruction and must not revive a
 * stale pending object. */
export function isHesitation(text: string): boolean {
  const t = normalizeSpeech(text).toLowerCase().replace(/[.!?,\s-]+/g, "");
  return /^(?:h+m+|u+h+|u+m+|er+|ah+|eh+|idk|notsure)$/.test(t);
}

/**
 * Categorizes pure conversational intent (greeting, identity, capability, etc.)
 * Returns warm, concise replies per Rule 6.
 */
export function detectConversational(text: string): { isConversational: boolean; reply?: string; kind?: "social" | "identity" | "capability" | "gratitude" | "farewell" } {
  const norm = normalizeSpeech(text).toLowerCase();
  const stripped = stripConversationalNoise(norm);

  // Addressing Feather directly is still small talk after a greeting, e.g.
  // "what's up with you?". Keep this semantic instead of enumerating exact
  // greeting sentences.
  if (/^(?:with\s+)?(?:you|yourself)$/i.test(stripped)) {
    return {
      isConversational: true,
      kind: "social",
      reply: "Hey! What's up? I'm here — what do you need? You can log an entry, ask about your cycle, or check your calendar.",
    };
  }

  // Pure informal slang, vocatives, greetings, or casual exclamations with no task content
  // e.g. "bitch", "yo", "sup", "bruh", "dude", "cool", "nice", "what's good", "haha", "ok"
  if (!stripped && norm) {
    if (/\b(?:cool|nice|great|awesome|sweet|dope|neat|alright|fine|ok|okay)\b/i.test(norm)) {
      return {
        isConversational: true,
        kind: "social",
        reply: "Glad to help! Let me know if you want to log an entry or check your calendar.",
      };
    }
    return {
      isConversational: true,
      kind: "social",
      reply: "Hey! What's up? I'm here — what do you need? You can log an entry, ask about your cycle, or check your calendar.",
    };
  }

  // Identity / Who are you
  if (
    /\b(?:who|what)\s+(?:are|is)\s+(?:you|feather|this\s+bot|this\s+app)\b/i.test(norm) ||
    /\bwhat\s+(?:is|are)\s+feather\b/i.test(norm) ||
    /\btell\s+me\s+about\s+(?:yourself|you|feather)\b/i.test(norm) ||
    /\bwhat\s+is\s+your\s+name\b/i.test(norm) ||
    /\byour\s+name\b/i.test(norm) ||
    /\bwho\s+(?:made|built|created)\s+you\b/i.test(norm)
  ) {
    return {
      isConversational: true,
      reply: "I'm Feather, your private cycle and health companion. Everything you share stays directly on your device. I can log your periods and symptoms (like 'period started yesterday, medium flow'), calculate cycle predictions, or check if events on your calendar clash with your cycle. Ask me anything!",
    };
  }

  // Capability / Help
  if (
    /\bwhat\s+can\s+you\s+do\b/i.test(norm) ||
    /\bwhat\s+do\s+you\s+do\b/i.test(norm) ||
    /^\s*help(?:\s+me)?\s*[?!.]*$/i.test(stripped) ||
    /\bhow\s+(?:does\s+feather\s+work|it\s+works?)\b/i.test(norm)
  ) {
    return {
      isConversational: true,
      reply: "I can track your cycles and symptoms, answer questions about your logged history, and check if upcoming events clash with your period — all on this device without sharing data. Try 'period started yesterday' or 'do I have any events this month?'",
    };
  }

  // Compose repeated greeting tokens with the speech act that follows. A
  // second-person wellbeing check remains small talk; a task request after a
  // greeting continues to the normal intent router.
  const greetingPrefix = norm.match(/^(?:(?:good\s+(?:morning|afternoon|evening)|hi+|hello+|hey+|hiya+|howdy|sup|yo+)\b[\s,!?.-]*)+/i)?.[0] || "";
  if (greetingPrefix) {
    const afterGreeting = norm.slice(greetingPrefix.length).replace(/^[\s,!?.-]+|[\s,!?.-]+$/g, "").trim();
    const socialFollowUp = /^(?:(?:there|feather|bot|friend)\b[\s,!?.-]*)*(?:you\b|are\s+you\b|how\s+(?:are|have)\s+you\b|how(?:'s|\s+is)\s+it\b)/i.test(afterGreeting);
    if (!afterGreeting || /^(?:there|feather|bot|friend)$/i.test(afterGreeting) || socialFollowUp) {
      return {
        isConversational: true,
        kind: "social",
        reply: "Hey! How can I help you today? You can log an entry, ask about your cycle, or check your calendar.",
      };
    }
  } else if (/^(?:what\s+is\s+up|what's\s+up|whats\s+up|what\s+is\s+good|what's\s+good|whats\s+good|sup)\b/i.test(norm)) {
    const after = norm.replace(/^(?:what\s+is\s+up|what's\s+up|whats\s+up|what\s+is\s+good|what's\s+good|whats\s+good|sup)\b/i, "").trim();
    if (!after || /^(?:there|feather|bot|friend)\b/i.test(after)) {
      return {
        isConversational: true,
        kind: "social",
        reply: "Hey! How can I help you today? You can log an entry, ask about your cycle, or check your calendar.",
      };
    }
  }

  // Gratitude
  if (/\b(?:thanks|thank\s+you|appreciate\s+it)\b/i.test(norm)) {
    return {
      isConversational: true,
      reply: "You're welcome! Let me know if you need to log or check anything else.",
    };
  }

  // Farewell
  if (/\b(?:bye|goodbye|good\s*night|see\s*you|take\s*care)\b/i.test(norm)) {
    return {
      isConversational: true,
      reply: "Take care! I'm here whenever you need to check or log anything.",
    };
  }

  // Smalltalk / Wellbeing
  if (/\bhow\s+are\s+you\b/i.test(norm) || /\bhow\s+is\s+it\s+going\b/i.test(norm)) {
    return {
      isConversational: true,
      kind: "social",
      reply: "I'm doing well, thank you! How are you feeling today?",
    };
  }

  return { isConversational: false };
}
