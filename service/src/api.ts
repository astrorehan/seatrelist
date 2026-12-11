import { setting } from "./config.js";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import {
  BaseError, ContractFunctionRevertedError, TransactionReceiptNotFoundError,
  encodeFunctionData, erc20Abi, formatEther, isHash, isHex, keccak256, verifyTypedData, zeroAddress, type Address, type Hash,
} from "viem";
import { generatePrivateKey } from "viem/accounts";
import { agentOrderReference, agentOrderSalt, agentRequestId, type AgentOrderProof, type SignedAgentRequest } from "./agent-checkout.js";
import { authenticateAgent, type AgentProofSource } from "./agent-verification.js";
import { Auth, walletSignature } from "./auth.js";
import { renderAppPage, renderDocsPage } from "./product-header.js";
import { serveMcp } from "./mcp.js";
import { AEVUM_CHAIN_ID, AEVUM_RPC, address, contract, escrowDeadline, eventDetails, eventSnapshot, eventState, hasOnchainWaitlist, json, sameAddress, uint, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import { eventRoles, gatesFor, importRows, prepareWaitlistImport, ticketImportRows, verifiedEvent } from "./organizer.js";
import { Projection, type QueueStatus } from "./projection.js";
import { pushSubscription, type Push } from "./push.js";
import { enrollmentReceipt, queueAuditSigner } from "./queue-audit.js";
import { RelayRefusal, tokenAuthorization, type Relay } from "./relay.js";
import { boardView } from "./board.js";
import { SCALPER, ScalperLab, attacks, isAttack } from "./scalper-lab.js";
import { DEMO_READ_METHODS, FaucetRefusal, type DemoFaucet } from "./demo-faucet.js";
import { buildReport, inspectReceipt, reportCsv } from "./report.js";
import type { Store } from "./store.js";
import { walletTicketsWithAgents } from "./tickets.js";
import { parseEventSetup, prepareCheckIn, prepareDeployment } from "./transactions.js";
import type { Worker } from "./worker.js";

class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message); }
}

const contractErrors: Record<string, string> = {
  InvalidTicket: "This ticket does not exist in the selected event",
  InvalidCheckInPermit: "This permit is expired or does not match the current holder, event, or gate",
  CheckInClosed: "The check-in window is closed",
  AlreadyCheckedIn: "This ticket has already been checked in",
  TicketAlreadyListed: "This ticket is already listed",
  TierStillAvailable: "Resale opens when this category sells out",
  ActiveOfferExists: "This listing has an active offer",
  OfferUnavailable: "The offer is expired or already used",
  Unauthorized: "The connected wallet cannot perform this action",
  SoldOut: "A ticket category has insufficient remaining capacity",
  PrimarySaleClosed: "Primary sale is closed",
  InvalidImportSize: "Provide 1 to 50 tickets per batch",
  ImportAlreadyIssued: "This batch of replacement tickets has already been issued",
  ResaleClosed: "Resale is closed",
  EventIsCancelled: "This event was cancelled",
  CancellationClosed: "The cancellation deadline has passed",
  AttendeesAlreadyAdmitted: "Cancellation closed after the first attendee checked in",
  RefundUnavailable: "There is no claimable refund for this ticket",
  InvalidStandbyRevocation: "The revocation signature is invalid or the standby order is no longer active",
  InvitationRequired: "This waitlist requires an organizer invitation",
  StaleWaitlistEntry: "The waitlist entry changed. Check status and try again.",
  InvalidWaitlistAuthorization: "The waitlist signature is invalid or expired. Sign a new request.",
  ERC20InsufficientAllowance: "The treasury must approve the full refund amount",
  ERC20InsufficientBalance: "The treasury needs enough tUSD8 to fund every refund",
};

const html = "text/html; charset=utf-8";
const css = "text/css; charset=utf-8";
const script = "text/javascript; charset=utf-8";
const svg = "image/svg+xml";
const staticFiles = new Map<string, [string, string]>([
  ["/", ["index.html", html]],
  ["/app", ["app.html", html]],
  ["/app/", ["app.html", html]],
  ["/docs", ["docs.html", html]],
  ["/docs/", ["docs.html", html]],
  ["/docs.css", ["docs.css", css]],
  ["/docs.js", ["docs.js", script]],
  ["/styles.css", ["styles.css", css]],
  ["/landing.css", ["landing.css", css]],
  ["/landing.js", ["landing.js", script]],
  ["/product.css", ["product.css", css]],
  ["/navigation.css", ["navigation.css", css]],
  ["/navigation.js", ["navigation.js", script]],
  ["/theme.js", ["theme.js", script]],
  ["/hints.js", ["hints.js", script]],
  ["/app.js", ["app.js", script]],
  ["/replay.js", ["replay.js", script]],
  ["/scalper-lab.js", ["scalper-lab.js", script]],
  ["/board", ["board.html", html]],
  ["/board.js", ["board.js", script]],
  ["/board.css", ["board.css", css]],
  ["/checkout.js", ["checkout.js", script]],
  ["/poster.js", ["poster.js", script]],
  ["/organizer.js", ["organizer.js", script]],
  ["/sw.js", ["sw.js", script]],
  ["/manifest.webmanifest", ["manifest.webmanifest", "application/manifest+json"]],
  ["/qr.js", ["../../dist/service/public/qr.js", script]],
  ["/standby.js", ["../../dist/service/public/standby.js", script]],
  ["/demo-wallet.js", ["../../dist/service/public/demo-wallet.js", script]],
  ["/assets/seatrelist.svg", ["assets/seatrelist.svg", svg]],
  ["/assets/seatrelist.png", ["assets/seatrelist.png", "image/png"]],
  ["/assets/standby-checkout.mp4", ["assets/standby-checkout.mp4", "video/mp4"]],
  ["/assets/seatrelay.svg", ["assets/seatrelist.svg", svg]],
  ["/assets/seatrelay.png", ["assets/seatrelist.png", "image/png"]],
  ["/assets/icons.svg", ["assets/icons.svg", svg]],
  ["/assets/grain.svg", ["assets/grain.svg", svg]],
  ["/assets/hero-sky.webp", ["assets/hero-sky.webp", "image/webp"]],
  ["/assets/footer-venue.webp", ["assets/footer-venue.webp", "image/webp"]],
  ["/assets/agent-field.webp", ["assets/agent-field.webp", "image/webp"]],
  ["/assets/agent-icons.svg", ["assets/agent-icons.svg", svg]],
  ["/assets/hermes-agent.png", ["assets/hermes-agent.png", "image/png"]],
  ["/assets/dots-agent.png", ["assets/dots-agent.png", "image/png"]],
  ["/assets/og-site.png", ["assets/og-site.png", "image/png"]],
  ["/assets/og-docs.png", ["assets/og-docs.png", "image/png"]],
  ["/assets/flow-field.webp", ["assets/flow-field.webp", "image/webp"]],
  ["/assets/gate-rays.webp", ["assets/gate-rays.webp", "image/webp"]],
  ["/assets/qday.svg", ["assets/qday.svg", svg]],
  ["/assets/qday-wordmark.svg", ["assets/qday-wordmark.svg", svg]],
  ["/assets/metamask.svg", ["assets/metamask.svg", svg]],
  ["/assets/usd8.png", ["assets/usd8.png", "image/png"]],
  ["/assets/rabby.png", ["assets/rabby.png", "image/png"]],
  ["/fonts/figtree.woff2", ["fonts/figtree.woff2", "font/woff2"]],
  ["/fonts/geist-mono.woff2", ["fonts/geist-mono.woff2", "font/woff2"]],
  ["/demo-proof.json", ["../../deployments/proof.json", "application/json; charset=utf-8"]],
  ["/standby-proof.json", ["../../deployments/standby-testnet.json", "application/json; charset=utf-8"]],
]);

async function readBody(request: IncomingMessage, limit = 8_192): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) throw new HttpError(413, "Request body too large");
    parts.push(bytes);
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(parts).toString("utf8") || "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "Expected a JSON object");
  }
}

function getBuyer(input: unknown) {
  try {
    const wallet = address(input);
    if (wallet !== zeroAddress) return wallet;
  } catch {}
  throw new HttpError(400, "Invalid wallet address");
}

function getUint(input: unknown) {
  try { return uint(input); } catch { throw new HttpError(400, "Invalid unsigned integer"); }
}

function getUint64(input: unknown) {
  const value = getUint(input);
  if (value >= 2n ** 64n) throw new HttpError(400, "Value exceeds uint64");
  return value;
}

function getTier(event: Deployment, input: unknown) {
  const tier = getUint(input);
  if (tier < 1n || tier > BigInt(event.categories.length)) throw new HttpError(404, "Unknown ticket category");
  return tier;
}

function send(response: ServerResponse, data: unknown, status = 200) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(json(data));
}

async function queueResponse(
  client: ChainClient, store: Store, event: Deployment, tierId: bigint, buyer: Address,
  status: QueueStatus, state: Awaited<ReturnType<typeof eventState>>,
) {
  if ((event.version ?? 1) < 3 || !status.entryId || !["waiting", "assigning", "reserved", "restricted"].includes(status.state)) return status;
  const order = store.standbyOrder(status.entryId);
  if (!order) return status;
  const { signature: _, ...terms } = order;
  const [nonce, amount, revoked] = await client.readContract({
    ...contract(event), blockNumber: state.block, functionName: "standbyAuthorization", args: [tierId, buyer, order.orderRef],
  });
  const stale = nonce !== order.nonce;
  const active = !revoked && !stale && state.time < BigInt(order.validBefore) && !state.cancelled;
  return { ...status, standby: { ...terms, amount, active, revoked: revoked && !stale, stale } };
}

async function cancellationState(client: ChainClient, event: Deployment, state: Awaited<ReturnType<typeof eventState>>) {
  const deadline = escrowDeadline(event, state);
  const hasAdmissions = (event.version ?? 1) >= 6 && await client.readContract({
    ...contract(event), blockNumber: state.block, functionName: "hasAdmissions",
  });
  const open = (event.version ?? 1) >= 2 && !state.cancelled && state.time < deadline && !hasAdmissions;
  return { deadline, hasAdmissions, open };
}

function requireVersion(event: Deployment, minimum: number) {
  if ((event.version ?? 1) < minimum) throw new HttpError(409, `This feature requires SeatRelist version ${minimum} or later`);
}

function getHash(input: unknown) {
  if (typeof input !== "string" || !isHash(input)) throw new HttpError(400, "Expected a 32-byte hex value");
  return input.toLowerCase() as `0x${string}`;
}

function getPaymentSignature(input: unknown) {
  if (typeof input !== "string" || input.length !== 132 || !isHex(input)) {
    throw new HttpError(400, "tUSD8 payment authorization requires a 65-byte ECDSA signature");
  }
  return input;
}

function validated<T>(read: () => T): T {
  try { return read(); } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Invalid request");
  }
}

function getPurchaseId(input: unknown) {
  if (typeof input !== "string" || !isHash(input) || /^0x0+$/.test(input)) throw new HttpError(400, "Purchase ID must be a nonzero bytes32");
  return input.toLowerCase() as `0x${string}`;
}

// Checks shared by wallet-paid and gas-free primary checkout. A settled purchase ID returns its ticket.
async function primaryCheckout(client: ChainClient, event: Deployment, buyer: Address, tierId: bigint, purchaseId: `0x${string}`) {
  const target = contract(event);
  const [tier, treasury, state, priorTicket] = await Promise.all([
    client.readContract({ ...target, functionName: "getTier", args: [tierId] }),
    client.readContract({ ...target, functionName: "treasury" }),
    eventState(client, event),
    client.readContract({ ...target, functionName: "primaryPurchaseTicket", args: [buyer, purchaseId] }),
  ]);
  if (priorTicket) return { tier, existingTicket: priorTicket };
  if (state.cancelled || state.time >= state.saleClose || tier.sold >= tier.capacity) {
    throw new HttpError(409, "Primary sale is closed or sold out");
  }
  if (sameAddress(treasury, buyer)) throw new HttpError(409, "Use an attendee wallet to buy tickets");
  return { tier, existingTicket: undefined };
}

async function prepare(client: ChainClient, event: Deployment, input: Record<string, unknown>) {
  const buyer = getBuyer(input.wallet);
  const target = contract(event);
  const requests: { to: Address; data: `0x${string}`; label: string; amount?: bigint }[] = [];

  async function approveIfNeeded(price: bigint) {
    const [allowance, balance] = await Promise.all([
      client.readContract({ address: event.token, abi: erc20Abi, functionName: "allowance", args: [buyer, event.address] }),
      client.readContract({ address: event.token, abi: erc20Abi, functionName: "balanceOf", args: [buyer] }),
    ]);
    if (balance < price) throw new HttpError(409, "Insufficient tUSD8 balance");
    if (allowance < price) requests.push({
      to: event.token,
      label: "Approve tUSD8",
      amount: price,
      data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [event.address, price] }),
    });
  }

  if (input.action === "buy") {
    const tierId = getTier(event, input.tierId);
    const purchaseId = getPurchaseId(input.purchaseId);
    const { tier, existingTicket } = await primaryCheckout(client, event, buyer, tierId, purchaseId);
    if (existingTicket) return { requests, existingTicket };
    await approveIfNeeded(tier.price);
    requests.push({
      to: event.address,
      label: "Buy primary ticket",
      data: encodeFunctionData({ abi: seatRelistAbi, functionName: "buyPrimary", args: [tierId, purchaseId] }),
    });
  } else if (input.action === "list" || input.action === "withdraw") {
    const ticketId = getUint(input.ticketId);
    const functionName = input.action === "list" ? "listForResale" : "withdrawListing";
    const args = functionName === "listForResale"
      ? [ticketId] as const
      : [ticketId, getUint(input.listingId)] as const;
    const data = encodeFunctionData({ abi: seatRelistAbi, functionName, args });
    await client.simulateContract({ ...target, account: buyer, functionName, args });
    requests.push({ to: event.address, label: input.action === "list" ? "List ticket" : "Withdraw listing", data });
  } else if (input.action === "accept") {
    const ticketId = getUint(input.ticketId);
    const offerId = getUint(input.offerId);
    const [[offer, active], ticket] = await Promise.all([
      client.readContract({ ...target, functionName: "getOffer", args: [ticketId] }),
      client.readContract({ ...target, functionName: "getTicket", args: [ticketId] }),
    ]);
    if (!active || offer.id !== offerId || !sameAddress(offer.buyer, buyer)) {
      throw new HttpError(409, "This wallet has no active offer for that ticket");
    }
    const tier = await client.readContract({ ...target, functionName: "getTier", args: [ticket.tierId] });
    await approveIfNeeded(tier.price);
    requests.push({
      to: event.address,
      label: "Pay and accept offer",
      data: encodeFunctionData({ abi: seatRelistAbi, functionName: "acceptOffer", args: [ticketId, offerId] }),
    });
  } else if (input.action === "check-in") {
    const signature = validated(() => walletSignature(input.signature));
    const args = [
      getUint(input.ticketId), getUint64(input.ownershipVersion), getBuyer(input.holder),
      getUint64(input.gateEpoch), getUint64(input.deadline), signature,
    ] as const;
    await client.simulateContract({ ...target, account: buyer, functionName: "checkIn", args });
    requests.push({
      to: event.address, label: "Complete check-in", data: encodeFunctionData({ abi: seatRelistAbi, functionName: "checkIn", args }),
    });
  } else if (input.action === "revoke-standby") {
    requireVersion(event, 3);
    const args = [getTier(event, input.tierId), getHash(input.orderRef), getHash(input.nonce)] as const;
    if ((event.version ?? 1) >= 6) {
      const { result } = await client.simulateContract({ ...target, account: buyer, functionName: "revokeStandby", args });
      if (result === 1) return { requests };
      if (result === 2) throw new HttpError(409, "This standby order is no longer current. Check your waitlist status and tickets.");
    }
    const data = encodeFunctionData({ abi: seatRelistAbi, functionName: "revokeStandby", args });
    requests.push({ to: event.address, label: "Revoke standby authorization", data });
  } else if (input.action === "refund") {
    requireVersion(event, 2);
    const args = [getUint(input.ticketId)] as const;
    await client.simulateContract({ ...target, account: buyer, functionName: "claimRefund", args });
    requests.push({ to: event.address, label: "Claim refund", data: encodeFunctionData({ abi: seatRelistAbi, functionName: "claimRefund", args }) });
  } else if (input.action === "import-tickets") {
    requireVersion(event, 4);
    const rows = validated(() => ticketImportRows(input.csv, event.categories));
    const { organizer, treasury } = await eventRoles(client, event);
    if (!sameAddress(buyer, organizer)) throw new HttpError(403, "Connect the organizer wallet");
    if (rows.some(({ holder }) => sameAddress(holder, treasury))) {
      throw new HttpError(400, "The treasury wallet cannot receive a replacement ticket");
    }
    const args = [rows] as const;
    const data = encodeFunctionData({ abi: seatRelistAbi, functionName: "importTickets", args });
    if ((event.version ?? 1) >= 5) {
      // The contract hashes abi.encode(rows), which is the calldata after the selector. Report a repeat batch
      // before the deposit checks, which would otherwise hide it behind a balance or allowance error.
      const batch = keccak256(`0x${data.slice(10)}`);
      if (await client.readContract({ ...target, functionName: "importIssued", args: [batch] })) {
        throw new HttpError(409, contractErrors.ImportAlreadyIssued, "ImportAlreadyIssued");
      }
      const prices = await Promise.all(event.categories.map((_, index) =>
        client.readContract({ ...target, functionName: "getTier", args: [BigInt(index + 1)] }).then(({ price }) => price)));
      await approveIfNeeded(rows.reduce((sum, { tierId }) => sum + prices[Number(tierId) - 1], 0n));
    }
    if (!requests.length) await client.simulateContract({ ...target, account: buyer, functionName: "importTickets", args });
    requests.push({ to: event.address, label: "Issue replacement tickets", data });
  } else if (input.action === "gate-role" || input.action === "queue-operator") {
    let data: `0x${string}`;
    const wallet = getBuyer(input.roleWallet);
    if (input.action === "gate-role") {
      if (typeof input.enabled !== "boolean") throw new HttpError(400, "Choose whether to enable this gate");
      data = encodeFunctionData({ abi: seatRelistAbi, functionName: "setGate", args: [wallet, input.enabled] });
    } else {
      data = encodeFunctionData({ abi: seatRelistAbi, functionName: "setQueueOperator", args: [wallet] });
    }
    await client.call({ account: buyer, to: event.address, data });
    requests.push({ to: event.address, label: "Update event roles", data });
  } else if (input.action === "fund-cancellation" || input.action === "cancel-event") {
    requireVersion(event, 2);
    const escrow = (event.version ?? 1) >= 5;
    if (escrow && input.action === "fund-cancellation") throw new HttpError(409, "This event already holds refunds in escrow");
    const [roles, state] = await Promise.all([eventRoles(client, event), eventState(client, event)]);
    const fundingOnly = input.action === "fund-cancellation";
    if (!sameAddress(buyer, fundingOnly ? roles.treasury : roles.organizer)) throw new HttpError(403, "Connect the authorized wallet");
    const cancellation = await cancellationState(client, event, state);
    if (!cancellation.open) {
      const code = state.cancelled ? "EventIsCancelled" : state.time >= cancellation.deadline ? "CancellationClosed" : "AttendeesAlreadyAdmitted";
      throw new HttpError(409, contractErrors[code], code);
    }
    if (!escrow && sameAddress(buyer, roles.treasury)) {
      const amount = await client.readContract({ ...target, blockNumber: state.block, functionName: "refundableAmount" });
      if (amount > 0n) await approveIfNeeded(amount);
    }
    if (!fundingOnly) {
      const data = encodeFunctionData({ abi: seatRelistAbi, functionName: "cancelEvent" });
      if (!requests.length) await client.simulateContract({ ...target, account: buyer, functionName: "cancelEvent" });
      requests.push({ to: event.address, label: escrow ? "Cancel event and open refunds" : "Cancel event and fund refunds", data });
    }
  } else if (input.action === "release-proceeds") {
    requireVersion(event, 5);
    const [state, held] = await Promise.all([
      eventState(client, event), client.readContract({ ...target, functionName: "refundableAmount" }),
    ]);
    if (state.cancelled) throw new HttpError(409, "A cancelled event keeps its escrow for refunds");
    if (state.time < escrowDeadline(event, state)) {
      throw new HttpError(409, (event.version ?? 1) >= 6 ? "Proceeds release when check-in closes" : "Proceeds release when check-in opens");
    }
    if (held === 0n) throw new HttpError(409, "There are no proceeds to release");
    await client.simulateContract({ ...target, account: buyer, functionName: "releaseProceeds" });
    requests.push({
      to: event.address, label: "Release proceeds", data: encodeFunctionData({ abi: seatRelistAbi, functionName: "releaseProceeds" }),
    });
  } else throw new HttpError(400, "Unknown checkout action");
  if ((input.action === "buy" || input.action === "accept") && requests.length === 1) {
    await client.call({ account: buyer, to: event.address, data: requests[0].data });
  }
  return { requests };
}

interface Services {
  showcaseReturns?: import("./showcase-returns.js").ShowcaseReturns;
  worker?: Worker;
  relay?: Relay;
  push?: Push;
  confirmations?: number;
  legacyOrigin?: URL;
  agentRegistry?: Address;
  demoFaucet?: DemoFaucet;
  wakeEvent?(event: Deployment): Promise<void>;
}

// The hosted desk reaches the Worker through a Vercel rewrite, which forwards the visitor in X-Forwarded-For.
function networkAddress(request: IncomingMessage) {
  const forwarded = request.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  const real = request.headers["x-real-ip"];
  const cloudflare = request.headers["cf-connecting-ip"];
  return first || (Array.isArray(real) ? real[0] : real) || (Array.isArray(cloudflare) ? cloudflare[0] : cloudflare) ||
    request.socket.remoteAddress || "unknown";
}

const waitlistTypes = {
  EIP712Domain: [
    { name: "name", type: "string" }, { name: "version", type: "string" },
    { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" },
  ],
  WaitlistUpdate: [
    { name: "tierId", type: "uint256" }, { name: "buyer", type: "address" }, { name: "join", type: "bool" },
    { name: "entryId", type: "uint64" }, { name: "deadline", type: "uint64" },
  ],
} as const;
const WAITLIST_SIGNATURE_SECONDS = 120n;
const STANDBY_REVOCATION_SECONDS = 300n;
const standbyRevocationTypes = {
  EIP712Domain: waitlistTypes.EIP712Domain,
  StandbyRevocation: [
    { name: "tierId", type: "uint256" }, { name: "buyer", type: "address" },
    { name: "orderRef", type: "bytes32" }, { name: "nonce", type: "bytes32" }, { name: "deadline", type: "uint64" },
  ],
} as const;

export function api(client: ChainClient, store: Store, deployments: Deployment[], origin: URL, services: Services = {}) {
  const auditSigner = queueAuditSigner(store.queueAuditKey(generatePrivateKey));
  const primaryAuth = new Auth(origin, client, store);
  const legacyOrigin = services.legacyOrigin;
  const legacy = legacyOrigin && { origin: legacyOrigin, auth: new Auth(legacyOrigin, client, store) };
  const allowedOrganizers = (setting("SEATRELIST_ORGANIZERS") ?? "").split(",").filter(Boolean).map((wallet) => getBuyer(wallet.trim()));
  const cachedStates = new Map<Address, { until: number; value: ReturnType<typeof eventState> }>();
  const agentRegistry = services.agentRegistry;
  const scalperLab = new ScalperLab(client, store);
  const agentProofs: AgentProofSource | undefined = agentRegistry && {
    registry: agentRegistry, find: (orderRef) => store.agentOrder(orderRef),
  };

  function lifecycle(event: Deployment) {
    const cached = cachedStates.get(event.address);
    if (cached && cached.until > Date.now()) return cached.value;
    const value = eventState(client, event).catch((error) => {
      if (cachedStates.get(event.address)?.value === value) cachedStates.delete(event.address);
      throw error;
    });
    cachedStates.set(event.address, { until: Date.now() + 2_000, value });
    return value;
  }

  // Find events shows every category's price and stock. Serve it in one cached read per event.
  const cachedSummaries = new Map<string, { until: number; value: Promise<unknown> }>();
  function summary(event: Deployment) {
    const cached = cachedSummaries.get(event.address);
    if (cached && cached.until > Date.now()) return cached.value;
    const value = eventSnapshot(client, event).then(({ state, operator, tiers }) => {
      const worker = services.worker?.availability(event, operator) ?? "disabled";
      return {
        ...state, chainTime: state.time, worker,
        tiers: tiers.map((tier, index) => ({ tierId: index + 1, ...tier, ...state, chainTime: state.time, worker })),
      };
    });
    value.catch(() => { if (cachedSummaries.get(event.address)?.value === value) cachedSummaries.delete(event.address); });
    cachedSummaries.set(event.address, { until: Date.now() + 10_000, value });
    return value;
  }

  function publicDetails(event: Deployment) {
    const saved = store.details(event.address);
    if (!saved) return event.details;
    return { ...event.details, ...saved, sessionDate: saved.startsAt ? "" : saved.sessionDate ?? event.details?.sessionDate };
  }

  async function canCreate(wallet: Address) {
    if (allowedOrganizers.includes(wallet)) return true;
    for (const event of deployments) {
      const organizer = await client.readContract({ ...contract(event), functionName: "organizer" }).catch(() => null);
      if (organizer && sameAddress(wallet, organizer)) return true;
    }
    return false;
  }

  async function withQueueReceipt(event: Deployment, tierId: string, status: QueueStatus): Promise<QueueStatus> {
    if (hasOnchainWaitlist(event)) return status;
    const cursor = status.entryId === null ? undefined : store.cursor(event.address);
    if (cursor) store.startQueueAudit(event.address, cursor.block);
    const enrollment = status.entryId === null ? undefined : store.auditEnrollment(event.address, tierId, status.entryId);
    const scope = { chainId: event.chainId, event: event.address, tierId };
    return { ...status, receipt: enrollment ? await auditSigner.receipt(enrollmentReceipt(scope, enrollment)) : null };
  }

  async function updateWaitlist(request: IncomingMessage, event: Deployment, tierId: bigint, buyer: Address,
    state: Awaited<ReturnType<typeof eventState>>) {
    const { method } = request;
    if (method !== "POST" && method !== "PUT" && method !== "DELETE") throw new HttpError(405, "Method not allowed");
    const input = await readBody(request);
    if (method === "POST" && typeof input.join !== "boolean") throw new HttpError(400, "Choose whether to join or leave");
    const join = method === "PUT" || (method === "POST" && input.join === true);
    const target = { ...contract(event), blockNumber: state.block };
    if (join) {
      if (state.cancelled || state.time >= state.resaleClose) throw new HttpError(410, "The waitlist is closed");
      const [restricted, invited] = await Promise.all([
        client.readContract({ ...target, functionName: "waitlistRestricted" }),
        client.readContract({ ...target, functionName: "waitlistInvited", args: [buyer] }),
      ]);
      if (restricted && !invited) throw new HttpError(403, "This waitlist requires an organizer invitation");
    }
    const operator = await client.readContract({ ...target, functionName: "queueOperator" });
    const ready = services.worker?.availability(event, operator) === "ready";
    if (method === "POST") {
      const [[entryId, waiting], [activeTicket]] = await Promise.all([
        client.readContract({ ...target, functionName: "waitlistEntries", args: [tierId, buyer] }),
        client.readContract({ ...target, functionName: "activeOfferFor", args: [tierId, buyer] }),
      ]);
      if (activeTicket) throw new HttpError(409, "Resolve the active offer before changing your waitlist entry");
      if (waiting === join) return { completed: true };
      if (!ready && !join) {
        const data = encodeFunctionData({ abi: seatRelistAbi, functionName: "updateWaitlist", args: [tierId, false, entryId] });
        return { transaction: { to: event.address, data, label: "Leave the waitlist" } };
      }
      if (!ready) throw new HttpError(503, "Automatic offers are paused for this event. Try again later.");
      const expires = state.time + WAITLIST_SIGNATURE_SECONDS;
      const deadline = join && state.resaleClose < expires ? state.resaleClose : expires;
      return { authorization: {
        domain: { name: "SeatRelist", version: "1", chainId: event.chainId, verifyingContract: event.address },
        types: waitlistTypes, primaryType: "WaitlistUpdate", message: { tierId, buyer, join, entryId, deadline },
      } };
    }
    if (!ready) throw new HttpError(503, "Queue sponsorship is temporarily unavailable");
    const entryId = getUint64(input.entryId);
    const deadline = getUint64(input.deadline);
    if (deadline <= state.time || deadline > state.time + WAITLIST_SIGNATURE_SECONDS || (join && deadline > state.resaleClose)) {
      throw new HttpError(409, "Sign a waitlist request with a current deadline");
    }
    const signature = validated(() => walletSignature(input.signature));
    const hash = await services.worker?.relayWaitlistUpdate(event, [tierId, buyer, join, entryId, deadline, signature]);
    if (!hash) throw new HttpError(503, "The queue worker is confirming another transaction. Try again shortly.", "QueueTransactionPending");
    return { hash };
  }

  async function joinWaitlist(event: Deployment, tierId: bigint, buyer: Address, afterEntryId?: unknown,
    state?: Awaited<ReturnType<typeof eventState>>) {
    state ??= await eventState(client, event);
    const closed = state.cancelled || state.time >= state.resaleClose;
    const tier = String(tierId);
    if (closed) throw new HttpError(410, "The waitlist is closed");
    const latest = new Projection(store, event);
    const previous = latest.status(tier, buyer);
    if (previous.state === "restricted") throw new HttpError(403, "This waitlist requires an organizer invitation");
    if (hasOnchainWaitlist(event)) return previous;
    const terminal = ["expired", "withdrawn", "purchased"].includes(previous.state);
    if (previous.state === "absent" || (terminal && previous.entryId === afterEntryId)) {
      if (!latest.cursor) throw new HttpError(503, "Waitlist is catching up to the chain");
      const operator = await client.readContract({ ...contract(event), functionName: "queueOperator" });
      if (services.worker?.availability(event, operator) !== "ready") {
        throw new HttpError(503, "Automatic offers are paused for this event. Try again later.");
      }
      const fresh = new Projection(store, event);
      const freshEntry = fresh.status(tier, buyer);
      if (freshEntry.entryId !== previous.entryId || freshEntry.state !== previous.state) return withQueueReceipt(event, tier, freshEntry);
      if (!fresh.cursor) throw new HttpError(503, "Waitlist is catching up to the chain");
      store.startQueueAudit(event.address, fresh.cursor.block);
      store.enqueue(event.address, tier, buyer, fresh.cursor.block, previous.entryId ?? undefined);
    }
    return withQueueReceipt(event, tier, new Projection(store, event).status(tier, buyer));
  }

  async function admitAgent(signed: SignedAgentRequest) {
    const verified = agentRegistry && await authenticateAgent(client, agentRegistry, signed);
    if (!verified) throw new HttpError(403, "The agent signature must match the registered operator and current request terms");
    const id = agentRequestId(signed);
    store.saveAgentRequest(id, { ...signed, registryBlock: verified.registryBlock });
    return { id, identity: verified.identity };
  }

  async function reviewAgentRequest(event: Deployment, id: Hash) {
    const saved = agentRegistry && store.agentRequest(id);
    if (!saved || !agentRegistry || !sameAddress(saved.request.event, event.address)) {
      throw new HttpError(404, "Unknown agent request for this event");
    }
    const [verified, admittedBlock] = await Promise.all([
      authenticateAgent(client, agentRegistry, saved),
      client.getBlock({ blockNumber: BigInt(saved.registryBlock.number) }),
    ]);
    if (!verified || admittedBlock.hash !== saved.registryBlock.hash) {
      throw new HttpError(409, "This agent request expired or its registration changed. Ask the agent for a new request.");
    }
    return { saved, identity: verified.identity };
  }

  async function prepareStandby(event: Deployment, tierId: bigint, buyer: Address, entryId: unknown, validBefore: bigint,
    existingRef?: Hash, agentRequest?: Hash,
  ) {
    requireVersion(event, 3);
    const state = await eventState(client, event);
    if (state.cancelled || state.time >= state.resaleClose) throw new HttpError(410, "The waitlist is closed");
    const entry = new Projection(store, event).status(String(tierId), buyer);
    if (!entry.entryId || entry.entryId !== entryId) throw new HttpError(409, "Refresh your waitlist entry");
    if (entry.state !== "waiting") throw new HttpError(409, "Standby requires a waiting entry");
    if (validBefore <= state.time || validBefore > state.resaleClose) {
      throw new HttpError(400, "Choose a future standby deadline at or before resale closes");
    }
    const target = { ...contract(event), blockNumber: state.block };
    let scopeEntryId = String(entry.entryId);
    if (hasOnchainWaitlist(event)) {
      const [onchainId, waiting] = await client.readContract({ ...target, functionName: "waitlistEntries", args: [tierId, buyer] });
      if (!waiting || entry.onchainEntryId !== String(onchainId)) throw new HttpError(409, "Refresh your waitlist entry");
      scopeEntryId = String(onchainId);
    }
    let agentProof: AgentOrderProof | undefined;
    if (agentRequest) {
      const { saved } = await reviewAgentRequest(event, agentRequest);
      const { request } = saved;
      if (String(tierId) !== request.tierId || validBefore !== BigInt(request.validBefore) ||
          (!sameAddress(request.buyer, zeroAddress) && !sameAddress(buyer, request.buyer)) ||
          (request.entryId !== "0" && request.entryId !== scopeEntryId)) {
        throw new HttpError(409, "The wallet, category, entry or deadline differs from the signed agent request");
      }
      agentProof = { ...saved, buyer, entryId: scopeEntryId, orderSalt: agentOrderSalt(saved, buyer) };
    }
    if (!existingRef && (event.version ?? 1) >= 6) {
      const previous = store.standbyOrder(entry.entryId);
      if (previous) {
        const blockNumber = state.block - BigInt((services.confirmations ?? 2) - 1);
        if (blockNumber < BigInt(event.deployBlock)) throw new HttpError(409, "Wait for the current standby order to settle");
        const [confirmed, [nonce, , revoked]] = await Promise.all([
          client.getBlock({ blockNumber }),
          client.readContract({ ...target, blockNumber, functionName: "standbyAuthorization", args: [tierId, buyer, previous.orderRef] }),
        ]);
        if (!revoked && nonce === previous.nonce && confirmed.timestamp < BigInt(previous.validBefore)) {
          throw new HttpError(409, "Wait for the current standby order to expire or for its revocation to be confirmed");
        }
        if (!store.stopStandby(entry.entryId, previous.orderRef)) {
          throw new HttpError(409, "The worker submitted an offer. Check its receipt before changing standby.");
        }
      }
    }
    const orderRef = agentProof ? agentOrderReference(agentProof) : existingRef ?? store.standbyReference(entry.entryId);
    if (existingRef && existingRef !== orderRef) throw new HttpError(409, "This standby order changed. Review the agent request again.");
    const [nonce, amount, revoked] = await client.readContract({ ...target, functionName: "standbyAuthorization", args: [tierId, buyer, orderRef] });
    if (agentProof && amount > BigInt(agentProof.request.maxAmount)) throw new HttpError(409, "The ticket price exceeds the agent request's limit");
    if (revoked) throw new HttpError(409, agentProof ? "This authorization was revoked. Ask for a fresh agent request."
      : "This authorization was revoked. Turn off the old order before signing another.");
    const typed = await tokenAuthorization(client, event, buyer, amount, nonce, 0n, validBefore);
    return { ...typed, entryId: entry.entryId, orderRef, ...(agentProof && { agentProof }) };
  }

  async function standbyRevocationTerms(event: Deployment, tierId: bigint, buyer: Address, orderRef: Hash, nonce: Hash) {
    const entry = new Projection(store, event).entry(String(tierId), buyer);
    const order = entry && store.standbyOrder(entry.id);
    if (!order || order.orderRef !== orderRef || order.nonce !== nonce) {
      throw new HttpError(409, "This standby order changed. Refresh your waitlist entry.");
    }
    const state = await eventState(client, event);
    const [currentNonce, , revoked] = await client.readContract({
      ...contract(event), blockNumber: state.block, functionName: "standbyAuthorization", args: [tierId, buyer, orderRef],
    });
    if (nonce !== currentNonce) throw new HttpError(409, "This standby order is no longer current. Check your waitlist status and tickets.");
    const validBefore = BigInt(order.validBefore);
    const expires = state.time + STANDBY_REVOCATION_SECONDS;
    const deadline = validBefore < expires ? validBefore : expires;
    if (!revoked && (state.cancelled || deadline <= state.time)) throw new HttpError(409, "This standby order is no longer active");
    return { revoked, time: state.time, deadline };
  }

  async function standbyRequest(request: IncomingMessage, event: Deployment, tierId: bigint, buyer: Address) {
    requireVersion(event, 3);
    const input = await readBody(request);
    const current = () => new Projection(store, event).status(String(tierId), buyer);
    if (request.method === "DELETE") {
      if ((event.version ?? 1) >= 6) throw new HttpError(409, "Use an on-chain revocation to turn off signed auto-buy");
      const entry = current();
      if (!entry.entryId || entry.entryId !== input.entryId) throw new HttpError(409, "Refresh your waitlist entry");
      if (!store.stopStandby(entry.entryId, getHash(input.orderRef))) {
        throw new HttpError(409, "The worker has submitted this entry. Check its receipt before changing standby.");
      }
    } else {
      if (request.method !== "PUT" && request.method !== "POST") throw new HttpError(405, "Method not allowed");
      const prepareOnly = request.method === "POST";
      const validBefore = getUint(input.validBefore);
      const agentRequest = input.agentRequest === undefined ? undefined : getHash(input.agentRequest);
      const draft = await prepareStandby(event, tierId, buyer, input.entryId, validBefore,
        prepareOnly ? undefined : getHash(input.orderRef), agentRequest);
      if (prepareOnly) return draft;
      const signature = getPaymentSignature(input.signature);
      if (!await verifyTypedData({ ...draft, domain: { ...draft.domain, chainId: BigInt(event.chainId) },
        address: buyer, signature }).catch(() => false)) {
        throw new HttpError(400, "The standby signature does not match these terms or this wallet");
      }
      const latest = current();
      if (latest.entryId !== draft.entryId || latest.state !== "waiting" ||
          !store.armStandby(draft.entryId, { orderRef: draft.orderRef, nonce: draft.message.nonce, validBefore: String(validBefore), signature }, draft.agentProof)) {
        throw new HttpError(409, "This standby order changed. Refresh your waitlist entry.");
      }
    }
    const state = await eventState(client, event);
    const status = new Projection(store, event).status(String(tierId), buyer, state.cancelled || state.time >= state.resaleClose);
    return queueResponse(client, store, event, tierId, buyer, await withQueueReceipt(event, String(tierId), status), state);
  }

  return createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    const requestOrigin = request.headers.origin;
    const host = request.headers["x-forwarded-host"] ?? request.headers.host;
    const useLegacy = legacy && (requestOrigin === legacy.origin.origin ||
      (requestOrigin === undefined && (host === legacy.origin.host || request.headers.referer?.startsWith(legacy.origin.href))));
    const auth = useLegacy ? legacy.auth : primaryAuth;
    const authOrigin = useLegacy ? legacy.origin : origin;
    function walletSession(request: IncomingMessage) {
      const buyer = auth.bearer(request.headers.authorization);
      if (!buyer) throw new HttpError(401, "Sign in with the active wallet");
      return buyer;
    }
    const sameOrigin = requestOrigin === authOrigin.origin;
    if (sameOrigin) {
      response.setHeader("Access-Control-Allow-Origin", authOrigin.origin);
      response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
      response.setHeader("Vary", "Origin");
    }
    try {
      const url = new URL(request.url ?? "/", origin);
      const { pathname } = url;
      if (pathname === "/mcp") return await serveMcp(request, response, authOrigin, {
        client, deployments, joinWaitlist, prepareStandby, wakeEvent: services.wakeEvent,
        buyer: () => request.headers.authorization ? walletSession(request) : null,
        workerState: (event, operator) => services.worker?.availability(event, operator) ?? "disabled",
        agentCheckout: agentRegistry && {
          registry: agentRegistry,
          admit: admitAgent,
          prepare: (event, tierId, buyer, validBefore, id) => {
            const entry = new Projection(store, event).status(String(tierId), buyer);
            return prepareStandby(event, tierId, buyer, entry.entryId, validBefore, undefined, id);
          },
        },
      });
      if (request.method === "OPTIONS" && sameOrigin) { response.writeHead(204).end(); return; }
      const asset = staticFiles.get(pathname);
      if (asset && (request.method === "GET" || request.method === "HEAD")) {
        const [file, type] = asset;
        response.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
        if (pathname.startsWith("/assets/") || pathname.startsWith("/fonts/")) {
          response.setHeader("Cache-Control", "public, max-age=86400");
        }
        const source = await readFile(new URL(file, new URL("../../../service/public/", import.meta.url)));
        let body = file === "app.html"
          ? Buffer.from(renderAppPage(source.toString("utf8")))
          : file === "docs.html"
            ? Buffer.from(renderDocsPage(source.toString("utf8")))
            : source;
        let status = 200;
        if (type === "video/mp4") {
          response.setHeader("Accept-Ranges", "bytes");
          const size = body.length;
          const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
          if (range && (range[1] || range[2])) {
            const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
            const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
            if (start > end) {
              response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
              return;
            }
            response.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
            body = body.subarray(start, end + 1);
            status = 206;
          }
        }
        response.writeHead(status, { "Content-Type": type, "Content-Length": body.length });
        response.end(request.method === "HEAD" ? undefined : body);
        return;
      }
      if (request.method === "GET" && pathname === "/events") {
        const chain = client.chain;
        return send(response, {
          chain: {
            id: chain.id, name: chain.name,
            rpc: setting("SEATRELIST_WALLET_RPC") ?? (chain.id === AEVUM_CHAIN_ID ? AEVUM_RPC : "http://127.0.0.1:8545"),
            nativeCurrency: chain.nativeCurrency, explorer: chain.blockExplorers?.default.url,
          }, events: deployments.map((event) => ({
            ...event, details: publicDetails(event),
            waitlistMode: hasOnchainWaitlist(event) ? "onchain" : "service",
            relay: Boolean(services.relay && (event.version ?? 1) >= 2),
          })),
          confirmations: services.confirmations ?? 2, pushKey: services.push?.publicKey,
          workerAddress: services.worker?.signer,
          workerAddresses: services.worker?.signers,
          agentRegistry,
        });
      }
      if (pathname === "/events/demo-wallet" || pathname === "/events/demo-wallet/rpc") {
        const faucet = services.demoFaucet;
        if (!faucet) throw new HttpError(404, "Demo wallets are not available on this server");
        if (request.method === "GET" && pathname === "/events/demo-wallet") return send(response, await faucet.status());
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        if (pathname === "/events/demo-wallet") {
          const { wallet } = await readBody(request);
          return send(response, await faucet.fund(getBuyer(wallet), networkAddress(request)));
        }
        // Demo wallets run in the page, where the content security policy allows only this origin.
        const { method, params } = await readBody(request, 16_384);
        if (typeof method !== "string" || !DEMO_READ_METHODS.has(method)) throw new HttpError(400, "Unsupported wallet request");
        if (params !== undefined && !Array.isArray(params)) throw new HttpError(400, "Invalid wallet request parameters");
        const result = await client.request({ method, params } as never);
        return send(response, { result });
      }
      if (request.method === "GET" && pathname === "/events/agent-registry") {
        return send(response, { chainId: client.chain.id, registry: agentRegistry ?? null });
      }
      if (request.method === "POST" && pathname === "/auth/nonce") {
        const body = await readBody(request);
        return send(response, auth.issue(getBuyer(body.address)));
      }
      if (request.method === "POST" && pathname === "/auth/verify") {
        const body = await readBody(request);
        const signature = validated(() => walletSignature(body.signature));
        const session = await auth.verify(body.nonce, signature).catch(() => {
          throw new HttpError(503, "Wallet sign-in is temporarily unavailable. Try again shortly.");
        });
        if (!session) throw new HttpError(401, "Challenge expired or the signature did not match this wallet. Sign in again.");
        return send(response, session);
      }
      if ((request.method === "GET" || request.method === "HEAD") && pathname === "/health") {
        // The hosted worker sleeps between visitors. A sleeping event with no failure or pending transaction is idle,
        // not degraded: opening the event wakes it within seconds.
        const body = json({ indexed: deployments.map((event) => {
          const diagnostics = services.worker?.diagnostics(event);
          const availability = services.worker?.availability(event) ?? "disabled";
          const idle = availability === "degraded" && !diagnostics?.issue && !diagnostics?.pending;
          return {
            address: event.address, cursor: store.cursor(event.address),
            worker: idle ? "idle" : availability, ...diagnostics,
            ...(idle ? { note: "Sleeping until someone opens this event. Opening it wakes the worker within seconds." } : {}),
          };
        }), worker: services.worker?.signer ? "automatic" : "disabled" });
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body) });
        response.end(request.method === "HEAD" ? undefined : body);
        return;
      }
      if (pathname.startsWith("/transactions/") && request.method === "GET") {
        const hash = pathname.slice("/transactions/".length);
        if (!isHash(hash)) throw new HttpError(400, "Invalid transaction hash");
        try {
          const receipt = await client.getTransactionReceipt({ hash });
          const head = await client.getBlockNumber();
          return send(response, {
            state: receipt.status, confirmations: Number(head - receipt.blockNumber + 1n), block: receipt.blockNumber,
            contract: receipt.contractAddress ?? null,
          });
        } catch (error) {
          if (error instanceof TransactionReceiptNotFoundError) return send(response, { state: "pending", confirmations: 0 });
          throw error;
        }
      }
      if (pathname === "/push/subscription/status" && request.method === "POST") {
        if (!services.push) throw new HttpError(503, "Notifications are disabled");
        const buyer = walletSession(request);
        const { endpoint } = await readBody(request);
        return send(response, { subscribed: typeof endpoint === "string" && store.subscribed(endpoint, buyer) });
      }
      if (pathname === "/push/subscription") {
        if (!services.push) throw new HttpError(503, "Notifications are disabled");
        const buyer = walletSession(request);
        const input = await readBody(request);
        if (request.method === "PUT") store.subscribe(buyer, validated(() => pushSubscription(input)));
        else if (request.method === "DELETE" && typeof input.endpoint === "string") store.unsubscribe(input.endpoint, buyer);
        else throw new HttpError(405, "Method not allowed");
        return send(response, { saved: request.method === "PUT" });
      }
      if (pathname === "/organizer/permissions" && request.method === "GET") {
        const wallet = walletSession(request);
        return send(response, { create: await canCreate(wallet) });
      }
      if (request.method === "POST" && (pathname === "/organizer/prepare-event" || pathname === "/organizer/register-event")) {
        const wallet = walletSession(request);
        if (!await canCreate(wallet)) throw new HttpError(403, "This wallet cannot register events on this instance");
        const input = await readBody(request, 131_072);
        const setup = validated(() => parseEventSetup(input, deployments[0].token));
        if (pathname.endsWith("/prepare-event")) {
          const { data } = await prepareDeployment(client, wallet, setup);
          return send(response, { data });
        }
        if (typeof input.hash !== "string" || !isHash(input.hash)) throw new HttpError(400, "Provide the deployment transaction hash");
        const event = await verifiedEvent(client, wallet, setup.token, input.hash, setup.name,
          setup.categories.map(({ name }) => name), setup.details);
        if (!deployments.some(({ address: existing }) => existing === event.address)) {
          store.registerEvent(event);
          deployments.push(event);
        }
        return send(response, { event: {
          ...event, waitlistMode: hasOnchainWaitlist(event) ? "onchain" : "service", relay: Boolean(services.relay),
        } });
      }

      const [, prefix, eventName, section, id, ...extra] = pathname.split("/");
      const eventAddress = prefix === "events" && eventName ? getBuyer(eventName) : undefined;
      const event = deployments.find(({ address: candidate }) => candidate === eventAddress);
      if (!event) throw new HttpError(404, "Unknown route or event");
      const target = contract(event);
      const onchain = hasOnchainWaitlist(event);

      if (request.method === "GET" && section === "agent-requests" && id && !extra.length) {
        const { saved, identity } = await reviewAgentRequest(event, getHash(id));
        return send(response, { ...saved, agent: identity });
      }
      if (section === "admin" && !extra.length) {
        const wallet = walletSession(request);
        const roles = await eventRoles(client, event);
        const organizer = sameAddress(wallet, roles.organizer);
        const treasury = sameAddress(wallet, roles.treasury);
        if (!organizer && !treasury) throw new HttpError(403, "Connect the organizer or treasury wallet");
        const state = await eventState(client, event);
        if (request.method === "GET" && !id) {
          const projection = new Projection(store, event);
          const [gas, refundableAmount, restricted, cancellation] = await Promise.all([
            client.getBalance({ address: roles.operator }),
            (event.version ?? 1) >= 2 ? client.readContract({ ...target, blockNumber: state.block, functionName: "refundableAmount" }) : null,
            onchain ? client.readContract({ ...target, blockNumber: state.block, functionName: "waitlistRestricted" }) : projection.access.restricted,
            cancellationState(client, event, state),
          ]);
          let refundFunding;
          let escrow;
          if ((event.version ?? 1) >= 5 && refundableAmount !== null) {
            const read = { ...target, blockNumber: state.block };
            const [primaryProceeds, serviceFeeBps, serviceFeeRecipient] = await Promise.all([
              client.readContract({ ...read, functionName: "primaryProceeds" }),
              client.readContract({ ...read, functionName: "serviceFeeBps" }),
              client.readContract({ ...read, functionName: "serviceFeeRecipient" }),
            ]);
            escrow = {
              held: refundableAmount, primaryProceeds, importBacking: refundableAmount - primaryProceeds, serviceFeeBps, serviceFeeRecipient,
              fee: primaryProceeds * BigInt(serviceFeeBps) / 10_000n,
              releaseAt: cancellation.deadline,
              releasable: !state.cancelled && state.time >= cancellation.deadline && refundableAmount > 0n,
            };
            if (cancellation.open) refundFunding = { authorized: true, hasFunds: true, escrow: true };
          } else if (refundableAmount !== null && cancellation.open) {
            const token = { address: event.token, abi: erc20Abi, blockNumber: state.block };
            const [allowance, balance] = refundableAmount === 0n ? [0n, 0n] : await Promise.all([
              client.readContract({ ...token, functionName: "allowance", args: [roles.treasury, event.address] }),
              client.readContract({ ...token, functionName: "balanceOf", args: [roles.treasury] }),
            ]);
            refundFunding = { authorized: allowance >= refundableAmount, hasFunds: balance >= refundableAmount };
          }
          return send(response, {
            ...roles, state, cancellation, refundableAmount, refundFunding, escrow, canManage: organizer, canFund: treasury,
            gates: gatesFor(store, event), restricted, wallets: organizer ? [...projection.access.wallets] : [],
            operatorGas: formatEther(gas), cursor: store.cursor(event.address) ?? null,
            worker: services.worker?.availability(event, roles.operator) ?? "disabled",
            ...services.worker?.diagnostics(event, roles.operator),
            backlog: projection.backlog(state.cancelled || state.time >= state.resaleClose),
          });
        }
        if (!organizer) throw new HttpError(403, "Only the event organizer can manage this event");
        if (id === "report" && request.method === "GET") {
          const report = await buildReport(client, store, event, agentProofs);
          if (url.searchParams.get("format") === "csv") {
            response.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="seatrelist-report.csv"' });
            response.end(reportCsv(report));
            return;
          }
          return send(response, report);
        }
        if (request.method === "PUT" && id === "details") {
          const input = await readBody(request, 131_072);
          const details = validated(() => eventDetails({
            ...publicDetails(event), ...(input.startsAt != null ? { sessionDate: "" } : {}),
            ...(input.sessionDate ? { startsAt: null } : {}), ...input,
          }, event.categories.length));
          store.saveDetails(event.address, details);
          return send(response, { details });
        }
        if (request.method === "PUT" && id === "access") {
          const input = await readBody(request);
          if (typeof input.restricted !== "boolean") throw new HttpError(400, "Choose whether to restrict the waitlist");
          if (onchain) {
            const data = encodeFunctionData({ abi: seatRelistAbi, functionName: "setWaitlistRestricted", args: [input.restricted] });
            return send(response, { requests: [{ to: event.address, data, label: "Update waitlist access" }] });
          }
          store.setAccess(event.address, input.restricted);
          return send(response, { restricted: input.restricted });
        }
        if (request.method === "DELETE" && id === "access") {
          const input = await readBody(request);
          const wallet = getBuyer(input.wallet);
          if (onchain) {
            const data = encodeFunctionData({ abi: seatRelistAbi, functionName: "removeWaitlistInvitation", args: [wallet] });
            return send(response, { requests: [{ to: event.address, data, label: "Remove waitlist invitation" }] });
          }
          store.removeWallet(event.address, wallet);
          return send(response, { removed: true });
        }
        if (request.method === "POST" && id === "import") {
          const input = await readBody(request, 128_000);
          const rows = validated(() => importRows(input.wallets));
          const tierId = input.tierId == null ? 0n : getTier(event, input.tierId);
          let enrol: { tier: string; block: number } | undefined;
          if (tierId) {
            if (state.cancelled || state.time >= state.resaleClose) throw new HttpError(410, "The waitlist is closed");
            const cursor = store.cursor(event.address);
            if (!onchain) {
              if (!cursor) throw new HttpError(503, "Waitlist is catching up to the chain");
              enrol = { tier: String(tierId), block: cursor.block };
              store.startQueueAudit(event.address, cursor.block);
            }
          }
          if (onchain) return send(response, validated(() => prepareWaitlistImport(store, event, tierId, rows)));
          return send(response, validated(() => store.importWallets(event.address, rows, enrol)));
        }
        throw new HttpError(404, "Unknown organizer action");
      }
      if (section === "resale-authorization" && !id && request.method === "POST") {
        requireVersion(event, 2);
        if (!services.relay) throw new HttpError(503, "Gas-sponsored resale is disabled");
        const buyer = walletSession(request);
        const input = await readBody(request);
        return send(response, await services.relay.authorize(event, buyer, getUint(input.ticketId), getUint(input.offerId)));
      }
      if (section === "primary-authorization" && !id && request.method === "POST") {
        requireVersion(event, 5);
        if (!services.relay) throw new HttpError(503, "Gas-free checkout is disabled");
        const buyer = walletSession(request);
        const input = await readBody(request);
        const tierId = getTier(event, input.tierId);
        const purchaseId = getPurchaseId(input.purchaseId);
        const { tier, existingTicket } = await primaryCheckout(client, event, buyer, tierId, purchaseId);
        if (existingTicket) return send(response, { existingTicket });
        const balance = await client.readContract({ address: event.token, abi: erc20Abi, functionName: "balanceOf", args: [buyer] });
        if (balance < tier.price) throw new HttpError(409, "Insufficient tUSD8 balance");
        return send(response, await services.relay.authorizePrimary(event, buyer, tierId, purchaseId));
      }
      if (section === "standby-revocation" && !id && request.method === "POST") {
        requireVersion(event, 6);
        if (!services.relay) throw new HttpError(503, "Sponsored standby revocation is disabled");
        const buyer = walletSession(request);
        const input = await readBody(request);
        const tierId = getTier(event, input.tierId);
        const orderRef = getHash(input.orderRef);
        const nonce = getHash(input.nonce);
        const { revoked, deadline } = await standbyRevocationTerms(event, tierId, buyer, orderRef, nonce);
        if (revoked) return send(response, { completed: true });
        return send(response, {
          domain: { name: "SeatRelist", version: "1", chainId: event.chainId, verifyingContract: event.address },
          primaryType: "StandbyRevocation", types: standbyRevocationTypes, message: { tierId, buyer, orderRef, nonce, deadline },
        });
      }
      if (section === "relay" && !id && request.method === "POST") {
        requireVersion(event, 2);
        if (!services.relay) throw new HttpError(503, "Gas sponsorship is disabled");
        const buyer = walletSession(request);
        const input = await readBody(request);
        if (input.action === "refund") {
          requireVersion(event, 6);
          const hash = await services.relay.submitRefund(event, buyer, getUint(input.ticketId));
          return send(response, hash ? { hash } : { completed: true });
        }
        if (input.action === "revoke-standby") {
          requireVersion(event, 6);
          const tierId = getTier(event, input.tierId);
          const orderRef = getHash(input.orderRef);
          const nonce = getHash(input.nonce);
          const deadline = getUint64(input.deadline);
          const signature = validated(() => walletSignature(input.signature));
          const hash = await services.relay.submitStandbyRevocation(event, [tierId, buyer, orderRef, nonce, deadline, signature], async () => {
            const terms = await standbyRevocationTerms(event, tierId, buyer, orderRef, nonce);
            if (terms.revoked) return true;
            if (deadline <= terms.time || deadline > terms.deadline) throw new HttpError(409, "Sign a standby revocation with a current deadline");
            return false;
          });
          return send(response, hash ? { hash } : { completed: true });
        }
        if (input.action !== undefined) throw new HttpError(400, "Unknown sponsored action");
        const signed = [getUint(input.validAfter), getUint(input.validBefore), getPaymentSignature(input.signature)] as const;
        if (input.purchaseId === undefined) {
          const hash = await services.relay.submit(event, buyer, getUint(input.ticketId), getUint(input.offerId), ...signed);
          return send(response, { hash });
        }
        requireVersion(event, 5);
        const hash = await services.relay.submitPrimary(event, buyer, getTier(event, input.tierId), getPurchaseId(input.purchaseId), ...signed);
        return send(response, { hash });
      }
      if (section === "wallets" && id && extra.join("/") === "tickets" && request.method === "GET") {
        return send(response, await walletTicketsWithAgents(client, store, event, getBuyer(id), agentProofs));
      }
      if (section === "purchases" && id && isHash(id) && !extra.length && request.method === "GET") {
        const wallet = getBuyer(url.searchParams.get("wallet"));
        const purchase = store.events(event.address).find(({ name, args }) =>
          name === "PrimaryPurchased" && sameAddress(String(args.buyer), wallet) &&
          String(args.purchaseId).toLowerCase() === id.toLowerCase());
        return send(response, { ticketId: purchase ? String(purchase.args.ticketId) : null, hash: purchase?.tx ?? null });
      }
      if (section === "wallets" && id && extra.join("/") === "balance" && request.method === "GET") {
        const wallet = getBuyer(id);
        const [gas, tokens] = await Promise.all([
          client.getBalance({ address: wallet }),
          client.readContract({ address: event.token, abi: erc20Abi, functionName: "balanceOf", args: [wallet] }),
        ]);
        return send(response, { gas, tokens });
      }
      if (section === "scalper-lab" && !extra.length && (event.version ?? 1) >= 6) {
        if (request.method === "GET" && !id) return send(response, { attacks, scalper: SCALPER });
        if (request.method === "POST" && id && isAttack(id)) return send(response, await scalperLab.run(event, id));
      }
      if (section === "gates" && !id && request.method === "GET") {
        const gates = gatesFor(store, event).map((gate, index) => ({ ...gate, number: index + 1 }));
        return send(response, { gates: gates.filter(({ enabled }) => enabled) });
      }
      if (request.method === "GET" && section === "receipts" && id && isHash(id) && !extra.length) {
        return send(response, await inspectReceipt(client, event, id, agentProofs));
      }
      if (request.method === "POST" && section === "prepare" && !id) {
        return send(response, await prepare(client, event, await readBody(request, 16_384)));
      }
      if (request.method === "POST" && section === "check-in-permit" && !id) {
        const input = await readBody(request);
        return send(response, await prepareCheckIn(client, event, getBuyer(input.holder), getBuyer(input.gate), getUint(input.ticketId)));
      }
      if (request.method === "GET" && section === "tickets" && id && !extra.length) {
        const ticketId = getUint(id);
        const [ticket, [offer, active], state, refunded] = await Promise.all([
          client.readContract({ ...target, functionName: "getTicket", args: [ticketId] }),
          client.readContract({ ...target, functionName: "getOffer", args: [ticketId] }),
          url.searchParams.has("fresh") ? eventState(client, event) : lifecycle(event),
          (event.version ?? 1) >= 2 ? client.readContract({ ...target, functionName: "refundClaimed", args: [ticketId] }) : false,
        ]);
        return send(response, {
          ticketId, ticket, offer: active ? offer : null, checkInOpen: state.checkInOpen, checkInClose: state.checkInClose,
          cancelled: state.cancelled, refunded, resaleOpen: !state.cancelled && state.time < state.resaleClose,
        });
      }
      if (request.method === "GET" && section === "board" && !id && !extra.length) {
        const faucet = services.demoFaucet && await services.demoFaucet.status().catch(() => undefined);
        return send(response, { ...(await summary(event) as object), ...boardView(store, event), demoWallets: faucet ?? null });
      }
      if (request.method === "GET" && section === "summary" && !id && !extra.length) {
        return send(response, await summary(event));
      }
      if (section !== "tiers" || !id) throw new HttpError(404, "Unknown route");
      const tierId = getTier(event, id);
      if (request.method === "GET" && !extra.length) {
        const [tier, state, operator] = await Promise.all([
          client.readContract({ ...target, functionName: "getTier", args: [tierId] }),
          url.searchParams.has("fresh") ? eventState(client, event) : lifecycle(event),
          client.readContract({ ...target, functionName: "queueOperator" }),
        ]);
        const inventory = services.showcaseReturns;
        const remaining = inventory?.event === event.address && inventory.tier === String(tierId)
          ? await client.getTransactionCount({ address: inventory.seller, blockTag: "latest" })
              .then(nonce => Math.max(0, inventory.listings.length - Math.max(0, nonce - inventory.firstNonce)))
              .catch(() => undefined)
          : undefined;
        return send(response, {
          tierId, ...tier, ...state, chainTime: state.time, prepaidReturnsToList: remaining,
          worker: services.worker?.availability(event, operator) ?? "disabled",
        });
      }
      if (extra.join("/") === "queue/me/standby") {
        return send(response, await standbyRequest(request, event, tierId, walletSession(request)));
      }
      if (request.method === "GET" && extra.join("/") === "queue/audit") {
        if (onchain) throw new HttpError(404, "This event records waitlist allocations on chain");
        const after = Number(getUint(url.searchParams.get("after") ?? "0"));
        const limit = Number(getUint(url.searchParams.get("limit") ?? "50"));
        if (!Number.isSafeInteger(after) || limit < 1 || limit > 100) throw new HttpError(400, "Invalid audit page");
        const tier = String(tierId);
        const page = store.auditPage(event.address, tier, after, limit);
        if (!page) throw new HttpError(503, "Waitlist audit is catching up to the chain");
        const { deployBlock, deployTx, chainId } = event;
        const checkpoint = await auditSigner.checkpoint({ ...page.head, chainId, deployBlock, deployTx, event: event.address, tierId: tier });
        return send(response, { checkpoint, records: page.records, nextAfter: page.nextAfter });
      }
      if (extra.join("/") !== "queue/me") throw new HttpError(404, "Unknown route");
      const buyer = walletSession(request);
      if (onchain && request.method !== "GET") {
        return send(response, await updateWaitlist(request, event, tierId, buyer, await eventState(client, event)));
      }
      const tier = tierId.toString();
      const state = request.method === "PUT" || url.searchParams.has("fresh") ? await eventState(client, event) : await lifecycle(event);
      const closed = state.cancelled || state.time >= state.resaleClose;
      const view = new Projection(store, event);
      const status = view.status(tier, buyer, closed);
      if (request.method === "GET") return send(response, await queueResponse(client, store, event, tierId, buyer,
        await withQueueReceipt(event, tier, status), state));
      if (request.method === "PUT") {
        const { afterEntryId } = await readBody(request);
        const joined = await joinWaitlist(event, tierId, buyer, afterEntryId, state);
        return send(response, await queueResponse(client, store, event, tierId, buyer, joined, state));
      } else if (request.method === "DELETE") {
        const entry = view.entry(tier, buyer);
        if (entry && status.state !== "withdrawn" &&
            (!["waiting", "restricted", "closed"].includes(status.state) || !store.withdraw(entry.id))) {
          throw new HttpError(409, "Only a waiting entry can be withdrawn");
        }
      } else throw new HttpError(405, "Method not allowed");
      return send(response, await queueResponse(client, store, event, tierId, buyer,
        await withQueueReceipt(event, tier, new Projection(store, event).status(tier, buyer, closed)), state));
    } catch (error) {
      if (error instanceof HttpError || error instanceof RelayRefusal) {
        return send(response, { error: error.message, code: error.code }, error.status);
      }
      if (error instanceof FaucetRefusal) return send(response, { error: error.message }, error.status);
      if (error instanceof BaseError) {
        const revert = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
        if (revert instanceof ContractFunctionRevertedError && revert.data?.errorName) {
          const code = revert.data.errorName;
          return send(response, { error: contractErrors[code] ?? revert.shortMessage.split("\n")[0], code },
            code === "InvalidTicket" ? 404 : 409);
        }
      }
      if (error instanceof Error && "shortMessage" in error) {
        return send(response, { error: String(error.shortMessage).split("\n")[0] }, 409);
      }
      console.warn(error instanceof Error ? error.message : "SeatRelist API error");
      return send(response, { error: "SeatRelist could not complete the request" }, 503);
    }
  });
}
