import { runLavenderAgent } from "../ai/backend/agent";
import { checkStatelessProtection, validateTextLength, corsAllowOrigin } from "../ai/backend/protection";

function sendResponse(res: any, statusCode: number, data: any) {
  if (res.setHeader) {
    const _aco = corsAllowOrigin((res as any)?.req); if (_aco) res.setHeader("Access-Control-Allow-Origin", _aco);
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
      "Access-Control-Allow-Origin": corsAllowOrigin((res as any)?.req) || "null",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    return res.end(JSON.stringify(data));
  }
  if (typeof res.end === "function") {
    return res.end(JSON.stringify(data));
  }
}

async function getRequestBody(req: any) {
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
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const str = Buffer.concat(chunks).toString("utf8");
    return str ? JSON.parse(str) : {};
  } catch {
    return {};
  }
}

export async function handler(req: any, res?: any) {
  // CORS Preflight
  if (req.method === "OPTIONS" || (req.httpMethod === "OPTIONS")) {
    if (res && res.setHeader) {
      const _aco = corsAllowOrigin((res as any)?.req); if (_aco) res.setHeader("Access-Control-Allow-Origin", _aco);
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
        "Access-Control-Allow-Origin": corsAllowOrigin((res as any)?.req) || "null",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
      body: "",
    };
  }

  // Stateless Protection: Allowed Origin, Rate Limits (20/min, 150/day), Daily Server Cap, Max Body Size (50KB)
  const protection = checkStatelessProtection(req, {
    endpointName: "agent",
    maxBodyBytes: 50 * 1024,
  });

  if (!protection.allowed) {
    const status = protection.statusCode || 429;
    const errorBody = { error: protection.error, code: protection.code };
    if (!res && req && req.httpMethod) {
      return {
        statusCode: status,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": corsAllowOrigin((res as any)?.req) || "null" },
        body: JSON.stringify(errorBody),
      };
    }
    return sendResponse(res, status, errorBody);
  }

  // Netlify Lambda handler(event, context)
  if (!res && req && req.httpMethod) {
    if (req.httpMethod !== "POST") {
      return {
        statusCode: 405,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: "Method not allowed" }),
      };
    }
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const { message, context, conversationHistory, provider } = body;
      if (!message) {
        return {
          statusCode: 400,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ error: "Missing 'message' field" }),
        };
      }
      const textCheck = validateTextLength(message, 1000);
      if (!textCheck.valid) {
        return {
          statusCode: 400,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ error: textCheck.error, code: "TEXT_TOO_LONG" }),
        };
      }
      const customApiKey = req.headers?.["x-custom-api-key"] || body?.context?.customApiKey || body?.customApiKey;
      const customBaseUrl = req.headers?.["x-custom-base-url"] || body?.context?.customBaseUrl || body?.customBaseUrl;
      const customModel = req.headers?.["x-custom-model"] || body?.context?.customModel || body?.customModel;
      const customProvider = req.headers?.["x-custom-provider"] || body?.context?.customProvider || body?.customProvider;
      const agentContext = {
        ...(context || {}),
        provider: provider || context?.provider,
        ...(customApiKey ? { customApiKey, customBaseUrl, customModel, customProvider } : {}),
      };
      const result = await runLavenderAgent(message, agentContext, conversationHistory || []);
      return {
        statusCode: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": corsAllowOrigin((res as any)?.req) || "null",
        },
        body: JSON.stringify(result),
      };
    } catch (err: any) {
      console.error("[api] upstream error:", err?.message || err);
      return {
        statusCode: 500,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: "Something went wrong — please try again" }),
      };
    }
  }

  // Vercel / Node HTTP handler(req, res)
  if (req.method !== "POST") {
    return sendResponse(res, 405, { error: "Method not allowed" });
  }

  try {
    const body = await getRequestBody(req);
    const { message, context, conversationHistory, provider } = body;
    if (!message) {
      return sendResponse(res, 400, { error: "Missing 'message' field" });
    }
    const textCheck = validateTextLength(message, 1000);
    if (!textCheck.valid) {
      return sendResponse(res, 400, { error: textCheck.error, code: "TEXT_TOO_LONG" });
    }
    const customApiKey = req.headers?.["x-custom-api-key"] || body?.context?.customApiKey || body?.customApiKey;
    const customBaseUrl = req.headers?.["x-custom-base-url"] || body?.context?.customBaseUrl || body?.customBaseUrl;
    const customModel = req.headers?.["x-custom-model"] || body?.context?.customModel || body?.customModel;
    const customProvider = req.headers?.["x-custom-provider"] || body?.context?.customProvider || body?.customProvider;
    const agentContext = {
      ...(context || {}),
      provider: provider || context?.provider,
      ...(customApiKey ? { customApiKey, customBaseUrl, customModel, customProvider } : {}),
    };
    const result = await runLavenderAgent(message, agentContext, conversationHistory || []);
    return sendResponse(res, 200, result);
  } catch (err: any) {
    console.error("[agent] upstream error:", err?.message || err); return sendResponse(res, 500, { error: "Something went wrong — please try again" });
  }
}

export default handler;
