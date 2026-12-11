import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { erc20Abi } from "viem";
import { address, contract, publicClient, TUSD8 } from "../../dist/service/src/chain.js";
import { accountFrom, transferUSD8 } from "../../dist/service/src/transactions.js";
import { walletPage } from "./wallet-browser.mjs";
import { navigateProduct } from "./product-nav.mjs";

const origin = new URL(process.env.SEATRELIST_ORIGIN ?? "https://www.seatrelist.xyz").origin;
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
const completed = ticket?.holder === buyer.address;
assert.ok(!ticket || completed || ticket.holder === seller.address, "This seat is held by another attendee");
const participants = completed ? [] : ticket ? [buyer] : [seller, buyer];
for (const wallet of participants) {
  const balance = await client.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [wallet.address] });
  if (balance < tier.price) await transferUSD8(client, funder, TUSD8, wallet.address, tier.price - balance);
}
const browser = await chromium.launch();
const desks = [];
try {
  const desk = `${origin}/app?event=${event.address}`;
  if (!completed) {
    const buyerUI = await walletPage(browser, client, buyer, origin);
    const sellerUI = await walletPage(browser, client, seller, origin);
    desks.push(buyerUI.page, sellerUI.page);
    await sellerUI.page.goto(desk + "#tickets");
    if (!ticket) {
      await sellerUI.page.getByRole("button", { name: "Switch to Aevum Testnet" }).click();
      await sellerUI.page.getByRole("button", { name: "Buy ticket" }).click();
      await sellerUI.page.locator("#checkout-progress").filter({ hasText: "Ticket #1 purchased" }).waitFor({ timeout: 60_000 });
    }
    await buyerUI.page.goto(desk + "#tickets");
    await buyerUI.page.getByRole("button", { name: "Check status" }).click();
    const queue = buyerUI.page.locator("#queue-status");
    await queue.filter({ hasText: /No waitlist entry|on the waitlist|Offer expired|withdrawn/ }).waitFor();
    if (!/on the waitlist/.test(await queue.innerText())) {
      await buyerUI.page.getByRole("button", { name: "Join the waitlist" }).click({ timeout: 90_000 });
    }
    if (!/Standby auto-buy is on/.test(await queue.innerText())) {
      await buyerUI.page.getByRole("button", { name: "Allow auto-buy for one ticket" }).click();
      await queue.filter({ hasText: "Standby auto-buy is on" }).waitFor();
    }
    await buyerUI.context.close();
    await navigateProduct(sellerUI.page, "My tickets");
    await sellerUI.page.getByRole("button", { name: "List at face value" }).click({ timeout: 90_000 });
    await sellerUI.page.locator("#message").filter({ hasText: "Ticket #1 listed" }).waitFor({ timeout: 45_000 });
    await sellerUI.context.close();
    const deadline = Date.now() + 120_000;
    let holder;
    do {
      await delay(3000);
      holder = (await client.readContract({ ...target, functionName: "getTicket", args: [1n] })).holder;
    } while (holder !== buyer.address && Date.now() < deadline);
    assert.equal(holder, buyer.address, "Standby should settle with both browser contexts closed");
  }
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
  assert.equal(address((await client.getTransaction({ hash })).from), catalog.workerAddress);
  await writeFile(proofPath, JSON.stringify({ chainId: 44005, origin, event: event.address, eventName: event.name,
    displayTitle: event.demoListing?.title ?? event.name, categories: event.categories,
    ticketId: "1", holder: buyer.address, operator: catalog.workerAddress, receipt }, null, 2) + "\n");
  console.log("Confirmed public standby purchase and seller payment:", hash);
} catch (error) {
  for (const desk of desks.filter((page) => !page.isClosed())) {
    const status = await desk.locator("#message").textContent({ timeout: 500 }).catch(() => "");
    const queue = await desk.locator("#queue-status").innerText({ timeout: 500 }).catch(() => "");
    if (status || queue) console.error(status, queue);
  }
  throw error;
} finally {
  await browser.close();
}
