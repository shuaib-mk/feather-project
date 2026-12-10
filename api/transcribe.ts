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

// api-src/_shared/http.ts
var RequestError = class extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
  status;
  code;
};
async function readJsonBody(req, maxBytes) {
  let raw;
  if (req.body != null && typeof req.body === "object") {
    const body = req.body;
    if (Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > maxBytes) {
      throw new RequestError(Array.isArray(body) ? 400 : 413, "Invalid request body.", "INVALID_BODY");
    }
    return body;
  }
  if (typeof req.body === "string") {
    raw = req.isBase64Encoded ? Buffer.from(req.body, "base64").toString("utf8") : req.body;
  } else {
    if (typeof req?.[Symbol.asyncIterator] !== "function") return {};
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      const bytes = Buffer.from(chunk);
      size += bytes.length;
      if (size > maxBytes) throw new RequestError(413, "Request is too large.", "PAYLOAD_TOO_LARGE");
      chunks.push(bytes);
    }
    raw = Buffer.concat(chunks).toString("utf8");
  }
  if (Buffer.byteLength(raw) > maxBytes) throw new RequestError(413, "Request is too large.", "PAYLOAD_TOO_LARGE");
  try {
    const value = JSON.parse(raw || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return value;
  } catch {
    throw new RequestError(400, "Request must contain a JSON object.", "INVALID_JSON");
  }
}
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
function preflight(req, res) {
  const headers = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Custom-Api-Key, X-Custom-Base-Url, X-Custom-Model, X-Custom-Provider"
  };
  const origin = corsAllowOrigin(req);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (!res && req?.httpMethod) return { statusCode: 204, headers, body: "" };
  if (res?.setHeader) for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  if (typeof res?.status === "function") return res.status(204).end();
  if (typeof res?.writeHead === "function") {
    res.writeHead(204, headers);
    return res.end();
  }
  return { statusCode: 204, headers, body: "" };
}

// api-src/transcribe.ts
var MAX_BODY_BYTES = 6 * 1024 * 1024;
var INVALID_AUDIO = "Couldn't hear that \u2014 try again or type it";
async function handler(req, res) {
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
    if (buffer.length < 1e3) return reply(req, res, 400, { error: INVALID_AUDIO, code: "AUDIO_TOO_SHORT" });
    if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") return reply(req, res, 400, { error: "Send a WAV recording.", code: "INVALID_AUDIO_FORMAT" });
    const audioCheck = validateAudioBuffer(buffer, mimeType || "audio/wav", 60);
    if (!audioCheck.valid) return reply(req, res, 413, { error: audioCheck.error, code: "AUDIO_TOO_LONG" });
    if (!getConfig().metaApiKey) return reply(req, res, 503, { error: "Cloud transcription is not configured. Try typing your entry.", code: "TRANSCRIPTION_UNAVAILABLE" });
    const result = await transcribeAudio(buffer, mimeType || "audio/wav", typeof languageHint === "string" ? languageHint : void 0);
    if (result.error) {
      const status = result.statusCode === 413 ? 413 : result.statusCode === 429 ? 429 : 502;
      const error = status === 429 ? "Transcription is busy. Try again shortly." : status === 413 ? "That recording is too long. Try a shorter one." : "Transcription failed. Try again or type your entry.";
      return reply(req, res, status, { error, code: "TRANSCRIPTION_FAILED" });
    }
    return reply(req, res, 200, result);
  } catch (failure) {
    if (failure instanceof RequestError) return reply(req, res, failure.status, { error: failure.message, code: failure.code });
    console.error("[transcribe] request failed");
    return reply(req, res, 500, { error: "Transcription failed. Try again or type your entry.", code: "TRANSCRIPTION_FAILED" });
  }
}
var transcribe_default = handler;
export {
  transcribe_default as default,
  handler
};
