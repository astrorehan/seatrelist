import { createHash, randomBytes } from "node:crypto";
import type { ChainClient } from "./chain.js";
import type { Store } from "./store.js";
import { encodeFunctionData, hashMessage, isHex, numberToHex, padHex, parseAbi, verifyMessage, type Address, type Hex } from "viem";
import { createSiweMessage, generateSiweNonce } from "viem/siwe";

const FIVE_MINUTES = 5 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const MAX_WALLET_SIGNATURE_BYTES = 2_048;
const erc1271Abi = parseAbi(["function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)"]);
const erc1271MagicWord = padHex("0x1626ba7e", { dir: "right", size: 32 });

const sessionId = (token: string) => createHash("sha256").update(token).digest("hex");

export function walletSignature(input: unknown) {
  if (typeof input === "string" && input.length > 2 + 2 * MAX_WALLET_SIGNATURE_BYTES) {
    throw new Error(`Wallet signature exceeds the ${MAX_WALLET_SIGNATURE_BYTES}-byte limit`);
  }
  if (typeof input !== "string" || !isHex(input, { even: true })) throw new Error("Expected a wallet signature in hex bytes");
  return input;
}

export class Auth {
  constructor(
    private readonly origin: URL,
    private readonly client: Pick<ChainClient, "chain" | "request">,
    private readonly store: Store,
  ) {}

  issue(buyer: Address) {
    const now = Date.now();
    const nonce = generateSiweNonce();
    const expiresAt = now + FIVE_MINUTES;
    const message = createSiweMessage({
      address: buyer,
      domain: this.origin.host,
      scheme: this.origin.protocol.slice(0, -1),
      uri: this.origin.origin,
      version: "1",
      chainId: this.client.chain.id,
      nonce,
      statement: "Sign in to the SeatRelist waitlist.",
      issuedAt: new Date(now),
      expirationTime: new Date(expiresAt),
    });
    this.store.saveLogin(nonce, this.origin.origin, buyer, message, expiresAt);
    return { nonce, message, expiresAt };
  }

  async verify(nonce: unknown, signature: Hex) {
    if (typeof nonce !== "string") return null;
    const challenge = this.store.login(nonce, this.origin.origin);
    if (!challenge?.message) return null;
    const valid = await this.validSignature(challenge.buyer, challenge.message, signature);
    if (!valid || !this.store.consumeChallenge(nonce, this.origin.origin)) return null;
    const now = Date.now();
    const token = randomBytes(32).toString("base64url");
    this.store.saveLogin(sessionId(token), this.origin.origin, challenge.buyer, null, now + ONE_HOUR);
    return { token, address: challenge.buyer, expiresAt: now + ONE_HOUR };
  }

  private async validSignature(buyer: Address, message: string, signature: Hex) {
    const options = { retryCount: 0, signal: AbortSignal.timeout(8_000) };
    const code = await this.client.request({ method: "eth_getCode", params: [buyer, "latest"] }, options);
    if (code === "0x") {
      return signature.length === 132 && await verifyMessage({ address: buyer, message, signature }).catch(() => false);
    }
    const data = encodeFunctionData({ abi: erc1271Abi, args: [hashMessage(message), signature] });
    // A direct RPC call keeps validation on the configured chain and bounds wallet execution.
    const result = await this.client.request({
      method: "eth_call", params: [{ to: buyer, data, gas: numberToHex(1_000_000) }, "latest"],
    }, options).catch(() => undefined);
    options.signal.throwIfAborted();
    return result?.slice(0, 66).toLowerCase() === erc1271MagicWord;
  }

  bearer(header: string | undefined) {
    const match = /^Bearer ([\w-]+)$/.exec(header ?? "");
    if (!match) return null;
    const session = this.store.login(sessionId(match[1]), this.origin.origin);
    return session?.message === null ? session.buyer : null;
  }
}
