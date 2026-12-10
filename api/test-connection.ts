// Generated self-contained serverless bundle (Vercel & Netlify compatible)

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

// ai/backend/providerEndpoint.ts
var PROVIDER_HOSTS = /* @__PURE__ */ new Set([
  "api.groq.com",
  "generativelanguage.googleapis.com",
  "openrouter.ai",
  "api.x.ai",
  "api.openai.com",
  "api.meta.ai",
  "bridge.baseten.co"
]);
function safeProviderBaseUrl(raw) {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    const extraHosts = (process.env.ALLOWED_AI_HOSTS || "").split(",").map((host) => host.trim().toLowerCase());
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash || !(PROVIDER_HOSTS.has(url.hostname.toLowerCase()) || extraHosts.includes(url.hostname.toLowerCase()))) return null;
    return url.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

// api-src/test-connection.ts
function write(res, req, status, body) {
  const headers = { "Content-Type": "application/json" };
  const origin = corsAllowOrigin(req);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (typeof res?.status === "function") return res.status(status).json(body);
  if (typeof res?.writeHead === "function") {
    res.writeHead(status, headers);
    return res.end(JSON.stringify(body));
  }
  return { statusCode: status, headers, body: JSON.stringify(body) };
}
async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    return {};
  }
}
async function handler(req, res) {
  if ((req.method || req.httpMethod) === "OPTIONS") {
    if (res?.status) return res.status(204).end();
    if (res?.writeHead) {
      res.writeHead(204);
      return res.end();
    }
    return { statusCode: 204, headers: {}, body: "" };
  }
  const protection = checkStatelessProtection(req, { endpointName: "test-connection", maxBodyBytes: 12 * 1024 });
  if (!protection.allowed) return write(res, req, protection.statusCode || 429, { error: protection.error, code: protection.code });
  if ((req.method || req.httpMethod) !== "POST") return write(res, req, 405, { error: "Method not allowed" });
  try {
    const body = await readBody(req);
    const apiKey = String(body.apiKey || "").trim();
    const model = String(body.model || "").trim();
    const rawBaseUrl = safeProviderBaseUrl(body.baseUrl);
    if (!apiKey || !model || !rawBaseUrl) return write(res, req, 400, { success: false, message: "API key, model, and endpoint are required." });
    if (!rawBaseUrl) {
      return write(res, req, 400, { success: false, message: "Connection tests are supported for Feather's listed HTTPS providers." });
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1e4);
    let upstream;
    try {
      upstream = await fetch(rawBaseUrl + "/chat/completions", {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey, ...body.provider === "openrouter" ? { "HTTP-Referer": "https://feather.app", "X-Title": "Feather" } : {} },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Call the capability probe tool once." }],
          tools: [{ type: "function", function: { name: "feather_capability_probe", description: "Verifies tool calling.", parameters: { type: "object", properties: {}, additionalProperties: false } } }],
          tool_choice: "required",
          temperature: 0,
          max_tokens: 256
        })
      });
    } finally {
      clearTimeout(timeout);
    }
    if (!upstream.ok) {
      return write(res, req, 200, { success: false, message: "API returned status " + upstream.status + ". Check the key, model, and provider settings." });
    }
    const data = await upstream.json().catch(() => null);
    const calls = data?.choices?.[0]?.message?.tool_calls;
    const passed = Array.isArray(calls) && calls.some((call) => call?.function?.name === "feather_capability_probe");
    return write(res, req, 200, passed ? { success: true, message: "Connected successfully; " + model + " passed Feather's tool-calling check." } : { success: false, message: "Connected to provider, but model " + model + " did not return the required tool call." });
  } catch (err) {
    const message = err?.name === "AbortError" ? "Connection timed out after 10 seconds." : "Connection test failed. Check the provider settings and try again.";
    return write(res, req, 200, { success: false, message });
  }
}
var test_connection_default = handler;
export {
  test_connection_default as default,
  handler
};
