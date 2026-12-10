import { extractDiaryDates } from "../ai/backend/vision";
import { getConfig } from "../ai/backend/config";
import { checkStatelessProtection } from "../ai/backend/protection";
import { preflight, readJsonBody, reply, RequestError } from "./_shared/http";

const MAX_BODY_BYTES = 6 * 1024 * 1024;

export async function handler(req: any, res?: any) {
  const method = req?.method || req?.httpMethod;
  if (method === "OPTIONS") return preflight(req, res);
  if (method !== "POST") return reply(req, res, 405, { error: "Method not allowed" });
  const protection = checkStatelessProtection(req, { endpointName: "vision", maxBodyBytes: MAX_BODY_BYTES });
  if (!protection.allowed) return reply(req, res, protection.statusCode || 429, { error: protection.error, code: protection.code });

  try {
    const { imageBase64, mimeType } = await readJsonBody(req, MAX_BODY_BYTES);
    if (typeof imageBase64 !== "string" || !imageBase64 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(imageBase64)) {
      return reply(req, res, 400, { error: "Provide a valid base64 image.", code: "INVALID_IMAGE" });
    }
    if (mimeType != null && !["image/jpeg", "image/png", "image/webp"].includes(mimeType)) return reply(req, res, 400, { error: "Unsupported image format.", code: "INVALID_IMAGE_FORMAT" });
    const config = getConfig();
    if (!(config.useBaseten ? config.basetenApiKey : (config.metaApiKey || config.basetenApiKey))) {
      return reply(req, res, 503, { error: "Diary scanning is not configured. No dates were extracted.", code: "VISION_UNAVAILABLE" });
    }
    const result = await extractDiaryDates(imageBase64, mimeType || "image/jpeg");
    return reply(req, res, 200, result);
  } catch (failure: any) {
    if (failure instanceof RequestError) return reply(req, res, failure.status, { error: failure.message, code: failure.code });
    console.error("[vision] extraction failed");
    return reply(req, res, 502, { error: "Diary scanning failed. Try another image or enter dates manually.", code: "VISION_FAILED" });
  }
}

export default handler;
