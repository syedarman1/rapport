// server.js — Rapport over streamable HTTP: the MCP endpoint remote clients
// (e.g. Poke, once hosted) talk to. Express serves /mcp (auth-gated) + a
// health check. Local Claude Desktop/Code should prefer stdio.js.

import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./tools.js";
import { openDb } from "./db.js";
import { mcpAuthorized } from "./auth.js";

const PORT = process.env.PORT || 4600;
const app = express();
const db = openDb(); // one shared handle; SQLite is happy with that

app.use(express.json());

// Tolerate clients/tunnels that prefix the path with a per-session UUID
// (e.g. Poke's tunnel sends /<uuid>/mcp); collapse it back to the real path.
app.use((req, _res, next) => {
  const stripped = req.url.replace(
    /^\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?=\/|$)/,
    ""
  );
  if (stripped !== req.url) req.url = stripped || "/";
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// The streamable-HTTP transport requires both types in Accept; force it so
// clients that send */* or application/json alone aren't rejected with 406.
function forceAccept(req) {
  const value = "application/json, text/event-stream";
  req.headers.accept = value;
  if (Array.isArray(req.rawHeaders)) {
    const next = [];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      if (String(req.rawHeaders[i]).toLowerCase() !== "accept") {
        next.push(req.rawHeaders[i], req.rawHeaders[i + 1]);
      }
    }
    next.push("Accept", value);
    req.rawHeaders = next;
  }
}

async function handleMcp(req, res) {
  if (!mcpAuthorized(req)) {
    return res.status(401).json({ error: "unauthorized" });
  }
  forceAccept(req);
  const server = createMcpServer({ db });
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
  });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("[rapport-mcp-http] error:", err.message);
    if (!res.headersSent) res.status(500).json({ error: "request failed" });
  }
}

app.post("/mcp", handleMcp);
app.get("/mcp", handleMcp);
app.delete("/mcp", handleMcp);

// Malformed JSON hits the body parser before auth — return clean JSON instead
// of Express's default (stack traces outside production).
app.use((err, _req, res, _next) => {
  if (res.headersSent) return;
  const invalidJson = err?.type === "entity.parse.failed";
  res.status(invalidJson ? 400 : err?.status || 500).json({
    error: invalidJson ? "invalid JSON" : "request failed",
  });
});

app.listen(PORT, () => {
  console.log(`[rapport] MCP listening on http://localhost:${PORT}`);
  console.log(`[rapport]   GET  /api/health`);
  console.log(`[rapport]   ALL  /mcp   (MCP streamable HTTP)`);
  if (!process.env.MCP_TOKEN) {
    console.warn("[rapport] WARNING: MCP_TOKEN not set — /mcp accepts LOCAL (loopback) requests only. Set MCP_TOKEN before exposing publicly.");
  }
});
