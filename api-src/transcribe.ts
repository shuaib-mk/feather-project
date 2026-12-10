import { transcribeAudio } from "../ai/backend/transcribe";
import { getConfig } from "../ai/backend/config";
import { checkStatelessProtection, validateAudioBuffer } from "../ai/backend/protection";
import { preflight, readJsonBody, reply, RequestError } from "./_shared/http";

const MAX_BODY_BYTES = 6 * 1024 * 1024;
const INVALID_AUDIO = "Couldn't hear that — try again or type it";

export async function handler(req: any, res?: any) {
  const method = req?.method || req?.httpMethod;
  if (method === "OPTIONS") return preflight(req, res);
  if (method !== "POST") return reply(req, res, 405, { error: "Method not allowed" });
  const protection = checkStatelessProtection(req, { endpointName: "transcribe", maxBodyBytes: MAX_BODY_BYTES });
  if (!protection.allowed) return reply(req, res, protection.statusCode || 429, { error: protection.error, code: protection.code });

  try {
    const { audioBase64, mimeType, languageHint } = await readJsonBody(req, MAX_BODY_BYTES);
    if (typeof audioBase64 !== "string" || !audioBase64 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(audioBase64)) {
      return reply(req, res, 400, { error: "Provide a valid base64 audio recording.", code: "INVALID_AUDIO" });
    }
    if (mimeType != null && !["audio/wav", "audio/wave", "audio/x-wav"].includes(mimeType)) return reply(req, res, 400, { error: "Send a WAV recording.", code: "INVALID_AUDIO_FORMAT" });
    const buffer = Buffer.from(audioBase64, "base64");
    if (buffer.length < 1000) return reply(req, res, 400, { error: INVALID_AUDIO, code: "AUDIO_TOO_SHORT" });
    if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") return reply(req, res, 400, { error: "Send a WAV recording.", code: "INVALID_AUDIO_FORMAT" });
    const audioCheck = validateAudioBuffer(buffer, mimeType || "audio/wav", 60);
    if (!audioCheck.valid) return reply(req, res, 413, { error: audioCheck.error, code: "AUDIO_TOO_LONG" });
    if (!getConfig().metaApiKey) return reply(req, res, 503, { error: "Cloud transcription is not configured. Try typing your entry.", code: "TRANSCRIPTION_UNAVAILABLE" });
    const result = await transcribeAudio(buffer, mimeType || "audio/wav", typeof languageHint === "string" ? languageHint : undefined);
    if (result.error) {
      const status = result.statusCode === 413 ? 413 : result.statusCode === 429 ? 429 : 502;
      const error = status === 429 ? "Transcription is busy. Try again shortly."
        : status === 413 ? "That recording is too long. Try a shorter one."
        : "Transcription failed. Try again or type your entry.";
      return reply(req, res, status, { error, code: "TRANSCRIPTION_FAILED" });
    }
    return reply(req, res, 200, result);
  } catch (failure: any) {
    if (failure instanceof RequestError) return reply(req, res, failure.status, { error: failure.message, code: failure.code });
    console.error("[transcribe] request failed");
    return reply(req, res, 500, { error: "Transcription failed. Try again or type your entry.", code: "TRANSCRIPTION_FAILED" });
  }
}

export default handler;
