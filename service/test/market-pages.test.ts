import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { api } from "../src/api.js";
import { loadDeployments, publicClient } from "../src/chain.js";
import { Store } from "../src/store.js";

test("search crawlers can read resale inventory and follow event links without JavaScript", async (t) => {
  const deployments = await loadDeployments("deployments/aevum.json");
  const database = new DatabaseSync(":memory:");
  const store = new Store(database);
  const origin = new URL("http://127.0.0.1:0");
  const server = api(publicClient(deployments[0].chainId), store, deployments, origin);
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  origin.port = String((server.address() as AddressInfo).port);

  const name = 'Festival & <Live> "南"';
  const venue = "Bandung & Hall";
  const starts = Date.parse("2090-12-01T19:00:00+07:00");
  const listingApi = new URL("/market-api/listings", origin);
  const seller = "a".repeat(64);
  const get = (path: string) => fetch(new URL(path, origin));
  const post = (url: URL, input: Record<string, unknown>) => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${seller}` },
    body: JSON.stringify(input),
  });
  async function publish(fields: Record<string, unknown> = {}) {
    const id = crypto.randomUUID();
    const result = await post(listingApi, {
      id, name, venue, starts, currency: "IDR", amount: "275000", category: "Balcony",
      issuer: "Indie tickets", transferable: true,
      proof: Buffer.from("ffd8ffe000000000000000000000ffd9", "hex").toString("base64"),
      payee: "Example Seller", paymentAccount: "Example Bank 112233", ...fields,
    });
    assert.equal(result.status, 200, await result.text());
    return id;
  }

  const balcony = await publish();
  const floor = await publish({ category: "Floor", amount: "300000" });
  const matinee = await publish({ starts: starts - 6 * 3_600_000, category: "Matinee" });
  const expired = await publish({ category: "Expired ticket" });
  database.prepare("UPDATE fan_listings SET starts = ? WHERE id = ?").run(Date.now() - 1, expired);

  const market = await get("/market");
  assert.equal(market.status, 200);
  assert.equal(market.headers.get("x-robots-tag"), null);
  assert.match(market.headers.get("content-security-policy") ?? "", /form-action 'self'/);
  const marketHtml = await market.text();
  const demoPath = "/market/demo/lantern-sessions-bandung";
  assert.ok(marketHtml.includes(`href="${demoPath}"`));
  const eventPath = "/market/event?" + new URLSearchParams({ name, venue, starts: String(starts) });
  const eventLink = eventPath.replaceAll("&", "&amp;");
  assert.ok(marketHtml.includes(`<a href="${eventLink}">All tickets for this event</a>`));
  assert.ok(marketHtml.includes(`<a href="/market?ticket=${balcony}">Festival &amp; &lt;Live&gt; &quot;南&quot;</a>`));
  assert.match(marketHtml, /IDR 275000/);
  assert.ok(!marketHtml.includes("Expired ticket"));
  assert.ok(!marketHtml.includes("2 tUSD8"));

  const demo = await get(demoPath);
  assert.equal(demo.status, 200);
  assert.equal(demo.headers.get("x-robots-tag"), null);
  const demoHtml = await demo.text();
  assert.ok(demoHtml.includes(`<link rel="canonical" href="${origin.origin}${demoPath}">`));
  assert.match(demoHtml, /<title>Lantern Sessions resale tickets in Bandung · SeatRelist testnet demo<\/title>/);
  assert.match(demoHtml, /fictional event in Bandung, Indonesia/);
  assert.match(demoHtml, /2 tUSD8/);
  assert.match(demoHtml, /href="\/app\?demo=standby#receipts"/);
  const demoSearch = await get("/market-api/listings?q=Lantern+Sessions");
  assert.deepEqual(await demoSearch.json(), { listings: [], next: null });
  const demoBrowse = await get("/market?q=Lantern+Sessions+Bandung");
  assert.equal(demoBrowse.status, 200);
  assert.ok((await demoBrowse.text()).includes(`href="${demoPath}">Lantern Sessions in Bandung · Testnet demo</a>`));

  const event = await get(eventPath);
  assert.equal(event.status, 200);
  assert.equal(event.headers.get("x-robots-tag"), null);
  const eventHtml = await event.text();
  assert.ok(eventHtml.includes(`<link rel="canonical" href="${origin.origin}${eventLink}">`));
  assert.match(eventHtml, /<title>Festival &amp; &lt;Live&gt; &quot;南&quot; resale tickets · Bandung &amp; Hall · SeatRelist<\/title>/);
  assert.match(eventHtml, /<time datetime="2090-12-01T12:00:00.000Z">/);
  assert.ok(eventHtml.includes(`<a href="/market?ticket=${floor}">Floor</a>`));
  assert.ok(!eventHtml.includes(matinee));
  assert.ok(!eventHtml.includes("<Live>"));

  const detail = await get(`/market?ticket=${balcony}`);
  assert.equal(detail.headers.get("x-robots-tag"), "noindex");
  const detailHtml = await detail.text();
  assert.match(detailHtml, /Balcony · IDR 275000/);
  assert.ok(!detailHtml.includes("Example Bank 112233") && !detailHtml.includes("Example Seller"));
  const search = await get("/market?q=festival");
  assert.equal(search.headers.get("x-robots-tag"), "noindex");
  const searchHtml = await search.text();
  assert.ok(searchHtml.includes(balcony));
  assert.ok(!searchHtml.includes(demoPath));

  const robots = await get("/robots.txt");
  assert.match(robots.headers.get("content-type") ?? "", /^text\/plain/);
  assert.ok((await robots.text()).includes(`Sitemap: ${origin.origin}/sitemap.xml`));
  const sitemap = await get("/sitemap.xml");
  assert.match(sitemap.headers.get("content-type") ?? "", /application\/xml/);
  const xml = await sitemap.text();
  assert.equal(xml.split(`<loc>${origin.origin}${eventLink}</loc>`).length, 2);
  assert.ok(xml.includes(`<loc>${origin.origin}${demoPath}</loc>`));
  assert.equal(xml.match(/<loc>/g)?.length, 5);

  for (const id of [balcony, floor]) {
    const closed = await post(new URL(`${listingApi}/${id}/withdraw`), { version: 1 });
    assert.equal(closed.status, 200, await closed.text());
  }
  const closedEvent = await get(eventPath);
  assert.equal(closedEvent.status, 404);
  assert.equal(closedEvent.headers.get("x-robots-tag"), "noindex");
  assert.ok(!(await (await get("/sitemap.xml")).text()).includes(eventLink));
  assert.match(await (await get(`/market?ticket=${balcony}`)).text(), /Listing unavailable/);
});
