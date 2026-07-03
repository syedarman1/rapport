// stdio.js — Rapport over stdio for Claude Desktop / Claude Code.
// All logs go to stderr; stdout is the MCP transport.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "./tools.js";
import { openDb } from "./db.js";

const server = createMcpServer({ db: openDb() });

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("[rapport] ready on stdio");
