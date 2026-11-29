import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { erc20Abi } from "viem";
import { contract, publicClient, TUSD8 } from "../../dist/service/src/chain.js";
import { accountFrom, transferUSD8 } from "../../dist/service/src/transactions.js";
import { walletPage } from "./wallet-browser.mjs";

const origin = new URL(process.env.SEATRELIST_ORIGIN ?? "https://aevum-ticketing.vercel.app").origin;
const proofPath = process.env.SEATRELIST_BROWSER_PROOF ?? "data/public-standby.json";
const catalog = await (await fetch(origin + "/events")).json();
const event = catalog.events.find((item) => item.name === "SeatRelist Standby Showcase" && item.version === 3);
assert.equal(catalog.chain.id, 44005);
assert.ok(event && catalog.workerAddress, "The public ticket desk needs its version 3 showcase and queue operator");
const endpoint = `${origin}/events/${event.address}`;
const client = publicClient(44005);
const seller = accountFrom("SEATRELIST_SELLER_KEY");
const buyer = accountFrom("SEATRELIST_BUYER_KEY");
const funder = accountFrom("SEATRELIST_DEPLOYER_KEY");
const target = contract(event);
assert.equal(await client.readContract({ ...target, functionName: "paymentToken" }), TUSD8);
assert.equal(await client.readContract({ ...target, functionName: "queueOperator" }), catalog.workerAddress);
const tier = await client.readContract({ ...target, functionName: "getTier", args: [1n] });
assert.equal(tier.capacity, 1);
assert.equal(tier.price, 2_000_000n);
const ticket = tier.sold ? await client.readContract({ ...target, functionName: "getTicket", args: [1n] }) : null;
assert.ok(!ticket || ticket.holder === seller.address && !ticket.listed, "Use a fresh showcase or the seller's unlisted ticket");
for (const wallet of ticket ? [buyer] : [seller, buyer]) {
  const balance = await client.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [wallet.address] });
  if (balance < tier.price) await transferUSD8(client, funder, TUSD8, wallet.address, tier.price - balance);
}
const browser = await chromium.launch();
try {
  const buyerUI = await walletPage(browser, client, buyer, origin);
  const sellerUI = await walletPage(browser, client, seller, origin);
  const desk = `${origin}/app?event=${event.address}`;
  await buyerUI.page.goto(desk + "#tickets");
  await buyerUI.page.getByRole("button", { name: "Check status" }).click();
  const queue = buyerUI.page.locator("#queue-status");
  await queue.filter({ hasText: /No waitlist entry|on the waitlist|Offer expired|withdrawn/ }).waitFor();
  if (!/on the waitlist/.test(await queue.innerText())) {
    await buyerUI.page.getByRole("button", { name: "Join waitlist" }).click({ timeout: 90_000 });
  }
  if (!/Standby can buy/.test(await queue.innerText())) {
    await buyerUI.page.getByRole("button", { name: /Auto-buy one/ }).click();
    await queue.filter({ hasText: "Standby can buy" }).waitFor();
  }
  await buyerUI.context.close();
  await sellerUI.page.goto(desk + "#tickets");
  if (!ticket) {
    await sellerUI.page.getByRole("button", { name: "Buy ticket" }).click();
    await sellerUI.page.locator("#message").filter({ hasText: "Ticket #1 purchased" }).waitFor({ timeout: 60_000 });
  }
  await sellerUI.page.getByRole("link", { name: "My tickets", exact: true }).click();
  await sellerUI.page.getByRole("button", { name: "Open ticket" }).click({ timeout: 90_000 });
  await sellerUI.page.getByRole("button", { name: "List for resale" }).click();
  await sellerUI.page.locator("#message").filter({ hasText: "Ticket #1 listed" }).waitFor({ timeout: 45_000 });
  await sellerUI.context.close();
  const deadline = Date.now() + 120_000;
  let holder;
  do {
    await delay(3000);
    holder = (await client.readContract({ ...target, functionName: "getTicket", args: [1n] })).holder;
  } while (holder !== buyer.address && Date.now() < deadline);
  assert.equal(holder, buyer.address, "Standby should settle with both browser contexts closed");
  const returning = await walletPage(browser, client, buyer, origin);
  await returning.page.goto(desk + "#my-tickets");
  await returning.page.locator("#owned-tickets").filter({ hasText: "Ticket #1" }).waitFor({ timeout: 90_000 });
  const { history } = await (await fetch(endpoint + "/wallets/" + buyer.address + "/tickets")).json();
  const { hash } = history.find((row) => row.kind === "resale-in");
  const receipt = await (await fetch(endpoint + "/receipts/" + hash)).json();
  const payment = receipt.payments.find((row) => row.standbyOrder);
  assert.equal(payment.from, buyer.address);
  assert.equal(payment.to, seller.address);
  assert.equal(payment.tUSD8, "2");
  assert.equal((await client.getTransaction({ hash })).from, catalog.workerAddress);
  await writeFile(proofPath, JSON.stringify({ chainId: 44005, origin, event: event.address,
    ticketId: "1", holder, operator: catalog.workerAddress, receipt }, null, 2) + "\n");
  console.log("Confirmed public standby purchase and seller payment:", hash);
} finally {
  await browser.close();
}
