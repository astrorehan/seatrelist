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
  type Hex,
  type LocalAccount,
} from "viem";
import { contract, hasOnchainWaitlist, legacyReservationAbi, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import type { Address } from "viem";
import { syncEvent } from "./indexer.js";
import { Projection } from "./projection.js";
import type { DecisionBasis, Job, QueueEntry, StandbyOrder, Store } from "./store.js";
import { seatRelistAbi } from "./generated/seatRelist.js";

const reservationAbi = [...seatRelistAbi, ...legacyReservationAbi] as const;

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
      throw new Error("The original queue signer and a pending queue transaction are required");
    }
    const tx = parseTransaction(job.raw);
    if (!tx.data || tx.type !== "legacy") throw new Error("Unknown reservation transaction format");
    const call = decodeFunctionData({ abi: reservationAbi, data: tx.data });
    if (call.functionName !== "reserveOffer" && call.functionName !== "reserveStandbyOffer" &&
        call.functionName !== "reserveNextOffer" && call.functionName !== "reserveNextStandbyOffer" &&
        call.functionName !== "updateWaitlistWithAuthorization") {
      throw new Error("Pending transaction is not a queue update or reservation");
    }
    const block = await this.client.getBlock({ blockTag: "latest" });
    if (block.timestamp < call.args[4]) throw new Error("Wait until the original transaction deadline");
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

  async relayWaitlistUpdate(
    deployment: Deployment, args: readonly [bigint, Address, boolean, bigint, bigint, Hex],
  ) {
    const operator = this.operator;
    if (!operator) return;
    const functionName = "updateWaitlistWithAuthorization";
    const data = encodeFunctionData({ abi: seatRelistAbi, functionName, args });
    const pending = this.store.nextJob();
    if (pending) {
      if (pending.event === deployment.address && parseTransaction(pending.raw).data === data) return pending.hash;
      return;
    }
    await this.client.simulateContract({ ...contract(deployment), account: operator.address, functionName, args });
    return this.submit(deployment, operator, 0, data);
  }

  private async reconcile(job: Job) {
    const cursor = this.store.cursor(job.event);
    if (!cursor) return "waiting-for-index";
    const indexed = this.store.confirmedQueueTransaction(job.event, job.hash);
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
    const onchain = hasOnchainWaitlist(deployment);
    const proposals = onchain ? view.availableListings().map((listing) => ({ listing, candidates: [] })) : view.eligible();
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
    const deadline = desired < resaleClose ? desired : resaleClose;
    if (deadline - block.timestamp < 5n) return false;

    for (const { listing, candidates } of proposals) {
      const ticketId = BigInt(listing.ticketId);
      const snapshot = { ...target, blockNumber: block.number };
      const [ticket, [, offerActive]] = await Promise.all([
        this.client.readContract({ ...snapshot, functionName: "getTicket", args: [ticketId] }),
        this.client.readContract({ ...snapshot, functionName: "getOffer", args: [ticketId] }),
      ]);
      if (!ticket.listed || ticket.listingId !== BigInt(listing.listingId) || offerActive) continue;

      let entry: QueueEntry | undefined = candidates[0];
      if (onchain) {
        const [entryId, buyer] = await this.client.readContract({ ...snapshot, functionName: "nextWaitlistBuyer", args: [ticketId] });
        if (!entryId) continue;
        entry = view.entry(String(ticket.tierId), buyer);
        // Wait for the selected join to be indexed so the worker can attach that entry's standby order.
        if (entry?.onchainId !== String(entryId)) continue;
      } else {
        if (!entry || entry.afterBlock > view.cursor.block) continue;
        const [activeTicket] = await this.client.readContract({
          ...snapshot, functionName: "activeOfferFor", args: [ticket.tierId, entry.buyer],
        });
        if (activeTicket !== 0n) continue;
      }

      const order = (deployment.version ?? 1) >= 3 ? this.store.standbyOrder(entry.id) : undefined;
      const listingArgs = [ticketId, ticket.listingId, ticket.lastOfferId] as const;
      const data = await this.reservationData(deployment, operator.address, listingArgs, entry, deadline, order, block.timestamp);
      const basis = { basis: view.cursor, ticketId: listing.ticketId, listingId: listing.listingId };
      return Boolean(await this.submit(deployment, operator, entry.id, data, order?.signature ?? null, basis));
    }
    return false;
  }

  private async reservationData(
    event: Deployment, account: Address, listing: readonly [bigint, bigint, bigint], entry: QueueEntry, deadline: bigint,
    order: StandbyOrder | undefined, time: bigint,
  ) {
    const target = contract(event);
    const legacy = { address: event.address, abi: reservationAbi };
    const legacyArgs = [...listing, entry.buyer, deadline] as const;
    const onchainArgs = entry.onchainId ? [...listing, BigInt(entry.onchainId), deadline] as const : undefined;
    if (order && BigInt(order.validBefore) > time) {
      const { r, s, yParity } = parseSignature(order.signature);
      const authorization = { validAfter: 0n, validBefore: BigInt(order.validBefore), v: 27 + yParity, r, s };
      try {
        if (onchainArgs) {
          const call = { functionName: "reserveNextStandbyOffer", args: [...onchainArgs, order.orderRef, authorization] } as const;
          await this.client.simulateContract({ ...target, ...call, account });
          return encodeFunctionData({ abi: target.abi, ...call });
        }
        const call = { functionName: "reserveStandbyOffer", args: [...legacyArgs, order.orderRef, authorization] } as const;
        await this.client.simulateContract({ ...legacy, ...call, account });
        return encodeFunctionData({ abi: legacy.abi, ...call });
      } catch (error) {
        // A revoked authorization or insufficient balance still earns this buyer the normal offer.
        if (!(error instanceof BaseError) || !error.walk((cause) => cause instanceof ContractFunctionRevertedError)) throw error;
      }
    }
    if (onchainArgs) {
      const call = { functionName: "reserveNextOffer", args: onchainArgs } as const;
      await this.client.simulateContract({ ...target, ...call, account });
      return encodeFunctionData({ abi: target.abi, ...call });
    }
    const call = { functionName: "reserveOffer", args: legacyArgs } as const;
    await this.client.simulateContract({ ...legacy, ...call, account });
    return encodeFunctionData({ abi: legacy.abi, ...call });
  }

  private async submit(event: Deployment, operator: LocalAccount, entryId: number, data: Hex,
    signature?: Hex | null, basis?: DecisionBasis,
  ) {
    const [nonce, gasPrice, balance] = await Promise.all([
      this.client.getTransactionCount({ address: operator.address, blockTag: "pending" }),
      this.client.getGasPrice(),
      this.client.getBalance({ address: operator.address }),
    ]);
    if (gasPrice > this.options.gasPriceCap) throw new Error("Queue transaction exceeds the configured gas price cap");
    if (balance < 21_000n * gasPrice) throw new Error("Queue operator is out of testnet gas");
    const gas = await this.client.estimateGas({ account: operator.address, to: event.address, data });
    const gasLimit = gas * 120n / 100n;
    if (balance < gasLimit * gasPrice) throw new Error("Queue operator is out of testnet gas");
    const raw = await operator.signTransaction({
      chainId: event.chainId, type: "legacy", to: event.address, data, gas: gasLimit, gasPrice, nonce,
    });
    const job = { event: event.address, entryId, signer: operator.address, nonce, raw, hash: keccak256(raw) };
    if (!this.store.storeJob(job, signature, basis)) return;
    await this.broadcast(job);
    return job.hash;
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
