import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { api } from "../src/api.js";
import { loadDeployments, publicClient } from "../src/chain.js";
import { Store } from "../src/store.js";

test("MCP exposes standby tools and checks transport requests", async (t) => {
  const deployments = await loadDeployments("deployments/aevum.json");
  const database = new DatabaseSync(":memory:");
  const store = new Store(database);
  const origin = new URL("http://127.0.0.1:0");
  const server = api(publicClient(deployments[0].chainId), store, deployments, origin);
  const client = new Client({ name: "seatrelist-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  origin.port = String((server.address() as AddressInfo).port);

  const mcpUrl = new URL("/mcp", origin);
  await client.connect(new StreamableHTTPClientTransport(mcpUrl));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["join_waitlist", "prepare_standby_authorization", "search_testnet_events"]);
  const foreign = await fetch(mcpUrl, { headers: { Origin: "https://example.org" } });
  assert.equal(foreign.status, 403);
  await foreign.text();
  const get = await fetch(mcpUrl, { headers: { Accept: "text/event-stream" } });
  assert.equal(get.status, 405);
  await get.text();
});
