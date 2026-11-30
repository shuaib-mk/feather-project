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

// ai/backend/transcribe.ts
var GENERIC_TRANSCRIBE_ERROR = "Couldn't hear that \u2014 try again or type it";
var MAX_AUDIO_SECONDS = 60;
var SUPPORTED_VOICE_LANGUAGES = {
  en: "English",
  hi: "Hindi",
  bn: "Bengali",
  kn: "Kannada",
  mr: "Marathi",
  ta: "Tamil",
  te: "Telugu"
};
function buildTranscribeRequest(model, languageHint) {
  const bias = [];
  const hinted = languageHint ? SUPPORTED_VOICE_LANGUAGES[languageHint.toLowerCase()] : void 0;
  if (hinted) bias.push(hinted);
  for (const name of ["English", "Hindi"]) if (!bias.includes(name)) bias.push(name);
  return {
    mode: "PUSH_TO_TALK",
    model,
    audioEncoding: "WAV",
    languageBias: bias,
    keywords: ["period", "cramps", "flow"]
  };
}
function wavDurationSeconds(audioBuffer) {
  if (audioBuffer.length < 44 || audioBuffer.subarray(0, 4).toString("ascii") !== "RIFF" || audioBuffer.subarray(8, 12).toString("ascii") !== "WAVE") return null;
  const byteRate = audioBuffer.readUInt32LE(28);
  if (byteRate <= 0) return null;
  return (audioBuffer.length - 44) / byteRate;
}
async function transcribeAudio(audioBuffer, mimeType = "audio/wav", languageHint) {
  if (!audioBuffer || audioBuffer.length === 0) {
    return { text: "", error: GENERIC_TRANSCRIBE_ERROR };
  }
  if (audioBuffer.length < 1e3) {
    return { text: "", error: GENERIC_TRANSCRIBE_ERROR };
  }
  const duration = wavDurationSeconds(audioBuffer);
  if (duration !== null && duration > MAX_AUDIO_SECONDS) {
    return { text: "", error: GENERIC_TRANSCRIBE_ERROR, statusCode: 413 };
  }
  const config = getConfig();
  const apiKey = config.metaApiKey;
  if (!apiKey) {
    return { text: "", error: GENERIC_TRANSCRIBE_ERROR };
  }
  try {
    let response;
    const requestJson = buildTranscribeRequest(config.museVoiceModel, languageHint);
    const formData = new FormData();
    formData.append(
      "request",
      new Blob([JSON.stringify(requestJson)], { type: "application/json" }),
      "request.json"
    );
    formData.append("audio", new Blob([new Uint8Array(audioBuffer)], { type: "audio/wav" }), "audio.wav");
    response = await fetch(`${config.metaBaseUrl.replace(/\/$/, "")}/asr/transcribe`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: formData
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error(`[transcribe] ASR upstream ${response.status}: ${errText}`);
      const statusCode = [400, 413, 429, 500].includes(response.status) ? response.status : 500;
      return { text: "", error: GENERIC_TRANSCRIBE_ERROR, statusCode };
    }
    const data = await response.json();
    const text = (data.transcript || data.text || "").trim();
    if (!text) return { text: "", error: GENERIC_TRANSCRIBE_ERROR };
    return { text, language: data.language };
  } catch (error) {
    console.error("[transcribe] ASR request failed:", error?.message || error);
    return { text: "", error: GENERIC_TRANSCRIBE_ERROR, statusCode: 500 };
  }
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
var minuteHits = /* @__PURE__ */ new Map();
var dailyHits = /* @__PURE__ */ new Map();
var globalDailyTracker = { count: 0, day: todayLocal() };
var LIMIT_PER_MINUTE = 20;
var LIMIT_PER_DAY_IP = 150;
var DEFAULT_GLOBAL_DAILY_CAP = 500;
function getTodayString() {
  return todayLocal();
}
function extractClientIp(req) {
  if (!req) return "127.0.0.1";
  const headers = req.headers || {};
  const vercelRealIp = headers["x-real-ip"] || headers["x-vercel-forwarded-for"];
  if (vercelRealIp) {
    const ip = typeof vercelRealIp === "string" ? vercelRealIp.split(",")[0].trim() : String(vercelRealIp);
    if (ip) return ip;
  }
  const xForwardedFor = headers["x-forwarded-for"] || headers["client-ip"];
  if (xForwardedFor) {
    const ip = typeof xForwardedFor === "string" ? xForwardedFor.split(",")[0].trim() : String(xForwardedFor);
    if (ip) return ip;
  }
  if (req.socket?.remoteAddress) {
    return req.socket.remoteAddress;
  }
  if (req.connection?.remoteAddress) {
    return req.connection.remoteAddress;
  }
  return "127.0.0.1";
}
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
function checkStatelessProtection(req, options) {
  const headers = req.headers || {};
  const origin = headers["origin"] || headers["referer"];
  const method = String(req.method || req.httpMethod || "POST").toUpperCase();
  if (!origin && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    return {
      allowed: false,
      statusCode: 403,
      error: "Cross-origin request forbidden. Missing origin.",
      code: "ORIGIN_REQUIRED"
    };
  }
  if (!isOriginAllowed(origin, req)) {
    return {
      allowed: false,
      statusCode: 403,
      error: "Cross-origin request forbidden. Unauthorized origin.",
      code: "ORIGIN_FORBIDDEN"
    };
  }
  const contentLength = parseInt(headers["content-length"] || "0", 10);
  const maxBodyBytes = options.maxBodyBytes || (options.endpointName === "transcribe" || options.endpointName === "vision" ? 4 * 1024 * 1024 : 50 * 1024);
  if (contentLength > maxBodyBytes) {
    return {
      allowed: false,
      statusCode: 413,
      error: `Payload too large (max ${Math.round(maxBodyBytes / 1024)} KB)`,
      code: "PAYLOAD_TOO_LARGE"
    };
  }
  const customKey = headers["x-custom-api-key"];
  if (customKey && typeof customKey === "string" && customKey.trim().length > 4) {
    return { allowed: true, clientIp: extractClientIp(req) };
  }
  const clientIp = extractClientIp(req);
  const now = Date.now();
  const today = getTodayString();
  if (globalDailyTracker.day !== today) {
    globalDailyTracker = { count: 0, day: today };
  }
  const globalCap = parseInt(process.env.DAILY_REQUEST_CAP || String(DEFAULT_GLOBAL_DAILY_CAP), 10);
  if (globalDailyTracker.count >= globalCap) {
    return {
      allowed: false,
      statusCode: 429,
      error: "Daily demo limit reached (server cap). Please try again tomorrow.",
      code: "DAILY_CAP_EXCEEDED",
      clientIp
    };
  }
  const windowMs = 60 * 1e3;
  let timestamps = minuteHits.get(clientIp) || [];
  timestamps = timestamps.filter((t) => now - t < windowMs);
  if (timestamps.length >= LIMIT_PER_MINUTE) {
    return {
      allowed: false,
      statusCode: 429,
      error: "Demo limit reached, try again in a minute.",
      code: "RATE_LIMIT_MINUTE",
      clientIp
    };
  }
  const dailyRecord = dailyHits.get(clientIp);
  if (dailyRecord && dailyRecord.day === today) {
    if (dailyRecord.count >= LIMIT_PER_DAY_IP) {
      return {
        allowed: false,
        statusCode: 429,
        error: "Per-IP daily limit reached (150 requests/day). Please try again tomorrow.",
        code: "RATE_LIMIT_DAILY",
        clientIp
      };
    }
  }
  timestamps.push(now);
  minuteHits.set(clientIp, timestamps);
  if (!dailyRecord || dailyRecord.day !== today) {
    dailyHits.set(clientIp, { count: 1, day: today });
  } else {
    dailyRecord.count += 1;
  }
  globalDailyTracker.count += 1;
  if (minuteHits.size > 2e3) {
    for (const [ip, ts] of minuteHits.entries()) {
      if (ts.every((t) => now - t > windowMs)) {
        minuteHits.delete(ip);
      }
    }
  }
  return { allowed: true, clientIp };
}
function validateAudioBuffer(buffer, mimeType, maxSeconds = 30) {
  const byteLength = buffer.length;
  let durationEstimate = 0;
  if (byteLength > 44 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WAVE") {
    try {
      const channels = buffer.readUInt16LE(22);
      const sampleRate = buffer.readUInt32LE(24);
      const byteRate = buffer.readUInt32LE(28);
      if (byteRate > 0) {
        durationEstimate = (byteLength - 44) / byteRate;
      } else if (channels > 0 && sampleRate > 0) {
        durationEstimate = (byteLength - 44) / (sampleRate * channels * 2);
      }
    } catch {
    }
  }
  if (!durationEstimate) {
    if (mimeType.includes("wav")) {
      durationEstimate = byteLength / 32e3;
    } else {
      durationEstimate = byteLength / 12e3;
    }
  }
  if (durationEstimate > maxSeconds) {
    return {
      valid: false,
      durationEstimateSeconds: Math.round(durationEstimate),
      error: `Audio duration (~${Math.round(durationEstimate)}s) exceeds maximum allowed length of ${maxSeconds} seconds.`
    };
  }
  return { valid: true, durationEstimateSeconds: Math.round(durationEstimate) };
}

// api-src/transcribe.ts
function sendResponse(res, statusCode, data) {
  if (res.setHeader) {
    const _aco = corsAllowOrigin(res?.req);
    if (_aco) res.setHeader("Access-Control-Allow-Origin", _aco);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }
  if (typeof res.status === "function") {
    const s = res.status(statusCode);
    if (s && typeof s.json === "function") {
      return s.json(data);
    }
    if (s && typeof s.send === "function") {
      return s.send(JSON.stringify(data));
    }
    if (s && typeof s.end === "function") {
      return s.end(JSON.stringify(data));
    }
  }
  if (typeof res.json === "function") {
    return res.json(data);
  }
  if (typeof res.writeHead === "function") {
    res.writeHead(statusCode, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": corsAllowOrigin(res?.req) || "null",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    });
    return res.end(JSON.stringify(data));
  }
  if (typeof res.end === "function") {
    return res.end(JSON.stringify(data));
  }
}
async function getRequestBody(req) {
  if (req.body) {
    if (typeof req.body === "string") {
      try {
        return JSON.parse(req.body);
      } catch {
        return {};
      }
    }
    return req.body;
  }
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const str = Buffer.concat(chunks).toString("utf8");
    return str ? JSON.parse(str) : {};
  } catch {
    return {};
  }
}
async function handler(req, res) {
  if (req.method === "OPTIONS" || req.httpMethod === "OPTIONS") {
    if (res && res.setHeader) {
      const _aco = corsAllowOrigin(res?.req);
      if (_aco) res.setHeader("Access-Control-Allow-Origin", _aco);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      if (typeof res.status === "function") return res.status(204).end();
      if (typeof res.writeHead === "function") {
        res.writeHead(204);
        return res.end();
      }
    }
    return {
      statusCode: 204,
      headers: {
        "Access-Control-Allow-Origin": corsAllowOrigin(res?.req) || "null",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization"
      },
      body: ""
    };
  }
  const protection = checkStatelessProtection(req, {
    endpointName: "transcribe",
    maxBodyBytes: 6 * 1024 * 1024
    // 60s of 24 kHz mono WAV is ~3.9 MB as base64 JSON; note Vercel's platform body limit is ~4.5 MB, so longer clips cannot be uploaded on Vercel regardless of this setting,
  });
  if (!protection.allowed) {
    const status = protection.statusCode || 429;
    const errorBody = { error: protection.error, code: protection.code };
    if (!res && req && req.httpMethod) {
      return {
        statusCode: status,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": corsAllowOrigin(res?.req) || "null" },
        body: JSON.stringify(errorBody)
      };
    }
    return sendResponse(res, status, errorBody);
  }
  if (!res && req && req.httpMethod) {
    if (req.httpMethod !== "POST") {
      return {
        statusCode: 405,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: "Method not allowed" })
      };
    }
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const { audioBase64, mimeType, languageHint } = body;
      if (!audioBase64) {
        return {
          statusCode: 400,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ error: "Missing audioBase64 data" })
        };
      }
      const buffer = Buffer.from(audioBase64, "base64");
      const audioCheck = validateAudioBuffer(buffer, mimeType || "audio/wav", 60);
      if (!audioCheck.valid) {
        return {
          statusCode: 400,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ error: audioCheck.error, code: "AUDIO_TOO_LONG" })
        };
      }
      const result = await transcribeAudio(buffer, mimeType || "audio/wav", languageHint);
      if (result.error) {
        return {
          statusCode: result.statusCode || 500,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": corsAllowOrigin(res?.req) || "null" },
          body: JSON.stringify({ error: "Couldn't hear that \u2014 try again or type it" })
        };
      }
      return {
        statusCode: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": corsAllowOrigin(res?.req) || "null"
        },
        body: JSON.stringify(result)
      };
    } catch (err) {
      console.error("[api] upstream error:", err?.message || err);
      return {
        statusCode: 500,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: "Couldn't hear that \u2014 try again or type it" })
      };
    }
  }
  if (req.method !== "POST") {
    return sendResponse(res, 405, { error: "Method not allowed" });
  }
  try {
    const body = await getRequestBody(req);
    const { audioBase64, mimeType, languageHint } = body;
    if (!audioBase64) {
      return sendResponse(res, 400, { error: "Missing audioBase64 data" });
    }
    const buffer = Buffer.from(audioBase64, "base64");
    const audioCheck = validateAudioBuffer(buffer, mimeType || "audio/wav", 60);
    if (!audioCheck.valid) {
      return sendResponse(res, 400, { error: audioCheck.error, code: "AUDIO_TOO_LONG" });
    }
    const result = await transcribeAudio(buffer, mimeType || "audio/wav", languageHint);
    if (result.error) return sendResponse(res, result.statusCode || 500, { error: "Couldn't hear that \u2014 try again or type it" });
    return sendResponse(res, 200, result);
  } catch (err) {
    console.error("[transcribe] upstream error:", err?.message || err);
    return sendResponse(res, 500, { error: "Couldn't hear that \u2014 try again or type it" });
  }
}
var transcribe_default = handler;
export {
  transcribe_default as default,
  handler
};
