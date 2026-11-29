/** General comfort education, never diagnosis, medication or personal clearance.
 * Reference: https://www.nhs.uk/symptoms/period-pain/
 * Keep this speech-act decision shared by live and keyless paths. */
export function wellbeingAnswer(text: string): string | null {
  if (/\b(?:diagnos\w*|pregnan\w*|fertil\w*|ovulat\w*|contracept\w*|medicin\w*|medicat\w*|dosage|pills?|normal|abnormal|pcos|infection|ibuprofen|paracetamol|painkillers?)\b/i.test(text)) return null;
  if (/\b(?:log|record|save|note)\b/i.test(text)) return null;
  const asksComfort = /\b(?:what\s+(?:should|can|could|do)\s+i\s+do|how\s+(?:can|could|do)\s+i\s+(?:cope|manage|ease)|help\s+me\s+(?:cope|manage)|(?:any\s+)?(?:tips?|advice|suggestions?|ideas)|what\s+helps?)\b/i.test(text);
  if (asksComfort && /\b(?:cramps?|period\s+pain)\b/i.test(text)) {
    return 'A warm bath or a wrapped heat pad may help with period cramps; try gentle movement if comfortable. See a doctor if the pain is severe, worsening, or disrupting your day. I haven’t logged anything.';
  }
  const activityQuestion = /\b(?:can|could|may|should|okay|ok|safe|advisable|possible|exercise)\b/i.test(text) && /\bperiod\b/i.test(text);
  if (activityQuestion && /\b(?:swim\w*|walk\w*|cycl\w*|yoga|exercise|workout|sport\w*|danc\w*|run\w*)\b/i.test(text)) {
    return 'You can generally stay active during your period, including swimming. Choose a comfortable intensity and pause if you feel unwell. Severe or worsening pain needs medical attention. Nothing has been logged.';
  }
  return null;
}
