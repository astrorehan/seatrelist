import assert from "node:assert/strict";
import { test } from "node:test";
import { createPublicClient, custom, decodeFunctionData, hashMessage, keccak256, parseTransaction, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { generateVAPIDKeys } from "web-push";
import { Auth } from "../src/auth.js";
import { eventDetails, legacyReservationAbi, network, parseDeployment, type ChainClient, type Deployment } from "../src/chain.js";
import { Projection } from "../src/projection.js";
import { Push, pushSubscription } from "../src/push.js";
import { Store, type ChainEvent } from "../src/store.js";
import { Worker } from "../src/worker.js";

const accounts = Array.from({ length: 6 }, () => privateKeyToAccount(generatePrivateKey()));
const [seller, first, next, other, operator, contractAccount] = accounts.map((account) => account.address);
const event: Deployment = {
  name: "Queue test", address: contractAccount, token: other, chainId: 31337, deployBlock: 100,
  deployTx: hashMessage("deployment"), categories: ["General", "Supporter"],
};

function log(name: string, block: number, args: Record<string, unknown>): ChainEvent {
  return { name, block, args, index: 0, tx: hashMessage(name + block) };
}

function checkpoint(block: number, time: number) {
  return { block, time, hash: hashMessage(`block ${block}`) };
}

test("event metadata preserves date precision and validates category admission", () => {
  const categories = 2;
  assert.equal(eventDetails({ startsAt: 12345 }, categories).startsAt, 12345);
  assert.equal(eventDetails({ sessionDate: "2028-02-29" }, categories).sessionDate, "2028-02-29");
  assert.throws(() => eventDetails({ sessionDate: "2026-02-29" }, categories), /calendar date/);
  assert.throws(() => eventDetails({ sessionDate: "2026-06-25", startsAt: 12345 }, categories), /calendar date/);
  assert.throws(() => eventDetails({ admission: [{}, {}, {}] }, categories), /categories/);
  assert.throws(() => eventDetails({ admission: [[]] }, categories), /category admission/);
});

test("FIFO skips the holder, isolates tiers and restores entries when a receipt is orphaned", () => {
  const store = new Store(":memory:");
  try {
    store.commitPage(event.address, checkpoint(100, 1_000), []);
    store.enqueue(event.address, "1", seller, 100);
    store.enqueue(event.address, "1", first, 100);
    store.enqueue(event.address, "2", other, 100);
    store.enqueue(event.address, "1", next, 100);
    const primary = log("PrimaryPurchased", 101, { ticketId: "1", tierId: "1" });
    const listed = log("TicketListed", 102, { ticketId: "1", listingId: "1", holder: seller });
    store.commitPage(event.address, checkpoint(102, 1_010), [primary, listed]);
    let view = new Projection(store, event);
    assert.deepEqual(view.eligible()[0].candidates.map((entry) => entry.buyer), [first, next]);
    assert.equal(view.status("1", seller).position, 1);
    assert.equal(view.status("2", other).position, 1);

    const selected = view.entry("1", first)!;
    const job = { event: event.address, entryId: selected.id, signer: operator, nonce: 3, raw: "0x01", hash: hashMessage("job") } as const;
    assert.equal(store.storeJob(job), true);
    assert.equal(store.storeJob(job), false);
    assert.equal(store.withdraw(selected.id), false);
    assert.equal(new Projection(store, event).status("1", first).state, "assigning");

    const reservation = log("OfferReserved", 103, { ticketId: "1", listingId: "1", offerId: "1", buyer: first, expiresAt: 1_030 });
    store.commitPage(event.address, checkpoint(103, 1_020), [reservation, reservation]);
    store.resolveJob(store.nextJob()!.id, "mined", 103);
    assert.equal(store.events(event.address).length, 3);
    assert.equal(new Projection(store, event).status("1", first).state, "reserved");

    store.commitPage(event.address, checkpoint(104, 1_030), []);
    view = new Projection(store, event);
    assert.equal(view.status("1", first).state, "expired");
    assert.equal(view.eligible()[0].candidates[0].buyer, next);

    store.rewind(event.address, 102);
    view = new Projection(store, event);
    assert.equal(store.cursor(event.address)?.block, 102);
    assert.equal(store.nextJob()?.hash, job.hash);
    assert.equal(view.status("1", first).state, "assigning");
    assert.equal(view.entry("1", first)?.id, selected.id);
  } finally {
    store.close();
  }
});

test("version 5 projects same-block offers and rebuilds queue order from canonical joins", () => {
  const store = new Store(":memory:");
  const onchain = { ...event, version: 5, onchainWaitlist: true as const };
  try {
    store.commitPage(onchain.address, checkpoint(100, 1_000), []);
    store.enqueue(onchain.address, "1", other, 100);
    const join = log("WaitlistJoined", 101, { tierId: "1", buyer: first, entryId: "1" });
    store.commitPage(onchain.address, checkpoint(101, 1_010), [
      join,
      { ...log("WaitlistJoined", 101, { tierId: "1", buyer: next, entryId: "2" }), index: 1 },
      { ...log("PrimaryPurchased", 101, { ticketId: "1", tierId: "1" }), index: 2 },
      { ...log("TicketListed", 101, { ticketId: "1", listingId: "1", holder: seller }), index: 3 },
      { ...log("OfferReserved", 101, { ticketId: "1", listingId: "1", offerId: "1", buyer: first, expiresAt: 1_060 }), index: 4 },
      { ...log("WaitlistOfferAllocated", 101, { ticketId: "1", tierId: "1", entryId: "1", offerId: "1", buyer: first }), index: 5, tx: hashMessage("OfferReserved101") },
    ]);
    const before = new Projection(store, onchain);
    assert.equal(before.status("1", other).state, "absent");
    assert.equal(before.status("1", first).state, "reserved");
    assert.equal(before.status("1", next).position, 1);
    const entryId = before.status("1", first).entryId!;
    store.standbyReference(entryId);

    store.rewind(onchain.address, 100);
    store.commitPage(onchain.address, { ...checkpoint(101, 1_011), hash: hashMessage("replacement block") }, [
      { ...join, args: { tierId: "1", buyer: next, entryId: "1" }, tx: hashMessage("next join") },
      { ...join, args: { tierId: "1", buyer: first, entryId: "2" }, tx: hashMessage("first join"), index: 1 },
    ]);
    const after = new Projection(store, onchain);
    assert.equal(after.status("1", next).position, 1);
    assert.equal(after.status("1", first).position, 2);
    assert.equal(after.status("1", first).onchainEntryId, "2");
    assert.notEqual(after.status("1", first).entryId, entryId);
  } finally {
    store.close();
  }
});

test("version 4 selects the legacy FIFO buyer and broadcasts the deployed reservation selector", async () => {
  const legacy = parseDeployment({ ...event, version: 4 });
  const store = new Store(":memory:");
  const indexed = checkpoint(101, 1_010);
  let submitted: Hex | undefined;
  const client = {
    getBlockNumber: async () => 101n,
    getBlock: async () => ({ number: 101n, timestamp: 1_010n, hash: indexed.hash }),
    async readContract({ functionName }: { functionName: string }) {
      switch (functionName) {
        case "queueOperator": return operator;
        case "resaleClose": return 2_000n;
        case "maxOfferDuration": return 100n;
        case "cancelled": return false;
        case "getTicket": return { listed: true, tierId: 1n, listingId: 1n, lastOfferId: 0n };
        case "getOffer": return [{}, false];
        case "activeOfferFor": return [0n, 0n];
        default: throw new Error(`Unsupported V4 read: ${functionName}`);
      }
    },
    async simulateContract({ functionName }: { functionName: string }) {
      assert.equal(functionName, "reserveOffer");
    },
    getTransactionCount: async () => 0,
    getBalance: async () => 100_000n,
    getGasPrice: async () => 1n,
    estimateGas: async () => 50_000n,
    async sendRawTransaction({ serializedTransaction }: { serializedTransaction: Hex }) {
      submitted = parseTransaction(serializedTransaction).data;
      return keccak256(serializedTransaction);
    },
  } as unknown as ChainClient;
  try {
    store.enqueue(legacy.address, "1", first, 100);
    store.enqueue(legacy.address, "1", next, 100);
    store.commitPage(legacy.address, indexed, [
      log("TicketImported", 100, { ticketId: "1", tierId: "1", holder: seller }),
      log("TicketListed", 101, { ticketId: "1", listingId: "1", holder: seller }),
    ]);
    const worker = new Worker(client, store, [legacy], { confirmations: 1, offerSeconds: 30, gasPriceCap: 2n }, accounts[4]);
    assert.equal(await worker.tick(legacy.address), "submitted");
    assert.ok(submitted);
    assert.deepEqual(decodeFunctionData({ abi: legacyReservationAbi, data: submitted }), {
      functionName: "reserveOffer", args: [1n, 1n, 0n, first, 1_040n],
    });
  } finally {
    store.close();
  }
});

test("a SIWE challenge accepts only its wallet and can issue only one session", async () => {
  const origin = new URL("https://seatrelist.example");
  const store = new Store(":memory:");
  const client = createPublicClient({ chain: network(44_005), transport: custom({
    async request({ method }) {
      assert.equal(method, "eth_getCode");
      return "0x";
    },
  }) });
  const auth = new Auth(origin, client, store);
  const challenge = auth.issue(first);
  assert.match(challenge.message, /seatrelist\.example/);
  assert.match(challenge.message, /Chain ID: 44005/);
  const incorrect = await accounts[0].signMessage({ message: challenge.message });
  assert.equal(await auth.verify(challenge.nonce, incorrect), null);
  const valid = await accounts[1].signMessage({ message: challenge.message });
  const attempts = await Promise.all([auth.verify(challenge.nonce, valid), auth.verify(challenge.nonce, valid)]);
  const sessions = attempts.filter((session) => session !== null);
  assert.equal(sessions.length, 1);
  assert.equal(auth.bearer(`Bearer ${sessions[0].token}`), first);
  assert.equal(auth.bearer("Bearer wrong-token"), null);
  assert.equal(new Auth(origin, client, store).bearer(`Bearer ${sessions[0].token}`), first);
  store.close();
});

test("allowlist imports preserve order and reject a second wallet under the same attendee ID", () => {
  const store = new Store(":memory:");
  try {
    store.setAccess(event.address, true);
    store.importWallets(event.address, [{ wallet: first, identity: "a" }, { wallet: next, identity: "b" }], { tier: "1", block: 100 });
    assert.throws(() => store.importWallets(event.address, [{ wallet: other, identity: "c" }, { wallet: seller, identity: "a" }]));
    assert.deepEqual([...store.access(event.address).wallets], [first, next]);
    assert.deepEqual(store.currentEntries(event.address).map(({ buyer }) => buyer), [first, next]);
    assert.equal(new Projection(store, event).status("1", other).state, "restricted");
    store.removeWallet(event.address, first);
    assert.equal(new Projection(store, event).status("1", first).state, "restricted");
    assert.equal(new Projection(store, event).status("1", next).position, 1);
  } finally {
    store.close();
  }
});

test("turning standby off invalidates outstanding drafts and preserves FIFO during concurrent allocation", () => {
  const store = new Store(":memory:");
  try {
    store.enqueue(event.address, "1", first, 100);
    store.enqueue(event.address, "1", next, 100);
    const [entry] = store.currentEntries(event.address);
    const order = { orderRef: store.standbyReference(entry.id), nonce: hashMessage("nonce"),
      validBefore: "1200", signature: "0x01" } as const;
    const job = { event: event.address, entryId: entry.id, signer: operator, nonce: 3,
      raw: "0x02", hash: hashMessage("standby transaction") } as const;
    assert.equal(store.armStandby(entry.id, order), true);
    assert.equal(store.armStandby(entry.id, order), true);
    assert.equal(store.stopStandby(entry.id, order.orderRef), true);
    assert.equal(store.storeJob(job, order.signature), false);
    assert.equal(store.armStandby(entry.id, order), false);
    const replacement = { ...order, orderRef: store.standbyReference(entry.id), signature: "0x03" } as const;
    assert.notEqual(replacement.orderRef, order.orderRef);
    assert.equal(store.armStandby(entry.id, replacement), true);
    assert.equal(store.stopStandby(entry.id, order.orderRef), true);
    assert.equal(store.standbyOrder(entry.id)?.orderRef, replacement.orderRef);
    assert.equal(new Projection(store, event).status("1", first).position, 1);
    assert.equal(store.storeJob(job, replacement.signature), true);
    assert.equal(store.stopStandby(entry.id, replacement.orderRef), false);
    assert.equal(store.withdraw(entry.id), false);
  } finally {
    store.close();
  }
});

test("push links manual offers to checkout and confirmed standby purchases to My tickets once per subscription", async () => {
  const store = new Store(":memory:");
  try {
    const now = Math.floor(Date.now() / 1000);
    const endpoint = "https://fcm.googleapis.com/fcm/send/test";
    const keys = { p256dh: generateVAPIDKeys().publicKey, auth: Buffer.alloc(16, 1).toString("base64url") };
    assert.throws(() => pushSubscription({ endpoint: "https://invalid.example", keys }));
    store.subscribe(first, pushSubscription({ endpoint, keys }));
    store.commitPage(event.address, checkpoint(103, now), [
      log("PrimaryPurchased", 101, { ticketId: "1", tierId: "2" }),
      log("TicketListed", 102, { ticketId: "1", listingId: "1", holder: seller }),
      log("OfferReserved", 103, { ticketId: "1", listingId: "1", offerId: "1", buyer: first, expiresAt: now + 60 }),
    ]);
    const sent: { url: string; tag: string; purchasedTicket?: string }[] = [];
    const push = new Push(store, new URL("https://seatrelist.example"), async (_, payload) => {
      sent.push(JSON.parse(String(payload)));
      return { statusCode: 201, body: "", headers: {} };
    });
    await push.tick([event]);
    await push.tick([event]);
    assert.equal(sent.length, 1);
    assert.equal(new URL(sent[0].url, "https://seatrelist.example").searchParams.get("tier"), "2");
    assert.match(sent[0].tag, /^[a-f0-9]{32}$/);
    const tx = hashMessage("standby");
    store.commitPage(event.address, checkpoint(105, now + 61), [
      { ...log("OfferReserved", 105, { ticketId: "1", listingId: "1", offerId: "2", buyer: first, expiresAt: now + 100 }), index: 0, tx },
      { ...log("TicketResold", 105, { ticketId: "1", offerId: "2", buyer: first }), index: 1, tx },
      { ...log("StandbyFilled", 105, { ticketId: "1", offerId: "2", buyer: first }), index: 2, tx },
    ]);
    await push.tick([event]);
    await push.tick([event]);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].purchasedTicket, "1");
    assert.equal(new URL(sent[1].url, "https://seatrelist.example").hash, "#my-tickets");
  } finally {
    store.close();
  }
});
