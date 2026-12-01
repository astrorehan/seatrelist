import { address, hasOnchainWaitlist, uint, type Deployment } from "./chain.js";
import type { Address, Hash } from "viem";
import type { AuditDecision, QueueReceipt, SkipReason } from "./queue-audit.js";
import type { ChainEvent, Checkpoint, QueueEntry, Store } from "./store.js";

interface Reservation {
  ticketId: string;
  tierId: string;
  offerId: string;
  buyer: Address;
  expiresAt: number;
  block: number;
  hash: Hash;
  onchainId?: string;
  standbyFilled?: boolean;
}

interface Listing {
  ticketId: string;
  listingId: string;
  tier: string;
  holder: Address;
  latestOffer?: Reservation;
}

type EntryState = "waiting" | "assigning" | "reserved" | "purchased" | "expired" | "withdrawn" | "restricted" | "closed";

export interface QueueStatus {
  state: EntryState | "absent";
  entryId: number | null;
  onchainEntryId?: string;
  joinedTx?: Hash;
  position: number | null;
  asOfBlock: number | null;
  offer?: Pick<Reservation, "ticketId" | "offerId" | "expiresAt">;
  purchase?: { ticketId: string; hash: Hash; standby: boolean };
  receipt?: QueueReceipt | null;
}

export interface AuditEntry extends QueueEntry {
  current: number;
  restricted: boolean;
}

function queueKey(tier: string, buyer: Address) {
  return `${tier}/${buyer}`;
}

export class QueueChain {
  private readonly listings = new Map<string, Listing>();
  private readonly tiers = new Map<string, string>();
  private readonly reservations = new Map<string, Reservation>();
  private readonly settled = new Map<string, Hash>();
  private cancelled = false;

  constructor(logs: ChainEvent[] = []) {
    for (const log of logs) this.apply(log);
  }

  apply(log: ChainEvent) {
    if (log.name === "EventCancelled") this.cancelled = true;
    const args = log.args;
    if (!("ticketId" in args)) return;
    const ticketId = uint(args.ticketId).toString();
    if (log.name === "PrimaryPurchased" || log.name === "TicketImported") {
      this.tiers.set(ticketId, uint(args.tierId).toString());
      return;
    }

    const tier = this.tiers.get(ticketId);
    if (!tier) throw new Error(`Missing issuance for ticket ${ticketId}`);
    if (log.name === "TicketListed") {
      this.listings.set(ticketId, { ticketId, tier, holder: address(args.holder), listingId: uint(args.listingId).toString() });
    } else if (log.name === "OfferReserved") {
      const listing = this.listings.get(ticketId);
      if (!listing || listing.listingId !== uint(args.listingId).toString()) throw new Error("Reservation has no listing");
      const buyer = address(args.buyer);
      const reservation = {
        ticketId,
        tierId: tier,
        offerId: uint(args.offerId).toString(),
        buyer,
        expiresAt: Number(uint(args.expiresAt)),
        block: log.block,
        hash: log.tx,
      };
      listing.latestOffer = reservation;
      this.reservations.set(queueKey(tier, reservation.buyer), reservation);
    } else if (log.name === "WaitlistOfferAllocated") {
      const offer = this.reservation(tier, address(args.buyer));
      if (!offer || offer.ticketId !== ticketId || offer.offerId !== String(args.offerId) || offer.hash !== log.tx) {
        throw new Error("Waitlist allocation has no matching reservation");
      }
      offer.onchainId = String(args.entryId);
    } else if (log.name === "TicketResold") {
      this.settled.set(`${ticketId}/${uint(args.offerId)}`, log.tx);
      this.listings.delete(ticketId);
    } else if (log.name === "StandbyFilled") {
      const offer = this.reservations.get(queueKey(tier, address(args.buyer)));
      if (offer && offer.ticketId === ticketId && offer.offerId === String(args.offerId) && offer.hash === log.tx) {
        offer.standbyFilled = true;
      }
    } else if (log.name === "ListingWithdrawn" || log.name === "TicketCheckedIn" || log.name === "TicketRefunded") {
      this.listings.delete(ticketId);
    }
  }

  reservation(tier: string, buyer: Address) {
    return this.reservations.get(queueKey(tier, buyer));
  }

  purchase(offer: Reservation) {
    return this.settled.get(`${offer.ticketId}/${offer.offerId}`);
  }

  entryOfferState(entry: QueueEntry, time: number): "purchased" | "reserved" | "expired" | undefined {
    const offer = this.reservation(entry.tier, entry.buyer);
    if (!offer || (entry.onchainId ? offer.onchainId !== entry.onchainId : offer.block <= entry.afterBlock)) return;
    if (this.purchase(offer)) return "purchased";
    return offer.expiresAt > time ? "reserved" : "expired";
  }

  notifications(time: number) {
    return [...this.reservations.values()].flatMap((offer) => {
      // Allow delivery of a purchase confirmation after the original offer window.
      const expiresAt = offer.expiresAt + (offer.standbyFilled ? 86_400 : 0);
      if (expiresAt <= time || (!offer.standbyFilled && this.purchase(offer))) return [];
      return [{ ...offer, expiresAt }];
    });
  }

  private available(listing: Listing, time: number) {
    return !listing.latestOffer || listing.latestOffer.expiresAt <= time;
  }

  availableListings(time: number) {
    return [...this.listings.values()].filter(listing => this.available(listing, time));
  }

  decisionSkips(entries: Iterable<AuditEntry>, selected: number, tier: string, ticketId: string, listingId: string,
    time: number): AuditDecision["skipped"] | undefined {
    const listing = this.listings.get(ticketId);
    if (this.cancelled || !listing || listing.tier !== tier || listing.listingId !== listingId || !this.available(listing, time)) return;
    const skipped: AuditDecision["skipped"] = [];
    // Entries are in ascending entry ID order, including replaced and withdrawn enrollments.
    for (const entry of entries) {
      const reason = this.skipReason(entry, listing, time);
      if (entry.id === selected) return reason ? undefined : skipped;
      if (!reason || entry.id > selected) return;
      skipped.push({ entryId: entry.id, reason });
    }
  }

  private skipReason(entry: AuditEntry, listing: Listing, time: number): SkipReason | undefined {
    if (entry.withdrawn) return "withdrawn";
    if (!entry.current) return "superseded";
    const state = this.entryOfferState(entry, time);
    if (state) return state === "reserved" ? "active_offer" : state;
    if (entry.restricted) return "restricted";
    if (entry.buyer === listing.holder) return "listing_holder";
  }
}

export class Projection {
  private readonly chain: QueueChain;
  private readonly pending: Set<number>;
  private readonly entries = new Map<string, QueueEntry>();
  readonly access: ReturnType<Store["access"]>;
  readonly cursor: Checkpoint | undefined;

  constructor(store: Store, event: Deployment, logs = store.events(event.address)) {
    this.cursor = store.cursor(event.address);
    this.pending = store.pendingEntries(event.address);
    this.chain = new QueueChain(logs);
    if (hasOnchainWaitlist(event)) {
      this.access = { restricted: false, wallets: new Set() };
      this.applyWaitlist(logs, store.onchainEntries(event.address));
    } else {
      this.access = store.access(event.address);
      for (const entry of store.currentEntries(event.address)) this.entries.set(queueKey(entry.tier, entry.buyer), entry);
    }
  }

  private applyWaitlist(logs: ChainEvent[], entries: QueueEntry[]) {
    const bindings = new Map(entries.map((entry) => [`${queueKey(entry.tier, entry.buyer)}/${entry.onchainId}/${entry.joinedTx}`, entry]));
    for (const { name, args, tx } of logs) {
      if (name === "WaitlistJoined" || name === "WaitlistLeft") {
        const key = queueKey(String(args.tierId), address(args.buyer));
        const entry = name === "WaitlistJoined" ? bindings.get(`${key}/${args.entryId}/${tx}`) : this.entries.get(key);
        if (entry?.onchainId !== String(args.entryId)) throw new Error("Missing indexed waitlist join");
        this.entries.set(key, name === "WaitlistLeft" ? { ...entry, withdrawn: 1 } : entry);
      } else if (name === "WaitlistAccessChanged") {
        this.access.restricted = args.restricted === true;
      } else if (name === "WaitlistInvitationChanged") {
        const buyer = address(args.buyer);
        if (args.allowed === true) this.access.wallets.add(buyer);
        else this.access.wallets.delete(buyer);
      }
    }
  }

  entry(tier: string, buyer: Address): QueueEntry | undefined {
    return this.entries.get(queueKey(tier, buyer));
  }

  private state(entry: QueueEntry, closed = false): EntryState {
    if (entry.withdrawn) return "withdrawn";
    const offer = this.chain.entryOfferState(entry, this.cursor?.time ?? 0);
    if (offer === "purchased") return offer;
    if (closed) return "closed";
    if (offer) return offer;
    if (this.access.restricted && !this.access.wallets.has(entry.buyer)) return "restricted";
    return this.pending.has(entry.id) ? "assigning" : "waiting";
  }

  status(tier: string, buyer: Address, closed = false): QueueStatus {
    const asOfBlock = this.cursor?.block ?? null;
    const entry = this.entry(tier, buyer);
    if (!entry) {
      const state = closed ? "closed" : this.access.restricted && !this.access.wallets.has(buyer) ? "restricted" : "absent";
      return { state, entryId: null, position: null, asOfBlock };
    }
    const state = this.state(entry, closed);
    const details = { state, entryId: entry.id, asOfBlock,
      ...(entry.onchainId && entry.joinedTx && { onchainEntryId: entry.onchainId, joinedTx: entry.joinedTx }) };
    if (state === "purchased") {
      const offer = this.chain.reservation(tier, buyer)!;
      const hash = this.chain.purchase(offer)!;
      return { ...details, position: null,
        purchase: { ticketId: offer.ticketId, hash, standby: Boolean(offer.standbyFilled) } };
    }
    if (state === "reserved") {
      const { ticketId, offerId, expiresAt } = this.chain.reservation(tier, buyer)!;
      return { ...details, position: null, offer: { ticketId, offerId, expiresAt } };
    }
    const position = state === "waiting" ? this.position(entry) : null;
    return { ...details, position };
  }

  private position(entry: QueueEntry) {
    let position = 1;
    const order = BigInt(entry.onchainId ?? entry.id);
    for (const other of this.entries.values()) {
      if (other.tier !== entry.tier || BigInt(other.onchainId ?? other.id) >= order) continue;
      const state = this.state(other);
      if (state === "waiting" || (entry.onchainId && state === "assigning")) ++position;
    }
    return position;
  }

  notifications(time: number) {
    return this.chain.notifications(time);
  }

  backlog(closed: boolean) {
    const counts = { waiting: 0, assigning: 0, reserved: 0, purchased: 0, expired: 0, withdrawn: 0, restricted: 0, closed: 0 };
    for (const entry of this.entries.values()) counts[this.state(entry, closed)]++;
    return counts;
  }

  availableListings() {
    const now = this.cursor?.time ?? 0;
    return this.chain.availableListings(now);
  }

  eligible() {
    const waiting = [...this.entries.values()].filter((entry) => this.state(entry) === "waiting");
    return this.availableListings()
      .map((listing) => ({
        listing,
        candidates: waiting.filter((entry) => entry.tier === listing.tier && entry.buyer !== listing.holder),
      }))
      .filter((item) => item.candidates.length > 0);
  }
}
