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

// client/src/lib/localDate.ts
function formatDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function toLocalKey(date) {
  return formatDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}
function todayLocal(now = /* @__PURE__ */ new Date()) {
  return toLocalKey(now);
}

// ai/backend/protection.ts
var globalDailyTracker = { count: 0, day: todayLocal() };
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

// api-src/_shared/http.ts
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

// api-src/health.ts
function healthPayload() {
  const c = getConfig();
  const sha = (typeof process !== "undefined" && process.env ? String(process.env.VERCEL_GIT_COMMIT_SHA || "") : "").slice(0, 7);
  return { metaKeyConfigured: !!c.metaApiKey, groqKeyConfigured: !!c.groqApiKey, voiceModel: c.museVoiceModel, sparkModel: c.museSparkModel, baseUrl: c.metaBaseUrl, basetenConfigured: !!c.basetenApiKey, buildId: sha || null };
}
function publicHealthPayload() {
  return { status: "ok" };
}
function healthPayloadFor(req) {
  const token = typeof process !== "undefined" && process.env ? process.env.DIAGNOSTICS_TOKEN || "" : "";
  const sent = req?.headers?.["x-feather-diagnostics"];
  return token && sent && String(sent) === token ? healthPayload() : publicHealthPayload();
}
async function handler(req, res) {
  const method = req?.method || req?.httpMethod || "GET";
  if (method === "OPTIONS") {
    const headers = { "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "X-Feather-Diagnostics" };
    const origin = corsAllowOrigin(req);
    if (origin) headers["Access-Control-Allow-Origin"] = origin;
    if (!res && req?.httpMethod) return { statusCode: 204, headers, body: "" };
    if (res?.setHeader) for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
    if (typeof res?.status === "function") return res.status(204).end();
    if (res?.writeHead) {
      res.writeHead(204, headers);
      return res.end();
    }
    return { statusCode: 204, headers, body: "" };
  }
  if (method !== "GET") return reply(req, res, 405, { error: "Method not allowed" });
  const payload = healthPayloadFor(req);
  return reply(req, res, 200, payload);
}
var health_default = handler;
export {
  health_default as default,
  handler,
  healthPayload,
  healthPayloadFor,
  publicHealthPayload
};
