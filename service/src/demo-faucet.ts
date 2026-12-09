import { createHmac } from "node:crypto";
import {
  TransactionReceiptNotFoundError, encodeFunctionData, erc20Abi, formatUnits, keccak256, parseUnits, type Address, type Hash, type Hex, type LocalAccount,
} from "viem";
import type { ChainClient } from "./chain.js";
import { setting } from "./config.js";
import type { Store } from "./store.js";

const DAY = 86_400_000;

/** A grant request the faucet declines. The API returns the message and status to the visitor. */
export class FaucetRefusal extends Error {
  constructor(readonly status: 400 | 409 | 429 | 503, message: string) { super(message); }
}

export interface FaucetLimits {
  /** Demo wallets one network address can fund in 24 hours. */
  clientDaily: number;
  /** Demo wallets everyone together can fund in 24 hours. */
  globalDaily: number;
}

export function faucetLimits(read = setting): FaucetLimits {
  const clientDaily = Number(read("SEATRELIST_FAUCET_CLIENT_DAILY") ?? "3");
  const globalDaily = Number(read("SEATRELIST_FAUCET_DAILY") ?? "150");
  if (![clientDaily, globalDaily].every((limit) => Number.isSafeInteger(limit) && limit >= 1 && limit <= 10_000) ||
      clientDaily > globalDaily) {
    throw new Error("Faucet limits must be whole numbers from 1 to 10000, with the client limit at most the daily limit");
  }
  return { clientDaily, globalDaily };
}

/**
 * Funds browser demo wallets with one ticket's worth of the payment token. The faucet sends only to fresh wallets
 * (no transactions, less than the grant in tokens) and never sends native gas: the demo wallet only signs.
 */
export class DemoFaucet {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly client: ChainClient,
    private readonly store: Store,
    private readonly account: LocalAccount,
    private readonly token: Address,
    readonly amount = parseUnits("0.01", 6),
    private readonly limits: FaucetLimits = faucetLimits(),
    private readonly gasPriceCap = 50_000_000_000n,
  ) {}

  get address() { return this.account.address; }

  /** Hash the network address with a key derived from the faucet secret so stored values cannot be reversed. */
  clientId(networkAddress: string) {
    return createHmac("sha256", keccak256(new TextEncoder().encode(this.account.address + ":demo-client")))
      .update(networkAddress.trim().toLowerCase()).digest("hex");
  }

  async status() {
    const since = Date.now() - DAY;
    const [balance, gas] = await Promise.all([
      this.client.readContract({ address: this.token, abi: erc20Abi, functionName: "balanceOf", args: [this.account.address] }),
      this.client.getBalance({ address: this.account.address }),
    ]);
    const remaining = Math.max(0, this.limits.globalDaily - this.store.demoGrantCount(since));
    return {
      amount: formatUnits(this.amount, 6), faucet: this.account.address,
      grantsLeftToday: remaining, grantsToday: this.limits.globalDaily - remaining, funded: balance >= this.amount && gas > 0n,
    };
  }

  /** Fund one demo wallet. Repeating the request for the same wallet returns its original grant. */
  fund(wallet: Address, networkAddress: string): Promise<{ hash: Hash; amount: string; repeated: boolean }> {
    const run = this.queue.then(() => this.grant(wallet, networkAddress));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async grant(wallet: Address, networkAddress: string) {
    const amount = formatUnits(this.amount, 6);
    const previous = this.store.demoGrant(wallet);
    if (previous) {
      await this.rebroadcast(previous.hash, previous.raw);
      return { hash: previous.hash, amount, repeated: true };
    }
    const client = this.clientId(networkAddress);
    const since = Date.now() - DAY;
    if (this.store.demoGrantCount(since, client) >= this.limits.clientDaily) {
      throw new FaucetRefusal(429, "This network already funded today's demo wallets. Use your own testnet wallet or try again tomorrow.");
    }
    if (this.store.demoGrantCount(since) >= this.limits.globalDaily) {
      throw new FaucetRefusal(429, "Demo wallets reached today's limit. Use your own testnet wallet or try again tomorrow.");
    }
    const [activity, balance] = await Promise.all([
      this.client.getTransactionCount({ address: wallet }),
      this.client.readContract({ address: this.token, abi: erc20Abi, functionName: "balanceOf", args: [wallet] }),
    ]);
    if (activity > 0 || balance >= this.amount) {
      throw new FaucetRefusal(409, "Demo funds go only to a new demo wallet. This wallet already has funds or activity.");
    }
    const [gasPrice, faucetTokens, faucetGas] = await Promise.all([
      this.client.getGasPrice(),
      this.client.readContract({ address: this.token, abi: erc20Abi, functionName: "balanceOf", args: [this.account.address] }),
      this.client.getBalance({ address: this.account.address }),
    ]);
    const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [wallet, this.amount] });
    const gas = await this.client.estimateGas({ account: this.account.address, to: this.token, data })
      .catch(() => { throw new FaucetRefusal(503, "The demo faucet is empty. Use your own testnet wallet or try again later."); });
    if (faucetTokens < this.amount || gasPrice > this.gasPriceCap || faucetGas < gas * gasPrice * 2n) {
      throw new FaucetRefusal(503, "The demo faucet is empty. Use your own testnet wallet or try again later.");
    }
    const nonce = await this.client.getTransactionCount({ address: this.account.address, blockTag: "pending" });
    const raw = await this.account.signTransaction({
      chainId: this.client.chain.id, type: "legacy", to: this.token, data, nonce: nonce, gas: gas * 12n / 10n, gasPrice,
    });
    const hash = keccak256(raw);
    this.store.saveDemoGrant({ wallet, client, hash, raw, createdAt: Date.now() });
    await this.client.sendRawTransaction({ serializedTransaction: raw });
    // Wait for inclusion so the next grant reads the faucet's next nonce from the chain.
    await this.client.waitForTransactionReceipt({ hash, pollingInterval: 500, timeout: 30_000 }).catch(() => undefined);
    return { hash, amount, repeated: false };
  }

  private async rebroadcast(hash: Hash, raw: Hex) {
    try {
      await this.client.getTransactionReceipt({ hash });
    } catch (error) {
      if (!(error instanceof TransactionReceiptNotFoundError)) return;
      if (await this.client.getTransaction({ hash }).catch(() => null)) return;
      await this.client.sendRawTransaction({ serializedTransaction: raw }).catch(() => undefined);
    }
  }
}

/** Read-only JSON-RPC methods a demo wallet may forward through the service. */
export const DEMO_READ_METHODS = new Set([
  "eth_blockNumber", "eth_call", "eth_chainId", "eth_estimateGas", "eth_gasPrice", "eth_getBalance", "eth_getCode",
  "eth_getTransactionByHash", "eth_getTransactionCount", "eth_getTransactionReceipt",
]);
