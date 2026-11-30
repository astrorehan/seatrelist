import type { IncomingMessage, ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { registerStandbyTools, type StandbyTools } from "./mcp-standby.js";

function reject(response: ServerResponse, status: number, message: string) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message } }));
}

export async function serveMcp(request: IncomingMessage, response: ServerResponse, origin: URL, standby: StandbyTools) {
  const requestOrigin = request.headers.origin;
  if (requestOrigin !== undefined && requestOrigin !== origin.origin) return reject(response, 403, "Origin not allowed.");
  if (requestOrigin) {
    response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, MCP-Protocol-Version");
    response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    if (request.method === "OPTIONS") { response.writeHead(204).end(); return; }
  }
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return reject(response, 405, "Method not allowed.");
  }

  const server = new McpServer({ name: "seatrelist", version: "0.1.0" });
  registerStandbyTools(server, origin, standby);
  const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true, maxRequestBodySize: 8_192 });
  try {
    await server.connect(transport);
    await transport.handleRequest(request, response);
  } finally {
    await server.close();
  }
}
