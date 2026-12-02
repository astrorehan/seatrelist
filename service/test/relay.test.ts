import assert from "node:assert/strict";
import { test } from "node:test";
import { hashMessage, keccak256, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { ChainClient, Deployment } from "../src/chain.js";
import { Relay, RelayRefusal, relayLimits } from "../src/relay.js";
import { Store } from "../src/store.js";

const [buyer, other, contractAccount, token] = Array.from({ length: 4 }, () => privateKeyToAccount(generatePrivateKey()).address);
const sponsor = privateKeyToAccount(generatePrivateKey());
const event: Deployment = {
  name: "Relay test", address: contractAccount, token, chainId: 31337, deployBlock: 1, deployTx: hashMessage("deployment"),
  categories: ["General"], version: 5,
};
const signature = `0x${"11".repeat(32)}${"22".repeat(32)}1b` as Hex;

// The limit checks run before any chain call, so a client that fails every call proves a refusal sent nothing.
const offline = new Proxy({}, { get: () => () => Promise.reject(new Error("unexpected chain call")) }) as unknown as ChainClient;

function sponsored(store: Store, wallet: `0x${string}`, key: string, createdAt = Date.now()) {
  const raw = hashMessage(key);
  store.saveRelay({ event: event.address, ticketId: "primary:1", offerId: key, buyer: wallet, signer: sponsor.address,
    nonce: 0, hash: keccak256(raw), raw }, createdAt);
  store.resolveRelay(keccak256(raw), "success");
}

test("the relayer refuses new sponsored transactions past each daily limit", async () => {
  const store = new Store(":memory:", 31337);
  const relay = new Relay(offline, store, sponsor, 10n ** 10n, 1, { walletDaily: 2, globalDaily: 3 });
  sponsored(store, buyer, hashMessage("old"), Date.now() - 86_400_001);
  sponsored(store, buyer, hashMessage("a"));
  sponsored(store, buyer, hashMessage("b"));
  const purchase = hashMessage("next");
  await assert.rejects(relay.submitPrimary(event, buyer, 1n, purchase, 0n, 1n, signature),
    (error) => error instanceof RelayRefusal && error.status === 429 && /This wallet reached today's limit/.test(error.message));

  sponsored(store, other, hashMessage("c"));
  await assert.rejects(relay.submitPrimary(event, other, 1n, purchase, 0n, 1n, signature),
    (error) => error instanceof RelayRefusal && error.status === 429 && /Gas-free transactions reached today's limit/.test(error.message));
});

test("a retried purchase returns its first transaction without counting against the limit", async () => {
  const store = new Store(":memory:", 31337);
  const relay = new Relay(offline, store, sponsor, 10n ** 10n, 1, { walletDaily: 1, globalDaily: 1 });
  const purchase = hashMessage("purchase");
  sponsored(store, buyer, purchase);
  const first = store.relayJob(event.address, "primary:1", purchase);
  assert.equal(await relay.submitPrimary(event, buyer, 1n, purchase, 0n, 1n, signature), first?.hash);
  await assert.rejects(relay.submitPrimary(event, other, 1n, purchase, 0n, 1n, signature),
    (error) => error instanceof RelayRefusal && error.status === 409);
});

test("a new attempt consumes its own quota slot even when it replaces a reverted job", () => {
  const store = new Store(":memory:", 31337);
  const now = Date.now();
  const key = { event: event.address, ticketId: "refund:1", offerId: "", buyer, signer: sponsor.address };
  const first = hashMessage("first attempt");
  const retry = hashMessage("second attempt");
  store.saveRelay({ ...key, nonce: 0, hash: keccak256(first), raw: first }, now);
  store.resolveRelay(keccak256(first), "reverted");
  store.saveRelay({ ...key, nonce: 1, hash: keccak256(retry), raw: retry }, now);
  store.saveRelay({ ...key, nonce: 1, hash: keccak256(retry), raw: retry }, now);
  assert.equal(store.relayCount(now, buyer), 2);
  assert.equal(store.relayCount(now), 2);
  store.close();
});

test("relayer limits reject invalid settings", () => {
  process.env.SEATRELIST_RELAY_WALLET_DAILY = "5";
  process.env.SEATRELIST_RELAY_DAILY = "4";
  assert.throws(() => relayLimits(), /wallet limit at most the daily limit/);
  process.env.SEATRELIST_RELAY_DAILY = "50";
  assert.deepEqual(relayLimits(), { walletDaily: 5, globalDaily: 50 });
  delete process.env.SEATRELIST_RELAY_WALLET_DAILY;
  delete process.env.SEATRELIST_RELAY_DAILY;
  assert.deepEqual(relayLimits(), { walletDaily: 4, globalDaily: 100 });
});
