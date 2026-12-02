import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeFunctionData, erc20Abi, hashMessage, hashTypedData, parseSignature, type LocalAccount } from "viem";
import { contract, type Deployment } from "../src/chain.js";
import { seatRelistAbi } from "../src/generated/seatRelist.js";
import { syncEvent } from "../src/indexer.js";
import { Relay } from "../src/relay.js";
import { Store } from "../src/store.js";
import { approveUSD8, deployEvent, write } from "../src/transactions.js";
import { deployMockUSD8, localAccount, startLocalAnvil, startLocalDesk } from "./local-anvil.js";

function eventPath(event: Deployment) { return `/events/${event.address}`; }

async function signIn(desk: Awaited<ReturnType<typeof startLocalDesk>>, wallet: LocalAccount) {
  const { nonce, message } = await desk.request("/auth/nonce", "POST", { address: wallet.address });
  const { token } = await desk.request("/auth/verify", "POST", { nonce, signature: await wallet.signMessage({ message }) });
  return token as string;
}

test("V6 late cancellation funds a sponsored refund to the current holder with zero native gas", { timeout: 25_000 }, async (t) => {
  const { client, control, close } = await startLocalAnvil();
  const store = new Store(":memory:", 31337);
  t.after(async () => { store.close(); await close(); });
  const [organizer, holder, sponsor, other] = [0, 1, 2, 3].map(localAccount);
  const { token, mint } = await deployMockUSD8(client, organizer);
  const { deployment: event } = await deployEvent(client, organizer, {
    name: "Late cancellation", token, treasury: organizer.address, operator: other.address, gates: [],
    categories: [{ name: "General", price: "2", capacity: 2 }],
    saleSeconds: 30, resaleSeconds: 60, checkInSeconds: 120, maxOfferSeconds: 15,
  });
  const target = contract(event);
  const relay = new Relay(client, store, sponsor, 10n ** 10n, 1, { walletDaily: 1, globalDaily: 1 });
  const desk = await startLocalDesk(client, store, [event], { relay, confirmations: 1 });
  t.after(desk.close);
  const path = eventPath(event);

  await mint(organizer.address, 4_000_000n);
  await approveUSD8(client, organizer, event, 4_000_000n);
  await write(client, organizer, { to: event.address, data: encodeFunctionData({
    abi: seatRelistAbi, functionName: "importTickets", args: [[{ holder: holder.address, tierId: 1n }, { holder: holder.address, tierId: 1n }]],
  }) });
  await control.setBalance({ address: holder.address, value: 0n });
  const [hostLogin, holderLogin, otherLogin] = await Promise.all([organizer, holder, other].map((wallet) => signIn(desk, wallet)));
  const prepare = (action: string, wallet = organizer.address, ticketId?: string) =>
    desk.request(`${path}/prepare`, "POST", { action, wallet, ticketId });
  const refund = (ticketId: string, login = holderLogin) =>
    desk.request(`${path}/relay`, "POST", { action: "refund", ticketId, to: other.address }, login);
  await assert.rejects(refund("1"), { status: 409, code: "RefundUnavailable" });

  const [opens, closes] = await Promise.all([
    client.readContract({ ...target, functionName: "checkInOpen" }),
    client.readContract({ ...target, functionName: "checkInClose" }),
  ]);
  await control.setNextBlockTimestamp({ timestamp: opens });
  await control.mine({ blocks: 1 });
  const admin = await desk.request(`${path}/admin`, "GET", undefined, hostLogin);
  assert.deepEqual(admin.cancellation, { deadline: String(closes), hasAdmissions: false, open: true });
  assert.equal(admin.escrow.releaseAt, String(closes));
  assert.equal(admin.escrow.releasable, false);
  assert.equal(admin.escrow.held, "4000000");
  await assert.rejects(prepare("release-proceeds"), { status: 409 });
  await assert.rejects(prepare("cancel-event", other.address), { status: 403 });
  await write(client, organizer, (await prepare("cancel-event")).requests[0]);
  await assert.rejects(refund("1", otherLogin), { status: 403 });

  const { hash } = await refund("1");
  assert.equal((await client.waitForTransactionReceipt({ hash })).status, "success");
  assert.deepEqual(await refund("1"), { hash });
  const receipt = await desk.request(`${path}/receipts/${hash}`);
  assert.equal(receipt.feePayer, sponsor.address);
  assert.equal(receipt.payments[0].to, holder.address);
  assert.equal(receipt.payments[0].amount, "2000000");
  assert.equal(await client.getBalance({ address: holder.address }), 0n);
  await assert.rejects(refund("2"), { status: 429 });

  await write(client, other, (await prepare("refund", other.address, "2")).requests[0]);
  assert.deepEqual(await refund("2"), { completed: true });
  assert.equal(await client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [holder.address] }), 4_000_000n);
  assert.equal(await client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [other.address] }), 0n);
  assert.equal(store.relayCount(0), 1);
});

test("V6 relays a signed standby revocation with zero native gas and retains queue priority", { timeout: 25_000 }, async (t) => {
  const { client, control, close } = await startLocalAnvil();
  const store = new Store(":memory:", 31337);
  t.after(async () => { store.close(); await close(); });
  const [organizer, buyer, sponsor, operator, seller] = [0, 1, 2, 3, 4].map(localAccount);
  const { token, mint } = await deployMockUSD8(client, organizer);
  const { deployment: event } = await deployEvent(client, organizer, {
    name: "Signed standby revocation", token, treasury: organizer.address, operator: operator.address, gates: [],
    categories: [{ name: "General", price: "2", capacity: 1 }],
    saleSeconds: 30, resaleSeconds: 120, checkInSeconds: 120, maxOfferSeconds: 15,
  });
  const target = contract(event);
  const relay = new Relay(client, store, sponsor, 10n ** 10n, 1, { walletDaily: 1, globalDaily: 1 });
  const desk = await startLocalDesk(client, store, [event], { relay, confirmations: 1 });
  t.after(desk.close);
  const path = eventPath(event);
  const queuePath = `${path}/tiers/1/queue/me`;
  const standbyPath = `${queuePath}/standby`;

  await mint(seller.address, 2_000_000n);
  await mint(buyer.address, 2_000_000n);
  await approveUSD8(client, seller, event, 2_000_000n);
  await write(client, seller, { to: event.address, data: encodeFunctionData({
    abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, hashMessage("landed ticket")],
  }) });
  await write(client, buyer, { to: event.address, data: encodeFunctionData({
    abi: seatRelistAbi, functionName: "updateWaitlist", args: [1n, true, 0n],
  }) });
  await control.setBalance({ address: buyer.address, value: 0n });
  await syncEvent(client, store, event, 1);
  const login = await signIn(desk, buyer);
  const original = await desk.request(queuePath, "GET", undefined, login);
  assert.equal(original.position, 1);
  const validBefore = (await client.getBlock()).timestamp + 100n;
  const order = { entryId: original.entryId, validBefore };
  const standby = await desk.request(standbyPath, "POST", order, login);
  const paymentSignature = await buyer.signTypedData(standby);
  const armed = await desk.request(standbyPath, "PUT", { ...order, orderRef: standby.orderRef, signature: paymentSignature }, login);
  assert.equal(armed.standby.active, true);
  await assert.rejects(desk.request(standbyPath, "DELETE", { entryId: order.entryId, orderRef: standby.orderRef }, login), { status: 409 });

  const scope = { tierId: "1", orderRef: standby.orderRef, nonce: standby.message.nonce };
  const draft = await desk.request(`${path}/standby-revocation`, "POST", scope, login);
  const { deadline } = draft.message;
  const args = [1n, buyer.address, scope.orderRef, scope.nonce, BigInt(deadline)] as const;
  assert.equal(await client.readContract({ ...target, functionName: "standbyRevocationDigest", args }), hashTypedData(draft));
  const revoke = (signature: string) => desk.request(`${path}/relay`, "POST", { action: "revoke-standby", ...scope, deadline, signature }, login);
  await assert.rejects(revoke(await seller.signTypedData(draft)), { status: 409, code: "InvalidStandbyRevocation" });
  const signature = await buyer.signTypedData(draft);
  const { hash } = await revoke(signature);
  assert.equal((await client.waitForTransactionReceipt({ hash })).status, "success");
  assert.deepEqual(await revoke(signature), { hash });
  assert.equal(await client.getBalance({ address: buyer.address }), 0n);
  const receipt = await desk.request(`${path}/receipts/${hash}`);
  assert.equal(receipt.feePayer, sponsor.address);
  assert.deepEqual(receipt.standbyRevocations, [{ tierId: "1", buyer: buyer.address, nonce: scope.nonce }]);

  const stopped = await desk.request(`${queuePath}?fresh`, "GET", undefined, login);
  assert.equal(stopped.standby.revoked, true);
  assert.equal(stopped.standby.active, false);
  assert.equal(stopped.position, original.position);
  assert.equal(stopped.onchainEntryId, original.onchainEntryId);

  await write(client, seller, { to: event.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "listForResale", args: [1n] }) });
  const { r, s, yParity } = parseSignature(paymentSignature);
  const allocation = [1n, 1n, 0n, BigInt(original.onchainEntryId), (await client.getBlock()).timestamp + 10n] as const;
  await assert.rejects(client.simulateContract({
    ...target, account: operator.address, functionName: "reserveNextStandbyOffer",
    args: [...allocation, scope.orderRef, { validAfter: 0n, validBefore, v: 27 + yParity, r, s }],
  }), /StandbyRevokedByBuyer/);
  assert.deepEqual(await client.readContract({ ...target, functionName: "nextWaitlistBuyer", args: [1n] }), [BigInt(original.onchainEntryId), buyer.address]);
  const replacement = await desk.request(standbyPath, "POST", order, login);
  assert.notEqual(replacement.orderRef, scope.orderRef);
  assert.deepEqual(await revoke(signature), { hash });
  assert.equal(store.relayCount(0), 1);
});
