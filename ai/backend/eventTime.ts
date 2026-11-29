/** Local wall-clock time; never infer a clock time from a day part. */
export function parseEventTime(text: string): string | null {
  // A numbered clock plus a day part is explicit time; a day part alone is not.
  text = text.replace(/\b(\d{1,2})(?::([0-5]\d))?\s+(?:in\s+the|at)\s+(morning|afternoon|evening|night)\b/gi,
    (_, hour, minute, part) => `${hour}${minute ? ':' + minute : ''}${part.toLowerCase() === 'morning' || (part.toLowerCase() === 'night' && (Number(hour) < 6 || Number(hour) === 12)) ? 'am' : 'pm'}`);
  // Also accept a day part that appears before its clock ("morning of Dec 5
  // at 7"). The clock remains explicit; the day part only supplies am/pm.
  const dayPart = text.match(/\b(morning|afternoon|evening|night)\b/i)?.[1]?.toLowerCase();
  if (dayPart) {
    const bareClocks = [...text.matchAll(/\bat\s+(1[0-2]|0?[1-9])(?::([0-5]\d))?\b/gi)];
    const bareClock = bareClocks.at(-1);
    if (bareClock) {
      const hour = Number(bareClock[1]);
      const meridiem = dayPart === "morning" || (dayPart === "night" && (hour < 6 || hour === 12)) ? "am" : "pm";
      const replacement = bareClock[1] + (bareClock[2] ? ":" + bareClock[2] : "") + meridiem;
      text = text.slice(0, bareClock.index) + text.slice(bareClock.index).replace(bareClock[0], replacement);
    }
  }
  const matches = [...text.matchAll(/\b(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b|\b([01]?\d|2[0-3]):([0-5]\d)\b/gi)];
  const m = matches.at(-1);
  if (!m) return null;
  if (m[4]) return `${m[4].padStart(2, '0')}:${m[5]}`;
  const hour = Number(m[1]);
  if (hour < 1 || hour > 12) return null;
  return `${String(hour % 12 + (/^p/i.test(m[3]) ? 12 : 0)).padStart(2, '0')}:${m[2] || '00'}`;
}
export function displayEventTime(time?: string): string {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return '';
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`;
}
