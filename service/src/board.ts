import type { Address, Hash } from "viem";
import { address, type Deployment } from "./chain.js";
import type { Store } from "./store.js";

export interface BoardActivity {
  kind: "purchase" | "resale" | "joined" | "listed" | "checked-in";
  block: number;
  tx: Hash;
  tierId?: string;
  ticketId?: string;
  wallet: Address;
  counterparty?: Address;
  amount?: string;
  /** The resale was filled by standby, and an agent signed the request when `agent` is set. */
  standby?: boolean;
  agent?: string;
}

export interface BoardQueue {
  tierId: string;
  waiting: { entryId: string; buyer: Address; block: number }[];
  listed: string[];
}

/** The live queue and recent settlements, rebuilt from indexed contract events. */
export function boardView(store: Store, event: Deployment, limit = 14) {
  const tierOf = new Map<string, string>();
  const queues = new Map<string, BoardQueue>();
  const queue = (tierId: string) => {
    let current = queues.get(tierId);
    if (!current) queues.set(tierId, current = { tierId, waiting: [], listed: [] });
    return current;
  };
  const standbyFills = new Map<string, string>();
  const activity: BoardActivity[] = [];
  for (const { name, args, block, tx } of store.events(event.address)) {
    const ticketId = args.ticketId === undefined ? undefined : String(args.ticketId);
    const tierId = args.tierId === undefined ? (ticketId && tierOf.get(ticketId)) : String(args.tierId);
    if (name === "PrimaryPurchased" || name === "TicketImported") {
      tierOf.set(ticketId!, tierId!);
      if (name === "PrimaryPurchased") {
        activity.push({ kind: "purchase", block, tx, tierId, ticketId, wallet: address(args.buyer), amount: String(args.amount) });
      }
    } else if (name === "WaitlistJoined") {
      queue(tierId!).waiting.push({ entryId: String(args.entryId), buyer: address(args.buyer), block });
      activity.push({ kind: "joined", block, tx, tierId, wallet: address(args.buyer) });
    } else if (name === "WaitlistLeft" || name === "WaitlistOfferAllocated") {
      const entries = queue(tierId!).waiting;
      const index = entries.findIndex(({ entryId }) => entryId === String(args.entryId));
      if (index >= 0) entries.splice(index, 1);
    } else if (name === "TicketListed") {
      if (tierId) queue(tierId).listed.push(ticketId!);
      activity.push({ kind: "listed", block, tx, tierId, ticketId, wallet: address(args.holder) });
    } else if (name === "ListingWithdrawn" || name === "TicketResold" || name === "TicketCheckedIn") {
      if (tierId) {
        const listed = queue(tierId).listed;
        const index = listed.indexOf(ticketId!);
        if (index >= 0) listed.splice(index, 1);
      }
      if (name === "TicketResold") {
        activity.push({
          kind: "resale", block, tx, tierId, ticketId, wallet: address(args.buyer), counterparty: address(args.seller), amount: String(args.amount),
        });
      }
      if (name === "TicketCheckedIn") activity.push({ kind: "checked-in", block, tx, tierId, ticketId, wallet: address(args.holder) });
    } else if (name === "StandbyFilled") {
      standbyFills.set(tx, String(args.orderRef));
    }
  }
  for (const item of activity) {
    const orderRef = item.kind === "resale" ? standbyFills.get(item.tx) : undefined;
    if (!orderRef) continue;
    item.standby = true;
    const proof = store.agentOrder(orderRef as Hash);
    if (proof) item.agent = `Agent #${proof.request.agentId}`;
  }
  return {
    queues: [...queues.values()].sort((left, right) => Number(left.tierId) - Number(right.tierId)),
    activity: activity.slice(-limit).reverse(),
    totals: {
      issued: tierOf.size,
      purchases: activity.filter(({ kind }) => kind === "purchase").length,
      resales: activity.filter(({ kind }) => kind === "resale").length,
      standby: activity.filter(({ standby }) => standby).length,
    },
  };
}
