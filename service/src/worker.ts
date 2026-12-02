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
  type Address,
  type Hex,
  type LocalAccount,
} from "viem";
import { contract, hasOnchainWaitlist, legacyReservationAbi, type ChainClient, type Deployment } from "./chain.js";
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

export function workerOptions(read = setting): WorkerOptions {
  const confirmations = Number(read("SEATRELIST_CONFIRMATIONS") ?? "2");
  const offerSeconds = Number(read("SEATRELIST_OFFER_SECONDS") ?? "90");
  const gasPriceCap = BigInt(read("SEATRELIST_GAS_PRICE_CAP") ?? "10000000000");
  if (!Number.isSafeInteger(confirmations) || confirmations < 1 || confirmations > 50) {
    throw new Error("Confirmation policy must be between 1 and 50 blocks");
  }
  if (!Number.isSafeInteger(offerSeconds) || offerSeconds < 5 || offerSeconds > 86_400 || gasPriceCap <= 0n) {
    throw new Error("Invalid offer duration or gas price cap");
  }
  return { confirmations, offerSeconds, gasPriceCap };
}

export class Worker {
  private readonly operators = new Map<string, LocalAccount>();
  private readonly authorized = new Map<Address, Address>();
  private readonly ticking = new Set<Address>();
  private readonly signing = new Set<string>();
  private readonly synced = new Map<Address, number>();
  private readonly indexedTime = new Map<Address, number>();
  private readonly failures = new Map<Address, string>();

  constructor(
    private readonly client: ChainClient,
    private readonly store: Store,
    private readonly deployments: Deployment[],
    private readonly options: WorkerOptions,
    operators?: LocalAccount | LocalAccount[],
  ) {
    for (const operator of Array.isArray(operators) ? operators : operators ? [operators] : []) {
      this.operators.set(operator.address.toLowerCase(), operator);
    }
  }

  get signer() { return this.operators.values().next().value?.address; }
  get signers() { return Array.from(this.operators.values(), (operator) => operator.address); }

  private pendingFor(deployment: Deployment, signer?: Address) {
    return this.store.nextJob(deployment.address) ?? (signer && this.store.nextJobForSigner(signer));
  }

  availability(deployment: Deployment, authorized = this.authorized.get(deployment.address)) {
    if (!this.operators.size) return "disabled";
    if (!authorized) return "degraded";
    const operator = this.operators.get(authorized.toLowerCase());
    if (!operator) return "operator-mismatch";
    const indexedTime = this.indexedTime.get(deployment.address) ?? this.store.cursor(deployment.address)?.time ?? 0;
    const syncedAt = this.synced.get(deployment.address) ?? indexedTime * 1000;
    if (this.failures.has(deployment.address) || Date.now() - syncedAt > 25_000 ||
        Date.now() - indexedTime * 1000 > 60_000) return "degraded";
    const pending = this.pendingFor(deployment, operator.address);
    if (pending?.createdAt && Date.now() - pending.createdAt > 60_000) return "stalled";
    return "ready";
  }

  diagnostics(deployment: Deployment, authorized = this.authorized.get(deployment.address)) {
    const signer = authorized && this.operators.get(authorized.toLowerCase())?.address;
    const pending = this.pendingFor(deployment, signer);
    return {
      queueOperator: authorized ?? null,
      workerAddress: signer ?? null,
      lastSyncAt: this.synced.get(deployment.address) ?? null,
      issue: this.failures.get(deployment.address) ?? null,
      pending: pending ? {
        hash: pending.hash, nonce: pending.nonce, event: pending.event, signer: pending.signer,
        createdAt: pending.createdAt || null,
      } : null,
    };
  }

  async tick(only?: Address, maxPages = Infinity): Promise<string> {
    if (only) {
      const deployment = this.deployments.find(({ address }) => address === only);
      return deployment ? this.tickEvent(deployment, maxPages, true) : "waiting-for-index";
    }
    const states = await Promise.all(this.deployments.map((event) => this.tickEvent(event, maxPages, false)));
    if (states.includes("submitted")) return "submitted";
    return states.find((state) => !["idle", "waiting-for-index", "another-event-pending", "busy"].includes(state))
      ?? (states.includes("idle") ? "idle" : states[0] ?? "waiting-for-index");
  }

  private async tickEvent(deployment: Deployment, maxPages: number, throwOnFailure: boolean) {
    const event = deployment.address;
    if (this.ticking.has(event)) return "busy";
    this.ticking.add(event);
    try {
      try {
        const current = await syncEvent(this.client, this.store, deployment, this.options.confirmations, maxPages);
        if (!current) return "waiting-for-index";
        this.synced.set(event, Date.now());
        this.indexedTime.set(event, this.store.cursor(event)?.time ?? 0);
        if (this.failures.get(event) === "Chain sync failed") this.failures.delete(event);
      } catch (error) {
        this.failures.set(event, "Chain sync failed");
        if (throwOnFailure) throw error;
        return "waiting-for-index";
      }

      if (!this.operators.size) return "indexed";
      const existing = this.store.nextJob(event);
      if (existing) {
        if (this.store.nextJobForSigner(existing.signer)?.id !== existing.id) return "another-event-pending";
        try {
          const [state] = await Promise.all([
            this.withSigner(existing.signer, () => this.reconcile(existing)),
            this.operatorFor(deployment).catch(() => undefined),
          ]);
          if (state) this.failures.delete(event);
          return state ?? "busy";
        } catch (error) {
          this.failures.set(event, "Reservation reconciliation failed");
          if (throwOnFailure) throw error;
          return "reconcile-failed";
        }
      }

      try {
        const operator = await this.operatorFor(deployment);
        if (operator && this.store.nextJobForSigner(operator.address)) return "another-event-pending";
        const submitted = operator && await this.reserveOne(deployment, operator);
        this.failures.delete(event);
        return submitted ? "submitted" : "idle";
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        this.failures.set(event, message.includes("insufficient funds") ? "Queue operator is out of testnet gas"
          : message.includes("configured gas price cap") ? "Reservation exceeds the configured gas price cap"
          : message.startsWith("Queue operator") ? message : "Reservation could not be submitted");
        if (throwOnFailure) throw error;
        return "idle";
      }
    } finally {
      this.ticking.delete(event);
    }
  }

  private async operatorFor(deployment: Deployment) {
    const authorized = await this.client.readContract({ ...contract(deployment), functionName: "queueOperator" });
    this.authorized.set(deployment.address, authorized);
    return this.operators.get(authorized.toLowerCase());
  }

  private async withSigner<T>(signer: Address, work: () => Promise<T>): Promise<T | undefined> {
    const key = signer.toLowerCase();
    if (this.signing.has(key)) return;
    this.signing.add(key);
    try {
      return await work();
    } finally {
      this.signing.delete(key);
    }
  }

  async releaseExpired(deployment: Deployment) {
    const job = this.store.nextJob(deployment.address);
    const operator = job && this.operators.get(job.signer.toLowerCase());
    if (!job || !operator) {
      throw new Error("The original queue signer and a pending queue transaction are required");
    }
    if (this.store.nextJobForSigner(job.signer)?.id !== job.id) {
      throw new Error("Recover the signer's earlier pending transaction first");
    }
    const result = await this.withSigner(job.signer, () => this.replaceExpired(deployment, job, operator));
    if (!result) throw new Error("The original queue signer is already processing a transaction");
    return result;
  }

  private async replaceExpired(deployment: Deployment, job: Job, operator: LocalAccount) {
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
    const raw = await operator.signTransaction({
      type: "legacy", chainId: deployment.chainId, nonce: job.nonce, gas: 21_000n, gasPrice, to: job.signer, value: 0n,
    });
    const hash = keccak256(raw);
    await this.broadcast({ raw, hash });
    return { state: "replacement-broadcast", hash };
  }

  async relayWaitlistUpdate(
    deployment: Deployment, args: readonly [bigint, Address, boolean, bigint, bigint, Hex],
  ) {
    if (!this.operators.size) return;
    const functionName = "updateWaitlistWithAuthorization";
    const data = encodeFunctionData({ abi: seatRelistAbi, functionName, args });
    const pending = this.store.nextJob(deployment.address);
    if (pending) {
      if (parseTransaction(pending.raw).data === data) return pending.hash;
      return;
    }
    const operator = await this.operatorFor(deployment);
    if (!operator || this.store.nextJobForSigner(operator.address)) return;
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
    const [block, resaleClose, maxDuration, cancelled] = await Promise.all([
      this.client.getBlock({ blockTag: "latest" }),
      this.client.readContract({ ...target, functionName: "resaleClose" }),
      this.client.readContract({ ...target, functionName: "maxOfferDuration" }),
      (deployment.version ?? 1) >= 2 ? this.client.readContract({ ...target, functionName: "cancelled" }) : false,
    ]);
    if (cancelled || block.timestamp >= resaleClose) return false;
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
    return this.withSigner(operator.address, async () => {
      if (this.store.nextJob(event.address) || this.store.nextJobForSigner(operator.address)) return;
      return this.signAndBroadcast(event, operator, entryId, data, signature, basis);
    });
  }

  private async signAndBroadcast(event: Deployment, operator: LocalAccount, entryId: number, data: Hex,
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
