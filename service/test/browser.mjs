import { setting } from "../../dist/service/src/config.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { createTestClient, decodeFunctionData, encodeFunctionData, erc20Abi, http, keccak256, parseEther } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { api } from "../../dist/service/src/api.js";
import { address, contract, eventState, json, loadDeployments, publicClient, TUSD8, walletClient } from "../../dist/service/src/chain.js";
import { seatRelistAbi, seatRelistBytecode } from "../../dist/service/src/generated/seatRelist.js";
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

async function walletPage(browser, client, account, origin) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const calls = new Map();
  let chainId = 1;
  const afterSend = new Map();
  await context.exposeBinding("seatRelistTestWallet", async ({ frame }, { method, params }) => {
    if (new URL(frame.url()).origin !== origin) throw new Error("Invalid test wallet origin");
    switch (method) {
      case "eth_accounts":
      case "eth_requestAccounts": return [account.address];
      case "eth_chainId": return `0x${chainId.toString(16)}`;
      case "wallet_switchEthereumChain":
      case "wallet_addEthereumChain": chainId = Number(params[0].chainId); return null;
      case "personal_sign": return account.signMessage({ message: { raw: params[0] } });
      case "eth_gasPrice": return `0x${(await client.getGasPrice()).toString(16)}`;
      case "eth_estimateGas": {
        const [{ from, to, data, value }] = params;
        return `0x${(await client.estimateGas({ account: from, to, data, value: BigInt(value) })).toString(16)}`;
      }
      case "eth_signTypedData_v4": {
        const { domain, types, primaryType, message } = JSON.parse(params[1]);
        return account.signTypedData({ domain, types, primaryType, message });
      }
      case "eth_sendTransaction": {
        assert.equal(chainId, client.chain.id);
        const [{ from, to, data, value }] = params;
        assert.equal(from.toLowerCase(), account.address.toLowerCase());
        const hash = await walletClient(client.chain.id, account).sendTransaction({ type: "legacy", to, data, value: BigInt(value) });
        const operation = to === undefined ? "deploy" : (() => {
          try { return decodeFunctionData({ abi: seatRelistAbi, data }).functionName; } catch { return "approve"; }
        })();
        if (!calls.has(operation)) calls.set(operation, []);
        calls.get(operation).push(hash);
        if (afterSend.has(operation)) {
          const callback = afterSend.get(operation);
          afterSend.delete(operation);
          await callback();
        }
        return hash;
      }
      default: throw new Error(`Unhandled test wallet method ${method}`);
    }
  });
  await context.addInitScript(() => {
    window.ethereum = {
      isMetaMask: true,
      request: (payload) => window.seatRelistTestWallet(payload),
      on() {},
    };
  });
  return {
    page, context, calls,
    afterSend: (operation, callback) => { afterSend.set(operation, callback); },
    changeNetworkAfter: (operation) => { afterSend.set(operation, () => { chainId = 1; }); },
  };
}

function msg(page, value, timeout = 20_000) {
  return page.locator("#message").filter({ hasText: value }).waitFor({ state: "visible", timeout });
}

async function watchText(page, selector, value, timeout = 20_000) {
  await page.locator(selector).filter({ hasText: value }).waitFor({ state: "visible", timeout });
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
        categories: [{ name: "General", price: "1", capacity: 1 }],
        saleSeconds: 300, resaleSeconds: 400, checkInSeconds: 300, maxOfferSeconds: 60,
      })).deployment,
    ];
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

    browser = await chromium.launch();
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
      await page.locator("#new-categories").fill("General,1,1\nSupporter,1,2");
      await page.locator("#new-sale").fill(String(resaleSeconds - 30));
      await page.locator("#new-resale").fill(String(resaleSeconds));
      await page.locator("#new-checkin").fill("360");
      await page.locator("#new-offer").fill(String(options.offerSeconds));
      await page.getByRole("button", { name: "Deploy event from wallet" }).click();
      await msg(page, `${name} is registered.`);
      const newEvent = events.at(-1);
      assert.equal(newEvent.name, name);
      assert.equal(newEvent.version, 2);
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
    await admin.page.getByLabel("Require an invitation").check();
    await admin.page.getByRole("button", { name: "Save waitlist access" }).click();
    await msg(admin.page, "Waitlist access updated");
    assert.equal((await fromPage(origin, first, tier, "PUT", {})).status, 403);
    await admin.page.getByLabel("Wallets to import").fill(`wallet,reference\n${first.address},test-A\n${buyer.address},test-B`);
    await admin.page.getByRole("button", { name: "Import wallets" }).click();
    await msg(admin.page, "Imported 2 wallet(s)");

    await Promise.all([sellerUI, firstUI, buyerUI].map(({ page }) => page.goto(app(event))));
    if (!live) await verifyBrowserPush(buyerUI, origin, event);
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
    await sellerUI.page.getByRole("link", { name: "My tickets", exact: true }).click();
    await until(async () => (await fetch(`${origin}/events/${event.address}/wallets/${seller.address}/tickets`).then((r) => r.json())).tickets.length, "Purchase did not index");
    await sellerUI.page.getByRole("button", { name: "Refresh tickets" }).click();
    await watchText(sellerUI.page, "#owned-tickets", "Ticket #1");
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
