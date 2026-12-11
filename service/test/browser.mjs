import { walletPage } from "./wallet-browser.mjs";
import { navigateProduct, verifyDocsSearch, verifyRefundDocs } from "./product-nav.mjs";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { setting } from "../../dist/service/src/config.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { createTestClient, encodeFunctionData, erc20Abi, http, keccak256, parseEther } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { agentRegistryAbi, agentRequestTypedData } from "../../dist/service/src/agent-checkout.js";
import { api } from "../../dist/service/src/api.js";
import { address, contract, eventState, json, loadDeployments, publicClient, TUSD8 } from "../../dist/service/src/chain.js";
import { seatRelistBytecode } from "../../dist/service/src/generated/seatRelist.js";
import { Push } from "../../dist/service/src/push.js";
import { Relay } from "../../dist/service/src/relay.js";
import { buildReport } from "../../dist/service/src/report.js";
import { Store } from "../../dist/service/src/store.js";
import { accountFrom, deployEvent, transferUSD8, write } from "../../dist/service/src/transactions.js";
import { Worker } from "../../dist/service/src/worker.js";

const live = setting("SEATRELIST_BROWSER_CHAIN") === "44005";
const roleKeys = ["DEPLOYER", "SELLER", "EXPIRED_BUYER", "BUYER", "OPERATOR", "GATE", "BACKUP_GATE", "RELAYER"];
const price = 1_000_000n;

async function until(check, message, timeout = 30_000) {
  const end = Date.now() + timeout;
  do {
    const value = await check();
    if (value) return value;
    await delay(300);
  } while (Date.now() < end);
  throw new Error(message);
}

async function localChain() {
  const portProbe = createServer().listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  const { port } = portProbe.address();
  await new Promise((resolve) => portProbe.close(resolve));
  const process = spawn("anvil", ["--port", String(port), "--hardfork", "shanghai", "--gas-price", "1000000000", "--silent"], {
    windowsHide: true, stdio: "ignore",
  });
  return { process, url: `http://127.0.0.1:${port}` };
}

function msg(page, value, timeout = 20_000) {
  return page.locator("#message, #checkout-progress, #waitlist-progress").filter({ hasText: value }).waitFor({ state: "visible", timeout });
}

async function watchText(page, selector, value, timeout = 20_000) {
  await page.locator(selector).filter({ hasText: value }).waitFor({ state: "visible", timeout });
}

test("public app replays a sold-out return through gate check-in without any chain writes", async () => {
  const proof = JSON.parse(await readFile(new URL("../../deployments/proof.json", import.meta.url), "utf8"));
  const [event] = await loadDeployments("deployments/aevum.json");
  const store = new Store(":memory:");
  const server = api(publicClient(event.chainId), store, [event], new URL("http://127.0.0.1"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let browser;
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const writes = [];
    page.on("request", (request) => { if (request.method() !== "GET") writes.push(request.url()); });
    await page.route(`${origin}/events`, (route) => route.abort());
    await page.goto(origin + "/app");
    await page.getByRole("link", { name: "Replay a ticket return" }).filter({ visible: true }).click();
    await page.waitForURL("**/app#replay");
    assert.equal(await page.getByRole("button", { name: "Connect wallet" }).isVisible(), false);
    await watchText(page, "#replay-state", "Sold out");
    await page.getByRole("button", { name: "Join as buyer 1" }).click();
    await page.getByRole("button", { name: "Join as buyer 2" }).click();
    await watchText(page, "#replay-first", "#1 · Waiting");
    await watchText(page, "#replay-second", "#2 · Waiting");
    await page.getByRole("button", { name: "Return the seller’s ticket" }).click();
    await watchText(page, "#replay-state", "Listed for resale");
    await page.getByRole("button", { name: "Reserve for buyer 1" }).click();
    await page.getByRole("button", { name: "Advance past offer expiry" }).click();
    await watchText(page, "#replay-status", "Buyer 1 paid 0 tUSD8");
    await page.getByRole("button", { name: "Reserve for buyer 2" }).click();
    await page.getByRole("button", { name: "Accept offer and pay 2 tUSD8" }).click();
    await watchText(page, "#replay-status", "The seller received 2 tUSD8");
    await watchText(page, "#replay-holder", proof.roles.buyer);
    await page.getByRole("button", { name: "Verify buyer 2 at the gate" }).click();
    await watchText(page, "#replay-state", "Checked in · holder version 2");
    assert.match(await page.getByRole("link", { name: "Gate check-in", exact: true }).getAttribute("href"), new RegExp(proof.transactions.checkIn + "$"));
    assert.match(await page.getByRole("link", { name: "Resale and seller payout" }).getAttribute("href"), new RegExp(proof.transactions.resale + "$"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.getByRole("button", { name: "Start over" }).click();
    await watchText(page, "#replay-holder", proof.roles.seller);
    await watchText(page, "#replay-second", "Not joined");
    assert.equal(await page.getByRole("link", { name: "Gate check-in", exact: true }).count(), 0);
    await page.getByRole("link", { name: "Browse live testnet events" }).click();
    await page.waitForURL("**/app#discover");
    await page.goto(origin + "/app#replay");
    await watchText(page, "#replay-state", "Sold out");
    assert.deepEqual(writes, []);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});

async function verifyPageLayout(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-30T12:00:00Z"));
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) errors.push(message.text());
  });
  const assertViewportFits = async () => {
    const { width, client, content, edge, overflow, nativeBar } = await page.evaluate(() => {
      const root = document.documentElement;
      const scrollbar = document.querySelector(".page-scrollbar");
      const nav = document.querySelector(".app-nav");
      return {
        width: innerWidth, client: root.clientWidth, content: root.scrollWidth,
        edge: scrollbar.hidden ? innerWidth : scrollbar.getBoundingClientRect().right,
        overflow: nav ? nav.scrollWidth - nav.clientWidth : 0,
        nativeBar: getComputedStyle(root).scrollbarWidth,
      };
    });
    assert.equal(client, width, "The scrollbar must leave the full viewport available");
    assert.equal(content, width, "The page must fit the viewport");
    assert.equal(edge, width, "The scrollbar must be on the right edge");
    assert.equal(overflow, 0, "All app tabs must fit in the navigation");
    assert.equal(nativeBar, "none");
  };
  try {
    await page.goto(origin);
    const scrollbar = page.getByRole("slider", { name: "Scroll page" });
    await scrollbar.focus();
    await scrollbar.press("End");
    await page.waitForFunction(() => scrollY > 0);
    await scrollbar.press("Home");
    await page.waitForFunction(() => scrollY === 0);
    await assertViewportFits();
    const landingNav = page.getByRole("navigation", { name: "Main" });
    const menu = landingNav.getByRole("button", { name: "Menu" });
    const recorded = landingNav.getByRole("link", { name: "Recorded resale" });
    assert.equal(await recorded.isVisible(), false);
    await menu.press("Enter");
    await recorded.focus();
    await page.keyboard.press("Escape");
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
    assert.equal(await menu.evaluate((button) => document.activeElement === button), true);
    await menu.press("Space");
    await recorded.press("Enter");
    await page.waitForURL("**/#demo");
    await page.waitForFunction(() => {
      const heading = document.getElementById("demo-heading");
      return document.activeElement === heading && heading.getBoundingClientRect().top >=
        document.querySelector(".site-header").getBoundingClientRect().bottom;
    });
    assert.equal(await menu.getAttribute("aria-expanded"), "false");

    const guarantees = page.getByRole("region", { name: "Guarantees" });
    await guarantees.getByText("One check-in per ticket.", { exact: true }).press("Enter");
    assert.match(await guarantees.locator("details[open]").innerText(), /A resale invalidates the previous holder’s pass\./);
    await guarantees.getByText("Expired offers cost nothing", { exact: true }).press("Space");
    assert.match(await guarantees.locator("details[open]").innerText(), /next person in line/);

    const walletQuestion = page.getByText("Do I need a wallet to see the demo?", { exact: true });
    const walletAnswer = page.locator("#faq").getByRole("link", { name: "Verify a face-value resale" });
    await walletQuestion.press("Enter");
    assert.equal(await walletAnswer.isVisible(), true);
    await walletQuestion.press("Space");
    assert.equal(await walletAnswer.isVisible(), false);

    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    const demos = page.getByRole("region", { name: "Upcoming testnet events" });
    await page.getByRole("navigation", { name: "Product" }).getByRole("link", { name: "Browse testnet events" }).click();
    await demos.waitFor();
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.equal(await page.locator("#wallet").isVisible(), false);
    const search = page.getByRole("searchbox", { name: "Search events" });
    await search.fill("missing event");
    await watchText(page, "#event-count", "No matching events");
    await page.getByRole("button", { name: "Clear search" }).click();
    assert.equal(await search.inputValue(), "");
    assert.equal(await search.evaluate((input) => document.activeElement === input), true);
    const demoLink = demos.locator(".event-result").first();
    assert.match(await demoLink.innerText(), /View tickets/);
    for (const link of await demos.locator(".event-result").all()) {
      assert.match(await link.getAttribute("href"), /^\/app\?event=0x[0-9a-fA-F]{40}#tickets$/);
    }
    const title = await demoLink.locator("strong").innerText();
    await demoLink.click();
    await page.getByRole("heading", { name: title, exact: true, level: 1 }).waitFor();
    assert.equal(await page.title(), `${title} · SeatRelist`);
    await watchText(page, "#test-ticket-note", "Testnet checkout uses sample seats and test tokens");
    await page.goBack();
    await demos.waitFor();
    await page.goto(origin + "/app#tickets");
    await page.getByRole("heading", { name: "Find events", level: 1 }).waitFor();
    assert.equal(new URL(page.url()).hash, "#discover");
    await page.clock.setFixedTime(new Date("2027-01-03T12:00:00Z"));
    await search.fill("Harbor Cup");
    await watchText(page, "#event-count", "No matching events");

    for (const name of ["Find events", "Gate", "My tickets", "Receipts", "Organizer"]) {
      await navigateProduct(page, name);
      const current = await page.locator('.app-nav [aria-current="page"]').allTextContents();
      assert.deepEqual([...new Set(current)], [name]);
      assert.equal(await page.locator("#product-menu").isVisible(), false);
      await assertViewportFits();
    }
    await navigateProduct(page, "Gate");
    await page.getByRole("button", { name: "Create a holder QR" }).click();
    assert.equal(await page.locator("#gate-holder").evaluate((form) => document.activeElement === form), true);
    assert.equal(await page.getByRole("button", { name: "Complete check-in" }).isDisabled(), true);
    await verifyRefundDocs(page);
    await verifyDocsSearch(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
  const withoutScripts = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 700 } });
  try {
    await withoutScripts.goto(origin);
    const gutter = await withoutScripts.evaluate(() => innerWidth - document.documentElement.clientWidth);
    assert.equal(gutter, 0, "The root CSS must prevent a native scrollbar gutter even if JavaScript fails to load");
  } finally {
    await withoutScripts.close();
  }
}

async function verifyRecordedReceipts(browser, origin) {
  const proof = JSON.parse(await readFile(new URL("../../deployments/proof.json", import.meta.url), "utf8"));
  const standby = JSON.parse(await readFile(new URL("../../deployments/standby-testnet.json", import.meta.url), "utf8"));
  const explorer = "https://explorer-test.qday.info";
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  let useSavedReceipt = false;
  try {
    await page.route(`${origin}/events`, async (route) => {
      const catalog = await (await route.fetch()).json();
      await route.fulfill({ json: {
        ...catalog, chain: { ...catalog.chain, id: proof.deployment.chainId, explorer }, events: [proof.deployment, {
          ...proof.deployment, address: standby.event, name: standby.eventName, demoListing: { title: standby.displayTitle }, categories: standby.categories,
        }],
      } });
    });
    await page.route(`${origin}/events/${proof.deployment.address}/receipts/*`, (route) => {
      const hash = new URL(route.request().url()).pathname.split("/").at(-1);
      const evidence = proof.evidence.find((entry) => entry.hash === hash);
      return evidence && !useSavedReceipt
        ? route.fulfill({ json: evidence })
        : route.fulfill({ status: 503, json: { error: "Live receipt unavailable" } });
    });
    await page.route(`${origin}/events/${standby.event}/receipts/${standby.receipt.hash}`, (route) => useSavedReceipt ? route.fulfill({ status: 503, json: { error: "Receipt unavailable" } }) : route.fulfill({ json: standby.receipt }));
    await page.route(`${origin}/events/${standby.event}/tickets/1`, (route) => route.fulfill({ json: {
      ticketId: "1", ticket: { tierId: "1", holder: standby.holder, ownershipVersion: "2" }, checkInOpen: "1795945800", checkInClose: "1795946000",
    } }));
    await page.route(`${origin}/events/${proof.deployment.address}/tiers/*`, (route) => {
      const tierId = new URL(route.request().url()).pathname.split("/").at(-1);
      return route.fulfill({ json: {
        tierId, price: tierId === "2" ? "3000000" : "2000000", chainTime: "1795945000", saleClose: "1795945400",
        resaleClose: "1795945800", capacity: 2, sold: 0, worker: "ready",
      } });
    });

    const verifyReceipt = async (hash, entry) => {
      const evidence = proof.evidence.find((row) => row.hash === hash);
      await watchText(page, "#receipt-block", `Block ${Number(evidence.block).toLocaleString("en-US")}`);
      await watchText(page, "#receipt-entries", entry);
      assert.equal(await page.locator("#explorer").getAttribute("href"), `${explorer}/tx/${hash}`);
      assert.equal(await page.locator("#wallet").isVisible(), false);
      await page.waitForFunction(() => {
        const receipt = document.getElementById("receipt-result");
        const heading = document.getElementById("receipt-block").getBoundingClientRect();
        const header = document.querySelector(".app-header").getBoundingClientRect();
        const controls = document.querySelector("#receipts .receipt-form").getBoundingClientRect();
        const examples = document.querySelector("#receipts .demo-links").getBoundingClientRect();
        return receipt.getBoundingClientRect().top >= Math.max(controls.bottom, examples.bottom) &&
          document.activeElement === receipt && heading.top >= header.bottom && heading.bottom <= innerHeight;
      });
    };

    await page.goto(origin);
    await page.getByRole("navigation", { name: "Product" }).getByRole("link", { name: "View a completed resale" }).click();
    await verifyReceipt(proof.transactions.resale, "Resale receipt");
    for (const [label, wallet] of [["Buyer paid", proof.roles.buyer], ["Seller received", proof.roles.seller], ["Ticket moved", proof.roles.buyer]]) {
      const value = page.locator(`#receipt-entries dt:text-is("${label}") + dd`);
      assert.ok((await value.textContent()).includes(wallet));
    }
    await page.goBack();

    let releaseModule;
    const moduleGate = new Promise(resolve => { releaseModule = resolve; });
    await page.route(`${origin}/app.js`, async route => {
      await moduleGate;
      await route.continue();
    });
    await page.goto(`${origin}/app?demo=primary#receipts`, { waitUntil: "commit" });
    try {
      await page.locator("#receipts").waitFor({ state: "attached" });
      assert.equal(await page.locator("#discover").isVisible(), false);
      assert.equal(await page.getByRole("heading", { name: "Find events" }).isVisible(), false);
    } finally {
      releaseModule();
    }
    await verifyReceipt(proof.transactions.primary, "Primary purchase");
    await page.unroute(`${origin}/app.js`);

    const documentRequests = [];
    page.on("request", request => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentRequests.push(request.url());
    });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${origin}/app#receipts`);
      await page.getByLabel("Receipt event").selectOption(proof.deployment.address);
      documentRequests.length = 0;
      await page.getByLabel("Transaction hash").fill(proof.transactions.primary);
      await page.getByRole("button", { name: "Verify receipt" }).click();
      await verifyReceipt(proof.transactions.primary, "Primary purchase");
      await page.locator("#receipts").getByRole("link", { name: "Resale to the next buyer" }).click();
      await verifyReceipt(proof.transactions.resale, "Resale receipt");
      await page.goBack();
      await verifyReceipt(proof.transactions.primary, "Primary purchase");
      await page.goForward();
      await verifyReceipt(proof.transactions.resale, "Resale receipt");
      await page.goBack();
      await verifyReceipt(proof.transactions.primary, "Primary purchase");
      assert.deepEqual(documentRequests, [], "Receipt verification and history must reuse the open document");
      await page.reload();
      await verifyReceipt(proof.transactions.primary, "Primary purchase");
      await page.getByLabel("Transaction hash").fill("0x" + "f".repeat(64));
      await page.getByRole("button", { name: "Verify receipt" }).click();
      await watchText(page, "#receipt-feedback", "Live receipt unavailable");
      assert.equal(await page.locator("#receipt-result").isVisible(), false);
      assert.equal(await page.evaluate(() => document.activeElement.id), "receipt-feedback");
    }
    await page.goto(origin);
    const steps = [
      [/^Original purchase/, proof.transactions.primary, "Primary purchase"],
      [/^Resale to the next buyer/, proof.transactions.resale, "Resale receipt"],
      [/^Recorded check-in · Aevum V1/, proof.transactions.checkIn, "Ticket #1 checked in"],
      ...proof.evidence.flatMap(({ hash, offers }) => offers.map(({ offerId }) => [
        `Offer #${offerId} reservation`, hash, `Offer #${offerId} reserved`,
      ])),
    ];
    for (const [name, hash, entry] of steps) {
      await page.locator("#demo").getByRole("link", { name }).click();
      await verifyReceipt(hash, entry);
      await page.goBack();
    }

    const phone = page.getByRole("link", { name: "Inspect the standby purchase", exact: true });
    await page.evaluate(() => document.fonts.ready);
    await phone.evaluate((link) => link.scrollIntoView({ block: "center" }));
    const scrollBefore = await page.evaluate(() => scrollY);
    useSavedReceipt = true;
    await phone.click();
    await watchText(page, "#receipt-entries", "Resale receipt");
    assert.equal(await page.locator("#receipt-recorded-note").isVisible(), true);
    await page.goBack();
    await page.waitForFunction((expected) => Math.abs(scrollY - expected) <= 2, scrollBefore);

    await page.getByRole("link", { name: "View standby receipt" }).click();
    await watchText(page, "#receipt-event-name", standby.displayTitle);
    await watchText(page, "#receipt-entries", "Resale receipt");

    await page.goto(`${origin}/app`);
    const flagship = page.getByRole("link", { name: /Verify a face-value resale/ });
    assert.ok((await flagship.boundingBox()).y < 844);
    await page.goto(`${origin}/app?demo=standby#receipts`);
    await watchText(page, "#receipt-event-name", standby.displayTitle);
    for (const label of ["Resale receipt", "Buyer authorized payment", "Buyer paid", "Seller received", "Ticket moved", "Network fee paid by"]) {
      await watchText(page, "#receipt-entries", label);
    }
    await watchText(page, "#receipt-entries", standby.holder);
    const entries = await page.locator("#receipt-entries").innerText();
    assert.doesNotMatch(entries, /Offer #1 reserved/);
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await page.locator('html[data-theme="dark"]').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.getByRole("link", { name: "View ticket #1" }).click();
    await watchText(page, "#ticket-details", standby.holder);

    await page.goto(`${origin}/app?event=${proof.deployment.address}#tickets`);
    await page.getByText("Supporter", { exact: true }).click();
    await watchText(page, "#tier-price", "3.00");
    assert.equal(new URL(page.url()).searchParams.get("tier"), "2");
    await navigateProduct(page, "Gate");
    await page.goBack();
    await page.locator("#tickets").getByRole("link", { name: /Recorded Standby auto-buy/ }).click();
    await watchText(page, "#receipt-event-name", standby.displayTitle);
    assert.equal(await page.locator("#receipt-event").inputValue(), standby.event);
    assert.equal(await page.locator("#event").inputValue(), proof.deployment.address);
    await page.goBack();
    await page.reload();
    await watchText(page, "#tier-price", "3.00");
    await page.goForward();
    await watchText(page, "#receipt-event-name", standby.displayTitle);
    await page.goBack();
    await watchText(page, "#tier-price", "3.00");

    await page.route(`${origin}/events`, (route) => route.fulfill({ status: 503, json: { error: "Catalog temporarily unavailable" } }));
    await page.goto(`${origin}/app?demo=standby#receipts`);
    await watchText(page, "#receipt-recorded-note", "Showing the saved testnet receipt");
    await watchText(page, "#receipt-entries", standby.operator);
  } finally {
    await page.close();
  }
}

async function verifyBrowserPush({ context, page }, origin, event, wallet) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const worker = await until(() => context.serviceWorkers().find((candidate) => candidate.url() === origin + "/sw.js"),
    "Browser service worker did not register", 6_000);
  const tag = "seatrelist-browser-test";
  const notification = await worker.evaluate((offer) => {
    let requested;
    const original = self.registration.showNotification;
    self.registration.showNotification = (title, options) => {
      requested = { title, options };
      return Promise.resolve();
    };
    try {
      self.dispatchEvent(new PushEvent("push", { data: JSON.stringify(offer) }));
      return requested;
    } finally {
      self.registration.showNotification = original;
    }
  }, { tag, event: event.name, wallet, expiresAt: Math.floor(Date.now() / 1000) + 120, url: `/app?event=${event.address}&tier=2&wallet=${wallet}#tickets` });
  assert.match(notification.title, /^Offer ready · pay by /);
  assert.equal(notification.options.tag, tag);
  assert.equal(new URL(notification.options.data.url).searchParams.get("tier"), "2");
  assert.equal(new URL(notification.options.data.url).searchParams.get("wallet"), wallet);
  assert.match(notification.options.body, new RegExp(wallet.slice(0, 8)));
}

async function scanCamera(page, png) {
  await page.evaluate(async (png) => {
    const image = new Image();
    image.src = "data:image/png;base64," + png;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 720;
    const context = canvas.getContext("2d");
    const draw = () => {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, 720, 720);
      context.drawImage(image, 90, 90, 540, 540);
    };
    draw();
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { writable: true, value: async () => {
      const stream = canvas.captureStream(12);
      const track = stream.getVideoTracks()[0];
      const timer = setInterval(() => {
        if (track.readyState === "ended") clearInterval(timer);
        else {
          draw();
          track.requestFrame();
        }
      }, 100);
      return stream;
    } });
  }, png);
  await page.getByRole("button", { name: "Scan QR", exact: true }).click();
  await watchText(page, "#gate-progress", "Permit read. Complete check-in to verify it.", 10_000);
  await page.locator("#gate-video").waitFor({ state: "hidden" });
}

async function walletSession(origin, user) {
  const post = (path, body) => fetch(origin + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).then(response => response.json());
  const challenge = await post("/auth/nonce", { address: user.address });
  return post("/auth/verify", {
    nonce: challenge.nonce, signature: await user.signMessage({ message: challenge.message }),
  });
}

async function fromPage(origin, user, path, method, body) {
  const session = await walletSession(origin, user);
  return fetch(origin + path, {
    method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function agentStandby(origin, buyer, event, joinFromDesk, registered) {
  const agent = new McpClient({ name: "standby-rehearsal", version: "1" });
  const guest = new McpClient({ name: "standby-guest", version: "1" });
  const { token } = await walletSession(origin, buyer);
  const call = (name, args) => agent.callTool({ name, arguments: args });
  try {
    await agent.connect(new StreamableHTTPClientTransport(new URL("/mcp", origin), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }));
    const search = await call("search_testnet_events", { event: event.name, maxPrice: "2" });
    const [category] = search.structuredContent.categories;
    assert.equal(category.eventAddress, event.address);
    assert.equal(category.availability, "waitlist_open");
    const args = { eventAddress: category.eventAddress, tierId: category.tierId, maxPrice: "2" };
    const validBefore = Math.min(category.resaleClose, category.chainTime + 110);
    await guest.connect(new StreamableHTTPClientTransport(new URL("/mcp", origin)));
    const handoff = await guest.callTool({ name: "prepare_standby_authorization", arguments: { ...args, validBefore } });
    assert.equal(handoff.structuredContent.state, "wallet_required");
    assert.equal(handoff.structuredContent.typedData, undefined);
    const review = new URL(handoff.structuredContent.reviewUrl);
    assert.equal(review.origin, origin);
    assert.equal(review.searchParams.get("standbyUntil"), String(validBefore));
    const guestJoin = await guest.callTool({ name: "join_waitlist", arguments: args });
    assert.equal(guestJoin.structuredContent.state, "wallet_required");
    assert.equal((await call("join_waitlist", { ...args, maxPrice: "0.999999" })).isError, true);
    let joined = await call("join_waitlist", args);
    if (joinFromDesk) {
      assert.equal(joined.structuredContent.state, "wallet_required");
      const walletDraft = await call("prepare_standby_authorization", { ...args, validBefore });
      assert.equal(walletDraft.structuredContent.state, "wallet_required");
      assert.equal(walletDraft.structuredContent.typedData, undefined);
      await joinFromDesk(walletDraft.structuredContent.reviewUrl);
      joined = await call("join_waitlist", args);
    }
    assert.equal(joined.structuredContent.state, "waiting");
    const request = { ...args, entryId: joined.structuredContent.entryId, validBefore };
    for (const change of [{ maxPrice: "0.999999" }, { validBefore: category.chainTime }, { entryId: request.entryId + 1 }, { to: buyer.address }]) {
      assert.equal((await call("prepare_standby_authorization", { ...request, ...change })).isError, true);
    }
    if (registered) {
      const terms = {
        chainId: event.chainId, registry: registered.registry, agentId: "1", event: event.address, tierId: String(args.tierId),
        buyer: buyer.address, entryId: joined.structuredContent.onchainEntryId, maxAmount: "2000000", validBefore,
        salt: keccak256(event.deployTx),
      };
      Object.assign(request, {
        entryId: terms.entryId, buyer: terms.buyer, agentId: terms.agentId, agentSalt: terms.salt,
        agentSignature: await registered.operator.signTypedData(agentRequestTypedData(terms)),
      });
      const handoff = await guest.callTool({ name: "prepare_standby_authorization", arguments: request });
      assert.equal(handoff.structuredContent.state, "wallet_required");
      assert.equal(handoff.structuredContent.agent.name, "SeatRelist Concierge");
      assert.equal(handoff.structuredContent.typedData, undefined);
    }
    const result = await call("prepare_standby_authorization", request);
    assert.equal(result.structuredContent.state, "awaiting_signature");
    assert.equal(result.structuredContent.typedData.message.value, "1000000");
    assert.equal(result.structuredContent.typedData.message.from, buyer.address);
    assert.equal(result.structuredContent.typedData.message.to, event.address);
    return result.structuredContent;
  } finally { await Promise.all([agent.close(), guest.close()]); }
}

test(`SeatRelist browser end-to-end (${live ? "Aevum Testnet" : "Anvil"})`, { timeout: live ? 360_000 : 130_000 }, async () => {
  let dev;
  let store;
  let server;
  let browser;
  let timer;
  let inspectFailure;
  let agentCheckout;
  let tick = Promise.resolve();
  const pages = [];
  try {
    const chainId = live ? 44005 : 31337;
    if (!live) {
      dev = await localChain();
      process.env.SEATRELIST_RPC = dev.url;
      await until(() => fetch(dev.url, { method: "POST", body: '{"jsonrpc":"2.0","method":"eth_chainId","id":1,"params":[]}' })
        .then((res) => res.ok).catch(() => false), "Anvil did not start", 10_000);
    }
    const client = publicClient(chainId);
    const control = live ? null : createTestClient({ chain: client.chain, transport: http(), mode: "anvil" });
    const [organizer, seller, first, buyer, operator, gate, gateTwo, sponsor] = live
      ? roleKeys.map((role) => accountFrom(`SEATRELIST_${role}_KEY`))
      : roleKeys.map((_, addressIndex) => mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex }));
    let token = TUSD8;
    if (live) {
      for (const account of [seller, first, buyer, operator, gate, gateTwo, sponsor]) {
        const balance = await client.getBalance({ address: account.address });
        if (balance < parseEther("0.012")) await write(client, organizer, { to: account.address, value: parseEther("0.012") - balance });
      }
      for (const participant of [seller, buyer]) {
        const balance = await client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [participant.address] });
        if (balance < price) await transferUSD8(client, organizer, token, participant.address, price - balance);
      }
    } else {
      const mock = JSON.parse(await readFile("out/MockUSD8.sol/MockUSD8.json", "utf8"));
      token = address((await write(client, organizer, { data: mock.bytecode.object })).contractAddress);
      for (const participant of [seller, first, buyer, organizer]) {
        await write(client, organizer, {
          to: token, data: encodeFunctionData({ abi: mock.abi, functionName: "mint", args: [participant.address, price] }),
        });
      }
      await control.setBalance({ address: buyer.address, value: 0n });
    }

    const anchor = live ? (await loadDeployments("deployments/aevum.json")).slice(0, 1) : [
      (await deployEvent(client, organizer, {
        name: "Anchor", token, treasury: organizer.address, operator: operator.address, gates: [gate.address, gateTwo.address],
        categories: [{ name: "General", price: "1", capacity: 1 }, { name: "Supporter", price: "1", capacity: 2 }],
        saleSeconds: 300, resaleSeconds: 400, checkInSeconds: 300, maxOfferSeconds: 60,
      })).deployment,
    ];
    if (!live) {
      const listings = await loadDeployments("deployments/aevum.json");
      const match = listings.find((event) => event.demoListing?.title === "Harbor Cup");
      Object.assign(anchor[0], { demoListing: match.demoListing, details: match.details });
    }
    let registeredAgent;
    if (control) {
      const operator = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: 8 });
      const artifact = JSON.parse(await readFile("out/AgentRegistry.sol/AgentRegistry.json", "utf8"));
      const deployment = await write(client, organizer, { data: artifact.bytecode.object });
      const registry = address(deployment.contractAddress);
      const registration = await write(client, operator, { to: registry, data: encodeFunctionData({
        abi: agentRegistryAbi, functionName: "register", args: ["SeatRelist Concierge", "https://www.seatrelist.xyz/mcp", operator.address],
      }) });
      registeredAgent = { registry, operator, deployTx: deployment.transactionHash, registerTx: registration.transactionHash };
    }
    const events = [...anchor];
    const options = {
      confirmations: live ? 2 : 1,
      offerSeconds: live ? 32 : 40,
      gasPriceCap: live ? 10_000_000_000n : 1_000_000_000_000n,
    };
    store = new Store(":memory:", chainId);
    const worker = new Worker(client, store, events, options, operator);
    const relay = new Relay(client, store, sponsor, options.gasPriceCap, options.confirmations);
    const probe = createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const { port } = probe.address();
    await new Promise((resolve) => probe.close(resolve));
    const origin = `http://127.0.0.1:${port}`;
    server = api(client, store, events, new URL(origin), {
      worker, relay, push: new Push(store, new URL(origin)), confirmations: options.confirmations, agentRegistry: registeredAgent?.registry,
    });
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
    await worker.tick();
    let ticking = false;
    timer = setInterval(() => {
      if (ticking) return;
      ticking = true;
      tick = Promise.all([worker.tick(), relay.tick()]).catch((error) => console.warn(error.shortMessage ?? error.message))
        .finally(() => { ticking = false; });
    }, 950);

    browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
    if (!live) {
      await verifyPageLayout(browser, origin);
      await verifyRecordedReceipts(browser, origin);
    }
    const admin = await walletPage(browser, client, organizer, origin);
    const sellerUI = await walletPage(browser, client, seller, origin);
    const firstUI = await walletPage(browser, client, first, origin);
    const buyerUI = await walletPage(browser, client, buyer, origin);
    const gateUI = await walletPage(browser, client, gate, origin);
    const gateTwoUI = await walletPage(browser, client, gateTwo, origin);
    const clients = [admin, sellerUI, firstUI, buyerUI, gateUI, gateTwoUI];
    pages.push(...clients.map(({ page }) => page));
    const app = (event, tab = "tickets") => `${origin}/app?event=${event.address}#${tab}`;

    const workshopDate = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
    async function createEvent(name, resaleSeconds, treasury = organizer.address) {
      const { page } = admin;
      await page.goto(app(events[0], "organizer"));
      await page.getByRole("button", { name: "Open organizer tools" }).click();
      await page.locator("#admin-create").waitFor({ state: "visible" });
      await page.locator("#new-name").fill(name);
      await page.locator("#new-treasury").fill(treasury);
      await page.locator("#new-venue").fill("SeatRelist workshop");
      await page.locator("#new-operator").fill(operator.address);
      await page.locator("#new-gates").fill(gate.address + "\n" + gateTwo.address);
      await page.locator("#new-categories").fill("General,1,1 | Main floor | General entry\nSupporter,1,2");
      await page.locator("#new-start").fill(workshopDate);
      await page.locator("#new-program-input").fill("Ticketing workshop");
      await page.locator("#new-sale").fill(String(resaleSeconds - 30));
      await page.locator("#new-resale").fill(String(resaleSeconds));
      await page.locator("#new-checkin").fill("360");
      await page.locator("#new-offer").fill(String(options.offerSeconds));
      await page.getByRole("button", { name: "Deploy event from wallet" }).click();
      await msg(page, `${name} is registered.`);
      const newEvent = events.at(-1);
      assert.equal(newEvent.name, name);
      assert.equal(newEvent.version, 6);
      assert.equal(store.registeredEvents().at(-1).address, newEvent.address);
      await until(async () => store.cursor(newEvent.address), "Event did not index");
      return newEvent;
    }

    if (control) {
      process.env.SEATRELIST_SERVICE_FEE_BPS = "100";
      process.env.SEATRELIST_SERVICE_FEE_RECIPIENT = gateTwo.address;
    }
    const event = await createEvent("SeatRelist Product Flow", live ? 140 : 280).finally(() => {
      if (control) {
        delete process.env.SEATRELIST_SERVICE_FEE_BPS;
        delete process.env.SEATRELIST_SERVICE_FEE_RECIPIENT;
      }
    });
    inspectFailure = async () => {
      const [offer, active] = await client.readContract({ ...contract(event), functionName: "getOffer", args: [1n] });
      return {
        queue: worker.diagnostics(event), activeOffer: active ? String(offer.id) : null,
        rows: store.onchainEntries(event.address).map(({ id, tier, buyer, onchainId }) => ({ id, tier, buyer, onchainId })),
        lastEvent: store.events(event.address).at(-1)?.name,
        gasPrice: String(await client.getGasPrice()),
        reserveError: await worker.tick(event.address).then(() => null).catch((error) => error?.shortMessage ?? error?.message),
      };
    };
    const tier = `/events/${event.address}/tiers/1/queue/me`;
    await admin.page.getByRole("button", { name: "Open organizer tools" }).click();
    const general = admin.page.locator("#event-admission-editor").getByRole("group", { name: "General", exact: true });
    assert.equal(await general.getByLabel("Seating").inputValue(), "Main floor");
    assert.equal(await admin.page.locator("#event-start").inputValue(), workshopDate);
    await general.getByLabel("Access").fill("Workshop entry for one");
    await admin.page.getByRole("button", { name: "Save event details" }).click();
    await msg(admin.page, "Event details saved");
    await admin.page.getByLabel("Require an invitation").check();
    await admin.page.getByRole("button", { name: "Save waitlist access" }).click();
    await msg(admin.page, "Waitlist access updated");
    assert.equal((await fromPage(origin, first, tier, "PUT", {})).status, 403);
    await admin.page.getByLabel("Wallets to import").fill(`wallet,reference\n${first.address},test-A\n${buyer.address},test-B`);
    await admin.page.getByRole("button", { name: "Import wallets" }).click();
    await msg(admin.page, "Imported 2 wallet(s)");

    await Promise.all([sellerUI, firstUI, buyerUI].map(({ page }) => page.goto(app(event))));
    if (!live) {
      await verifyBrowserPush(buyerUI, origin, event, buyer.address);
      const endpoint = "https://fcm.googleapis.com/fcm/send/browser-check";
      const subscription = { endpoint, keys: { p256dh: "x".repeat(87), auth: "x".repeat(22) } };
      assert.equal((await fromPage(origin, buyer, "/push/subscription", "PUT", subscription)).status, 200);
      await buyerUI.page.evaluate((value) => {
        Object.defineProperty(Notification, "permission", { get: () => "granted", configurable: true });
        PushManager.prototype.getSubscription = async () => ({ endpoint: value });
      }, endpoint);
      const check = buyerUI.page.getByRole("button", { name: "Check status" });
      const mute = buyerUI.page.getByRole("button", { name: "Turn off offer notifications" });
      const checked = buyerUI.page.waitForResponse((r) => r.url().endsWith("/push/subscription/status"), { timeout: 6000 });
      await check.click();
      assert.deepEqual(await (await checked).json(), { subscribed: true });
      await mute.waitFor({ timeout: 5000 });
      await watchText(buyerUI.page, "#notification-status", /Wallet|wallet/);
      await watchText(buyerUI.page, "#notification-status", /· On$/);
      await buyerUI.switchAccount(first);
      await check.click();
      await watchText(buyerUI.page, "#notification-status", /· Off$/);
      assert.equal(await mute.isVisible(), false);
      assert.equal((await (await fromPage(origin, first, "/push/subscription/status", "POST", { endpoint })).json()).subscribed, false);
      await buyerUI.switchAccount(buyer);
      await check.click();
      await mute.click();
      await msg(buyerUI.page, "Offer notifications turned off");
      assert.equal((await (await fromPage(origin, buyer, "/push/subscription/status", "POST", { endpoint })).json()).subscribed, false);
      await buyerUI.page.evaluate(() => { Object.defineProperty(window, "PushManager", { value: undefined, configurable: true }); });
      await check.click();
      await watchText(buyerUI.page, "#notification-status", "Unavailable. Use Check status for offers and expiry times.");
      await check.and(buyerUI.page.locator(":enabled")).waitFor();
      await buyerUI.page.goto(`${origin}/app?event=${event.address}&wallet=${first.address}#tickets`);
      await watchText(buyerUI.page, "#notification-wallet", `This alert was sent to wallet ${first.address.slice(0, 8)}…${first.address.slice(-4)}`);
    }
    const switchNetwork = sellerUI.page.locator('[data-action="switch-network"]');
    if (!live) {
      await switchNetwork.waitFor();
      await sellerUI.declineNext("wallet_switchEthereumChain");
      await switchNetwork.click();
      await msg(sellerUI.page, "Network switch declined");
    }
    await switchNetwork.click();
    const buy = sellerUI.page.getByRole("button", { name: "Pay gas from my wallet", exact: true });
    await sellerUI.page.getByRole("button", { name: "Buy ticket · no gas needed" }).waitFor();
    if (!live) {
      await watchText(sellerUI.page, "#checkout-fee", "None with gas-free checkout");
      await sellerUI.declineNext("eth_sendTransaction");
      await buy.click();
      await msg(sellerUI.page, "Token permission declined. Select Pay gas from my wallet to try again.");
      assert.equal(sellerUI.calls.get("approve"), undefined);
      const unchanged = await client.readContract({ ...contract(event), functionName: "getTier", args: [1n] });
      assert.equal(unchanged.sold, 0);
      assert.equal(unchanged.price, price);
    }
    let delayed = true;
    await sellerUI.page.route("**/transactions/*", async (route) => {
      const hash = route.request().url().split("/").at(-1);
      if (delayed && sellerUI.calls.get("buyPrimary")?.includes(hash)) {
        return route.fulfill({ status: 503, json: { error: "Receipt temporarily unavailable" } });
      }
      return route.continue();
    });
    if (!live) {
      await sellerUI.page.route(`**/events/${event.address}/purchases/*`, (route) => route.fulfill({ json: { ticketId: null } }));
    }
    await buy.click();
    const resume = sellerUI.page.getByRole("button", { name: "Resume General purchase for SeatRelist Product Flow" });
    if (!live) await msg(sellerUI.page, "Purchase submitted. Reconnect to check confirmation using Resume.");
    await resume.waitFor();
    await sellerUI.page.reload();
    await navigateProduct(sellerUI.page, "Gate");
    await sellerUI.page.locator("#event").selectOption(anchor[0].address);
    delayed = false;
    await resume.click();
    await msg(sellerUI.page, "Ticket #1 purchased.");
    await admin.page.getByLabel("Ticket holders", { exact: true }).fill(`wallet,category\n${first.address},Supporter`);
    await admin.page.getByLabel("I have voided the original tickets with their issuer.").check();
    await admin.page.getByRole("button", { name: "Issue replacement tickets" }).click();
    await msg(admin.page, "Replacement tickets confirmed.");
    await firstUI.page.goto(app(event, "my-tickets"));
    const connectHolder = firstUI.page.getByRole("button", { name: "Connect wallet", exact: true });
    if (await connectHolder.isVisible()) await connectHolder.click();
    await watchText(firstUI.page, "#owned-tickets", "Ticket #2");
    await firstUI.page.goto(app(event));
    assert.equal(await sellerUI.page.locator("#event").inputValue(), event.address);
    assert.equal(new URL(sellerUI.page.url()).searchParams.get("event"), event.address);
    assert.equal(new URL(sellerUI.page.url()).searchParams.get("tier"), "1");
    assert.equal(sellerUI.calls.get("buyPrimary").length, 1);
    if (!live) {
      const path = `**/wallets/${seller.address}/tickets`;
      let reads = 0;
      await sellerUI.page.route(path, (route) => {
        const asOfBlock = reads++ === 0 ? null : event.deployBlock;
        return reads <= 2 ? route.fulfill({ json: { tickets: [], history: [], asOfBlock } }) : route.continue();
      });
    }
    await sellerUI.page.getByRole("link", { name: "Open My tickets", exact: true }).click();
    if (!live) await watchText(sellerUI.page, "#owned-status", "Syncing confirmed tickets");
    await watchText(sellerUI.page, "#owned-tickets", "Ticket #1");
    await watchText(sellerUI.page, "#owned-tickets", "Workshop entry for one");
    await watchText(sellerUI.page, "#owned-tickets", "Held in this wallet");
    if (!live) {
      await sellerUI.page.goBack();
      await msg(sellerUI.page, "Ticket #1 purchased.");
      await sellerUI.switchAccount(buyer);
      assert.equal(await sellerUI.page.locator("#checkout-progress").textContent(), "");
      assert.equal(await sellerUI.page.locator("#checkout-tickets").isVisible(), false);
      await sellerUI.switchAccount(seller);
      await navigateProduct(sellerUI.page, "My tickets");
      await watchText(sellerUI.page, "#owned-tickets", "Held in this wallet");
    }
    await watchText(sellerUI.page, "#owned-tickets", "You receive 1.00 tUSD8 when the resale settles. Until then, the ticket stays in this wallet.");
    await sellerUI.page.getByRole("button", { name: "List at face value" }).click();
    await msg(sellerUI.page, "Ticket #1 listed");
    await watchText(sellerUI.page, "#owned-tickets", "Listed · Waiting for a buyer");
    await sellerUI.page.getByRole("button", { name: "Prepare check-in QR" }).click();
    await sellerUI.page.getByLabel("Authorized gate").selectOption(gate.address);
    await sellerUI.page.getByRole("button", { name: "Sign holder permit" }).click();
    await msg(sellerUI.page, "Permit signed");
    await watchText(sellerUI.page, "#permit-gate", `Gate 1 · ${gate.address.slice(0, 8)}…${gate.address.slice(-4)}`);
    await sellerUI.context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await sellerUI.page.getByRole("button", { name: "Copy signed permit" }).click();
    const oldPermit = await sellerUI.page.evaluate(() => navigator.clipboard.readText());

    await firstUI.page.getByRole("button", { name: "Join the waitlist" }).click();
    await watchText(firstUI.page, "#queue-status", "Offer ready · pay by");
    await buyerUI.page.getByRole("button", { name: "Join the waitlist" }).click();
    await watchText(buyerUI.page, "#queue-status", /on the waitlist|Waiting for an offer/);
    await watchText(buyerUI.page, "#waitlist-proof", /On-chain waitlist entry #\d+/);
    const entry = await (await fromPage(origin, buyer, tier, "GET")).json();
    const join = await (await fetch(`${origin}/events/${event.address}/receipts/${entry.joinedTx}`)).json();
    assert.deepEqual(join.waitlist, [{ kind: "joined", tierId: "1", entryId: entry.onchainEntryId, buyer: buyer.address }]);
    if (control) {
      const [offer] = await client.readContract({ ...contract(event), functionName: "getOffer", args: [1n] });
      firstUI.afterSend("approve", async () => {
        await control.setNextBlockTimestamp({ timestamp: offer.expiresAt });
        await control.mine({ blocks: 1 });
      });
      await firstUI.page.getByRole("button", { name: "Accept offer", exact: true }).click();
      await msg(firstUI.page, "Approval confirmed. Checkout stopped before payment.");
      assert.equal(firstUI.calls.get("acceptOffer"), undefined);
    }
    await watchText(firstUI.page, "#queue-status", "Offer expired", 55_000);
    await until(() => store.events(event.address).some(({ name, args }) =>
      name === "OfferReserved" && String(args.offerId) === "2"), "Second reservation did not settle", live ? 40_000 : 8_000);
    await watchText(buyerUI.page, "#queue-status", "Offer ready · pay by", 55_000);
    if (!live) {
      await buyerUI.page.getByRole("button", { name: "Accept offer", exact: true }).click();
      await msg(buyerUI.page, "This wallet needs more ETH for gas.");
    }
    await buyerUI.page.getByRole("button", { name: "Accept with sponsored gas" }).click();
    await msg(buyerUI.page, "Ticket #1 transferred to your wallet.");
    assert.equal(buyerUI.calls.get("acceptOffer"), undefined);
    assert.equal(await client.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [buyer.address, event.address] }), 0n);
    const target = contract(event);
    assert.equal((await client.readContract({ ...target, functionName: "getTicket", args: [1n] })).holder, buyer.address);
    await navigateProduct(sellerUI.page, "My tickets");
    await watchText(sellerUI.page, "#ticket-activity", "Sold · 1.00 tUSD8 received");
    await sellerUI.page.getByRole("button", { name: /View payment receipt/ }).click();
    await watchText(sellerUI.page, "#receipt-entries", "Buyer authorized payment");

    const open = (await eventState(client, event)).checkInOpen;
    if (control) {
      await control.setNextBlockTimestamp({ timestamp: open });
      await control.mine({ blocks: 1 });
    } else await until(async () => (await client.getBlock()).timestamp >= open, "Check-in did not open", 165_000);

    await Promise.all([gateUI, gateTwoUI].map(({ page }) => page.goto(app(event, "gate"))));
    await gateUI.page.getByLabel("Signed permit").fill(oldPermit);
    await gateUI.page.getByRole("button", { name: "Complete check-in" }).click();
    await watchText(gateUI.page, "#gate-progress", /Hold entry\..*current holder/);

    await navigateProduct(buyerUI.page, "My tickets");
    await buyerUI.page.getByRole("button", { name: "Prepare check-in QR" }).click();
    await buyerUI.page.getByLabel("Gate wallet address").fill(gate.address);
    await buyerUI.page.getByRole("button", { name: "Sign holder permit" }).click();
    await buyerUI.page.locator("#permit-qr").waitFor({ state: "visible" });
    await watchText(buyerUI.page, "#permit-event", "Ticket #1 · SeatRelist Product Flow");
    const png = await buyerUI.page.locator("#qr-code").evaluate((canvas) => canvas.toDataURL("image/png").split(",")[1]);
    await buyerUI.page.getByLabel("Gate wallet address").fill(gateTwo.address);
    await buyerUI.page.getByRole("button", { name: "Sign holder permit" }).click();
    await msg(buyerUI.page, "Permit signed");
    const pngTwo = await buyerUI.page.locator("#qr-code").evaluate((canvas) => canvas.toDataURL("image/png").split(",")[1]);

    await gateUI.page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await gateUI.page.reload();
    await gateUI.context.setOffline(true);
    await gateUI.page.reload();
    await watchText(gateUI.page, "#gate-progress", /Hold entry\. Offline/);
    await gateUI.page.locator("#qr-file").setInputFiles({ name: "permit.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await watchText(gateUI.page, "#gate-progress", "Permit saved");
    assert.equal(await gateUI.page.getByRole("button", { name: "Complete check-in" }).isDisabled(), true);
    await gateUI.context.setOffline(false);
    await watchText(gateUI.page, "#gate-progress", "Back online. Complete check-in to verify this permit.");
    await scanCamera(gateTwoUI.page, pngTwo);
    const doorStart = Date.now();
    await Promise.all([gateUI, gateTwoUI].map(({ page }) => page.getByRole("button", { name: "Complete check-in" }).click()));
    await until(async () => (await client.readContract({ ...target, functionName: "getTicket", args: [1n] })).checkedIn, "Check-in missing");
    await until(async () => {
      const statuses = await Promise.all([gateUI, gateTwoUI].map(({ page }) => page.locator("#gate-progress").textContent()));
      return statuses.filter((status) => status.includes("Admit this attendee once.")).length === 1;
    }, "Expected exactly one verified admission");
    const gateMs = Date.now() - doorStart;
    if (!live) {
      const admissions = await Promise.all([gateUI, gateTwoUI].map(({ page }) => page.locator("#gate-progress").innerText()));
      const admitted = [gateUI, gateTwoUI][admissions.findIndex((line) => line.includes("Admit this attendee once."))];
      await admitted.page.evaluate(() => {
        navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Denied", "NotAllowedError"); };
      });
      await admitted.page.getByRole("button", { name: "Scan QR" }).click();
      await watchText(admitted.page, "#gate-progress", "Hold entry. Camera unavailable.");
      const input = admitted.page.getByLabel("Signed permit");
      await input.fill(JSON.stringify({ ...JSON.parse(oldPermit), deadline: "1" }));
      await watchText(admitted.page, "#gate-progress", "Hold entry. This permit expired.");
      await input.fill(JSON.stringify({ ...JSON.parse(oldPermit), event: anchor[0].address }));
      await watchText(admitted.page, "#gate-progress", "Hold entry. This QR is for Harbor Cup.");
      await admitted.context.setOffline(true);
      await watchText(admitted.page, "#gate-progress", "Hold entry. Offline.");
      assert.equal(await admitted.page.getByRole("button", { name: "Complete check-in" }).isDisabled(), true);
      await admitted.context.setOffline(false);
    }
    assert.equal((await fromPage(origin, buyer, tier, "PUT", {})).status, 410);
    await until(() => store.events(event.address).some(({ name }) => name === "TicketCheckedIn"), "Check-in did not index");
    const report = await buildReport(client, store, event);
    assert.equal(report.primaryUSD8, "1");
    assert.equal(report.resaleUSD8, "1");
    assert.equal(report.payments.find(({ kind }) => kind === "resale").sponsored, true);
    assert.equal(report.evidence.flatMap(({ checkIns }) => checkIns).length, 1);
    assert.equal(address((await client.getTransaction({ hash: report.payments.find(({ kind }) => kind === "resale").hash })).from), sponsor.address);

    if (control) {
      await admin.page.goto(app(event, "organizer"));
      await admin.page.getByRole("button", { name: "Open organizer tools" }).click();
      await watchText(admin.page, "#escrow-status", "0.01 tUSD8 (1% of ticket sales)");
      await watchText(admin.page, "#refund-status", "Cancellation closed after the first attendee checked in.");
      assert.equal(await admin.page.getByRole("button", { name: "Release proceeds to the treasury" }).isVisible(), false);
      await control.setNextBlockTimestamp({ timestamp: (await eventState(client, event)).checkInClose });
      await control.mine({ blocks: 1 });
      await admin.page.getByRole("button", { name: "Open organizer tools" }).click();
      await admin.page.getByRole("button", { name: "Release proceeds to the treasury" }).click();
      await msg(admin.page, "Proceeds released to the treasury.");
      await until(() => store.events(event.address).some(({ name }) => name === "EscrowReleased"), "Escrow release did not index");
      const released = await buildReport(client, store, event);
      assert.equal(released.releasedUSD8, "1.99");
      assert.equal(released.serviceFeeUSD8, "0.01");
      assert.equal(released.evidence.flatMap(({ releases }) => releases)[0].importBacking, price);
    }

    const cancelled = await createEvent("SeatRelist Refund Flow", 240, live ? organizer.address : sponsor.address);
    await sellerUI.page.goto(app(cancelled));
    sellerUI.changeNetworkAfter("approve");
    await sellerUI.page.getByRole("button", { name: "Pay gas from my wallet" }).click();
    await msg(sellerUI.page, "Wallet or network changed.");
    await sellerUI.page.getByRole("button", { name: "Resume General purchase for SeatRelist Refund Flow" }).click();
    await msg(sellerUI.page, "Ticket #1 purchased.");
    await admin.page.getByRole("button", { name: "Open organizer tools" }).click();
    if (!live) {
      await firstUI.page.goto(app(cancelled, "organizer"));
      await firstUI.page.getByRole("button", { name: "Open organizer tools" }).click();
      await watchText(firstUI.page, "#admin-status", "This wallet has no role on the selected event.");
      await admin.page.locator("#admin-manage").waitFor({ state: "visible" });
      await admin.page.locator("#role-change").selectOption("operator");
      await admin.page.locator("#role-wallet").fill(buyer.address);
      await admin.page.getByRole("button", { name: "Update role" }).click();
      await watchText(admin.page, "#admin-health", /Queue paused.*operator/);
      await watchText(admin.page, "#refund-status", "The contract holds 1.00 tUSD8 in escrow");
      await watchText(admin.page, "#escrow-status", "From ticket sales");
      assert.equal(await admin.page.getByRole("button", { name: "Approve treasury funding" }).isVisible(), false);
      await control.setNextBlockTimestamp({ timestamp: (await eventState(client, cancelled)).checkInOpen });
      await control.mine({ blocks: 1 });
      await admin.page.getByRole("button", { name: "Open organizer tools" }).click();
      await watchText(admin.page, "#refund-status", "You can cancel until check-in closes, provided nobody has checked in.");
    }
    await admin.page.getByLabel("Close sales and check-in, and open refund claims for current holders").check();
    await admin.page.getByRole("button", { name: "Cancel event", exact: true }).click();
    await msg(admin.page, "Event cancelled.");
    await watchText(admin.page, "#refund-status", "1.00 tUSD8 remains claimable");
    const sellerGas = await client.getBalance({ address: seller.address });
    if (control) await control.setBalance({ address: seller.address, value: 0n });
    await navigateProduct(sellerUI.page, "My tickets");
    await sellerUI.page.getByRole("button", { name: "Claim refund · no gas needed" }).click();
    await msg(sellerUI.page, "Refund for ticket #1 confirmed.");
    assert.equal(await client.getBalance({ address: seller.address }), control ? 0n : sellerGas);
    if (control) await control.setBalance({ address: seller.address, value: sellerGas });
    await until(() => store.events(cancelled.address).some(({ name }) => name === "TicketRefunded"), "Refund did not index");
    const refundReport = await buildReport(client, store, cancelled);
    assert.equal(refundReport.refundUSD8, "1");
    assert.equal(refundReport.fundedUSD8, "0");
    assert.equal(refundReport.evidence.find(({ payments }) => payments.some(({ kind }) => kind === "refund")).feePayer, sponsor.address);
    const csv = await fromPage(origin, organizer, `/events/${cancelled.address}/admin/report?format=csv`, "GET");
    assert.match(await csv.text(), /refund,.*1,1/);
    if (control) {
      const standbyEvent = await createEvent("Night Garden Sessions", 240);
      const visitor = await browser.newPage();
      await visitor.clock.setFixedTime(new Date("2026-11-30T12:00:00Z"));
      await visitor.goto(origin + "/app#discover");
      const search = visitor.getByRole("searchbox", { name: "Search events" });
      const match = visitor.locator("#event-results .event-result");
      await search.fill("  CUP   harbor  ");
      await match.filter({ hasText: "Harbor Cup" }).waitFor();
      assert.equal(await match.count(), 1);
      await search.fill("river sideline");
      await watchText(visitor, "#event-results", /Harbor City vs River United/);
      await watchText(visitor, "#event-results", /Jan 2, 2027/);
      assert.equal(await match.locator(".event-poster").count(), 1);
      assert.equal(await match.getAttribute("data-kind"), "sport");
      await watchText(visitor, "#event-results .poster-status", /On sale · \d+ left|Waitlist open|Waitlist paused|Sales closed/);
      await watchText(visitor, "#event-results .event-price", /\d\.\d{2} tUSD8/);
      await match.click();
      await watchText(visitor, "#selected-event", "Harbor Cup");
      assert.equal(await visitor.locator("#selected-event").innerText(), "Harbor Cup");
      await watchText(visitor, "#checkout-terms", "One match entry");
      await visitor.locator(".category-card").filter({ hasText: "Supporter" }).click();
      await watchText(visitor, "#checkout-terms", "Behind the goal");
      await watchText(visitor, "#checkout-terms", "No assigned row or seat");
      assert.equal(new URL(visitor.url()).searchParams.get("event"), anchor[0].address);
      await visitor.goBack();
      await match.filter({ hasText: "Harbor Cup" }).waitFor();
      await search.fill("event that does not exist");
      await watchText(visitor, "#event-count", "No matching events");
      assert.equal(await match.count(), 0);
      await search.fill("night garden");
      await match.click();
      await watchText(visitor, "#selected-event", standbyEvent.name);
      assert.equal(new URL(visitor.url()).searchParams.get("event"), standbyEvent.address);
      await visitor.close();
      await Promise.all([firstUI.page, sellerUI.page].map((page) => page.goto(app(standbyEvent))));
      const walletBuys = sellerUI.calls.get("buyPrimary")?.length ?? 0;
      await sellerUI.page.getByRole("button", { name: "Buy ticket · no gas needed" }).click();
      await msg(sellerUI.page, "Ticket #1 purchased.");
      await until(() => store.events(standbyEvent.address).some(({ name }) => name === "PrimaryPurchased"), "Gas-free purchase did not index");
      const gasFree = store.events(standbyEvent.address).find(({ name }) => name === "PrimaryPurchased");
      assert.equal(address((await client.getTransaction({ hash: gasFree.tx })).from), sponsor.address);
      assert.equal(sellerUI.calls.get("buyPrimary")?.length ?? 0, walletBuys);
      const tierRead = `**/events/${standbyEvent.address}/tiers/1`;
      await firstUI.page.route(tierRead, (route) => route.fulfill({ status: 503, json: { error: "Temporarily unavailable" } }));
      await firstUI.page.reload();
      await watchText(firstUI.page, "#waitlist-availability", "Waitlist temporarily unavailable.");
      await firstUI.page.unroute(tierRead);
      await firstUI.page.getByRole("button", { name: "Check again" }).click();
      async function joinFromDesk(reviewUrl) {
        await firstUI.page.goto(reviewUrl);
        await firstUI.page.getByRole("button", { name: "Join the waitlist" }).click();
        await watchText(firstUI.page, "#queue-status", "Position 1 on the waitlist");
        await msg(firstUI.page, "Waitlist entry confirmed");
      }
      const draft = await agentStandby(origin, first, standbyEvent, joinFromDesk);
      assert.equal(store.standbyOrder(draft.entryId), undefined);
      const belowPrice = new URL(draft.reviewUrl);
      belowPrice.searchParams.set("maxTUSD8", "0.999999");
      await firstUI.page.goto(belowPrice.href);
      await firstUI.page.getByRole("button", { name: "Check status" }).click();
      await watchText(firstUI.page, "#agent-standby-review", "price exceeds");
      assert.ok(await firstUI.page.getByRole("button", { name: "Allow auto-buy for one ticket" }).isDisabled());
      await firstUI.page.goto(draft.reviewUrl);
      await firstUI.page.getByRole("button", { name: "Check status" }).click();
      await watchText(firstUI.page, "#standby-terms", /one General ticket at 1\.00 tUSD8 until .* WIB/);
      const enable = firstUI.page.getByRole("button", { name: "Allow auto-buy for one ticket" });
      await enable.click();
      await msg(firstUI.page, "Standby auto-buy is on");
      const reconcile = `**/events/${standbyEvent.address}/tiers/1/queue/me?fresh`;
      let releaseStatus;
      const statusReady = new Promise((resolve) => { releaseStatus = resolve; });
      await firstUI.page.route(reconcile, async (route) => {
        await statusReady;
        await route.continue();
      });
      await control.setBalance({ address: first.address, value: 0n });
      try {
        await firstUI.page.getByRole("button", { name: "Turn off auto-buy · no gas needed" }).click();
        await msg(firstUI.page, "Revocation confirmed. Updating status…");
        assert.doesNotMatch(await firstUI.page.locator("#queue-status").innerText(), /Standby auto-buy is on/);
      } finally {
        releaseStatus();
      }
      await msg(firstUI.page, "Standby revocation confirmed");
      await firstUI.page.unroute(reconcile);
      await watchText(firstUI.page, "#queue-status", "Signed permission revoked.");
      await watchText(firstUI.page, "#queue-status", "Position 1 on the waitlist");
      assert.equal(await client.getBalance({ address: first.address }), 0n);
      const revokedLog = await until(() => store.events(standbyEvent.address).find(({ name }) => name === "StandbyRevoked"), "Revocation did not index");
      assert.equal(address((await client.getTransaction({ hash: revokedLog.tx })).from), sponsor.address);
      const queuePath = `/events/${standbyEvent.address}/tiers/1/queue/me`;
      const beforeLeaving = await (await fromPage(origin, first, queuePath, "GET")).json();
      await firstUI.page.getByRole("button", { name: "Leave waitlist" }).click();
      await watchText(firstUI.page, "#queue-status", "Waitlist entry withdrawn");
      await msg(firstUI.page, "Left the waitlist");
      const replacement = await agentStandby(origin, first, standbyEvent, joinFromDesk, registeredAgent);
      assert.notEqual(replacement.orderRef, draft.orderRef);
      await firstUI.page.goto(replacement.reviewUrl);
      await watchText(firstUI.page, "#agent-standby-review", "Agent #1 · SeatRelist Concierge requested one General ticket at up to 2.00 tUSD8 until");
      await firstUI.page.getByRole("button", { name: "Check status" }).click();
      await enable.click();
      await msg(firstUI.page, "Standby auto-buy is on");
      const armed = await (await fromPage(origin, first, queuePath, "GET")).json();
      assert.equal(armed.position, 1);
      assert.ok(BigInt(armed.onchainEntryId) > BigInt(beforeLeaving.onchainEntryId));
      assert.equal(armed.standby.active, true);
      assert.equal(armed.standby.orderRef, replacement.orderRef);
      assert.equal(Number(armed.standby.validBefore), replacement.validBefore);
      assert.equal(armed.standby.signature, undefined);
      await firstUI.context.setOffline(true);
      await sellerUI.page.getByRole("link", { name: "Open My tickets", exact: true }).click();
      await sellerUI.page.getByRole("button", { name: "List at face value" }).click();
      await msg(sellerUI.page, "Ticket #1 listed");
      await until(() => store.events(standbyEvent.address).some(({ name }) => name === "StandbyFilled"), "Standby did not settle");
      const confirmed = await (await fromPage(origin, first, queuePath, "GET")).json();
      assert.equal(confirmed.entryId, armed.entryId);
      assert.equal(confirmed.purchase.standby, true);
      const receipt = await (await fetch(`${origin}/events/${standbyEvent.address}/receipts/${confirmed.purchase.hash}`)).json();
      assert.equal(receipt.offers[0].buyer, first.address);
      assert.equal(receipt.payments[0].standbyOrder, armed.standby.orderRef);
      assert.equal(receipt.payments[0].tUSD8, "1");
      assert.equal(receipt.payments[0].to, seller.address);
      assert.equal(receipt.payments[0].agent?.name, "SeatRelist Concierge");
      assert.equal(receipt.payments[0].agent?.buyer, first.address);
      assert.equal(receipt.payments[0].agent?.proof.entryId, armed.onchainEntryId);
      assert.equal(receipt.feePayer, operator.address);
      assert.equal(address((await client.getTransaction({ hash: confirmed.purchase.hash })).from), operator.address);
      assert.equal(await client.getBalance({ address: first.address }), 0n);
      await firstUI.context.setOffline(false);
      await navigateProduct(firstUI.page, "My tickets");
      await watchText(firstUI.page, "#owned-tickets", "Agent request verified");
      const ticket = firstUI.page.locator("#owned-tickets");
      assert.match(await ticket.innerText(), /Requested by Agent #1 · SeatRelist Concierge\./);
      await ticket.getByText("Verify", { exact: true }).click();
      await watchText(firstUI.page, "#owned-tickets", armed.standby.orderRef);
      await firstUI.page.goto(`${origin}/app?receipt=${receipt.hash}&receipt-event=${standbyEvent.address}#receipts`);
      await watchText(firstUI.page, "#receipt-entries", "Agent request verified");
      await firstUI.page.locator("#receipt-entries").getByText("Verify", { exact: true }).click();
      await watchText(firstUI.page, "#receipt-entries", registeredAgent.registry);
      agentCheckout = {
        chainId, event: standbyEvent.address, registry: registeredAgent.registry, agentId: "1", operator: registeredAgent.operator.address,
        deployRegistry: registeredAgent.deployTx, registerAgent: registeredAgent.registerTx,
        sellerListing: store.events(standbyEvent.address).find(({ name }) => name === "TicketListed").tx,
        receipt,
      };
      console.log("Verified Agent Checkout on Anvil. The seller received 1 tUSD8 and the worker paid gas.");
    }
    const [expired, next] = report.evidence.filter(({ offers }) => offers.length);
    const [nextBlock, resaleBlock] = await Promise.all([
      client.getBlock({ blockNumber: BigInt(next.block) }),
      client.getBlock({ blockNumber: BigInt(report.payments.find(({ kind }) => kind === "resale").block) }),
    ]);
    const proof = {
      chainId, sale: report, cancelled: refundReport, ...(agentCheckout && { agentCheckout }), measurements: {
        gateMs, nextOfferAfterExpirySeconds: Number(nextBlock.timestamp - BigInt(expired.offers[0].expiresAt)),
        secondOfferToResaleSeconds: Number(resaleBlock.timestamp - nextBlock.timestamp),
      },
      build: { compiler: "0.8.28", evm: "shanghai", optimizerRuns: 200, creationBytecodeHash: keccak256(seatRelistBytecode) },
    };
    const proofPath = setting("SEATRELIST_BROWSER_PROOF");
    if (proofPath) {
      await writeFile(proofPath, JSON.stringify(JSON.parse(json(proof)), null, 2) + "\n", "utf8");
    }
    console.log(`Verified 1 tUSD8 sponsored resale, one gate admission and 1 tUSD8 refund on chain ${chainId}.`);
  } catch (error) {
    for (const page of pages) {
      const statuses = await page.locator("#message, #checkout-progress, #waitlist-progress, #gate-progress, #admin-status[data-state]").allTextContents().catch(() => []);
      if (statuses.some(Boolean)) console.log(statuses.filter(Boolean).join(" · "));
    }
    if (inspectFailure) console.log(await inspectFailure().catch(() => "Unable to read fixture state"));
    throw error;
  } finally {
    clearInterval(timer);
    await tick;
    await browser?.close();
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    store?.close();
    if (dev?.process.exitCode === null) {
      const exited = once(dev.process, "exit");
      dev.process.kill();
      await exited;
    }
  }
});
