import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { hashMessage, type Hash } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { api } from "../src/api.js";
import { publicClient, type ChainClient, type Deployment } from "../src/chain.js";
import { auditPageSchema, enrollmentReceipt, queueAuditSigner, queueReceiptSchema, verifyQueueReceipt } from "../src/queue-audit.js";
import { Store, type ChainEvent } from "../src/store.js";
import { Worker } from "../src/worker.js";

const accounts = Array.from({ length: 10 }, () => privateKeyToAccount(generatePrivateKey()));
const [holder, active, withdrawn, restricted, expired, first, next, operator, contract, token] = accounts;
const event: Deployment = {
  name: "Audit test", address: contract.address, chainId: 31337, token: token.address, deployBlock: 100,
  deployTx: hashMessage("deployment"), categories: ["General", "Supporter"], version: 4,
};
const scope = { chainId: event.chainId, event: event.address, tierId: "1" };

function checkpoint(block: number, time = block * 10) {
  return { block, time, hash: hashMessage(`block ${block}`) };
}

function chainLog(name: string, block: number, index: number, args: Record<string, unknown>, tx?: Hash): ChainEvent {
  return { name, block, index, args, tx: tx ?? hashMessage(`${name}/${block}/${index}`), blockHash: checkpoint(block).hash };
}

function listed(ticketId: string, block: number) {
  return [chainLog("TicketImported", block, 0, { ticketId, tierId: "1" }),
    chainLog("TicketListed", block, 1, { ticketId, listingId: "1", holder: holder.address })];
}

test("the transaction journal refuses FIFO bypasses and records every earlier enrollment and skip reason", () => {
  const store = new Store(":memory:", event.chainId);
  try {
    store.commitPage(event.address, checkpoint(100), []);
    store.startQueueAudit(event.address, 100);
    for (const member of [holder, active, withdrawn, restricted, expired, first, next]) {
      store.enqueue(event.address, "1", member.address, 100);
    }
    store.enqueue(event.address, "2", next.address, 100);
    const [holderEntry, activeEntry, withdrawnEntry, restrictedEntry, expiredEntry, firstEntry, nextEntry] = store.currentEntries(event.address);
    assert.ok(store.withdraw(withdrawnEntry.id));
    store.setAccess(event.address, true);
    store.importWallets(event.address, [holder, active, withdrawn, expired, first, next].map(({ address }) => ({ wallet: address, identity: null })));

    store.commitPage(event.address, checkpoint(110), [
      ...listed("1", 101), ...listed("2", 102), ...listed("3", 103),
      chainLog("OfferReserved", 104, 0, { ticketId: "2", listingId: "1", offerId: "1", buyer: active.address, expiresAt: 1_110 }),
      chainLog("OfferReserved", 105, 0, { ticketId: "3", listingId: "1", offerId: "1", buyer: expired.address, expiresAt: 1_100 }),
    ]);

    const job = { event: event.address, entryId: nextEntry.id, signer: operator.address, nonce: 1, raw: "0x" as const,
      hash: hashMessage("allocation") };
    const target = { basis: checkpoint(110), ticketId: "1", listingId: "1" };
    assert.equal(store.storeJob(job, null, target), false);
    assert.equal(store.nextJob(), undefined);
    assert.equal(store.storeJob({ ...job, entryId: firstEntry.id }, null, target), true);
    const decision = store.auditPage(event.address, "1", 0, 100)!.records.at(-1)?.data;
    assert.equal(decision?.kind, "decision");
    assert.equal(decision.entryId, firstEntry.id);
    assert.deepEqual(decision.skipped, [
      { entryId: holderEntry.id, reason: "listing_holder" },
      { entryId: activeEntry.id, reason: "active_offer" },
      { entryId: withdrawnEntry.id, reason: "withdrawn" },
      { entryId: restrictedEntry.id, reason: "restricted" },
      { entryId: expiredEntry.id, reason: "expired" },
    ]);
    assert.equal(store.auditPage(event.address, "2", 0, 100)!.records.some(({ data }) => data.kind === "decision"), false);
  } finally {
    store.close();
  }
});

test("adding the audit schema preserves legacy queue IDs, order and historical on-chain allocations", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE queue_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, event TEXT NOT NULL, tier TEXT NOT NULL,
    buyer TEXT NOT NULL, after_block INTEGER NOT NULL, withdrawn INTEGER NOT NULL DEFAULT 0, current INTEGER NOT NULL DEFAULT 1)`);
  db.prepare("INSERT INTO queue_entries VALUES (9, ?, '1', ?, 100, 0, 1)").run(event.address, first.address);
  const store = new Store(db, event.chainId);
  try {
    store.commitPage(event.address, checkpoint(102), [...listed("1", 101),
      chainLog("OfferReserved", 102, 0, { ticketId: "1", listingId: "1", offerId: "1", buyer: first.address, expiresAt: 1_030 })]);
    store.startQueueAudit(event.address, 102);
    store.startQueueAudit(event.address, 102);
    store.enqueue(event.address, "1", next.address, 102);
    assert.deepEqual(store.currentEntries(event.address).map(({ id }) => id), [9, 10]);
    const page = store.auditPage(event.address, "1", 0, 10)!;
    assert.equal(page.head.legacyThroughBlock, 102);
    assert.deepEqual(page.records.map(({ data }) => data.kind), ["enrolled", "allocation", "enrolled"]);
    assert.equal(page.records[1].data.kind, "allocation");
    assert.equal(page.records[1].data.decisionIndex, null);
    const signer = queueAuditSigner(store.queueAuditKey(generatePrivateKey));
    const legacy = await signer.receipt(enrollmentReceipt(scope, store.auditEnrollment(event.address, "1", 9)!));
    assert.equal(legacy.legacy, true);
    assert.equal(legacy.joinedAfterBlock, 100);
    assert.equal(await verifyQueueReceipt(legacy, legacy.signer), true);
    assert.equal(await verifyQueueReceipt({ ...legacy, sequence: 2 }, legacy.signer), false);
  } finally {
    store.close();
  }
});

test("REST and MCP issue the same scope-bound receipt and expose a paginated public journal", async (t) => {
  const store = new Store(":memory:", event.chainId);
  const tip = checkpoint(100, Math.floor(Date.now() / 1000));
  store.commitPage(event.address, tip, []);
  store.startQueueAudit(event.address, 100);
  const views: Record<string, unknown> = {
    saleClose: BigInt(tip.time - 10), resaleClose: BigInt(tip.time + 3600),
    checkInOpen: BigInt(tip.time + 3600), checkInClose: BigInt(tip.time + 7200), cancelled: false,
    queueOperator: operator.address, getTier: { price: 2_000_000n, sold: 1, capacity: 1 },
  };
  const client = {
    ...publicClient(event.chainId),
    request: async ({ method }: { method: string }) => {
      assert.equal(method, "eth_getCode");
      return "0x";
    },
    getBlock: async () => ({ hash: tip.hash, timestamp: BigInt(tip.time), number: BigInt(tip.block) }),
    readContract: async ({ functionName }: { functionName: string }) => views[functionName],
  } as unknown as ChainClient;
  const origin = new URL("http://127.0.0.1:0");
  const worker = new Worker(client, store, [event], { confirmations: 1, offerSeconds: 15, gasPriceCap: 10n }, operator);
  const server = api(client, store, [event], origin, { worker });
  await once(server.listen(0, "127.0.0.1"), "listening");
  origin.port = String((server.address() as AddressInfo).port);
  const mcp = new Client({ name: "queue-audit-test", version: "1.0.0" });
  t.after(async () => {
    await mcp.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
  });

  const base = `/events/${event.address}/tiers/1/queue`;
  async function request(path: string, method = "GET", body?: object, session?: string) {
    const response = await fetch(new URL(path, origin), {
      method, body: body ? JSON.stringify(body) : undefined,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(session ? { Authorization: `Bearer ${session}` } : {}) },
    });
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    return result;
  }

  const { nonce, message } = await request("/auth/nonce", "POST", { address: first.address });
  const session = (await request("/auth/verify", "POST", { nonce, signature: await first.signMessage({ message }) })).token as string;
  assert.equal((await request(`${base}/me`, "GET", undefined, session)).receipt, null);
  const joined = await request(`${base}/me`, "PUT", {}, session);
  const receipt = queueReceiptSchema.parse(joined.receipt);
  assert.equal(receipt.wallet, first.address);
  assert.equal(receipt.entryId, joined.entryId);
  assert.equal(receipt.sequence, 1);
  assert.equal(receipt.legacy, false);
  assert.equal(receipt.joinedAfterBlock, 100);
  assert.equal(await verifyQueueReceipt(receipt, receipt.signer), true);
  for (const changed of [{ wallet: next.address }, { chainId: 44005 }, { event: next.address }, { tierId: "2" }, { joinedAfterBlock: 99 }]) {
    assert.equal(await verifyQueueReceipt({ ...receipt, ...changed }, receipt.signer), false);
  }
  assert.equal(await verifyQueueReceipt(receipt, operator.address), false);
  assert.deepEqual((await request(`${base}/me`, "GET", undefined, session)).receipt, receipt);
  await mcp.connect(new StreamableHTTPClientTransport(new URL("/mcp", origin), { requestInit: { headers: { Authorization: `Bearer ${session}` } } }));
  const result = await mcp.callTool({ name: "join_waitlist", arguments: { eventAddress: event.address, tierId: 1, maxPrice: "2" } });
  assert.equal(result.isError, undefined);
  assert.deepEqual((result.structuredContent as { receipt?: unknown })?.receipt, receipt);

  await request(`${base}/me`, "DELETE", undefined, session);
  const rejoined = await request(`${base}/me`, "PUT", { afterEntryId: receipt.entryId }, session);
  assert.ok(rejoined.receipt.entryId > receipt.entryId);
  assert.equal(rejoined.receipt.sequence, 3);
  const page = auditPageSchema.parse(await request(`${base}/audit?limit=1`));
  assert.equal(page.checkpoint.signer, receipt.signer);
  assert.equal(page.checkpoint.index, 3);
  assert.equal(page.records[0].hash, receipt.enrollmentHash);
  assert.equal(page.nextAfter, 1);
  const secondPage = auditPageSchema.parse(await request(`${base}/audit?after=${page.nextAfter}`));
  assert.deepEqual(secondPage.records.map(({ data }) => data.kind), ["withdrawn", "enrolled"]);
  assert.equal(secondPage.nextAfter, null);
  assert.equal(JSON.stringify(secondPage).includes(session), false);
  assert.equal(JSON.stringify(secondPage).includes(store.queueAuditKey(generatePrivateKey)), false);
  const summary = await request(`/events/${event.address}/summary`);
  assert.equal(summary.tiers.length, 2);
  assert.equal(summary.worker, "ready");
});
