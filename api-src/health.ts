import { getConfig } from "../ai/backend/config";
import { corsAllowOrigin } from "../ai/backend/protection";
import { reply } from "./_shared/http";
export function healthPayload() {
  const c = getConfig();
  const sha = (typeof process !== "undefined" && process.env ? String(process.env.VERCEL_GIT_COMMIT_SHA || "") : "").slice(0, 7);
  return { metaKeyConfigured: !!c.metaApiKey, groqKeyConfigured: !!c.groqApiKey, voiceModel: c.museVoiceModel, sparkModel: c.museSparkModel, baseUrl: c.metaBaseUrl, basetenConfigured: !!c.basetenApiKey, buildId: sha || null };
}
/** Group 15.3: unauthenticated callers get status only. The detailed payload
 * (key configured, model ids, base URL, build) needs the DIAGNOSTICS_TOKEN
 * header, so it never leaks configuration to the public. */
export function publicHealthPayload(): { status: "ok" } { return { status: "ok" }; }
export function healthPayloadFor(req: any): any {
  const token = typeof process !== "undefined" && process.env ? process.env.DIAGNOSTICS_TOKEN || "" : "";
  const sent = req?.headers?.["x-feather-diagnostics"];
  return token && sent && String(sent) === token ? healthPayload() : publicHealthPayload();
}
export async function handler(req: any, res?: any) {
  const method = req?.method || req?.httpMethod || "GET";
  if (method === "OPTIONS") {
    const headers: Record<string, string> = { "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "X-Feather-Diagnostics" };
    const origin = corsAllowOrigin(req); if (origin) headers["Access-Control-Allow-Origin"] = origin;
    if (!res && req?.httpMethod) return { statusCode: 204, headers, body: "" };
    if (res?.setHeader) for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
    if (typeof res?.status === "function") return res.status(204).end();
    if (res?.writeHead) { res.writeHead(204, headers); return res.end(); }
    return { statusCode: 204, headers, body: "" };
  }
  if (method !== "GET") return reply(req, res, 405, { error: "Method not allowed" });
  const payload = healthPayloadFor(req);
  return reply(req, res, 200, payload);
}
export default handler;
