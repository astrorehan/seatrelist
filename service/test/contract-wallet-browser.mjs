import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium } from "playwright";
import {
  concatHex, decodeFunctionData, encodeAbiParameters, encodeDeployData, encodeFunctionData, hashMessage, hashTypedData, keccak256,
} from "viem";
import { api } from "../../dist/service/src/api.js";
import { address, contract } from "../../dist/service/src/chain.js";
import { setting } from "../../dist/service/src/config.js";
import { Relay } from "../../dist/service/src/relay.js";
import { Store } from "../../dist/service/src/store.js";
import { approveUSD8, deployEvent, write } from "../../dist/service/src/transactions.js";
import { Worker } from "../../dist/service/src/worker.js";
import { deployMockUSD8, localAccount, startLocalAnvil } from "../../dist/service/test/local-anvil.js";
import { navigateProduct } from "./product-nav.mjs";
import { walletPage } from "./wallet-browser.mjs";

const live = setting("SEATRELIST_BROWSER_CHAIN") === "44005";

async function openHolderPermit(page, gate) {
  await navigateProduct(page, "My tickets");
  await page.getByRole("button", { name: "Prepare check-in QR" }).click();
  await page.getByLabel("Authorized gate").selectOption(gate);
  return page.getByRole("button", { name: "Sign holder permit" });
}

async function qrImage(page) {
  const canvas = page.locator("#qr-code");
  await canvas.waitFor({ state: "visible" });
  const encoded = await canvas.evaluate((qr) => qr.toDataURL("image/png").split(",")[1]);
  return { name: "permit.png", mimeType: "image/png", buffer: Buffer.from(encoded, "base64") };
}

test("a deployed ERC-1271 wallet signs in, joins the waitlist and checks in through a QR on Anvil", {
  skip: live, timeout: 65_000,
}, async (t) => {
  const { client, control, close } = await startLocalAnvil();
  const store = new Store(":memory:", client.chain.id);
  let browser;
  let server;
  t.after(async () => {
    await browser?.close();
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    store.close();
    await close();
  });
  const [organizer, firstOwner, secondOwner, operator, gate, sponsor, eoa] = Array.from({ length: 7 }, (_, index) => localAccount(index));
  const { token, mint } = await deployMockUSD8(client, organizer);
  const wallet = JSON.parse(await readFile("out/BrowserContractWallet.sol/BrowserContractWallet.json", "utf8"));
  const holder = address((await write(client, organizer, { data: encodeDeployData({
    abi: wallet.abi, bytecode: wallet.bytecode.object, args: [firstOwner.address, secondOwner.address],
  }) })).contractAddress);
  const { deployment } = await deployEvent(client, organizer, {
    name: "Contract wallet admission", token, treasury: organizer.address, operator: operator.address, gates: [gate.address],
    categories: [{ name: "General", price: "1", capacity: 1 }, { name: "Supporter", price: "1", capacity: 1 }],
    saleSeconds: 120, resaleSeconds: 150, checkInSeconds: 240, maxOfferSeconds: 30,
  });
  await mint(organizer.address, 1_000_000n);
  await mint(eoa.address, 1_000_000n);
  await approveUSD8(client, organizer, deployment, 1_000_000n);
  const target = contract(deployment);
  await write(client, organizer, { to: deployment.address, data: encodeFunctionData({
    abi: target.abi, functionName: "importTickets", args: [[{ holder, tierId: 1n }]],
  }) });

  const gasPriceCap = 1_000_000_000_000n;
  const worker = new Worker(client, store, [deployment], { confirmations: 1, offerSeconds: 30, gasPriceCap }, operator);
  const relay = new Relay(client, store, sponsor, gasPriceCap, 1);
  const origin = new URL("http://127.0.0.1");
  server = api(client, store, [deployment], origin, { worker, relay, confirmations: 1 });
  await once(server.listen(0, origin.hostname), "listening");
  origin.port = String(server.address().port);
  await worker.tick(deployment.address);

  async function sign(digest, context = "0x", second = secondOwner) {
    const hash = keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }], [digest, keccak256(context)]));
    return concatHex([await firstOwner.sign({ hash }), await second.sign({ hash }), context]);
  }
  let permitContext = "0x";
  const browserAccount = {
    address: holder,
    signMessage: ({ message }) => sign(hashMessage(message)),
    signTypedData: (typed) => sign(hashTypedData(typed), typed.primaryType === "CheckIn" ? permitContext : "0x"),
  };
  async function post(path, body, token) {
    const response = await fetch(new URL(path, origin), {
      method: "POST", body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    });
    return { status: response.status, body: await response.json() };
  }

  browser = await chromium.launch();
  const holderUI = await walletPage(browser, client, browserAccount, origin.origin);
  const gateUI = await walletPage(browser, client, gate, origin.origin);
  const eventPath = `/events/${deployment.address}`;
  const app = `${origin.origin}/app?event=${deployment.address}`;
  await holderUI.page.goto(`${app}&tier=1#tickets`);
  const [login, join] = await Promise.all([
    holderUI.page.waitForResponse((response) => response.url().endsWith("/auth/verify")),
    holderUI.page.waitForResponse((response) => response.url().endsWith("/queue/me") && response.request().method() === "PUT"),
    holderUI.page.getByRole("button", { name: "Join the waitlist for free", exact: true }).click(),
  ]);
  assert.equal(login.status(), 200);
  const session = await login.json();
  assert.equal(session.address, holder);
  const proof = login.request().postDataJSON();
  assert.equal(proof.signature.length, 2 + 2 * 130);
  assert.equal(join.status(), 200);
  assert.equal(join.request().postDataJSON().signature.length, proof.signature.length);
  const { hash } = await join.json();
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 10_000 });
  assert.equal(receipt.status, "success");
  await worker.tick(deployment.address);
  const [entry, waiting] = await client.readContract({ ...target, functionName: "waitlistEntries", args: [1n, holder] });
  assert.ok(entry > 0n && waiting);
  await holderUI.page.locator("#waitlist-proof").filter({ hasText: `On-chain waitlist entry #${entry}.` }).waitFor();

  assert.equal((await post("/auth/verify", proof)).status, 401);
  const { body: challenge } = await post("/auth/nonce", { address: holder });
  const wrong = await sign(hashMessage(challenge.message), "0x", firstOwner);
  assert.equal((await post("/auth/verify", { nonce: challenge.nonce, signature: wrong })).status, 401);
  const malformed = await post("/auth/verify", { nonce: challenge.nonce, signature: "0xabc" });
  assert.equal(malformed.status, 400);
  assert.match(malformed.body.error, /hex bytes/);
  const oversized = await post("/auth/verify", { nonce: challenge.nonce, signature: "0x" + "aa".repeat(2_049) });
  assert.equal(oversized.status, 400);
  assert.match(oversized.body.error, /2048-byte limit/);
  assert.equal((await post("/auth/verify", { ...proof, extra: "a".repeat(8_192) })).status, 413);
  const payment = await post(`${eventPath}/relay`, { validAfter: "0", validBefore: "1", signature: proof.signature }, session.token);
  assert.equal(payment.status, 400);
  assert.match(payment.body.error, /65-byte ECDSA signature/);

  const eoaUI = await walletPage(browser, client, eoa, origin.origin);
  await eoaUI.page.goto(`${app}&tier=2#tickets`);
  await eoaUI.page.getByRole("button", { name: `Switch to ${client.chain.name}`, exact: true }).click();
  const [checkout] = await Promise.all([
    eoaUI.page.waitForResponse((response) => response.url().endsWith("/relay") && response.request().method() === "POST"),
    eoaUI.page.getByRole("button", { name: "Buy ticket · no gas needed" }).click(),
  ]);
  assert.equal(checkout.status(), 200);
  assert.equal(checkout.request().postDataJSON().signature.length, 2 + 2 * 65);
  await eoaUI.page.locator("#checkout-progress").filter({ hasText: "Ticket #2 purchased." }).waitFor();

  await control.setNextBlockTimestamp({ timestamp: await client.readContract({ ...target, functionName: "checkInOpen" }) });
  await control.mine({ blocks: 1 });
  await worker.tick(deployment.address);
  const signPermit = await openHolderPermit(holderUI.page, gate.address);
  await signPermit.click();
  const permitImage = await qrImage(holderUI.page);

  permitContext = "0x" + "aa".repeat(2_048 - 130);
  await signPermit.click();
  await holderUI.page.locator("#permit-expiry").filter({ hasText: "too large for a QR" }).waitFor();
  assert.equal(await holderUI.page.locator("#qr-code").isVisible(), false);
  await holderUI.context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await holderUI.page.getByRole("button", { name: "Copy signed permit" }).click();
  await holderUI.page.locator("#message").filter({ hasText: "Signed permit copied" }).waitFor();
  const copied = await holderUI.page.evaluate(() => navigator.clipboard.readText());

  await gateUI.page.goto(`${app}#gate`);
  const input = gateUI.page.getByLabel("Signed permit");
  const gateProgress = gateUI.page.locator("#gate-progress");
  await input.fill(" ".repeat(4_609) + copied);
  await gateProgress.filter({ hasText: "check-in permit is too large" }).waitFor();
  await input.fill(copied);
  await gateProgress.filter({ hasText: "Permit read" }).waitFor();
  const permit = JSON.parse(copied);
  const request = { ...permit, wallet: gate.address, action: "check-in" };
  const prepared = await post(`${eventPath}/prepare`, request);
  assert.equal(prepared.status, 200, JSON.stringify(prepared.body));
  const { args } = decodeFunctionData({ abi: target.abi, data: prepared.body.requests[0].data });
  assert.equal(args[5], permit.signature);
  assert.equal(permit.signature.length, 2 + 2 * 2_048);
  const invalid = await post(`${eventPath}/prepare`, { ...request, signature: wrong });
  assert.equal(invalid.status, 409);
  assert.equal(invalid.body.code, "InvalidCheckInPermit");

  async function admit(image, ticketId, owner, signatureLength) {
    await gateUI.page.locator("#qr-file").setInputFiles(image);
    await gateProgress.filter({ hasText: "Permit read" }).waitFor();
    assert.equal(JSON.parse(await input.inputValue()).signature.length, signatureLength);
    await gateUI.page.getByRole("button", { name: "Complete check-in" }).click();
    await gateProgress.filter({ hasText: "Admit this attendee once." }).waitFor();
    const ticket = await client.readContract({ ...target, functionName: "getTicket", args: [ticketId] });
    assert.equal(ticket.holder, owner);
    assert.equal(ticket.checkedIn, true);
  }

  await admit(permitImage, 1n, holder, proof.signature.length);
  assert.equal(gateUI.calls.get("checkIn").length, 1);

  await worker.tick(deployment.address);
  await (await openHolderPermit(eoaUI.page, gate.address)).click();
  await admit(await qrImage(eoaUI.page), 2n, eoa.address, 2 + 2 * 65);
});
