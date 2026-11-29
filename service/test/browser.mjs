import { walletPage } from "./wallet-browser.mjs";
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
  return page.locator("#message").filter({ hasText: value }).waitFor({ state: "visible", timeout });
}

async function watchText(page, selector, value, timeout = 20_000) {
  await page.locator(selector).filter({ hasText: value }).waitFor({ state: "visible", timeout });
}

async function verifyPageLayout(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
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
    await guarantees.getByText("One admission, current holder only", { exact: true }).press("Enter");
    assert.match(await guarantees.locator("details[open]").innerText(), /EIP-712 permit/);
    await guarantees.getByText("Expired offers cost nothing", { exact: true }).press("Space");
    assert.match(await guarantees.locator("details[open]").innerText(), /next eligible buyer/);

    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    const official = page.getByRole("region", { name: "Official event listings" });
    const demos = page.getByRole("region", { name: "SeatRelist testnet demos" });
    await page.locator(".hero-actions").getByRole("link", { name: "Browse testnet tickets" }).click();
    await demos.waitFor();
    assert.equal(new URL(page.url()).searchParams.get("listing"), "demo");
    assert.equal(await official.count(), 0);
    await page.goBack();
    await page.getByRole("link", { name: /^Visit organizer ticket sites/ }).click();
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.equal(new URL(page.url()).searchParams.get("listing"), "official");
    await official.waitFor();
    assert.equal(await demos.count(), 0);
    assert.equal(await page.locator("#wallet").isVisible(), false);
    const rock = official.getByRole("link", { name: /Rock am Ring.*Open official ticket page/ });
    assert.equal(await rock.getAttribute("href"), "https://www.rock-am-ring.com/en/tickets");
    assert.match(await official.getByRole("link", { name: /FIFA Women.*View official event information/ }).getAttribute("href"), /^https:\/\/inside\.fifa\.com\//);

    const search = page.getByRole("searchbox", { name: "Search events" });
    await search.fill("missing event");
    await watchText(page, "#event-count", "No matching events");
    await page.getByRole("button", { name: "Clear search" }).click();
    assert.equal(await search.inputValue(), "");
    assert.equal(await search.evaluate((input) => document.activeElement === input), true);
    const demoFilter = page.getByRole("radio", { name: "Testnet demos" });
    await demoFilter.press("Space");
    await demos.waitFor();
    assert.equal(await official.count(), 0);
    assert.equal(new URL(page.url()).searchParams.get("listing"), "demo");
    const demoLink = demos.locator(".event-result").first();
    assert.match(await demoLink.innerText(), /Open testnet demo/);
    await demoLink.click();
    await page.getByRole("heading", { name: "Demo tickets", exact: true }).waitFor();
    await watchText(page, "#test-ticket-note", "Testnet checkout uses sample seats and test tokens");
    await page.goBack();
    await page.getByRole("region", { name: "SeatRelist testnet demos" }).waitFor();

    const nav = page.getByRole("navigation", { name: "Ticket desk" });
    for (const name of ["Find events", "Demo tickets", "Gate", "My tickets", "Receipts", "Organizer"]) {
      const tab = nav.getByRole("link", { name, exact: true });
      await tab.click();
      assert.equal(await tab.getAttribute("aria-current"), "page");
      await assertViewportFits();
    }
    await nav.getByRole("link", { name: "Gate", exact: true }).click();
    await page.getByRole("button", { name: "Create a holder QR" }).click();
    assert.equal(await page.locator("#gate-holder").evaluate((form) => document.activeElement === form), true);
    assert.equal(await page.getByRole("button", { name: "Complete check-in" }).isDisabled(), true);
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
  const explorer = "https://explorer-test.qday.info";
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  let useSavedReceipt = false;
  try {
    await page.route(`${origin}/events`, async (route) => {
      const catalog = await (await route.fetch()).json();
      await route.fulfill({ json: {
        ...catalog, chain: { ...catalog.chain, id: proof.deployment.chainId, explorer }, events: [proof.deployment],
      } });
    });
    await page.route(`${origin}/events/${proof.deployment.address}/receipts/*`, (route) => {
      const hash = new URL(route.request().url()).pathname.split("/").at(-1);
      const evidence = proof.evidence.find((entry) => entry.hash === hash);
      return evidence && !useSavedReceipt
        ? route.fulfill({ json: evidence })
        : route.fulfill({ status: 503, json: { error: "Live receipt unavailable" } });
    });

    const verifyReceipt = async (hash, entry) => {
      const evidence = proof.evidence.find((row) => row.hash === hash);
      await watchText(page, "#receipt-block", `Block ${evidence.block}`);
      await watchText(page, "#receipt-entries", entry);
      assert.equal(await page.locator("#explorer").getAttribute("href"), `${explorer}/tx/${hash}`);
      assert.equal(await page.locator("#wallet").isVisible(), false);
      await page.waitForFunction(() => {
        const receipt = document.getElementById("receipt-result");
        const heading = document.getElementById("receipt-block").getBoundingClientRect();
        const header = document.querySelector(".app-header").getBoundingClientRect();
        return document.activeElement === receipt && heading.top >= header.bottom && heading.bottom <= innerHeight;
      });
    };

    await page.goto(origin);
    await page.locator(".hero-actions").getByRole("link", { name: "View a completed resale" }).click();
    await verifyReceipt(proof.transactions.resale, "Resale payout");
    for (const [role, wallet] of [["Buyer", proof.roles.buyer], ["Seller", proof.roles.seller]]) {
      const address = page.locator(`#receipt-entries dt:text-is("${role}") + dd`);
      assert.equal(await address.textContent(), wallet);
    }
    await page.goBack();

    const steps = [
      [/^Original purchase/, proof.transactions.primary, "Primary purchase"],
      [/^Resale to the next buyer/, proof.transactions.resale, "Resale payout"],
      [/^Gate check-in/, proof.transactions.checkIn, "Ticket #1 checked in"],
      ...proof.evidence.flatMap(({ hash, offers }) => offers.map(({ offerId }) => [
        `Offer #${offerId} reservation`, hash, `Offer #${offerId} reserved`,
      ])),
    ];
    for (const [name, hash, entry] of steps) {
      await page.locator("#demo").getByRole("link", { name }).click();
      await verifyReceipt(hash, entry);
      await page.goBack();
    }

    const phone = page.getByRole("link", { name: "View recorded resale", exact: true });
    await page.evaluate(() => document.fonts.ready);
    await phone.evaluate((link) => link.scrollIntoView({ block: "center" }));
    const scrollBefore = await page.evaluate(() => scrollY);
    useSavedReceipt = true;
    await phone.click();
    await verifyReceipt(proof.transactions.resale, "Resale payout");
    assert.equal(await page.locator("#receipt-recorded-note").isVisible(), true);
    await page.goBack();
    await page.waitForFunction((expected) => Math.abs(scrollY - expected) <= 2, scrollBefore);
  } finally {
    await page.close();
  }
}

async function verifyBrowserPush({ context, page }, origin, event) {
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
  }, { tag, event: event.name, expiresAt: Math.floor(Date.now() / 1000) + 120, url: `/app?event=${event.address}&tier=2#tickets` });
  assert.equal(notification.title, "Your SeatRelist offer is ready");
  assert.equal(notification.options.tag, tag);
  assert.equal(new URL(notification.options.data.url).searchParams.get("tier"), "2");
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
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => {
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

async function fromPage(origin, user, path, method, body) {
  async function request(path, method, body, token) {
    return fetch(origin + path, {
      method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  const challenge = await (await request("/auth/nonce", "POST", { address: user.address })).json();
  const session = await (await request("/auth/verify", "POST", {
    nonce: challenge.nonce, signature: await user.signMessage({ message: challenge.message }),
  })).json();
  return request(path, method, body, session.token);
}

test(`SeatRelist browser end-to-end (${live ? "Aevum Testnet" : "Anvil"})`, { timeout: live ? 360_000 : 130_000 }, async () => {
  let dev;
  let store;
  let server;
  let browser;
  let timer;
  let inspectFailure;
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
      for (const participant of [seller, first, buyer]) {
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
      const match = listings.find((event) => event.demoListing?.title === "FIFA World Cup 2026");
      Object.assign(anchor[0], { demoListing: match.demoListing, details: match.details });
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
    server = api(client, store, events, new URL(origin), { worker, relay, push: new Push(store, new URL(origin)), confirmations: options.confirmations });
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

    async function createEvent(name, resaleSeconds) {
      const { page } = admin;
      await page.goto(app(events[0], "organizer"));
      await page.getByRole("button", { name: "Open organizer tools" }).click();
      await page.locator("#admin-create").waitFor({ state: "visible" });
      await page.locator("#new-name").fill(name);
      await page.locator("#new-venue").fill("SeatRelist workshop");
      await page.locator("#new-operator").fill(operator.address);
      await page.locator("#new-gates").fill(gate.address + "\n" + gateTwo.address);
      await page.locator("#new-categories").fill("General,1,1 | Main floor | General entry\nSupporter,1,2");
      await page.locator("#new-start").fill("2026-11-28");
      await page.locator("#new-program-input").fill("Ticketing workshop");
      await page.locator("#new-sale").fill(String(resaleSeconds - 30));
      await page.locator("#new-resale").fill(String(resaleSeconds));
      await page.locator("#new-checkin").fill("360");
      await page.locator("#new-offer").fill(String(options.offerSeconds));
      await page.getByRole("button", { name: "Deploy event from wallet" }).click();
      await msg(page, `${name} is registered.`);
      const newEvent = events.at(-1);
      assert.equal(newEvent.name, name);
      assert.equal(newEvent.version, 3);
      assert.equal(store.registeredEvents().at(-1).address, newEvent.address);
      await until(async () => store.cursor(newEvent.address), "Event did not index");
      return newEvent;
    }

    const event = await createEvent("SeatRelist Product Flow", live ? 140 : 280);
    inspectFailure = async () => {
      const [offer, active] = await client.readContract({ ...contract(event), functionName: "getOffer", args: [1n] });
      return {
        queue: worker.diagnostics(event), activeOffer: active ? String(offer.id) : null,
        rows: store.currentEntries(event.address).map(({ id, tier, buyer }) => ({ id, tier, buyer })),
        lastEvent: store.events(event.address).at(-1)?.name,
        gasPrice: String(await client.getGasPrice()),
        reserveError: await worker.tick(event.address).then(() => null).catch((error) => error?.shortMessage ?? error?.message),
      };
    };
    const tier = `/events/${event.address}/tiers/1/queue/me`;
    await admin.page.getByRole("button", { name: "Open organizer tools" }).click();
    const general = admin.page.locator("#event-admission-editor").getByRole("group", { name: "General", exact: true });
    assert.equal(await general.getByLabel("Seating").inputValue(), "Main floor");
    assert.equal(await admin.page.locator("#event-start").inputValue(), "2026-11-28");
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
      await verifyBrowserPush(buyerUI, origin, event);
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
      await buyerUI.switchAccount(first);
      await check.click();
      assert.equal(await mute.isVisible(), false);
      assert.equal((await (await fromPage(origin, first, "/push/subscription/status", "POST", { endpoint })).json()).subscribed, false);
      await buyerUI.switchAccount(buyer);
      await check.click();
      await mute.click();
      await msg(buyerUI.page, "Offer notifications turned off");
      assert.equal((await (await fromPage(origin, buyer, "/push/subscription/status", "POST", { endpoint })).json()).subscribed, false);
    }
    let delayed = true;
    await sellerUI.page.route("**/transactions/*", async (route) => {
      const hash = route.request().url().split("/").at(-1);
      if (delayed && sellerUI.calls.get("buyPrimary")?.includes(hash)) {
        return route.fulfill({ json: { state: "pending", confirmations: 0 } });
      }
      return route.continue();
    });
    await sellerUI.page.getByRole("button", { name: "Buy ticket" }).click();
    await watchText(sellerUI.page, "#pending-operations", /buy · 0x/);
    await sellerUI.page.reload();
    if (live) delayed = false;
    await sellerUI.page.getByRole("button", { name: "Resume", exact: true }).click();
    await msg(sellerUI.page, "Ticket #1 purchased.");
    delayed = false;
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
    await sellerUI.page.getByRole("button", { name: "Open ticket" }).click();
    await sellerUI.page.getByRole("button", { name: "List for resale" }).click();
    await msg(sellerUI.page, "Ticket #1 listed");
    await sellerUI.page.getByLabel("Gate wallet address").fill(gate.address);
    await sellerUI.page.getByRole("button", { name: "Sign holder permit" }).click();
    await msg(sellerUI.page, "Permit signed");
    const oldPermit = await sellerUI.page.locator("#permit").inputValue();

    await firstUI.page.getByRole("button", { name: "Join waitlist" }).click();
    await watchText(firstUI.page, "#queue-status", "You have an offer");
    await buyerUI.page.getByRole("button", { name: "Join waitlist" }).click();
    await watchText(buyerUI.page, "#queue-status", /on the waitlist|Waiting for an offer/);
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
    await watchText(buyerUI.page, "#queue-status", "You have an offer", 55_000);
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

    const open = (await eventState(client, event)).checkInOpen;
    if (control) {
      await control.setNextBlockTimestamp({ timestamp: open });
      await control.mine({ blocks: 1 });
    } else await until(async () => (await client.getBlock()).timestamp >= open, "Check-in did not open", 165_000);

    await Promise.all([gateUI, gateTwoUI].map(({ page }) => page.goto(app(event, "gate"))));
    await gateUI.page.getByLabel("Signed permit").fill(oldPermit);
    await gateUI.page.getByRole("button", { name: "Complete check-in" }).click();
    await watchText(gateUI.page, "#gate-progress", /Entry still needs confirmation/);

    await buyerUI.page.getByRole("link", { name: "Gate", exact: true }).click();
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
    await watchText(gateUI.page, "#offline-status", /Offline/);
    await gateUI.page.locator("#qr-file").setInputFiles({ name: "permit.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await watchText(gateUI.page, "#gate-progress", "Permit saved");
    assert.equal(await gateUI.page.getByRole("button", { name: "Complete check-in" }).isDisabled(), true);
    await gateUI.context.setOffline(false);
    await scanCamera(gateTwoUI.page, pngTwo);
    const doorStart = Date.now();
    await Promise.all([gateUI, gateTwoUI].map(({ page }) => page.getByRole("button", { name: "Complete check-in" }).click()));
    await until(async () => (await client.readContract({ ...target, functionName: "getTicket", args: [1n] })).checkedIn, "Check-in missing");
    await until(async () => {
      const statuses = await Promise.all([gateUI, gateTwoUI].map(({ page }) => page.locator("#gate-progress").textContent()));
      return statuses.filter((status) => status.includes("Admit this attendee once.")).length === 1;
    }, "Expected exactly one verified admission");
    const gateMs = Date.now() - doorStart;
    assert.equal((await fromPage(origin, buyer, tier, "PUT", {})).status, 410);
    await until(() => store.events(event.address).some(({ name }) => name === "TicketCheckedIn"), "Check-in did not index");
    const report = await buildReport(client, store, event);
    assert.equal(report.primaryUSD8, "1");
    assert.equal(report.resaleUSD8, "1");
    assert.equal(report.payments.find(({ kind }) => kind === "resale").sponsored, true);
    assert.equal(report.evidence.flatMap(({ checkIns }) => checkIns).length, 1);
    assert.equal(address((await client.getTransaction({ hash: report.payments.find(({ kind }) => kind === "resale").hash })).from), sponsor.address);

    const cancelled = await createEvent("SeatRelist Refund Flow", 240);
    await sellerUI.page.goto(app(cancelled));
    sellerUI.changeNetworkAfter("approve");
    await sellerUI.page.getByRole("button", { name: "Buy ticket" }).click();
    await msg(sellerUI.page, "Wallet or network changed.");
    await sellerUI.page.getByRole("button", { name: "Resume", exact: true }).click();
    await msg(sellerUI.page, "Ticket #1 purchased.");
    await admin.page.getByRole("button", { name: "Open organizer tools" }).click();
    await admin.page.getByLabel("Close sales and check-in and fund refunds for all current holders").check();
    await admin.page.getByRole("button", { name: "Cancel event", exact: true }).click();
    await msg(admin.page, "Event cancelled.");
    await sellerUI.page.getByRole("link", { name: "My tickets", exact: true }).click();
    await sellerUI.page.getByRole("button", { name: "Claim refund" }).click();
    await msg(sellerUI.page, "Refund for ticket #1 confirmed.");
    await until(() => store.events(cancelled.address).some(({ name }) => name === "TicketRefunded"), "Refund did not index");
    const refundReport = await buildReport(client, store, cancelled);
    assert.equal(refundReport.refundUSD8, "1");
    assert.equal(refundReport.fundedUSD8, "1");
    const csv = await fromPage(origin, organizer, `/events/${cancelled.address}/admin/report?format=csv`, "GET");
    assert.match(await csv.text(), /refund,.*1,1/);
    if (control) {
      const standbyEvent = await createEvent("Synchronize Fest 2026", 240);
      const visitor = await browser.newPage();
      await visitor.goto(origin + "/app");
      const search = visitor.getByRole("searchbox", { name: "Search events" });
      const match = visitor.locator("#event-results .event-result");
      await search.fill("2027");
      await match.filter({ hasText: "Rock am Ring" }).waitFor();
      assert.equal(await match.count(), 3);
      for (const listing of await match.all()) {
        assert.match(await listing.getAttribute("href"), /^https:\/\//);
        await listing.getByRole("img").evaluate((image) => image.decode());
      }
      await search.fill("women's maracana");
      await watchText(visitor, "#event-results", "Brazil’s opening group match");
      assert.equal(await match.count(), 1);
      await search.fill("  CUP   fifa   2026 ");
      await match.filter({ hasText: "FIFA World Cup 2026" }).waitFor();
      assert.equal(await match.count(), 1);
      await search.fill("germany sideline");
      await watchText(visitor, "#event-results", /Ecuador vs Germany/);
      await watchText(visitor, "#event-results", /Jun 25, 2026/);
      const stadium = match.getByRole("img", { name: /Ecuador and Germany/ });
      await stadium.evaluate(async (image) => { await image.decode(); });
      await match.click();
      await watchText(visitor, "#selected-event", "FIFA World Cup 2026");
      assert.equal(await visitor.locator("#selected-event").innerText(), "FIFA World Cup 2026");
      await watchText(visitor, "#checkout-terms", "One match entry");
      await visitor.locator(".category-card").filter({ hasText: "Supporter" }).click();
      await watchText(visitor, "#checkout-terms", "Behind the goal");
      await watchText(visitor, "#checkout-terms", "No assigned row or seat");
      assert.equal(new URL(visitor.url()).searchParams.get("event"), anchor[0].address);
      await visitor.goBack();
      await match.filter({ hasText: "FIFA World Cup 2026" }).waitFor();
      await search.fill("event that does not exist");
      await watchText(visitor, "#event-count", "No matching events");
      assert.equal(await match.count(), 0);
      await search.fill("synchronize");
      await match.click();
      await watchText(visitor, "#selected-event", standbyEvent.name);
      assert.equal(new URL(visitor.url()).searchParams.get("event"), standbyEvent.address);
      await visitor.close();
      await Promise.all([firstUI.page, sellerUI.page].map((page) => page.goto(app(standbyEvent))));
      await firstUI.page.getByRole("button", { name: "Join waitlist" }).click();
      const enable = firstUI.page.getByRole("button", { name: "Auto-buy one for 1.00 tUSD8" });
      await enable.click();
      await msg(firstUI.page, "Standby enabled");
      await firstUI.page.getByRole("button", { name: "Revoke authorization on-chain" }).click();
      await msg(firstUI.page, "Standby revocation confirmed");
      await firstUI.page.getByRole("button", { name: "Turn off standby" }).click();
      await msg(firstUI.page, "Standby turned off");
      await control.setBalance({ address: first.address, value: 0n });
      await enable.click();
      await msg(firstUI.page, "Standby enabled");
      const queuePath = `/events/${standbyEvent.address}/tiers/1/queue/me`;
      const armed = await (await fromPage(origin, first, queuePath, "GET")).json();
      assert.equal(armed.position, 1);
      assert.equal(armed.standby.active, true);
      assert.equal(armed.standby.signature, undefined);
      await firstUI.context.setOffline(true);
      await sellerUI.page.getByRole("button", { name: "Buy ticket" }).click();
      await msg(sellerUI.page, "Ticket #1 purchased.");
      await sellerUI.page.getByRole("link", { name: "Gate", exact: true }).click();
      await sellerUI.page.getByRole("button", { name: "List for resale" }).click();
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
      assert.equal(address((await client.getTransaction({ hash: confirmed.purchase.hash })).from), operator.address);
      assert.equal(await client.getBalance({ address: first.address }), 0n);
      await firstUI.context.setOffline(false);
      await firstUI.page.getByRole("link", { name: "My tickets", exact: true }).click();
      await watchText(firstUI.page, "#owned-tickets", "Ticket #1");
      console.log("Verified offline standby purchase for 1 tUSD8, with the queue operator paying gas.");
    }
    const [expired, next] = report.evidence.filter(({ offers }) => offers.length);
    const [nextBlock, resaleBlock] = await Promise.all([
      client.getBlock({ blockNumber: BigInt(next.block) }),
      client.getBlock({ blockNumber: BigInt(report.payments.find(({ kind }) => kind === "resale").block) }),
    ]);
    const proof = {
      chainId, sale: report, cancelled: refundReport, measurements: {
        gateMs, nextOfferAfterExpirySeconds: Number(nextBlock.timestamp - BigInt(expired.offers[0].expiresAt)),
        secondOfferToResaleSeconds: Number(resaleBlock.timestamp - nextBlock.timestamp),
      },
      build: { compiler: "0.8.28", evm: "shanghai", optimizerRuns: 200, creationBytecodeHash: keccak256(seatRelistBytecode) },
    };
    const proofPath = setting("SEATRELIST_BROWSER_PROOF");
    if (live && proofPath) {
      await writeFile(proofPath, JSON.stringify(JSON.parse(json(proof)), null, 2) + "\n", "utf8");
    }
    console.log(`Verified 1 tUSD8 sponsored resale, one gate admission and 1 tUSD8 refund on chain ${chainId}.`);
  } catch (error) {
    for (const page of pages) {
      const status = await page.locator("#message").textContent({ timeout: 500 }).catch(() => "");
      if (status) console.log(status);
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
