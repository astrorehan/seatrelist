import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import {
  BaseError, ContractFunctionRevertedError, encodeFunctionData, erc20Abi, keccak256, toHex,
  type Hash, type LocalAccount,
} from "viem";
import { api } from "./api.js";
import { contract, hasOnchainWaitlist, json, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import type { QueueStatus } from "./projection.js";
import { buildReport } from "./report.js";
import { Store } from "./store.js";
import { approveUSD8, checkIn, permitArgs, signCheckIn, write } from "./transactions.js";
import { Worker, type WorkerOptions } from "./worker.js";

export interface DemoWallets {
  seller: LocalAccount;
  expiredBuyer: LocalAccount;
  buyer: LocalAccount;
  operator: LocalAccount;
  gate: LocalAccount;
}

export async function waitUntil<T>(read: () => Promise<T | undefined>, label: string, timeout = 240_000) {
  const stop = Date.now() + timeout;
  do {
    const value = await read();
    if (value !== undefined) return value;
    await delay(1_500);
  } while (Date.now() < stop);
  throw new Error(`Timed out waiting for ${label}`);
}

async function expectRejection(run: () => Promise<unknown>, name: string) {
  try {
    await run();
  } catch (error) {
    const revert = error instanceof BaseError ? error.walk((cause) => cause instanceof ContractFunctionRevertedError) : error;
    if (revert instanceof ContractFunctionRevertedError && revert.data?.errorName === name) return name;
    throw error;
  }
  throw new Error(`Expected ${name}, but the call succeeded`);
}

export async function runDemo(
  client: ChainClient, deployment: Deployment, wallets: DemoWallets, path: string, options: WorkerOptions,
) {
  const target = contract(deployment);
  const [tier, saleClose, resaleClose, chainBlock, queueOperator, [gateEpoch, enabled], offerWindow] = await Promise.all([
    client.readContract({ ...target, functionName: "getTier", args: [1n] }),
    client.readContract({ ...target, functionName: "saleClose" }),
    client.readContract({ ...target, functionName: "resaleClose" }),
    client.getBlock(),
    client.readContract({ ...target, functionName: "queueOperator" }),
    client.readContract({ ...target, functionName: "gates", args: [wallets.gate.address] }),
    hasOnchainWaitlist(deployment) ? client.readContract({ ...target, functionName: "maxOfferDuration" }) : BigInt(options.offerSeconds),
  ]);
  if (tier.capacity !== 1 || tier.sold !== 0 || saleClose <= chainBlock.timestamp + 20n ||
      resaleClose <= chainBlock.timestamp + offerWindow + 30n) {
    throw new Error("Demo needs an unused capacity-one first category and sufficient time for two offers");
  }
  if (!enabled || !sameAddress(queueOperator, wallets.operator.address)) throw new Error("Incorrect operator or gate wallet");

  const store = new Store(path, deployment.chainId);
  let workerStore = new Store(path, deployment.chainId);
  let worker = new Worker(client, workerStore, [deployment], options, wallets.operator);
  const services = { worker, confirmations: options.confirmations };
  const server = api(client, store, [deployment], new URL("http://127.0.0.1"), services);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const listening = server.address();
  if (!listening || typeof listening === "string") throw new Error("Demo API did not start");
  const base = `http://127.0.0.1:${listening.port}`;
  const queue = `/events/${deployment.address}/tiers/1/queue/me`;

  async function request<T>(route: string, method = "GET", body?: unknown, bearer?: string) {
    const response = await fetch(base + route, {
      method,
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body: body === undefined ? undefined : json(body),
      signal: AbortSignal.timeout(10_000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`Demo API ${method} ${route}: ${result.error ?? response.status}`);
    return result as T;
  }

  async function join(account: LocalAccount) {
    const challenge = await request<{ nonce: string; message: string }>("/auth/nonce", "POST", { address: account.address });
    const signature = await account.signMessage({ message: challenge.message });
    const session = await request<{ token: string }>("/auth/verify", "POST", { nonce: challenge.nonce, signature });
    const bearer = session.token;
    if (!hasOnchainWaitlist(deployment)) return { bearer, status: await request<QueueStatus>(queue, "PUT", {}, bearer) };
    const [entryId, waiting] = await client.readContract({ ...target, functionName: "waitlistEntries", args: [1n, account.address] });
    if (!waiting) await write(client, account, { to: deployment.address, data: encodeFunctionData({
      abi: seatRelistAbi, functionName: "updateWaitlist", args: [1n, true, entryId],
    }) });
    const status = await waitUntil(async () => {
      await worker.tick();
      const current = await request<QueueStatus>(queue, "GET", undefined, bearer);
      if (current.state === "waiting") return current;
    }, "waitlist entry confirmations");
    return { bearer, status };
  }

  try {
    await waitUntil(async () => {
      await worker.tick();
      if (store.cursor(deployment.address)) return true;
    }, "deployment confirmations");

    const expired = await join(wallets.expiredBuyer);
    const next = await join(wallets.buyer);
    if (expired.status.position !== 1 || next.status.position !== 2) throw new Error("Demo FIFO join order is incorrect");
    const initialExpiredBalance = await client.readContract({
      address: deployment.token, abi: erc20Abi, functionName: "balanceOf", args: [wallets.expiredBuyer.address],
    });

    await approveUSD8(client, wallets.seller, deployment, tier.price);
    // Derive the same purchase ID when resuming a demo started before the rebrand.
    const purchaseId = keccak256(toHex(`seatrelay-demo-primary:${deployment.address}`));
    const primary = await write(client, wallets.seller, {
      to: deployment.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, purchaseId] }),
    });
    const ticketId = await client.readContract({
      ...target, functionName: "primaryPurchaseTicket", args: [wallets.seller.address, purchaseId],
    });
    const originalPermit = await signCheckIn(client, deployment, wallets.seller, wallets.gate.address, ticketId);
    const listing = await write(client, wallets.seller, {
      to: deployment.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "listForResale", args: [ticketId] }),
    });
    await approveUSD8(client, wallets.buyer, deployment, tier.price);
    console.log(`Primary sale ${primary.transactionHash}, listing ${listing.transactionHash}`);

    await waitUntil(async () => {
      const state = await worker.tick();
      if (state === "submitted") return true;
    }, "first reservation submission");
    workerStore.close();
    workerStore = new Store(path, deployment.chainId);
    worker = new Worker(client, workerStore, [deployment], options, wallets.operator);
    services.worker = worker;

    const firstOffer = await waitUntil(async () => {
      await worker.tick();
      const status = await request<QueueStatus>(queue, "GET", undefined, expired.bearer);
      return status.offer;
    }, "first reservation after worker restart");
    console.log(`Offer ${firstOffer.offerId} reserved to ${wallets.expiredBuyer.address} until ${firstOffer.expiresAt}`);

    await waitUntil(async () => {
      const block = await client.getBlock();
      if (block.timestamp >= BigInt(firstOffer.expiresAt)) return true;
    }, "first offer expiry");
    const expiredError = await expectRejection(() => client.simulateContract({
      ...target, account: wallets.expiredBuyer.address, functionName: "acceptOffer",
      args: [ticketId, BigInt(firstOffer.offerId)],
    }), "OfferUnavailable");
    const expiredBalance = await client.readContract({
      address: deployment.token, abi: erc20Abi, functionName: "balanceOf", args: [wallets.expiredBuyer.address],
    });
    if (expiredBalance !== initialExpiredBalance) throw new Error("Expired offer changed the buyer's balance");

    const secondOffer = await waitUntil(async () => {
      await worker.tick();
      const status = await request<QueueStatus>(queue, "GET", undefined, next.bearer);
      return status.offer;
    }, "second reservation");
    if (secondOffer.ticketId !== ticketId.toString() || BigInt(secondOffer.offerId) !== BigInt(firstOffer.offerId) + 1n) {
      throw new Error("Worker did not rotate the original listing to the next candidate");
    }
    const args = [ticketId, BigInt(secondOffer.offerId)] as const;
    const checkout = await request<{ requests: { to: Deployment["address"]; data: Hash }[] }>(
      `/events/${deployment.address}/prepare`, "POST",
      { wallet: wallets.buyer.address, action: "accept", ticketId, offerId: secondOffer.offerId },
    );
    if (checkout.requests.length !== 1) throw new Error("Unexpected checkout preparation");
    const resale = await write(client, wallets.buyer, checkout.requests[0]);
    const replayError = await expectRejection(() => client.simulateContract({
      ...target, account: wallets.buyer.address, functionName: "acceptOffer", args,
    }), "OfferUnavailable");
    const state = await client.readContract({ ...target, functionName: "getTicket", args: [ticketId] });
    if (!sameAddress(state.holder, wallets.buyer.address) || state.ownershipVersion !== 2n) throw new Error("Unexpected new holder");
    console.log(`Resale ${resale.transactionHash}, holder ${state.holder}, ownership version ${state.ownershipVersion}`);

    const open = await client.readContract({ ...target, functionName: "checkInOpen" });
    const permit = await signCheckIn(client, deployment, wallets.buyer, wallets.gate.address, ticketId);
    await waitUntil(async () => (await client.getBlock()).timestamp >= open ? true : undefined, "check-in window", 360_000);
    if (originalPermit.gateEpoch !== gateEpoch) throw new Error("Gate epoch changed during demo");
    const oldHolderError = await expectRejection(() => client.simulateContract({
      ...target, account: wallets.gate.address, functionName: "checkIn", args: permitArgs(originalPermit),
    }), "InvalidCheckInPermit");
    const admitted = await checkIn(client, deployment, wallets.gate, permit);
    const reuseError = await expectRejection(() => client.simulateContract({
      ...target, account: wallets.gate.address, functionName: "checkIn", args: permitArgs(permit),
    }), "AlreadyCheckedIn");
    console.log(`Check-in ${admitted.transactionHash}`);

    await waitUntil(async () => {
      await worker.tick();
      if ((store.cursor(deployment.address)?.block ?? 0) >= Number(admitted.blockNumber)) return true;
    }, "confirmed admissions");
    const report = await buildReport(client, store, deployment);
    if (report.payments.length !== 2 || report.evidence.flatMap((entry) => entry.offers).length !== 2 ||
        report.evidence.flatMap((entry) => entry.checkIns).length !== 1) {
      throw new Error("Unexpected number of payments, reservations, or check-ins in report");
    }
    return {
      ...report,
      transactions: { primary: primary.transactionHash, listing: listing.transactionHash, resale: resale.transactionHash,
        checkIn: admitted.transactionHash },
      assertions: { expiredError, replayError, oldHolderError, reuseError, expiredBuyerTokenDelta: "0", workerRestarted: true },
      roles: { seller: wallets.seller.address, expiredBuyer: wallets.expiredBuyer.address, buyer: wallets.buyer.address,
        operator: wallets.operator.address, gate: wallets.gate.address },
    };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    workerStore.close();
    store.close();
  }
}
