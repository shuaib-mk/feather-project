// The server relays user-provided API keys and sensitive prompts. Never let a
// caller direct that request to an internal service or an untrusted host.
const PROVIDER_HOSTS = new Set([
  "api.groq.com", "generativelanguage.googleapis.com", "openrouter.ai",
  "api.x.ai", "api.openai.com", "api.meta.ai", "bridge.baseten.co",
]);

export function safeProviderBaseUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    const extraHosts = (process.env.ALLOWED_AI_HOSTS || "").split(",").map((host) => host.trim().toLowerCase());
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash ||
        !(PROVIDER_HOSTS.has(url.hostname.toLowerCase()) || extraHosts.includes(url.hostname.toLowerCase()))) return null;
    return url.href.replace(/\/+$/, "");
  } catch { return null; }
}
