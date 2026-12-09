import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { encodeFunctionData, erc20Abi, parseUnits } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { api } from "../../dist/service/src/api.js";
import { address, publicClient } from "../../dist/service/src/chain.js";
import { DemoFaucet } from "../../dist/service/src/demo-faucet.js";
import { seatRelistAbi } from "../../dist/service/src/generated/seatRelist.js";
import { Relay } from "../../dist/service/src/relay.js";
import { Store } from "../../dist/service/src/store.js";
import { deployEvent, write } from "../../dist/service/src/transactions.js";
import { Worker } from "../../dist/service/src/worker.js";

const mnemonic = "test test test test test test test test test test test junk";
const role = (addressIndex) => mnemonicToAccount(mnemonic, { addressIndex });

async function until(check, message, timeout = 30_000) {
  const end = Date.now() + timeout;
  do {
    const value = await check();
    if (value) return value;
    await delay(250);
  } while (Date.now() < end);
  throw new Error(message);
}

async function freePort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

test("a visitor with no wallet buys a gas-free ticket with a funded demo wallet", async () => {
  const chainPort = await freePort();
  const anvil = spawn("anvil", ["--port", String(chainPort), "--hardfork", "shanghai", "--gas-price", "1000000000", "--silent"], {
    windowsHide: true, stdio: "ignore",
  });
  const oldRpc = process.env.SEATRELIST_RPC;
  process.env.SEATRELIST_RPC = `http://127.0.0.1:${chainPort}`;
  let store;
  let server;
  let browser;
  let timer;
  try {
    await until(() => fetch(process.env.SEATRELIST_RPC, { method: "POST", body: '{"jsonrpc":"2.0","method":"eth_chainId","id":1,"params":[]}' })
      .then((response) => response.ok).catch(() => false), "Anvil did not start", 10_000);
    const client = publicClient(31337);
    const [organizer, operator, gate, sponsor, faucetWallet, stranger] = [0, 4, 5, 7, 9, 3].map(role);
    const mock = JSON.parse(await readFile("out/MockUSD8.sol/MockUSD8.json", "utf8"));
    const token = address((await write(client, organizer, { data: mock.bytecode.object })).contractAddress);
    await write(client, organizer, {
      to: token, data: encodeFunctionData({ abi: mock.abi, functionName: "mint", args: [faucetWallet.address, parseUnits("1", 6)] }),
    });
    const { deployment: event } = await deployEvent(client, organizer, {
      name: "Demo Wallet Night", token, treasury: organizer.address, operator: operator.address, gates: [gate.address],
      categories: [{ name: "General", price: "0.01", capacity: 4 }],
      saleSeconds: 600, resaleSeconds: 700, checkInSeconds: 300, maxOfferSeconds: 60,
    });
    const options = { confirmations: 1, offerSeconds: 40, gasPriceCap: 1_000_000_000_000n };
    store = new Store(":memory:", 31337);
    const worker = new Worker(client, store, [event], options, operator);
    const relay = new Relay(client, store, sponsor, options.gasPriceCap, options.confirmations);
    const faucet = new DemoFaucet(client, store, faucetWallet, token, parseUnits("0.01", 6), { clientDaily: 2, globalDaily: 5 }, options.gasPriceCap);
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    server = api(client, store, [event], new URL(origin), { worker, relay, demoFaucet: faucet, confirmations: 1 });
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
    await worker.tick();
    let ticking = false;
    timer = setInterval(() => {
      if (ticking) return;
      ticking = true;
      Promise.all([worker.tick(), relay.tick()]).catch((error) => console.warn(error.shortMessage ?? error.message))
        .finally(() => { ticking = false; });
    }, 700);

    const call = async (path, method = "GET", body) => {
      const response = await fetch(origin + path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
      return { status: response.status, body: await response.json() };
    };
    const status = await call("/events/demo-wallet");
    assert.equal(status.status, 200);
    assert.equal(status.body.funded, true);
    assert.equal(status.body.grantsLeftToday, 5);
    // A wallet that has already sent a transaction is not a fresh demo wallet.
    assert.equal((await call("/events/demo-wallet", "POST", { wallet: organizer.address })).status, 409);
    // The RPC proxy forwards reads only.
    assert.equal((await call("/events/demo-wallet/rpc", "POST", { method: "eth_sendRawTransaction", params: ["0x00"] })).status, 400);
    assert.equal((await call("/events/demo-wallet/rpc", "POST", { method: "eth_chainId", params: [] })).body.result, "0x7a69");

    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${origin}/app?event=${event.address}&tier=1&trial=1#tickets`);
    const approval = page.locator("#demo-approval");
    await page.locator("#demo-trial").waitFor({ state: "visible", timeout: 20_000 });
    // The card starts folded to one line: the current step and the transaction count.
    assert.equal(await page.locator("#demo-trial-body").isVisible(), false);
    await page.locator("#demo-trial-meta").filter({ hasText: "0.01 tUSD8 · 0 transactions sent" }).waitFor({ timeout: 30_000 });
    await page.locator("#demo-trial-toggle").click();
    await page.locator("#demo-trial-steps li[data-state=done]").first().waitFor({ timeout: 30_000 });
    await page.locator("#demo-trial-tokens").filter({ hasText: "0.01 tUSD8" }).waitFor({ timeout: 20_000 });
    const demo = address(await faucetAddressOf(page));
    const grant = store.demoGrant(demo);
    assert.ok(grant, "The faucet grant is journaled");
    assert.equal(await page.locator("#demo-trial-nonce").textContent(), "0 · this wallet has never sent a transaction");

    if (process.env.SEATRELIST_SCREENSHOTS) await page.locator("#demo-trial").screenshot({ path: `${process.env.SEATRELIST_SCREENSHOTS}/demo-trial-funded.png` });
    // On a wide screen the card sits at the top of the checkout column, above the buy button, and scrolls with the page.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "dark" });
    const layout = await page.evaluate(() => {
      const card = document.querySelector("#demo-trial").getBoundingClientRect();
      const checkout = document.querySelector("#checkout").getBoundingClientRect();
      window.scrollTo(0, 1200);
      return { above: card.bottom <= checkout.top, sameColumn: Math.abs(card.left - checkout.left) < 2,
        scrolled: document.querySelector("#demo-trial").getBoundingClientRect().bottom };
    });
    assert.ok(layout.above && layout.sameColumn, `The demo card must sit above the checkout card: ${JSON.stringify(layout)}`);
    assert.ok(layout.scrolled <= 0, `The demo card must scroll out of view, bottom at ${layout.scrolled}px`);
    if (process.env.SEATRELIST_SCREENSHOTS) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${process.env.SEATRELIST_SCREENSHOTS}/demo-desktop-top.png` });
      await page.evaluate(() => window.scrollTo(0, 500));
      await page.screenshot({ path: `${process.env.SEATRELIST_SCREENSHOTS}/demo-desktop-scrolled.png` });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole("button", { name: "Buy ticket · no gas needed" }).click();
    await approval.waitFor({ state: "visible", timeout: 20_000 });
    assert.equal(await page.locator("#demo-approval-title").textContent(), "Sign in");
    await page.getByRole("button", { name: "Approve and sign" }).click();
    await page.locator("#demo-approval-title").filter({ hasText: "Pay with tUSD8" }).waitFor({ timeout: 20_000 });
    await approval.waitFor({ state: "visible" });
    if (process.env.SEATRELIST_SCREENSHOTS) await page.screenshot({ path: `${process.env.SEATRELIST_SCREENSHOTS}/demo-approval.png` });
    assert.match(await page.locator("#demo-approval-title").textContent(), /Pay with tUSD8/);
    assert.match(await page.locator("#demo-approval-fields").textContent(), /0\.01 tUSD8/);
    await page.getByRole("button", { name: "Approve and sign" }).click();
    await page.locator("#demo-trial-status").filter({ hasText: "Done. This wallet owns ticket" }).waitFor({ timeout: 60_000 });

    if (process.env.SEATRELIST_SCREENSHOTS) await page.locator("#demo-trial").screenshot({ path: `${process.env.SEATRELIST_SCREENSHOTS}/demo-trial-done.png` });
    const owner = demo;
    const [nonce, balance, tickets] = await Promise.all([
      client.getTransactionCount({ address: owner }),
      client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner] }),
      client.readContract({ address: event.address, abi: seatRelistAbi, functionName: "balanceOf", args: [owner] }),
    ]);
    assert.equal(nonce, 0, "The demo wallet never sent a transaction");
    assert.equal(balance, 0n, "The ticket price left the demo wallet");
    assert.equal(tickets, 1n, "The demo wallet owns the ticket");
    assert.equal(await page.locator("#wallet").textContent().then((text) => text.includes("Demo")), true);

    // The projector board lists the purchase and the demo wallet grant.
    const board = await call(`/events/${event.address}/board`);
    assert.equal(board.status, 200);
    assert.equal(board.body.totals.purchases, 1);
    assert.equal(board.body.totals.issued, 1);
    assert.equal(board.body.activity[0].kind, "purchase");
    assert.equal(address(board.body.activity[0].wallet), demo);
    assert.equal(board.body.demoWallets.grantsToday, 1);
    const projector = await context.newPage();
    await projector.setViewportSize({ width: 1600, height: 900 });
    await projector.goto(`${origin}/board?event=${event.address}`);
    await projector.locator("#board-activity li").filter({ hasText: "Ticket #1 sold" }).waitFor({ timeout: 15_000 });
    assert.equal(await projector.locator("#board-qr").evaluate((canvas) => canvas.width > 100), true);
    if (process.env.SEATRELIST_SCREENSHOTS) await projector.screenshot({ path: `${process.env.SEATRELIST_SCREENSHOTS}/board.png` });
    await projector.close();

    // The scalper lab runs every attack as eth_call against this event and reports the contract's refusal.
    const lab = await call(`/events/${event.address}/scalper-lab`);
    assert.equal(lab.body.attacks.length, 6);
    const outcomes = {};
    for (const { id } of lab.body.attacks) {
      const result = await call(`/events/${event.address}/scalper-lab/${id}`, "POST", {});
      assert.equal(result.status, 200, `${id}: ${JSON.stringify(result.body)}`);
      outcomes[id] = result.body.calls.map(({ outcome, error }) => outcome === "refused" ? error : "allowed");
    }
    assert.deepEqual(outcomes["side-sale"], ["TicketLocked", "TicketLocked"]);
    assert.deepEqual(outcomes.markup, ["no such function"]);
    assert.deepEqual(outcomes["queue-jump"], ["Unauthorized", "InvalidWaitlistAuthorization"]);
    assert.equal(outcomes["hijacked-agent"].length, 2);
    assert.ok(!outcomes["hijacked-agent"].includes("allowed"));
    assert.deepEqual(outcomes["old-holder"], ["CheckInClosed", "InvalidCheckInPermit"]);
    assert.deepEqual(outcomes["organizer-exit"], ["ReleaseTooEarly", "Unauthorized"]);
    assert.equal((await call(`/events/${event.address}/scalper-lab/unknown`, "POST", {})).status, 404);

    // The same wallet gets its original grant back, and the per-client limit stops a third fresh wallet.
    const repeat = await call("/events/demo-wallet", "POST", { wallet: owner });
    assert.equal(repeat.body.repeated, true);
    assert.equal(repeat.body.hash, grant.hash);
    assert.equal((await call("/events/demo-wallet", "POST", { wallet: stranger.address })).status, 200);
    const limited = await call("/events/demo-wallet", "POST", { wallet: role(12).address });
    assert.equal(limited.status, 429);

    // Forgetting the wallet removes the key from this browser.
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Forget this demo wallet" }).click();
    await page.locator("#demo-trial").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => localStorage.getItem("seatrelist.demo-wallet.v1")), null);
    assert.deepEqual(errors, []);
  } finally {
    clearInterval(timer);
    await browser?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    store?.close();
    anvil.kill();
    if (oldRpc === undefined) delete process.env.SEATRELIST_RPC;
    else process.env.SEATRELIST_RPC = oldRpc;
  }
});

async function faucetAddressOf(page) {
  return page.evaluate(async () => {
    const { createDemoWallet } = await import("/demo-wallet.js");
    return createDemoWallet({ chainId: 31337, rpc: async () => null, approve: async () => false }).address;
  });
}
