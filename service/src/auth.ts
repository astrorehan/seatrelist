import { createHash, randomBytes } from "node:crypto";
import type { Store } from "./store.js";
import { isHex, verifyMessage, type Address } from "viem";
import { createSiweMessage, generateSiweNonce } from "viem/siwe";

const FIVE_MINUTES = 5 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

const sessionId = (token: string) => createHash("sha256").update(token).digest("hex");

export class Auth {
  constructor(private readonly origin: URL, private readonly chainId: number, private readonly store: Store) {}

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
      chainId: this.chainId,
      nonce,
      statement: "Sign in to the SeatRelist waitlist.",
      issuedAt: new Date(now),
      expirationTime: new Date(expiresAt),
    });
    this.store.saveLogin(nonce, this.origin.origin, buyer, message, expiresAt);
    return { nonce, message, expiresAt };
  }

  async verify(nonce: unknown, signature: unknown) {
    if (typeof nonce !== "string" || typeof signature !== "string" || !isHex(signature) || signature.length !== 132) {
      return null;
    }
    const challenge = this.store.login(nonce, this.origin.origin);
    if (!challenge?.message) return null;
    const valid = await verifyMessage({ address: challenge.buyer, message: challenge.message, signature })
      .catch(() => false);
    if (!valid || !this.store.consumeChallenge(nonce, this.origin.origin)) return null;
    const now = Date.now();
    const token = randomBytes(32).toString("base64url");
    this.store.saveLogin(sessionId(token), this.origin.origin, challenge.buyer, null, now + ONE_HOUR);
    return { token, address: challenge.buyer, expiresAt: now + ONE_HOUR };
  }

  bearer(header: string | undefined) {
    const match = /^Bearer ([\w-]+)$/.exec(header ?? "");
    if (!match) return null;
    const session = this.store.login(sessionId(match[1]), this.origin.origin);
    return session?.message === null ? session.buyer : null;
  }
}
