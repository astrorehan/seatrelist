import { isHash, type Address, type Hash } from "viem";
import type { AgentProofSource, VerifiedAgent } from "./agent-verification.js";
import { address, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import { inspectReceipt } from "./report.js";
import type { Store } from "./store.js";

export function walletTickets(store: Store, event: Deployment, wallet: Address) {
  const tickets = new Map<string, {
    ticketId: string; tierId: string; holder: Address; version: string; listed: boolean; checkedIn: boolean; refunded: boolean;
    agentReceipt?: Hash;
  }>();
  const history: {
    kind: "purchase" | "import" | "resale-in" | "resale-out" | "listed" | "withdrawn" | "check-in" | "refund";
    ticketId: string; tierId: string; block: number; hash: string; amount?: string;
  }[] = [];

  for (const { name, args, block, tx: hash } of store.events(event.address)) {
    if (!("ticketId" in args)) continue;
    const ticketId = String(args.ticketId);
    if (name === "PrimaryPurchased" || name === "TicketImported") {
      const holder = address(name === "TicketImported" ? args.holder : args.buyer);
      const tierId = String(args.tierId);
      tickets.set(ticketId, { ticketId, tierId, holder, version: "1", listed: false, checkedIn: false, refunded: false });
      if (holder === wallet) {
        const entry = { ticketId, tierId, block, hash };
        history.push(name === "TicketImported" ? { ...entry, kind: "import" }
          : { ...entry, kind: "purchase", amount: String(args.amount) });
      }
      continue;
    }
    const ticket = tickets.get(ticketId);
    if (!ticket) continue;
    const entry = { ticketId, tierId: ticket.tierId, block, hash };
    switch (name) {
      case "TicketResold": {
        const seller = ticket.holder;
        ticket.holder = address(args.buyer);
        ticket.version = String(args.newVersion);
        ticket.listed = false;
        delete ticket.agentReceipt;
        if (seller === wallet || ticket.holder === wallet) {
          history.push({ ...entry, amount: String(args.amount), kind: seller === wallet ? "resale-out" : "resale-in" });
        }
        break;
      }
      case "StandbyFilled": {
        const ref = String(args.orderRef);
        if (ticket.holder === wallet && sameAddress(String(args.buyer), wallet) && isHash(ref) && store.agentOrder(ref)) {
          ticket.agentReceipt = hash;
        }
        break;
      }
      case "TicketListed":
      case "ListingWithdrawn":
        ticket.listed = name === "TicketListed";
        if (ticket.holder === wallet) history.push({ ...entry, kind: ticket.listed ? "listed" : "withdrawn" });
        break;
      case "TicketCheckedIn":
        ticket.checkedIn = true;
        ticket.listed = false;
        if (ticket.holder === wallet) history.push({ ...entry, kind: "check-in" });
        break;
      case "TicketRefunded":
        ticket.refunded = true;
        ticket.listed = false;
        if (ticket.holder === wallet) history.push({ ...entry, kind: "refund", amount: String(args.amount) });
        break;
    }
  }

  return {
    tickets: [...tickets.values()].filter(({ holder }) => holder === wallet).reverse(),
    history: history.reverse(),
    asOfBlock: store.cursor(event.address)?.block ?? null,
  };
}

export async function walletTicketsWithAgents(
  client: ChainClient, store: Store, event: Deployment, wallet: Address, agentProofs?: AgentProofSource,
) {
  const result = walletTickets(store, event, wallet);
  const tickets = await Promise.all(result.tickets.map(async ({ agentReceipt, ...ticket }) => {
    let agent: VerifiedAgent | undefined;
    if (agentReceipt && agentProofs) {
      const receipt = await inspectReceipt(client, event, agentReceipt, agentProofs).catch(() => undefined);
      agent = receipt?.payments.find((payment) => payment.ticketId === ticket.ticketId && sameAddress(payment.from, wallet))?.agent;
    }
    return agent ? { ...ticket, agent, agentReceipt } : ticket;
  }));
  return { ...result, tickets };
}
