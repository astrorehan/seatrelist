import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { navigateProduct } from "./product-nav.mjs";
import { api } from "../../dist/service/src/api.js";
import { loadDeployments, publicClient } from "../../dist/service/src/chain.js";
import { Store } from "../../dist/service/src/store.js";

test("a fan lists an uncatalogued ticket and transfers it to a buyer in a separate browser context", async () => {
  const dir = await mkdtemp(join(tmpdir(), "seatrelist-fans-"));
  const filename = join(dir, "market.sqlite");
  let store = new Store(filename);
  let browser, server;
  const deployments = await loadDeployments("deployments/aevum.json");
  const start = async (port = 0) => {
    const origin = new URL(`http://127.0.0.1:${port}`);
    server = api(publicClient(deployments[0].chainId), store, deployments, origin);
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
    origin.port = String(server.address().port);
    return origin.origin;
  };
  const stop = async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store.close();
  };
  try {
    const origin = await start();
    browser = await chromium.launch();
    const seller = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const buyer = await browser.newPage();
    const errors = [];
    for (const page of [seller, buyer]) page.on("pageerror", error => errors.push(error.message));
    await seller.route("**/events", route => route.abort());
    for (const page of [seller, buyer]) {
      await page.goto(origin + "/app");
      const bounds = async () => page.evaluate(() => {
        const bar = document.querySelector(".app-bar").getBoundingClientRect();
        const main = document.querySelector("main").getBoundingClientRect();
        return { left: main.left, right: main.right, headerLeft: bar.left, headerRight: bar.right, height: bar.height };
      });
      const desk = await bounds();
      assert.equal(desk.headerLeft, desk.left);
      assert.equal(desk.headerRight, desk.right);
      assert.ok(desk.height < 64, "Product header fits in one row");
      await navigateProduct(page, "Marketplace");
      await page.waitForURL(origin + "/market");
      assert.deepEqual(await bounds(), desk);
      assert.equal(await page.locator('.app-nav [aria-current="page"]').first().textContent(), "Marketplace");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const menu = page.getByRole("navigation", { name: "Main" }).getByRole("button");
      await menu.press("Enter");
      await page.getByRole("link", { name: "Organizer", exact: true }).focus();
      await page.keyboard.press("Escape");
      assert.equal(await menu.evaluate(button => button === document.activeElement), true);
      await navigateProduct(page, "Organizer");
      await page.waitForURL(origin + "/app#organizer");
      assert.equal(await page.locator('.app-nav [aria-current="page"]').textContent(), "Organizer");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    // Verify market.js upgrades a stale Worker SSR header (e.g. during preview deploys before Worker redeploy).
    const preview = await browser.newPage();
    preview.on("pageerror", error => errors.push(error.message));
    await preview.route(origin + "/market", async route => {
      const response = await route.fetch();
      const stale = (await response.text()).replace(
        /<div class="primary-links">[\s\S]*?<\/div>/,
        '<div class="primary-links"><a class="app-tab" href="/app#discover">Find events</a><a class="app-tab" href="/app#my-tickets">My tickets</a><a class="app-tab" href="/app#receipts">Receipts</a></div>',
      );
      await route.fulfill({ response, body: stale });
    });
    await preview.goto(origin + "/market");
    assert.deepEqual(
      await preview.locator(".app-nav .primary-links > a").allTextContents(),
      ["Find events", "Marketplace", "My tickets", "Receipts", "Docs"],
    );
    assert.equal(await preview.locator('.app-nav [aria-current="page"]').first().textContent(), "Marketplace");
    await preview.close();
    await seller.goto(origin);
    await seller.getByRole("navigation", { name: "Product" }).getByRole("link", { name: "Sell your ticket" }).click();
    await seller.getByLabel("Event name", { exact: true }).fill("Konser Kampung – 南");
    await seller.getByLabel("Venue or city").fill("Bandung");
    await seller.getByLabel("Event starts").fill("2090-11-30T19:00");
    await seller.getByLabel("Ticket category or seat").fill("Tribun B");
    await seller.getByLabel("Ticket issuer", { exact: true }).fill("Koperasi Musik");
    await seller.getByLabel("Original price").fill("125000");
    await seller.getByLabel("Currency").fill("IDR");
    await seller.getByLabel("Payment account holder").fill("Example Seller");
    await seller.getByLabel("Bank name and account number or payment alias").fill("Example Bank 123456789");
    const receipt = Buffer.from(await seller.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.getContext("2d").fillText("Konser Kampung IDR 125000", 10, 30);
      return canvas.toDataURL().split(",")[1];
    }), "base64");
    await seller.getByLabel("Redacted purchase receipt").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: receipt });
    await seller.getByRole("checkbox").check();
    await seller.getByRole("button", { name: "Publish ticket" }).click();
    await seller.getByRole("heading", { name: "Manage your listing" }).waitFor();
    assert.equal(await seller.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const listing = seller.url();
    const id = new URL(listing).searchParams.get("ticket");
    const endpoint = origin + "/market-api/listings/" + id;
    const ownerKey = await seller.evaluate(() => localStorage.getItem("seatrelist:fan-access"));
    const sellerHeaders = { Authorization: "Bearer " + ownerKey };
    await stop();
    store = new Store(filename);
    await start(Number(new URL(origin).port));

    await buyer.goto(origin);
    await buyer.getByRole("navigation", { name: "Product" }).getByRole("link", { name: "Browse fan tickets" }).click();
    await buyer.getByRole("searchbox").fill("kampung");
    await buyer.getByRole("button", { name: "Search", exact: true }).click();
    await buyer.getByRole("link", { name: "Konser Kampung – 南" }).click();
    await buyer.getByLabel("Your email at the ticket issuer").fill("recipient@example.org");
    await buyer.getByRole("button", { name: "Request transfer" }).click();
    await buyer.getByText(/Request sent/).waitFor();
    const buyerKey = await buyer.evaluate(() => localStorage.getItem("seatrelist:fan-access"));
    const buyerHeaders = { Authorization: "Bearer " + buyerKey };
    assert.equal((await buyer.request.get(endpoint + "/proof", { headers: buyerHeaders })).status(), 403);
    assert.equal((await buyer.request.get(endpoint + "/proof")).status(), 401);
    assert.ok(!(await (await buyer.request.get(endpoint)).text()).includes("recipient@example.org"));
    const otherHeaders = { Authorization: "Bearer " + "c".repeat(64) };
    await buyer.request.post(endpoint + "/request", { headers: otherHeaders, data: { email: "other@example.org" } });
    await seller.reload();
    await seller.getByRole("button", { name: "Accept request from recipient@example.org" }).click();
    await seller.getByRole("button", { name: "Mark transfer sent" }).waitFor();
    const other = await (await buyer.request.get(endpoint, { headers: otherHeaders })).json();
    assert.equal(other.status, "reserved");
    assert.equal(other.payout, null);
    assert.equal((await (await buyer.request.get(endpoint, { headers: buyerHeaders })).json()).payout, null);
    assert.equal((await buyer.request.post(endpoint + "/payment-sent", { headers: buyerHeaders, data: { version: 2 } })).status(), 409);
    assert.equal((await buyer.request.get(endpoint + "/proof", { headers: otherHeaders })).status(), 403);
    assert.equal((await buyer.request.post(endpoint + "/accept", { headers: sellerHeaders, data: { version: 1 } })).status(), 409);
    assert.equal((await buyer.request.get(origin + "/market-api/listings?q=kampung").then(r => r.json())).listings.length, 0);
    await buyer.reload();
    await buyer.getByRole("button", { name: "View private purchase receipt" }).click();
    await buyer.getByRole("img", { name: /Redacted purchase receipt/ }).evaluate(img => img.decode());
    assert.equal((await buyer.request.post(endpoint + "/received", { headers: buyerHeaders, data: { version: 2 } })).status(), 409);
    await seller.getByRole("button", { name: "Mark transfer sent" }).click();
    await seller.getByText(/Waiting for the buyer to confirm/).waitFor();
    await buyer.getByRole("button", { name: "Refresh status" }).click();
    buyer.once("dialog", dialog => dialog.accept());
    await buyer.getByRole("button", { name: "Confirm ticket received" }).click();
    await buyer.getByText("Buyer confirmed receipt", { exact: true }).waitFor();
    assert.equal((await buyer.request.get(endpoint + "/proof", { headers: buyerHeaders })).status(), 404);
    await buyer.getByText("Example Bank 123456789").waitFor();
    assert.equal((await (await buyer.request.get(endpoint, { headers: otherHeaders })).json()).payout, null);
    buyer.once("dialog", dialog => dialog.accept());
    await buyer.getByRole("button", { name: "Mark payment sent" }).click();
    await buyer.getByText("Buyer marked payment sent", { exact: true }).waitFor();
    await seller.reload();
    seller.once("dialog", dialog => dialog.accept());
    await seller.getByRole("button", { name: "Confirm payment received" }).click();
    await seller.getByText("Seller confirmed payment", { exact: true }).waitFor();

    const recovered = await browser.newPage();
    await recovered.goto(origin + "/market?view=activity");
    await recovered.getByText("Private access code", { exact: true }).click();
    await recovered.getByLabel("Restore a saved code").fill(ownerKey);
    await recovered.getByRole("button", { name: "Restore activity" }).click();
    await recovered.getByText("Your listing · Seller confirmed payment").waitFor();

    const direct = { id: crypto.randomUUID(), name: "Issuer resale", category: "Balcony", issuer: "Ticketmaster",
      starts: Date.now() + 86400000, amount: "50.25", currency: "USD", venue: "Hall", transferable: true,
      checkout: "https://secure.ticketmaster.com/rs/123ABC/abc-123" };
    const publish = data => seller.request.post(origin + "/market-api/listings", { headers: sellerHeaders, data });
    for (const bad of [{ currency: "ZZZ" }, { amount: "-1" }, { starts: 1 }, { transferable: false },
      { checkout: "https://example.org/rs/123/review" }, { checkout: "", proof: "invalid" }]) {
      assert.equal((await publish({ ...direct, ...bad })).status(), 400);
    }
    assert.equal((await publish(direct)).status(), 200);
    assert.equal((await publish(direct)).status(), 200);
    await buyer.goto(origin + "/market?ticket=" + direct.id);
    assert.equal(await buyer.getByRole("link", { name: "Open Ticketmaster resale" }).getAttribute("href"), direct.checkout);
    await seller.goto(origin + "/market?ticket=" + direct.id);
    seller.once("dialog", dialog => dialog.accept());
    await seller.getByRole("button", { name: "Close listing" }).click();
    await seller.getByText("Listing closed", { exact: true }).waitFor();
    assert.equal((await seller.request.get(origin + "/market-api/listings").then(r => r.json())).listings.length, 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await stop();
    await rm(dir, { recursive: true, force: true });
  }
});
