/** Resolve title references without choosing arbitrarily between equal matches. */
export function referencedEvents<T extends { title: string }>(text: string, events: T[]): T[] {
  const words = new Set(text.toLowerCase().split(/[^a-z0-9]+/));
  const scores = events.map(event => ({ event, score: event.title.toLowerCase().split(/[^a-z0-9]+/)
    .filter(word => word.length > 2 && !/^(?:the|and|for|with|fictional|demo|calendar|event|appointment|session|class)$/.test(word))
    .filter(word => words.has(word)).length }));
  const best = Math.max(0, ...scores.map(item => item.score));
  return best ? scores.filter(item => item.score === best).map(item => item.event) : [];
}

export function recentEventReferences<T extends { title: string }>(events: T[], history: Array<{ role: string; content: string }>, previousAssistant?: string | null): T[] {
  const messages = [...history, ...(previousAssistant ? [{ role: 'assistant', content: previousAssistant }] : [])];
  for (const message of messages.reverse()) {
    if (message.role !== 'user' && message.role !== 'assistant') continue;
    const matches = referencedEvents(message.content, events);
    if (matches.length) return matches;
  }
  return [];
}
