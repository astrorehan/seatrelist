import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { decodeFunctionData, encodeFunctionData, hashMessage, parseTransaction, toHex, zeroAddress, type LocalAccount } from "viem";
import { address, contract, type Deployment } from "../src/chain.js";
import { configuredQueueOperators } from "../src/config.js";
import { seatRelistAbi } from "../src/generated/seatRelist.js";
import { Projection } from "../src/projection.js";
import { Store } from "../src/store.js";
import { approveUSD8, deployEvent, write } from "../src/transactions.js";
import { Worker, workerOptions } from "../src/worker.js";
import { deployMockUSD8, localAccount, startLocalAnvil, startLocalDesk } from "./local-anvil.js";

test("legacy jobs retain their signer scope and reserve the nonce through reconciliation", async (t) => {
  const path = await mkdtemp(join(tmpdir(), "seatrelist-lane-migration-"));
  const database = join(path, "queue.sqlite");
  const old = new DatabaseSync(database);
  const [a, b, shared, signer, independent] = Array.from({ length: 5 }, (_, index) => localAccount(index).address);
  const hash = hashMessage("old pending job");
  old.exec(`CREATE TABLE offer_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event TEXT NOT NULL, entry_id INTEGER NOT NULL, signer TEXT NOT NULL,
    nonce INTEGER NOT NULL, raw TEXT NOT NULL, tx_hash TEXT NOT NULL UNIQUE, outcome TEXT, resolved_block INTEGER
  )`);
  old.prepare("INSERT INTO offer_jobs(event, entry_id, signer, nonce, raw, tx_hash) VALUES (?, 0, ?, 7, '0x01', ?)")
    .run(a, signer.toLowerCase(), hash);
  old.close();
  const store = new Store(database, 31337);
  t.after(async () => {
    store.close();
    await rm(path, { recursive: true });
  });

  const original = store.nextJobForSigner(signer)!;
  assert.equal(original.hash, hash);
  assert.equal(original.createdAt, 0);
  const queued = { event: shared, signer, entryId: 0, nonce: 8, raw: "0x02", hash: hashMessage("later job") } as const;
  assert.equal(store.storeJob(queued), false);
  assert.equal(store.storeJob({ ...queued, signer: independent, event: a }), false);
  assert.equal(store.storeJob({ ...queued, signer: independent, event: b, hash: hashMessage("independent job") }), true);
  store.resolveJob(original.id, "nonce-used", 15);
  assert.equal(store.storeJob({ ...queued, nonce: original.nonce }), false);
  assert.equal(store.storeJob(queued), true);
  store.rewind(a, 14);
  assert.equal(store.nextJobForSigner(signer)?.id, original.id);
  assert.equal(store.nextJob(shared)?.hash, queued.hash);
});

test("Anvil keeps independent event reservations and sponsored joins live while a shared signer waits", { timeout: 40_000 }, async (t) => {
  const path = await mkdtemp(join(tmpdir(), "seatrelist-operator-lanes-"));
  const database = join(path, "queue.sqlite");
  const store = new Store(database, 31337);
  t.after(async () => {
    store.close();
    await rm(path, { recursive: true });
  });
  const anvil = await startLocalAnvil();
  t.after(anvil.close);
  const { client, control } = anvil;
  const [admin, seller, first, later, operatorA, operatorB, gate, newcomer] =
    Array.from({ length: 8 }, (_, index) => localAccount(index));
  const primaryKey = toHex(operatorB.getHdKey().privateKey!);
  const extraKey = toHex(operatorA.getHdKey().privateKey!);
  const settings: Record<string, string> = {
    SEATRELIST_OPERATOR_KEY: primaryKey,
    SEATRELIST_OPERATOR_KEYS: JSON.stringify([extraKey, primaryKey]),
    SEATRELIST_CONFIRMATIONS: "1",
    SEATRELIST_OFFER_SECONDS: "30",
    SEATRELIST_GAS_PRICE_CAP: "1000000000000",
  };
  const read = (name: string) => settings[name];
  const operators = configuredQueueOperators(read);
  assert.deepEqual(operators.map(({ address }) => address), [operatorB.address, operatorA.address]);
  assert.throws(() => configuredQueueOperators((name) => name === "SEATRELIST_OPERATOR_KEYS" ? "not JSON" : undefined),
    /^Error: SEATRELIST_OPERATOR_KEYS must be a JSON array/);
  const options = workerOptions(read);
  const { token, mint } = await deployMockUSD8(client, admin);
  await mint(admin.address, 4_000_000n);
  async function deploy(name: string, operator: LocalAccount) {
    return (await deployEvent(client, admin, {
      name, token, treasury: admin.address, operator: operator.address, gates: [gate.address],
      categories: [{ name: "General", price: "2", capacity: 1 }],
      saleSeconds: 300, resaleSeconds: 600, checkInSeconds: 300, maxOfferSeconds: 30,
    }, { serviceFeeRecipient: zeroAddress, serviceFeeBps: 0 })).deployment;
  }
  const a = await deploy("Event A", operatorA);
  const b = await deploy("Event B", operatorB);
  const shared = await deploy("Shared operator", operatorA);
  for (const event of [a, b]) {
    await approveUSD8(client, admin, event, 2_000_000n);
    await write(client, admin, { to: event.address, data: encodeFunctionData({
      abi: seatRelistAbi, functionName: "importTickets", args: [[{ tierId: 1n, holder: seller.address }]],
    }) });
  }
  async function list(event: Deployment) {
    await write(client, seller, { to: event.address, data: encodeFunctionData({
      abi: seatRelistAbi, functionName: "listForResale", args: [1n],
    }) });
  }
  async function joinDirect(event: Deployment, buyer: LocalAccount) {
    await write(client, buyer, { to: event.address, data: encodeFunctionData({
      abi: seatRelistAbi, functionName: "updateWaitlist", args: [1n, true, 0n],
    }) });
  }
  await joinDirect(a, first);
  await joinDirect(a, later);
  await list(a);

  const events = [a, b, shared];
  const worker = new Worker(client, store, events, options, operators);
  const desk = await startLocalDesk(client, store, events, { worker, confirmations: options.confirmations });
  t.after(desk.close);
  const { request } = desk;
  const { workerAddress, workerAddresses } = await request("/events");
  assert.equal(workerAddress, operatorB.address);
  assert.deepEqual(workerAddresses, [operatorB.address, operatorA.address]);
  async function queueJoin(event: Deployment, buyer: LocalAccount) {
    const challenge = await request("/auth/nonce", "POST", { address: buyer.address });
    const login = await request("/auth/verify", "POST", {
      nonce: challenge.nonce, signature: await buyer.signMessage({ message: challenge.message }),
    });
    const path = `/events/${event.address}/tiers/1/queue/me`;
    const { authorization } = await request(path, "POST", { join: true }, login.token);
    const { message } = authorization;
    const signature = await buyer.signTypedData({
      ...authorization, message: { ...message, tierId: BigInt(message.tierId), entryId: BigInt(message.entryId), deadline: BigInt(message.deadline) },
    });
    return () => request(path, "PUT", { entryId: message.entryId, deadline: message.deadline, signature }, login.token);
  }
  assert.equal(await worker.tick(b.address, 4), "idle");
  assert.equal(await worker.tick(shared.address, 4), "idle");
  await control.setAutomine(false);
  assert.equal(await worker.tick(a.address, 4), "submitted");
  const reservation = store.nextJob(a.address)!;
  const pending = await client.getTransaction({ hash: reservation.hash });
  assert.equal(pending.blockNumber, null);
  assert.equal(address(pending.from), operatorA.address);
  assert.ok(pending.gasPrice! <= options.gasPriceCap);

  // Scoped ticks are the same calls made by the Cloudflare alarm.
  const joinB = await queueJoin(b, first);
  const joinShared = await queueJoin(shared, newcomer);
  const { hash: joined } = await joinB();
  assert.equal((await joinB()).hash, joined);
  assert.equal(address((await client.getTransaction({ hash: joined })).from), operatorB.address);
  await assert.rejects(joinShared, { status: 503, code: "QueueTransactionPending" });
  assert.equal(await worker.tick(shared.address, 4), "another-event-pending");
  assert.equal(store.nextJob(shared.address), undefined);

  // Mine only B while the reservation for A remains unresolved in the journal.
  await control.dropTransaction({ hash: reservation.hash });
  await control.mine({ blocks: 1 });
  assert.equal(await worker.tick(b.address, 4), "success");
  assert.equal(new Projection(store, b).status("1", first.address).state, "waiting");
  assert.equal(store.nextJob(a.address)?.hash, reservation.hash);

  const age = new DatabaseSync(database);
  try {
    age.prepare("UPDATE offer_jobs SET created_at = ? WHERE id = ?").run(Date.now() - 61_000, reservation.id);
  } finally {
    age.close();
  }
  const health = (await request("/health")).indexed;
  const forEvent = (event: Deployment) => health.find(({ address }: { address: string }) => address === event.address);
  assert.equal(forEvent(a).worker, "stalled");
  assert.equal(forEvent(shared).worker, "stalled");
  assert.equal(forEvent(shared).pending.hash, reservation.hash);
  assert.equal(forEvent(b).worker, "ready");
  assert.equal(forEvent(b).pending, null);

  const original = decodeFunctionData({ abi: seatRelistAbi, data: parseTransaction(reservation.raw).data! });
  assert.equal(original.functionName, "reserveNextOffer");
  if (original.functionName !== "reserveNextOffer") throw new Error("Unexpected reservation call");
  await control.setNextBlockTimestamp({ timestamp: original.args[4] });
  await control.mine({ blocks: 1 });
  const capped = new Worker(client, store, events, { ...options, gasPriceCap: pending.gasPrice! }, operators);
  await assert.rejects(capped.releaseExpired(a), /recovery exceeds the configured gas price cap/);
  assert.equal(store.nextJob(a.address)?.hash, reservation.hash);
  const recovery = await worker.releaseExpired(a);
  assert.equal(recovery.state, "replacement-broadcast");
  const replacement = await client.getTransaction({ hash: recovery.hash });
  assert.equal(address(replacement.from), operatorA.address);
  assert.equal(replacement.nonce, reservation.nonce);
  assert.ok(replacement.gasPrice! <= options.gasPriceCap);
  await control.mine({ blocks: 1 });
  assert.equal(await worker.tick(a.address, 4), "nonce-used");
  assert.equal(new Projection(store, a).status("1", first.address).state, "waiting");

  // Now keep a sponsored join pending on A and let the local all-event tick reserve B.
  await control.setAutomine(true);
  await joinDirect(b, later);
  await list(b);
  await control.setAutomine(false);
  const joinA = await queueJoin(a, newcomer);
  const { hash: pendingJoin } = await joinA();
  assert.equal((await client.getTransaction({ hash: pendingJoin })).blockNumber, null);
  assert.equal(await worker.tick(), "submitted");
  const offerJob = store.nextJob(b.address)!;
  assert.equal(offerJob.signer, operatorB.address);
  assert.equal(store.nextJob(a.address)?.hash, pendingJoin);
  await control.dropTransaction({ hash: pendingJoin });
  await control.mine({ blocks: 1 });
  assert.equal(await worker.tick(b.address, 4), "success");
  const [offer, active] = await client.readContract({ ...contract(b), functionName: "getOffer", args: [1n] });
  assert.equal(active, true);
  assert.equal(offer.buyer, first.address);
  assert.equal(new Projection(store, b).status("1", later.address).state, "waiting");
  assert.equal((await joinA()).hash, pendingJoin);
});
