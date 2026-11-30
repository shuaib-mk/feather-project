/** General comfort education, never diagnosis, medication or personal clearance.
 * Reference: https://www.nhs.uk/symptoms/period-pain/
 * Keep this speech-act decision shared by live and keyless paths. */
export function wellbeingAnswer(text: string): string | null {
  if (/\b(?:diagnos\w*|pregnan\w*|fertil\w*|ovulat\w*|contracept\w*|medicin\w*|medicat\w*|dosage|pills?|normal|abnormal|pcos|infection|ibuprofen|paracetamol|painkillers?|eat\w*|drink\w*|food|diet)\b/i.test(text)) return null;
  if (/\b(?:log|record|save|note)\b/i.test(text)) return null;
  const asksComfort = /\b(?:what\s+(?:should|can|could|do)\s+i\s+do|how\s+(?:can|could|do)\s+i\s+(?:cope|manage|ease)|help\s+me\s+(?:cope|manage)|(?:any\s+)?(?:tips?|advice|suggestions?|ideas)|what\s+helps?)\b/i.test(text);
  if (asksComfort && /\b(?:cramps?|period\s+pain)\b/i.test(text)) {
    return 'A warm bath or a wrapped heat pad may help with period cramps; try gentle movement if comfortable. See a doctor if the pain is severe, worsening, or disrupting your day. I haven’t logged anything.';
  }
  const menstrualContext = /\b(?:period|menstrual|menstruat\w*|bleeding|cycle)\b/i;
  const activityQuestion = /\b(?:can|could|may|should|is|are|would|okay|ok|safe|advisable|possible)\b/i.test(text)
    && menstrualContext.test(text)
    && /\b(?:during|while|on)\b/i.test(text);
  const activityInformation = /\b(?:exercise|physical\s+activity|being\s+active|stay\s+active)\b[^?]*\b(?:during|while|on)\b/i.test(text)
    && menstrualContext.test(text);
  if (activityQuestion || activityInformation) {
    return 'For most people, everyday activities are generally okay during a period; swimming and exercise are usually fine if comfortable. Pause if you feel unwell. Severe or worsening symptoms need medical attention. Nothing has been logged.';
  }
  return null;
}
