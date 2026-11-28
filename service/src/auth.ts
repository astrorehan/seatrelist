import { randomBytes } from "node:crypto";
import { isHex, verifyMessage, type Address } from "viem";
import { createSiweMessage, generateSiweNonce } from "viem/siwe";

const FIVE_MINUTES = 5 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

interface Challenge {
  address: Address;
  message: string;
  expiresAt: number;
}

export class Auth {
  private readonly challenges = new Map<string, Challenge>();
  private readonly sessions = new Map<string, { address: Address; expiresAt: number }>();

  constructor(private readonly origin: URL, private readonly chainId: number) {}

  issue(buyer: Address) {
    const now = Date.now();
    for (const [nonce, challenge] of this.challenges) if (challenge.expiresAt <= now) this.challenges.delete(nonce);
    if (this.challenges.size >= 2_000) throw new Error("Too many outstanding challenges");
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
    this.challenges.set(nonce, { address: buyer, message, expiresAt });
    return { nonce, message, expiresAt };
  }

  async verify(nonce: unknown, signature: unknown) {
    if (typeof nonce !== "string" || typeof signature !== "string" || !isHex(signature) || signature.length !== 132) {
      return null;
    }
    const challenge = this.challenges.get(nonce);
    if (!challenge || challenge.expiresAt <= Date.now()) return null;
    const valid = await verifyMessage({ address: challenge.address, message: challenge.message, signature })
      .catch(() => false);
    if (!valid || this.challenges.get(nonce) !== challenge || challenge.expiresAt <= Date.now()) return null;
    this.challenges.delete(nonce);
    const now = Date.now();
    for (const [token, session] of this.sessions) if (session.expiresAt <= now) this.sessions.delete(token);
    if (this.sessions.size >= 5_000) throw new Error("Too many active sessions");
    const token = randomBytes(32).toString("base64url");
    this.sessions.set(token, { address: challenge.address, expiresAt: now + ONE_HOUR });
    return { token, address: challenge.address, expiresAt: now + ONE_HOUR };
  }

  bearer(header: string | undefined) {
    const match = /^Bearer ([\w-]+)$/.exec(header ?? "");
    if (!match) return null;
    const session = this.sessions.get(match[1]);
    if (!session || session.expiresAt <= Date.now()) return null;
    return session.address;
  }
}
