import {
  TransactionReceiptNotFoundError, encodeFunctionData, hashDomain, keccak256, parseAbi, parseSignature,
  type Address, type Hex, type LocalAccount,
} from "viem";
import { contract, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import type { RelayJob, Store } from "./store.js";

const authorizationAbi = parseAbi(["function DOMAIN_SEPARATOR() view returns (bytes32)"]);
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
  ) {}

  async authorize(event: Deployment, buyer: Address, ticketId: bigint, offerId: bigint) {
    const [block, [nonce, value, seller, validBefore]] = await Promise.all([
      this.client.getBlock({ blockTag: "latest" }),
      this.client.readContract({ ...contract(event), functionName: "resaleAuthorization", args: [ticketId, offerId, buyer] }),
    ]);
    return { ...await tokenAuthorization(this.client, event, buyer, value, nonce, block.timestamp - 1n, validBefore), seller };
  }

  async submit(event: Deployment, buyer: Address, ticketId: bigint, offerId: bigint, validAfter: bigint, validBefore: bigint, signature: Hex) {
    if (this.busy) throw new Error("Relayer is processing another request. Try again shortly.");
    this.busy = true;
    try {
      const previous = this.store.relayJob(event.address, String(ticketId), String(offerId));
      if (previous && !sameAddress(previous.buyer, buyer)) throw new Error("This offer belongs to another wallet");
      const pending = this.store.pendingRelay(this.account.address);
      if (pending) await this.reconcile(pending);
      const stored = this.store.relayJob(event.address, String(ticketId), String(offerId));
      if (stored && (stored.outcome === null || stored.outcome === "success")) return stored.hash;
      if (this.store.pendingRelay(this.account.address)) throw new Error("Relayer is waiting for a previous transaction");

      const { r, s, yParity } = parseSignature(signature);
      const args = [ticketId, offerId, buyer, { validAfter, validBefore, v: 27 + yParity, r, s }] as const;
      const target = contract(event);
      await this.client.simulateContract({ ...target, account: this.account.address, functionName: "acceptOfferWithAuthorization", args });
      const data = encodeFunctionData({ abi: seatRelistAbi, functionName: "acceptOfferWithAuthorization", args });
      const [estimated, gasPrice, nonce, balance] = await Promise.all([
        this.client.estimateGas({ to: event.address, account: this.account.address, data }),
        this.client.getGasPrice(),
        this.client.getTransactionCount({ address: this.account.address, blockTag: "pending" }),
        this.client.getBalance({ address: this.account.address }),
      ]);
      const gas = estimated * 120n / 100n;
      if (gasPrice > this.gasPriceCap || balance < gas * gasPrice) throw new Error("Relayer gas is temporarily unavailable");
      const raw = await this.account.signTransaction({ type: "legacy", chainId: event.chainId, nonce, to: event.address, data, gas, gasPrice });
      const hash = keccak256(raw);
      this.store.saveRelay({
        event: event.address, ticketId: String(ticketId), offerId: String(offerId), buyer,
        signer: this.account.address, nonce, hash, raw,
      });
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
