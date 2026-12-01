import { setting } from "./config.js";
import {
  BaseError,
  ContractFunctionRevertedError,
  encodeFunctionData,
  decodeFunctionData,
  keccak256,
  parseTransaction,
  parseSignature,
  TransactionReceiptNotFoundError,
  TransactionNotFoundError,
  type LocalAccount,
} from "viem";
import { contract, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import type { Address } from "viem";
import { syncEvent } from "./indexer.js";
import { Projection } from "./projection.js";
import type { Job, StandbyOrder, Store } from "./store.js";
import { seatRelistAbi } from "./generated/seatRelist.js";

export interface WorkerOptions {
  confirmations: number;
  offerSeconds: number;
  gasPriceCap: bigint;
}

export function workerOptions(): WorkerOptions {
  const confirmations = Number(setting("SEATRELIST_CONFIRMATIONS") ?? "2");
  const offerSeconds = Number(setting("SEATRELIST_OFFER_SECONDS") ?? "90");
  const gasPriceCap = BigInt(setting("SEATRELIST_GAS_PRICE_CAP") ?? "10000000000");
  if (!Number.isSafeInteger(confirmations) || confirmations < 1 || confirmations > 50) {
    throw new Error("Confirmation policy must be between 1 and 50 blocks");
  }
  if (!Number.isSafeInteger(offerSeconds) || offerSeconds < 5 || offerSeconds > 86_400 || gasPriceCap <= 0n) {
    throw new Error("Invalid offer duration or gas price cap");
  }
  return { confirmations, offerSeconds, gasPriceCap };
}

export class Worker {
  private readonly synced = new Map<Address, number>();
  private readonly indexedTime = new Map<Address, number>();
  private readonly failures = new Map<Address, string>();

  constructor(
    private readonly client: ChainClient,
    private readonly store: Store,
    private readonly deployments: Deployment[],
    private readonly options: WorkerOptions,
    private readonly operator?: LocalAccount,
  ) {}

  get signer() { return this.operator?.address; }

  availability(deployment: Deployment, authorized: Address) {
    if (!this.operator) return "disabled";
    if (!sameAddress(this.operator.address, authorized)) return "operator-mismatch";
    const indexedTime = this.indexedTime.get(deployment.address) ?? this.store.cursor(deployment.address)?.time ?? 0;
    const syncedAt = this.synced.get(deployment.address) ?? indexedTime * 1000;
    if (this.failures.has(deployment.address) || Date.now() - syncedAt > 25_000 ||
        Date.now() - indexedTime * 1000 > 60_000) return "degraded";
    const pending = this.store.nextJob();
    if (pending?.createdAt && Date.now() - pending.createdAt > 60_000) return "stalled";
    return "ready";
  }

  diagnostics(deployment: Deployment) {
    const pending = this.store.nextJob();
    return {
      lastSyncAt: this.synced.get(deployment.address) ?? null,
      issue: this.failures.get(deployment.address) ?? null,
      pending: pending ? {
        hash: pending.hash, nonce: pending.nonce, event: pending.event,
        createdAt: pending.createdAt || null,
      } : null,
    };
  }

  async tick(only?: Address, maxPages = Infinity): Promise<string> {
    const selected = only ? this.deployments.filter(({ address }) => address === only) : this.deployments;
    const synced: Deployment[] = [];
    for (const deployment of selected) {
      try {
        const current = await syncEvent(this.client, this.store, deployment, this.options.confirmations, maxPages);
        if (!current) continue;
        this.synced.set(deployment.address, Date.now());
        this.indexedTime.set(deployment.address, this.store.cursor(deployment.address)?.time ?? 0);
        if (this.failures.get(deployment.address) === "Chain sync failed") this.failures.delete(deployment.address);
        synced.push(deployment);
      } catch (error) {
        this.failures.set(deployment.address, "Chain sync failed");
        if (only) throw error;
      }
    }

    if (!synced.length) return "waiting-for-index";
    if (!this.operator) return "indexed";
    const existing = this.store.nextJob();
    if (existing) {
      if (only && existing.event !== only) return "another-event-pending";
      if (!synced.some(({ address }) => existing.event === address)) return "waiting-for-index";
      try {
        const state = await this.reconcile(existing);
        this.failures.delete(existing.event);
        return state;
      } catch (error) {
        this.failures.set(existing.event, "Reservation reconciliation failed");
        if (only) throw error;
        return "reconcile-failed";
      }
    }

    for (const deployment of synced) {
      try {
        const submitted = await this.reserveOne(deployment, this.operator);
        this.failures.delete(deployment.address);
        if (submitted) return "submitted";
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        this.failures.set(deployment.address, message.includes("insufficient funds") ? "Queue operator is out of testnet gas"
          : message.includes("configured gas price cap") ? "Reservation exceeds the configured gas price cap"
          : message.startsWith("Queue operator") ? message : "Reservation could not be submitted");
        if (only) throw error;
      }
    }
    return "idle";
  }

  async releaseExpired(deployment: Deployment) {
    const job = this.store.nextJob(deployment.address);
    if (!job || !this.operator || !sameAddress(this.operator.address, job.signer)) {
      throw new Error("The original queue signer and a pending reservation are required");
    }
    const tx = parseTransaction(job.raw);
    if (!tx.data || tx.type !== "legacy") throw new Error("Unknown reservation transaction format");
    const call = decodeFunctionData({ abi: seatRelistAbi, data: tx.data });
    if (call.functionName !== "reserveOffer" && call.functionName !== "reserveStandbyOffer") {
      throw new Error("Pending transaction is not a reservation");
    }
    const block = await this.client.getBlock({ blockTag: "latest" });
    if (block.timestamp < call.args[4]) throw new Error("Wait until the original reservation deadline");
    const nonce = await this.client.getTransactionCount({ address: job.signer, blockNumber: block.number });
    if (nonce > job.nonce) return { state: "already-mined", hash: job.hash };
    const suggested = await this.client.getGasPrice();
    const bump = (tx.gasPrice ?? 0n) * 125n / 100n + 1n;
    const gasPrice = suggested > bump ? suggested : bump;
    if (gasPrice > this.options.gasPriceCap) throw new Error("Queue operator recovery exceeds the configured gas price cap");
    const raw = await this.operator.signTransaction({
      type: "legacy", chainId: deployment.chainId, nonce: job.nonce, gas: 21_000n, gasPrice, to: job.signer, value: 0n,
    });
    const hash = keccak256(raw);
    await this.broadcast({ raw, hash });
    return { state: "replacement-broadcast", hash };
  }

  private async reconcile(job: Job) {
    const cursor = this.store.cursor(job.event);
    if (!cursor) return "waiting-for-index";
    const indexed = this.store.confirmedReservation(job.event, job.hash);
    if (indexed !== undefined) {
      this.store.resolveJob(job.id, "mined", indexed);
      return "success";
    }
    try {
      const receipt = await this.client.getTransactionReceipt({ hash: job.hash });
      if (receipt.blockNumber > BigInt(cursor.block)) return "confirming";
      const block = await this.client.getBlock({ blockNumber: receipt.blockNumber });
      if (block.hash !== receipt.blockHash) return "waiting-for-canonical-receipt";
      this.store.resolveJob(job.id, receipt.status === "success" ? "mined" : "reverted", Number(receipt.blockNumber));
      return receipt.status;
    } catch (error) {
      if (!(error instanceof TransactionReceiptNotFoundError)) throw error;
    }

    const nonce = await this.client.getTransactionCount({ address: job.signer, blockNumber: BigInt(cursor.block) });
    if (nonce > job.nonce) {
      this.store.resolveJob(job.id, "nonce-used", cursor.block);
      return "nonce-used";
    }
    try {
      await this.client.getTransaction({ hash: job.hash });
      return "pending";
    } catch (error) {
      if (!(error instanceof TransactionNotFoundError)) throw error;
    }
    await this.broadcast(job);
    return "rebroadcast";
  }

  private async reserveOne(deployment: Deployment, operator: LocalAccount) {
    const view = new Projection(this.store, deployment);
    if (!view.cursor) return false;
    const proposals = view.eligible();
    if (!proposals.length) return false;
    const target = contract(deployment);
    const [authorized, block, resaleClose, maxDuration, cancelled] = await Promise.all([
      this.client.readContract({ ...target, functionName: "queueOperator" }),
      this.client.getBlock({ blockTag: "latest" }),
      this.client.readContract({ ...target, functionName: "resaleClose" }),
      this.client.readContract({ ...target, functionName: "maxOfferDuration" }),
      (deployment.version ?? 1) >= 2 ? this.client.readContract({ ...target, functionName: "cancelled" }) : false,
    ]);
    if (cancelled || !sameAddress(authorized, operator.address) || block.timestamp >= resaleClose) return false;
    const duration = BigInt(this.options.offerSeconds);
    const desired = block.timestamp + (duration < maxDuration ? duration : maxDuration);
    const expiresAt = desired < resaleClose ? desired : resaleClose;
    if (expiresAt - block.timestamp < 5n) return false;

    for (const proposal of proposals) {
      const { listing, candidates } = proposal;
      const ticketId = BigInt(listing.ticketId);
      const [ticket, [, offerActive]] = await Promise.all([
        this.client.readContract({ ...target, functionName: "getTicket", args: [ticketId] }),
        this.client.readContract({ ...target, functionName: "getOffer", args: [ticketId] }),
      ]);
      if (!ticket.listed || ticket.listingId !== BigInt(listing.listingId) || offerActive) continue;

      // If the oldest candidate already has a more recent on-chain offer, wait for the index.
      const first = candidates[0];
      if (first.afterBlock > view.cursor.block) continue;
      const [activeTicket] = await this.client.readContract({
        ...target, functionName: "activeOfferFor", args: [ticket.tierId, first.buyer],
      });
      if (activeTicket !== 0n) continue;

      const args = [ticketId, ticket.listingId, ticket.lastOfferId, first.buyer, expiresAt] as const;
      const order = (deployment.version ?? 1) >= 3 ? this.store.standbyOrder(first.id) : undefined;
      const data = await this.reservationData(deployment, operator.address, args, order, block.timestamp);
      const [nonce, gasPrice, balance] = await Promise.all([
        this.client.getTransactionCount({ address: operator.address, blockTag: "pending" }),
        this.client.getGasPrice(),
        this.client.getBalance({ address: operator.address }),
      ]);
      if (gasPrice > this.options.gasPriceCap) throw new Error("Reservation exceeds configured gas price cap");
      if (balance < 21_000n * gasPrice) throw new Error("Queue operator is out of testnet gas");
      const gas = await this.client.estimateGas({ account: operator.address, to: deployment.address, data });
      const gasLimit = gas * 120n / 100n;
      if (balance < gasLimit * gasPrice) throw new Error("Queue operator is out of testnet gas");
      const raw = await operator.signTransaction({
        chainId: deployment.chainId, type: "legacy", to: deployment.address, data, gas: gasLimit, gasPrice, nonce,
      });
      const job = { event: deployment.address, entryId: first.id, signer: operator.address, nonce, raw, hash: keccak256(raw) };
      if (!this.store.storeJob(job, order?.signature ?? null,
        { basis: view.cursor, ticketId: listing.ticketId, listingId: listing.listingId })) return false;
      await this.broadcast(job);
      return true;
    }
    return false;
  }

  private async reservationData(
    event: Deployment, account: Address, args: readonly [bigint, bigint, bigint, Address, bigint],
    order: StandbyOrder | undefined, time: bigint,
  ) {
    const target = contract(event);
    if (order && BigInt(order.validBefore) > time) {
      const { r, s, yParity } = parseSignature(order.signature);
      const authorization = { validAfter: 0n, validBefore: BigInt(order.validBefore), v: 27 + yParity, r, s };
      const standbyArgs = [...args, order.orderRef, authorization] as const;
      try {
        await this.client.simulateContract({ ...target, functionName: "reserveStandbyOffer", args: standbyArgs, account });
        return encodeFunctionData({ abi: seatRelistAbi, functionName: "reserveStandbyOffer", args: standbyArgs });
      } catch (error) {
        // A revoked authorization or insufficient balance still earns this buyer the normal offer.
        if (!(error instanceof BaseError) || !error.walk((cause) => cause instanceof ContractFunctionRevertedError)) throw error;
      }
    }
    await this.client.simulateContract({ ...target, functionName: "reserveOffer", args, account });
    return encodeFunctionData({ abi: seatRelistAbi, functionName: "reserveOffer", args });
  }

  private async broadcast(job: Pick<Job, "raw" | "hash">) {
    try {
      const hash = await this.client.sendRawTransaction({ serializedTransaction: job.raw });
      if (hash !== job.hash) throw new Error("RPC returned an unexpected transaction hash");
    } catch (error) {
      // The signed transaction is durable. An ambiguous or duplicate submission is reconciled on the next tick.
      const summary = error && typeof error === "object" && "shortMessage" in error
        ? String(error.shortMessage).split("\n")[0] : "RPC submission failed";
      console.warn(`Queue transaction ${job.hash}: ${summary}`);
    }
  }
}
