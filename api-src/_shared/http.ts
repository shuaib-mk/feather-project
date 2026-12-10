import { corsAllowOrigin } from "../../ai/backend/protection";

export class RequestError extends Error {
  constructor(public status: number, message: string, public code: string) { super(message); }
}

/** Parse both serverless event bodies and Node streams without trusting Content-Length. */
export async function readJsonBody(req: any, maxBytes: number): Promise<Record<string, any>> {
  let raw: string;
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
    const chunks: Buffer[] = [];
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

export function reply(req: any, res: any, status: number, data: unknown) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
  const origin = corsAllowOrigin(req);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (!res && req?.httpMethod) return { statusCode: status, headers, body: JSON.stringify(data) };
  if (res?.setHeader) for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  if (typeof res?.status === "function") return res.status(status).json(data);
  if (typeof res?.writeHead === "function") { res.writeHead(status, headers); return res.end(JSON.stringify(data)); }
  return { statusCode: status, headers, body: JSON.stringify(data) };
}

export function preflight(req: any, res: any) {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Custom-Api-Key, X-Custom-Base-Url, X-Custom-Model, X-Custom-Provider",
  };
  const origin = corsAllowOrigin(req);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (!res && req?.httpMethod) return { statusCode: 204, headers, body: "" };
  if (res?.setHeader) for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  if (typeof res?.status === "function") return res.status(204).end();
  if (typeof res?.writeHead === "function") { res.writeHead(204, headers); return res.end(); }
  return { statusCode: 204, headers, body: "" };
}
