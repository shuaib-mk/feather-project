/** Resolve title references without choosing arbitrarily between equal matches. */
export function referencedEvents<T extends { title: string }>(text: string, events: T[]): T[] {
  const words = new Set(text.toLowerCase().split(/[^a-z0-9]+/));
  const scores = events.map(event => ({ event, score: event.title.toLowerCase().split(/[^a-z0-9]+/)
    .filter(word => word.length > 2 && !/^(?:the|and|for|with|fictional|demo|calendar|event|appointment|session|class)$/.test(word))
    .filter(word => words.has(word)).length }));
  const best = Math.max(0, ...scores.map(item => item.score));
  return best ? scores.filter(item => item.score === best).map(item => item.event) : [];
}

const MONTH_INDEX: Record<string, string> = {
  jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03", apr: "04", april: "04",
  may: "05", jun: "06", june: "06", jul: "07", july: "07", aug: "08", august: "08",
  sep: "09", sept: "09", september: "09", oct: "10", october: "10", nov: "11", november: "11", dec: "12", december: "12",
};

function datePartsMentioned(text: string): Set<string> {
  const found = new Set<string>();
  const iso = /\b20\d{2}-(\d{2})-(\d{2})\b/g;
  let match: RegExpExecArray | null;
  while ((match = iso.exec(text))) found.add(match[1] + "-" + match[2]);
  const monthFirst = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/gi;
  while ((match = monthFirst.exec(text))) found.add(MONTH_INDEX[match[1].toLowerCase()] + "-" + match[2].padStart(2, "0"));
  const dayFirst = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/gi;
  while ((match = dayFirst.exec(text))) found.add(MONTH_INDEX[match[2].toLowerCase()] + "-" + match[1].padStart(2, "0"));
  return found;
}

export function recentEventReferences<T extends { title: string }>(events: T[], history: Array<{ role: string; content: string }>, previousAssistant?: string | null): T[] {
  const messages = [...history, ...(previousAssistant ? [{ role: 'assistant', content: previousAssistant }] : [])];
  for (const message of messages.reverse()) {
    if (message.role !== 'user' && message.role !== 'assistant') continue;
    const matches = referencedEvents(message.content, events);
    if (matches.length <= 1) {
      if (matches.length) return matches;
      continue;
    }
    // Same-titled events are disambiguated by the date the conversation
    // actually discussed. For a move, the source date before "to" identifies
    // the existing event; otherwise use the explicitly mentioned date slice.
    const sourceText = message.content.split(/\bto\b/i)[0];
    const sourceDates = datePartsMentioned(sourceText);
    const sourceMatches = sourceDates.size
      ? matches.filter((event: any) => typeof event.date === "string" && sourceDates.has(event.date.slice(5)))
      : [];
    if (sourceMatches.length) return sourceMatches;
    const mentionedDates = datePartsMentioned(message.content);
    const datedMatches = mentionedDates.size
      ? matches.filter((event: any) => typeof event.date === "string" && mentionedDates.has(event.date.slice(5)))
      : [];
    if (datedMatches.length) return datedMatches;
    return matches;
  }
  return [];
}
