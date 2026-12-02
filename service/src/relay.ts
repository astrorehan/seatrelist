import {
  TransactionReceiptNotFoundError, encodeFunctionData, hashDomain, keccak256, parseAbi, parseSignature,
  type Address, type Hash, type Hex, type LocalAccount,
} from "viem";
import { contract, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import { setting } from "./config.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import type { RelayJob, Store } from "./store.js";

const authorizationAbi = parseAbi(["function DOMAIN_SEPARATOR() view returns (bytes32)"]);
const DAY = 86_400_000;
// A primary authorization stays valid long enough to sign and relay, and never past primary sale close.
const PRIMARY_AUTHORIZATION_SECONDS = 600n;

/** A request the relayer declines. The API returns the message and status to the buyer. */
export class RelayRefusal extends Error {
  constructor(readonly status: 403 | 409 | 429 | 503, message: string, readonly code?: string) { super(message); }
}

export interface RelayLimits {
  /** Sponsored transactions one buyer can submit in 24 hours. */
  walletDaily: number;
  /** Sponsored transactions all buyers together can submit in 24 hours. */
  globalDaily: number;
}

export function relayLimits(): RelayLimits {
  const walletDaily = Number(setting("SEATRELIST_RELAY_WALLET_DAILY") ?? "4");
  const globalDaily = Number(setting("SEATRELIST_RELAY_DAILY") ?? "100");
  if (![walletDaily, globalDaily].every((limit) => Number.isSafeInteger(limit) && limit >= 1 && limit <= 100_000) ||
      walletDaily > globalDaily) {
    throw new Error("Relayer limits must be whole numbers from 1 to 100000, with the wallet limit at most the daily limit");
  }
  return { walletDaily, globalDaily };
}

// Each entry point constructs its own calldata. Callers supply the terms of an action on a registered event.
type RelayedCall = { data: Hex; simulate: () => Promise<unknown> };
type RelayKey = { ticketId: string; offerId: string };

function paymentAuthorization(validAfter: bigint, validBefore: bigint, signature: Hex) {
  const { r, s, yParity } = parseSignature(signature);
  return { validAfter, validBefore, v: 27 + yParity, r, s };
}
const types = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export async function tokenAuthorization(
  client: ChainClient, event: Deployment, buyer: Address, value: bigint, nonce: Hex, validAfter: bigint, validBefore: bigint,
) {
  const domain = { name: "tUSD8", version: "2", chainId: event.chainId, verifyingContract: event.token };
  const fields = [
    { name: "name", type: "string" }, { name: "version", type: "string" },
    { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" },
  ] as const;
  const separator = await client.readContract({ address: event.token, abi: authorizationAbi, functionName: "DOMAIN_SEPARATOR" });
  if (hashDomain({ domain: { ...domain, chainId: BigInt(event.chainId) }, types: { EIP712Domain: fields } }) !== separator) {
    throw new Error("This token does not expose the expected tUSD8 authorization domain");
  }
  const message = { from: buyer, to: event.address, value, validAfter, validBefore, nonce };
  return { domain, types: { ...types, EIP712Domain: fields }, primaryType: "ReceiveWithAuthorization" as const, message };
}

export class Relay {
  private busy = false;

  constructor(
    private readonly client: ChainClient,
    private readonly store: Store,
    private readonly account: LocalAccount,
    private readonly gasPriceCap: bigint,
    private readonly confirmations: number,
    private readonly limits: RelayLimits = relayLimits(),
  ) {}

  get address() { return this.account.address; }

  async authorize(event: Deployment, buyer: Address, ticketId: bigint, offerId: bigint) {
    const [block, [nonce, value, seller, validBefore]] = await Promise.all([
      this.client.getBlock({ blockTag: "latest" }),
      this.client.readContract({ ...contract(event), functionName: "resaleAuthorization", args: [ticketId, offerId, buyer] }),
    ]);
    return { ...await tokenAuthorization(this.client, event, buyer, value, nonce, block.timestamp - 1n, validBefore), seller };
  }

  /** Typed data for a primary purchase that the buyer signs and the relayer submits. */
  async authorizePrimary(event: Deployment, buyer: Address, tierId: bigint, purchaseId: Hex) {
    const target = contract(event);
    const [block, [nonce, value], saleClose] = await Promise.all([
      this.client.getBlock({ blockTag: "latest" }),
      this.client.readContract({ ...target, functionName: "primaryAuthorization", args: [tierId, buyer, purchaseId] }),
      this.client.readContract({ ...target, functionName: "saleClose" }),
    ]);
    const deadline = block.timestamp + PRIMARY_AUTHORIZATION_SECONDS;
    const validBefore = deadline < saleClose ? deadline : saleClose;
    if (validBefore <= block.timestamp) throw new RelayRefusal(409, "Primary sale is closed");
    return tokenAuthorization(this.client, event, buyer, value, nonce, block.timestamp - 1n, validBefore);
  }

  submit(event: Deployment, buyer: Address, ticketId: bigint, offerId: bigint, validAfter: bigint, validBefore: bigint, signature: Hex) {
    const functionName = "acceptOfferWithAuthorization";
    const args = [ticketId, offerId, buyer, paymentAuthorization(validAfter, validBefore, signature)] as const;
    return this.relay(event, buyer, { ticketId: String(ticketId), offerId: String(offerId) }, {
      data: encodeFunctionData({ abi: seatRelistAbi, functionName, args }),
      simulate: () => this.client.simulateContract({ ...contract(event), account: this.account.address, functionName, args }),
    });
  }

  submitPrimary(event: Deployment, buyer: Address, tierId: bigint, purchaseId: Hex, validAfter: bigint, validBefore: bigint, signature: Hex) {
    const functionName = "buyPrimaryWithAuthorization";
    const args = [tierId, purchaseId, buyer, paymentAuthorization(validAfter, validBefore, signature)] as const;
    // Primary jobs share the relay journal. The purchase ID makes a retry return the first transaction.
    return this.relay(event, buyer, { ticketId: `primary:${tierId}`, offerId: purchaseId.toLowerCase() }, {
      data: encodeFunctionData({ abi: seatRelistAbi, functionName, args }),
      simulate: () => this.client.simulateContract({ ...contract(event), account: this.account.address, functionName, args }),
    });
  }

  async submitRefund(event: Deployment, holder: Address, ticketId: bigint) {
    if ((event.version ?? 1) < 6) throw new RelayRefusal(409, "Sponsored refunds require a version 6 event");
    const target = contract(event);
    const args = [ticketId] as const;
    const { number: blockNumber } = await this.client.getBlock({ blockTag: "latest" });
    const [ticket, cancelled] = await Promise.all([
      this.client.readContract({ ...target, blockNumber, functionName: "getTicket", args }),
      this.client.readContract({ ...target, blockNumber, functionName: "cancelled" }),
    ]);
    if (!sameAddress(ticket.holder, holder)) throw new RelayRefusal(403, "Sign in as the current holder to sponsor this refund");
    if (!cancelled) throw new RelayRefusal(409, "There is no claimable refund for this ticket", "RefundUnavailable");
    const functionName = "claimRefund";
    return this.relay(event, holder, { ticketId: `refund:${ticketId}`, offerId: "" }, {
      data: encodeFunctionData({ abi: seatRelistAbi, functionName, args }),
      simulate: () => this.client.simulateContract({ ...target, account: this.account.address, functionName, args }),
    }, () => this.client.readContract({ ...target, functionName: "refundClaimed", args }));
  }

  submitStandbyRevocation(
    event: Deployment, args: readonly [bigint, Address, Hash, Hash, bigint, Hex], checkOrder: () => Promise<boolean>,
  ) {
    if ((event.version ?? 1) < 6) throw new RelayRefusal(409, "Sponsored standby revocation requires a version 6 event");
    const [tierId, buyer, , nonce] = args;
    const functionName = "revokeStandbyWithAuthorization";
    return this.relay(event, buyer, { ticketId: `revoke-standby:${tierId}`, offerId: nonce }, {
      data: encodeFunctionData({ abi: seatRelistAbi, functionName, args }),
      simulate: () => this.client.simulateContract({ ...contract(event), account: this.account.address, functionName, args }),
    }, checkOrder);
  }

  private relay(event: Deployment, buyer: Address, key: RelayKey, call: RelayedCall): Promise<Hash>;
  private relay(event: Deployment, buyer: Address, key: RelayKey, call: RelayedCall, completed: () => Promise<boolean>): Promise<Hash | null>;
  private async relay(event: Deployment, buyer: Address, key: RelayKey, call: RelayedCall, completed?: () => Promise<boolean>) {
    if (this.busy) throw new RelayRefusal(503, "Relayer is processing another request. Try again shortly.");
    this.busy = true;
    try {
      const previous = this.store.relayJob(event.address, key.ticketId, key.offerId);
      if (previous && !sameAddress(previous.buyer, buyer)) throw new RelayRefusal(409, "This request belongs to another wallet");
      const pending = this.store.pendingRelay(this.account.address);
      if (pending) await this.reconcile(pending);
      const stored = this.store.relayJob(event.address, key.ticketId, key.offerId);
      if (stored && (stored.outcome === null || stored.outcome === "success")) return stored.hash;
      if (await completed?.()) return null;
      if (this.store.pendingRelay(this.account.address)) throw new RelayRefusal(503, "Relayer is waiting for a previous transaction. Try again shortly.");
      const since = Date.now() - DAY;
      if (this.store.relayCount(since, buyer) >= this.limits.walletDaily) {
        throw new RelayRefusal(429, "This wallet reached today's limit for gas-free transactions. Pay the network fee yourself or try again tomorrow.");
      }
      if (this.store.relayCount(since) >= this.limits.globalDaily) {
        throw new RelayRefusal(429, "Gas-free transactions reached today's limit. Pay the network fee yourself or try again tomorrow.");
      }

      // Simulate before signing so the relayer never pays gas for a call that would revert.
      await call.simulate();
      const { data } = call;
      const [estimated, gasPrice, nonce, balance] = await Promise.all([
        this.client.estimateGas({ to: event.address, account: this.account.address, data }),
        this.client.getGasPrice(),
        this.client.getTransactionCount({ address: this.account.address, blockTag: "pending" }),
        this.client.getBalance({ address: this.account.address }),
      ]);
      const gas = estimated * 120n / 100n;
      if (gasPrice > this.gasPriceCap || balance < gas * gasPrice) throw new RelayRefusal(503, "Relayer gas is temporarily unavailable. Pay the network fee yourself or try again later.");
      const raw = await this.account.signTransaction({ type: "legacy", chainId: event.chainId, nonce, to: event.address, data, gas, gasPrice });
      const hash = keccak256(raw);
      this.store.saveRelay({ event: event.address, ...key, buyer, signer: this.account.address, nonce, hash, raw });
      await this.broadcast(raw);
      return hash;
    } finally {
      this.busy = false;
    }
  }

  async tick() {
    if (this.busy) return;
    const pending = this.store.pendingRelay(this.account.address);
    if (!pending) return;
    this.busy = true;
    try {
      await this.reconcile(pending);
    } finally {
      this.busy = false;
    }
  }

  private async reconcile(job: RelayJob) {
    const block = await this.client.getBlock({ blockTag: "latest" });
    const confirmed = block.number - BigInt(this.confirmations - 1);
    if (confirmed < 0n) return;
    try {
      const receipt = await this.client.getTransactionReceipt({ hash: job.hash });
      if (receipt.blockNumber <= confirmed) this.store.resolveRelay(job.hash, receipt.status);
      return;
    } catch (error) {
      if (!(error instanceof TransactionReceiptNotFoundError)) throw error;
    }
    const nonce = await this.client.getTransactionCount({ address: job.signer, blockNumber: confirmed });
    if (nonce > job.nonce) this.store.resolveRelay(job.hash, "nonce-used");
    else await this.broadcast(job.raw);
  }

  private async broadcast(raw: Hex) {
    // Transport errors leave the signed transaction available for reconciliation.
    await this.client.sendRawTransaction({ serializedTransaction: raw }).catch(() => undefined);
  }
}
