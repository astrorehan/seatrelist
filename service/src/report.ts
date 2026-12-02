import { erc20Abi, formatUnits, parseEventLogs, type Address, type Hash } from "viem";
import { verifyAgentPurchase, type AgentProofSource, type VerifiedAgent } from "./agent-verification.js";
import { address, contract, sameAddress, uint, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import type { Store } from "./store.js";

export interface PaymentRow {
  kind: "primary" | "resale" | "refund";
  block: number;
  hash: Hash;
  ticketId: string;
  tierId: string;
  offerId: string | null;
  from: Address;
  to: Address;
  amount: string;
  tUSD8: string;
  sponsored?: boolean;
  standbyOrder?: Hash;
  agent?: VerifiedAgent;
}

interface WaitlistRow {
  kind: "joined" | "left" | "allocated";
  tierId: bigint;
  entryId: bigint;
  buyer: Address;
  ticketId?: bigint;
  offerId?: bigint;
}

export async function inspectReceipt(client: ChainClient, deployment: Deployment, hash: Hash, agentProofs?: AgentProofSource) {
  const receipt = await client.getTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`Transaction ${hash} did not succeed`);
  const usesEscrow = (deployment.version ?? 1) >= 5;
  const seatLogs = parseEventLogs({
    abi: seatRelistAbi,
    logs: receipt.logs.filter((log) => sameAddress(log.address, deployment.address)),
  });
  const tokenLogs = parseEventLogs({
    abi: erc20Abi,
    eventName: "Transfer",
    logs: receipt.logs.filter((log) => sameAddress(log.address, deployment.token)),
  });
  const payments: PaymentRow[] = [];
  const standbyFills = seatLogs.filter((log) => log.eventName === "StandbyFilled");
  for (const log of seatLogs) {
    if (log.eventName !== "PrimaryPurchased" && log.eventName !== "TicketResold" && log.eventName !== "TicketRefunded") continue;
    const { amount, ticketId } = log.args;
    const target = contract(deployment);
    const kind = log.eventName === "PrimaryPurchased" ? "primary" : log.eventName === "TicketResold" ? "resale" : "refund";
    const from = log.eventName === "TicketRefunded" ? deployment.address : log.args.buyer;
    const to = log.eventName === "PrimaryPurchased"
      ? (usesEscrow ? deployment.address :
        await client.readContract({ ...target, functionName: "treasury", blockNumber: receipt.blockNumber }))
      : log.eventName === "TicketResold" ? log.args.seller : log.args.holder;
    const tierId = log.eventName === "TicketResold"
      ? (await client.readContract({ ...target, functionName: "getTicket", args: [ticketId], blockNumber: receipt.blockNumber })).tierId
      : log.args.tierId;
    const exact = (payer: Address, payee: Address) => tokenLogs.filter(({ args }) =>
      sameAddress(args.from, payer) && sameAddress(args.to, payee) && args.value === amount);
    const direct = exact(from, to).length === 1;
    const inbound = kind === "resale" ? exact(from, deployment.address) : [];
    const outbound = kind === "resale" ? exact(deployment.address, to) : [];
    const sponsored = inbound.length === 1 && outbound.length === 1 && inbound[0].logIndex < outbound[0].logIndex;
    if (!direct && !sponsored) throw new Error(`Expected exact tUSD8 settlement in ${hash}`);
    const standby = log.eventName === "TicketResold" && standbyFills.find(({ args }) =>
      args.ticketId === ticketId && args.offerId === log.args.offerId && sameAddress(args.buyer, from));
    if (standby && !sponsored) throw new Error(`Expected both standby payment transfers in ${hash}`);
    let agent;
    if (standby && agentProofs) {
      const { orderRef, offerId } = standby.args;
      const allocation = seatLogs.find(({ eventName, args }) => eventName === "WaitlistOfferAllocated" &&
        args.ticketId === ticketId && args.offerId === offerId && args.tierId === tierId && sameAddress(args.buyer, from));
      const proof = await agentProofs.find(orderRef, hash);
      if (proof) {
        agent = await verifyAgentPurchase(client, deployment, agentProofs.registry, proof, {
          orderRef, buyer: from, tierId, amount, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash,
          onchainEntryId: allocation?.eventName === "WaitlistOfferAllocated" ? allocation.args.entryId : undefined,
        }).catch(() => undefined);
      }
    }
    payments.push({
      kind,
      block: Number(receipt.blockNumber),
      hash,
      ticketId: ticketId.toString(),
      tierId: tierId.toString(),
      offerId: log.eventName === "TicketResold" ? log.args.offerId.toString() : null,
      from: address(from), to: address(to), amount: amount.toString(), tUSD8: formatUnits(amount, 6),
      ...(sponsored ? { sponsored: true } : {}),
      ...(standby ? { standbyOrder: standby.args.orderRef } : {}),
      ...(agent && { agent }),
    });
  }
  return {
    hash,
    block: Number(receipt.blockNumber),
    feePayer: address(receipt.from),
    payments,
    imports: seatLogs.filter((log) => log.eventName === "TicketImported").map((log) => log.args),
    listings: seatLogs
      .filter((log) => log.eventName === "TicketListed" || log.eventName === "ListingWithdrawn")
      .map(({ eventName, args }) => ({ kind: eventName === "TicketListed" ? "listed" : "withdrawn", ...args })),
    offers: seatLogs.filter((log) => log.eventName === "OfferReserved").map((log) => log.args),
    waitlist: seatLogs.flatMap<WaitlistRow>((log) => {
      if (log.eventName === "WaitlistOfferAllocated") return [{ kind: "allocated", ...log.args }];
      if (log.eventName === "WaitlistJoined" || log.eventName === "WaitlistLeft") {
        return [{ kind: log.eventName === "WaitlistJoined" ? "joined" : "left", ...log.args }];
      }
      return [];
    }),
    standbyRevocations: seatLogs.filter((log) => log.eventName === "StandbyRevoked").map((log) => log.args),
    checkIns: seatLogs.filter((log) => log.eventName === "TicketCheckedIn").map((log) => log.args),
    cancellations: seatLogs.filter((log) => log.eventName === "EventCancelled").map(({ args }) => {
      if (!usesEscrow && args.amount > 0n && tokenLogs.filter(({ args: transfer }) =>
        sameAddress(transfer.from, args.treasury) && sameAddress(transfer.to, deployment.address) &&
        transfer.value === args.amount).length !== 1) throw new Error(`Expected exact cancellation funding in ${hash}`);
      return args;
    }),
    // Escrow release pays the treasury and any service fee in one transaction.
    releases: seatLogs.filter((log) => log.eventName === "EscrowReleased").map(({ args }) => {
      const total = args.primaryAmount + args.importBacking;
      const paid = (payee: Address, value: bigint) => value === 0n || tokenLogs.filter(({ args: transfer }) =>
        sameAddress(transfer.from, deployment.address) && sameAddress(transfer.to, payee) && transfer.value === value).length === 1;
      if (!paid(args.treasury, total - args.fee) || !paid(args.feeRecipient, args.fee)) {
        throw new Error(`Expected exact escrow release transfers in ${hash}`);
      }
      return { ...args, treasuryAmount: total - args.fee };
    }),
  };
}

export async function buildReport(client: ChainClient, store: Store, deployment: Deployment, agentProofs?: AgentProofSource) {
  const cursor = store.cursor(deployment.address);
  const events = store.events(deployment.address);
  const hashes = [...new Set(events.filter((log) =>
    ["PrimaryPurchased", "TicketImported", "OfferReserved", "TicketResold", "TicketCheckedIn", "EventCancelled",
      "TicketRefunded", "EscrowReleased", "WaitlistJoined", "WaitlistLeft"].includes(log.name)
  ).map((log) => log.tx))];
  const evidence: Awaited<ReturnType<typeof inspectReceipt>>[] = [];
  for (const hash of hashes) evidence.push(await inspectReceipt(client, deployment, hash, agentProofs));
  const payments = evidence.flatMap((entry) => entry.payments);
  const totals = { primary: 0n, resale: 0n, refund: 0n };
  for (const payment of payments) totals[payment.kind] += uint(payment.amount);
  return {
    deployment,
    asOfBlock: cursor?.block ?? null,
    payments,
    primaryUSD8: formatUnits(totals.primary, 6),
    resaleUSD8: formatUnits(totals.resale, 6),
    standbyPurchases: payments.filter((row) => row.standbyOrder).length,
    agentPurchases: payments.filter((row) => row.agent).length,
    importedTickets: evidence.reduce((sum, entry) => sum + entry.imports.length, 0),
    refundUSD8: formatUnits(totals.refund, 6),
    fundedUSD8: (deployment.version ?? 1) >= 5 ? "0" :
      formatUnits(evidence.reduce((sum, entry) => sum + entry.cancellations.reduce((total, row) => total + row.amount, 0n), 0n), 6),
    releasedUSD8: formatUnits(evidence.reduce((sum, entry) => sum + entry.releases.reduce((total, row) => total + row.treasuryAmount, 0n), 0n), 6),
    serviceFeeUSD8: formatUnits(evidence.reduce((sum, entry) => sum + entry.releases.reduce((total, row) => total + row.fee, 0n), 0n), 6),
    evidence,
  };
}

export function reportCsv(report: Awaited<ReturnType<typeof buildReport>>) {
  const tiers = new Map(report.payments.map(({ ticketId, tierId }) => [ticketId, tierId]));
  for (const { imports } of report.evidence) {
    for (const { ticketId, tierId } of imports) tiers.set(String(ticketId), String(tierId));
  }
  const rows: Record<string, unknown>[] = [];
  for (const { block, hash, payments, imports, offers, waitlist, checkIns, cancellations, releases } of report.evidence) {
    rows.push(...payments.map(({ agent, ...row }) => ({
      ...row, agentId: agent?.id, agentName: agent?.name, agentRegistry: agent?.registry, agentOperator: agent?.operator,
    })));
    for (const { ticketId, tierId, holder } of imports) rows.push({ kind: "import", block, hash, ticketId, tierId, to: holder });
    for (const offer of offers) rows.push({
      kind: "reservation", block, hash, ticketId: offer.ticketId, tierId: tiers.get(String(offer.ticketId)),
      offerId: offer.offerId, to: offer.buyer, expiresAt: offer.expiresAt,
    });
    for (const { kind, tierId, entryId, buyer, ticketId, offerId } of waitlist) {
      rows.push({ kind: `waitlist-${kind}`, block, hash, tierId, entryId, to: buyer, ticketId, offerId });
    }
    for (const entry of checkIns) rows.push({
      kind: "check-in", block, hash, ticketId: entry.ticketId, tierId: tiers.get(String(entry.ticketId)),
      from: entry.holder, to: entry.gate,
    });
    for (const entry of releases) {
      rows.push({ kind: "release", block, hash, from: report.deployment.address, to: entry.treasury,
        amount: entry.treasuryAmount, tUSD8: formatUnits(entry.treasuryAmount, 6) });
      if (entry.fee) rows.push({ kind: "service-fee", block, hash, from: report.deployment.address, to: entry.feeRecipient,
        amount: entry.fee, tUSD8: formatUnits(entry.fee, 6) });
    }
    if ((report.deployment.version ?? 1) < 5) {
      for (const entry of cancellations) rows.push({
        kind: "cancellation-funding", block, hash, from: entry.treasury, to: report.deployment.address,
        amount: entry.amount, tUSD8: formatUnits(entry.amount, 6),
      });
    }
  }
  const columns = ["kind", "block", "hash", "ticketId", "offerId", "from", "to", "amount", "tUSD8", "tierId", "expiresAt", "sponsored",
    "standbyOrder", "entryId", "agentId", "agentName", "agentRegistry", "agentOperator"];
  const field = (value: unknown) => {
    const text = String(value ?? "");
    const safe = /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? "'" + text : text;
    return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
  };
  return columns.join(",") + "\n" + rows.map((row) => columns.map((column) => field(row[column])).join(",")).join("\n") + "\n";
}
