import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { api } from "../src/api.js";
import { loadDeployments, publicClient } from "../src/chain.js";
import { Store } from "../src/store.js";

test("agents can search and page through open marketplace listings via MCP", async (t) => {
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

  const listingsUrl = new URL("/market-api/listings", origin);
  const seller = "a".repeat(64);
  const buyer = "b".repeat(64);
  const post = (url: URL, key: string, data: Record<string, unknown>) => fetch(url, {
    method: "POST", body: JSON.stringify(data),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
  });
  const starts = Date.parse("2090-12-01T19:00:00+07:00");
  async function publish(fields: Record<string, unknown> = {}) {
    const id = crypto.randomUUID();
    const response = await post(listingsUrl, seller, {
      id, name: "Konser Kampung – 南", starts, venue: "Bandung, Hall A", category: "Tribun B",
      issuer: "Ticketmaster", currency: "IDR", amount: "125000", transferable: true,
      checkout: "https://secure.ticketmaster.com/rs/123ABC/abc-123", ...fields,
    });
    assert.equal(response.status, 200, await response.text());
    return id;
  }

  const transferId = await publish({ checkout: "", issuer: "Koperasi Musik",
    proof: Buffer.from("ffd8ffe000000000000000000000ffd9", "hex").toString("base64"),
    payee: "Private Seller", paymentAccount: "Example Bank 112233" });
  const checkoutId = await publish({ amount: "120000" });
  await publish({ amount: "125001" });
  await publish({ currency: "USD", amount: "25.00" });
  await publish({ venue: "Jakarta" });
  await publish({ category: "VIP" });
  await publish({ starts: starts + 12 * 3_600_000 });
  await publish({ name: "Festival lain" });
  const expiredId = await publish();
  const reservedId = await publish();
  database.prepare("UPDATE fan_listings SET starts = ? WHERE id = ?").run(Date.now() - 1, expiredId);
  database.prepare("UPDATE fan_listings SET status = 'reserved' WHERE id = ?").run(reservedId);
  const requested = await post(new URL(`${listingsUrl}/${transferId}/request`), buyer, { email: "buyer@example.org" });
  assert.equal(requested.status, 200);
  await requested.text();

  const mcpUrl = new URL("/mcp", origin);
  await client.connect(new StreamableHTTPClientTransport(mcpUrl));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["join_waitlist", "prepare_standby_authorization", "search_testnet_events", "search_tickets"]);
  assert.equal(tools.find(tool => tool.name === "search_tickets")?.annotations?.readOnlyHint, true);
  const search = (args: Record<string, unknown>) => client.callTool({ name: "search_tickets", arguments: args })
    .then((result) => CallToolResultSchema.parse(result));
  const filters = { event: "kampung – 南", venue: "bandung", category: "tribun", currency: "idr", maxPrice: "125000",
    startsFrom: "2090-12-01T19:00:00+07:00", startsBefore: "2090-12-02T00:00:00+07:00", limit: 1 };
  const first = await search(filters);
  const cursor = first.structuredContent?.nextCursor;
  assert.equal(typeof cursor, "number");
  const urlFor = (id: string) => new URL(`/market?ticket=${id}`, origin).href;
  const listing = { event: "Konser Kampung – 南", venue: "Bandung, Hall A", category: "Tribun B", startsAt: "2090-12-01T12:00:00.000Z" };
  assert.deepEqual(first.structuredContent?.listings, [{ ...listing, issuer: "Ticketmaster",
    price: { amount: "120000", currency: "IDR" }, fulfillment: "issuer_checkout", url: urlFor(checkoutId) }]);
  const second = await search({ ...filters, cursor });
  assert.deepEqual(second.structuredContent, { listings: [{ ...listing, issuer: "Koperasi Musik",
    price: { amount: "125000", currency: "IDR" }, fulfillment: "issuer_transfer", url: urlFor(transferId) }], nextCursor: null });
  assert.ok(!/buyer@example\.org|112233|Private Seller/.test(JSON.stringify(second)));
  assert.deepEqual((await search({ event: "missing event" })).structuredContent, { listings: [], nextCursor: null });
  assert.equal((await search({ maxPrice: "125000" })).isError, true);
  assert.equal((await search({ cursor: -1 })).isError, true);

  const exact = await publish({ currency: "KWD", amount: "999999999999.007" });
  const boundary = await search({ currency: "KWD", maxPrice: "999999999999.007" });
  assert.deepEqual(boundary.structuredContent?.listings, [{ ...listing, issuer: "Ticketmaster",
    price: { amount: "999999999999.007", currency: "KWD" }, fulfillment: "issuer_checkout", url: urlFor(exact) }]);
  assert.deepEqual((await search({ currency: "KWD", maxPrice: "999999999999.0069" })).structuredContent,
    { listings: [], nextCursor: null });

  const foreign = await fetch(mcpUrl, { headers: { Origin: "https://example.org" } });
  assert.equal(foreign.status, 403);
  await foreign.text();
  const get = await fetch(mcpUrl, { headers: { Accept: "text/event-stream" } });
  assert.equal(get.status, 405);
  await get.text();
});
