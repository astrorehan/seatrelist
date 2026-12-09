import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "playwright";
import { erc20Abi } from "viem";
import { agentRequestTypedData } from "../../dist/service/src/agent-checkout.js";
import { contract, publicClient, TUSD8 } from "../../dist/service/src/chain.js";
import { accountFrom } from "../../dist/service/src/transactions.js";
import { walletPage } from "./wallet-browser.mjs";

const origin = new URL(process.env.SEATRELIST_ORIGIN ?? "https://www.seatrelist.xyz");
const local = ["127.0.0.1", "localhost"].includes(origin.hostname);
assert.ok(local || origin.origin === "https://www.seatrelist.xyz");
const chainId = local ? 440050 : 44005;
const client = publicClient(chainId);
assert.equal(await client.getChainId(), chainId);
const json = async path => {
  const r = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(15000) });
  assert.ok(r.ok, path + " returned " + r.status);
  return r.json();
};
const event = (await json("/events")).events.find(e => e.name === "Aevum Open House" && e.version === 6);
assert.ok(event && event.token === TUSD8 && event.chainId === chainId && event.waitlistMode === "onchain");
const endpoint = "/events/" + event.address;
const agent = accountFrom("SEATRELIST_AGENT_KEY");
const buyer = accountFrom("SEATRELIST_JUDGE_BUYER_KEY");
const registry = JSON.parse(await readFile("deployments/agent-registry.json", "utf8")).address;
const tier = await client.readContract({ ...contract(event), functionName: "getTier", args: [1n] });
assert.equal(tier.price, 10000n);
assert.equal(tier.sold, tier.capacity);
const history = async () => (await json(endpoint + "/wallets/" + buyer.address + "/tickets")).history.find(row => row.kind === "resale-in");
async function until(check, text, seconds = 150) {
  const end = Date.now() + seconds * 1000;
  do { const value = await check(); if (value) return value; await delay(2000); } while (Date.now() < end);
  throw new Error(text);
}

async function run() {
  assert.equal(await client.getBalance({ address: buyer.address }), 0n, "The rehearsal buyer must hold zero native gas");
  let purchased = await history();
  if (!purchased) {
    assert.equal(await client.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [buyer.address] }), 10000n);
    await until(async () => (await json(endpoint + "/tiers/1")).worker === "ready", "Queue did not become ready");
    const validBefore = Number((await client.getBlock()).timestamp) + 600;
    const salt = "0x" + randomBytes(32).toString("hex");
    const terms = { chainId, registry, agentId: "1", event: event.address, tierId: "1", buyer: buyer.address,
      entryId: "0", maxAmount: "10000", validBefore, salt };
    const mcp = new Client({ name: "showcase-rehearsal", version: "1" });
    let handoff;
    try {
      await mcp.connect(new StreamableHTTPClientTransport(new URL("/mcp", origin)));
      handoff = await mcp.callTool({ name: "prepare_standby_authorization", arguments: {
        eventAddress: event.address, tierId: 1, buyer: buyer.address, maxPrice: "0.01", validBefore,
        agentId: "1", agentSalt: salt, agentSignature: await agent.signTypedData(agentRequestTypedData(terms)),
      } });
      assert.ok(!handoff.isError, JSON.stringify(handoff.content));
    } finally { await mcp.close(); }
    const url = new URL(handoff.structuredContent.reviewUrl);
    assert.equal(url.origin, origin.origin);
    const browser = await chromium.launch();
    try {
      const { page, context } = await walletPage(browser, client, buyer, origin.origin);
      await page.goto(url.href);
      await page.getByRole("button", { name: "Check status", exact: true }).click();
      const queue = page.locator("#queue-status");
      await queue.filter({ hasText: /No waitlist entry|on the waitlist|Auto-buy is on/i }).waitFor({ timeout: 90000 });
      if (!/on the waitlist|Auto-buy is on/i.test(await queue.innerText())) {
        await page.getByRole("button", { name: "Join the waitlist for free", exact: true }).click();
        await queue.filter({ hasText: /on the waitlist/i }).waitFor({ timeout: 90000 });
      }
      if (!/Auto-buy is on/i.test(await queue.innerText())) {
        await page.getByRole("button", { name: "Allow auto-buy for one ticket", exact: true }).click();
        await queue.filter({ hasText: /Auto-buy is on|Purchased/i }).waitFor({ timeout: 60000 });
      }
      await context.close();
    } finally { await browser.close(); }
    purchased = await until(history, "No confirmed purchase after closing the buyer desk", 180);
  }
  const receipt = await json(endpoint + "/receipts/" + purchased.hash);
  const payment = receipt.payments.find(p => p.kind === "resale" && p.from === buyer.address);
  assert.ok(payment?.standbyOrder && payment.agent?.id === "1" && payment.agent.operator === agent.address);
  assert.equal(payment.amount, "10000");
  assert.equal(await client.readContract({ ...contract(event), functionName: "ownerOf", args: [BigInt(payment.ticketId)] }), buyer.address);
  assert.equal(await client.getBalance({ address: buyer.address }), 0n);
  const path = local ? "data/judge-fork-purchase.json" : "deployments/judge-purchase.json";
  await writeFile(path, JSON.stringify({ event: event.address, chainId, nativeBalanceAfter: "0", receipt }, null, 2) + "\n");
  console.log("Confirmed one 0.01 tUSD8 standby resale, agent #1, zero buyer gas:", purchased.hash);
}
await run().catch(error => { console.error(error.shortMessage ?? error.message); process.exitCode = 1; });
