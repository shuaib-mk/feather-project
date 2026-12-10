// Standalone Node server using the same protected handlers as serverless deployments.
import http from "node:http";
import { handler as agent } from "../../api-src/agent";
import { handler as transcribe } from "../../api-src/transcribe";
import { handler as vision } from "../../api-src/vision";
import { handler as health } from "../../api-src/health";
import { getConfig } from "./config";

const routes: Record<string, (req: any, res: any) => Promise<any>> = {
  "/api/agent": agent,
  "/api/transcribe": transcribe,
  "/api/vision": vision,
  "/api/health": health,
};

export function createAiServer() {
  return http.createServer(async (req, res) => {
    // Use a fixed base; the caller-controlled Host header must not influence routing.
    const pathname = new URL(req.url || "/", "http://localhost").pathname;
    const handler = routes[pathname];
    if (!handler) {
      res.writeHead(404, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(JSON.stringify({ error: "Endpoint not found." }));
    }
    try {
      await handler(req, res);
    } catch {
      // Never expose request bodies, provider errors, keys, or private prompts.
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      if (!res.writableEnded) res.end(JSON.stringify({ error: "Internal server error" }));
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("server.ts") || process.argv[1]?.endsWith("server.js")) {
  const server = createAiServer();
  server.listen(getConfig().port, () => console.log(`[Feather AI Server] Listening on port ${getConfig().port}`));
}
