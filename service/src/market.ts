import { createHash } from "node:crypto";
import type { SqlConnection } from "./store.js";

export class MarketError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Input = Record<string, unknown>;
type Listing = {
  id: string; owner: string; name: string; starts: number; details: string; status: string;
  recipient: string | null; version: number; proofAvailable: number;
};
type ListingDetails = { venue: string; category: string; issuer: string; currency: string; amount: string; checkout: string };
export type MarketEvent = { name: string; venue: string; starts: number };
type ListingSearch = {
  event?: string; venue?: string; category?: string; currency?: string; maxPrice?: string;
  startsFrom?: number; startsBefore?: number; before?: number; limit?: number; session?: MarketEvent;
};
const publicFields = "id, name, starts, details, status, version";
const availableListings = "status = 'open' AND starts > ?";
const listingVenue = "json_extract(details, '$.venue')";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const currencies = new Set(Intl.supportedValuesOf("currency"));
const invalid = (message: string): never => { throw new MarketError(400, message); };
export const marketPricePattern = /^\d{1,12}(?:\.\d{1,4})?$/;

// Prices have up to four decimal places. Compare integer units to preserve exact price boundaries.
const listingAmount = "json_extract(details, '$.amount')";
const scaledListingAmount = `(CAST(${listingAmount} AS INTEGER) * 10000 +
  CAST(substr(substr(${listingAmount}, instr(${listingAmount} || '.', '.') + 1) || '0000', 1, 4) AS INTEGER))`;

function field(value: unknown, label: string, max: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    return invalid(`Enter a valid ${label} (up to ${max} characters).`);
  }
  return value.trim();
}

function resaleLink(value: unknown) {
  if (!value) return "";
  let url: URL;
  try { url = new URL(field(value, "resale link", 600)); } catch { return invalid("Enter the full Ticketmaster resale link."); }
  if (url.origin !== "https://secure.ticketmaster.com" || url.username || url.password ||
      !/^\/rs\/[a-z0-9]+\/[a-z0-9_-]+\/?$/i.test(url.pathname)) {
    return invalid("Use the individual secure.ticketmaster.com/rs/ listing, or choose issuer transfer.");
  }
  return url.origin + url.pathname;
}

function purchaseProof(value: unknown) {
  if (typeof value !== "string" || value.length > 524288 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    return invalid("Attach a redacted purchase receipt.");
  }
  const jpeg = Buffer.from(value, "base64");
  if (jpeg.length < 16 || jpeg[0] !== 255 || jpeg[1] !== 216 || jpeg[2] !== 255 || jpeg.readUInt16BE(jpeg.length - 2) !== 0xffd9) {
    return invalid("The purchase receipt could not be read as a JPEG image.");
  }
  return jpeg;
}

function listingView(row: Pick<Listing, "id" | "name" | "starts" | "details" | "status" | "version">) {
  const details = JSON.parse(row.details) as ListingDetails;
  return { id: row.id, name: row.name, starts: row.starts, ...details, status: row.status, version: row.version };
}

export type MarketListing = ReturnType<typeof listingView>;

export class TicketMarket {
  constructor(private readonly db: SqlConnection) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS fan_listings (
        id TEXT NOT NULL UNIQUE, owner TEXT NOT NULL, name TEXT NOT NULL, starts INTEGER NOT NULL,
        details TEXT NOT NULL, proof BLOB, payout TEXT, status TEXT NOT NULL DEFAULT 'open',
        recipient TEXT, version INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS fan_listing_owner ON fan_listings(owner);
      CREATE INDEX IF NOT EXISTS fan_listing_status ON fan_listings(status);
      CREATE INDEX IF NOT EXISTS fan_listing_event ON fan_listings(starts, name, ${listingVenue}) WHERE status = 'open';
      CREATE TABLE IF NOT EXISTS fan_requests (
        listing TEXT NOT NULL, buyer TEXT NOT NULL, email TEXT NOT NULL, reference TEXT NOT NULL UNIQUE,
        PRIMARY KEY(listing, buyer)
      );
      CREATE INDEX IF NOT EXISTS fan_request_buyer ON fan_requests(buyer);
      CREATE TRIGGER IF NOT EXISTS fan_release_request AFTER UPDATE OF status ON fan_listings
        WHEN OLD.status = 'reserved' AND NEW.status = 'open' BEGIN
          DELETE FROM fan_requests WHERE listing = NEW.id AND buyer = OLD.recipient;
        END;
    `);
  }

  search({ event, venue, category, currency, maxPrice, startsFrom, startsBefore,
    before = Number.MAX_SAFE_INTEGER, limit = 30, session }: ListingSearch) {
    const currencyCode = currency?.toUpperCase();
    if (currencyCode !== undefined && !currencies.has(currencyCode)) return invalid("Use a valid currency code, for example IDR.");
    if (startsFrom !== undefined && startsBefore !== undefined && startsFrom >= startsBefore) {
      return invalid("startsBefore must be later than startsFrom.");
    }
    let priceLimit: string | undefined;
    if (maxPrice !== undefined) {
      if (!currencyCode) return invalid("Include a currency when setting maxPrice.");
      const [whole, fraction = ""] = maxPrice.split(".");
      priceLimit = whole + fraction.padEnd(4, "0");
    }
    const conditions = [availableListings, "rowid < ?"];
    const bindings: (string | number)[] = [Date.now(), before];
    for (const [condition, value] of [
      ["instr(lower(name), lower(?)) > 0", event],
      [`instr(lower(${listingVenue}), lower(?)) > 0`, venue],
      ["instr(lower(json_extract(details, '$.category')), lower(?)) > 0", category],
      ["json_extract(details, '$.currency') = ?", currencyCode],
      [`${scaledListingAmount} <= CAST(? AS INTEGER)`, priceLimit],
      ["starts >= ?", startsFrom],
      ["starts < ?", startsBefore],
      ["name = ?", session?.name],
      [`${listingVenue} = ?`, session?.venue],
      ["starts = ?", session?.starts],
    ] as const) {
      if (value === undefined) continue;
      conditions.push(condition);
      bindings.push(value);
    }
    const rows = this.db.prepare(`SELECT rowid AS cursor, ${publicFields} FROM fan_listings
      WHERE ${conditions.join(" AND ")} ORDER BY rowid DESC LIMIT ?`).all(...bindings, limit + 1);
    const page = rows.slice(0, limit);
    return { listings: page.map(row => listingView(row as Listing)), next: rows.length > limit ? Number(page.at(-1)!.cursor) : null };
  }

  eventsWithListings(limit: number) {
    return this.db.prepare(`SELECT DISTINCT name, starts, ${listingVenue} AS venue FROM fan_listings
      WHERE ${availableListings} ORDER BY starts, name, venue LIMIT ?`).all(Date.now(), limit) as MarketEvent[];
  }

  publicListing(id: string) {
    if (!uuid.test(id)) return;
    const row = this.db.prepare(`SELECT ${publicFields} FROM fan_listings WHERE id = ?`).get(id);
    return row && listingView(row as Listing);
  }

  handle(method: string, url: URL, authorization: string | undefined, input: Input) {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(authorization ?? "")?.[1];
    const actor = token && createHash("sha256").update(token).digest("hex");
    const path = url.pathname.slice("/market-api/".length);
    if (method === "GET" && path === "listings") {
      const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
      const before = Number(url.searchParams.get("before") ?? Number.MAX_SAFE_INTEGER);
      if (!Number.isSafeInteger(before) || before < 1) return invalid("Invalid page.");
      return this.search({ event: q, before });
    }
    const [collection, id, action, extra] = path.split("/");
    if (collection === "listings" && id && !uuid.test(id)) throw new MarketError(404, "Listing not found.");
    if (path === "activity" && method === "GET" && !actor) return { listings: [] };
    if ((!id || method !== "GET" || action) && !actor) throw new MarketError(401, "Restore your private access code to continue.");
    if (path === "activity" && method === "GET") {
      const rows = this.db.prepare(`SELECT ${publicFields}, owner FROM fan_listings WHERE owner = ?
        OR id IN (SELECT listing FROM fan_requests WHERE buyer = ?) ORDER BY rowid DESC`).all(actor!, actor!);
      return { listings: rows.map(row => ({ ...listingView(row as Listing), role: actor === row.owner ? "seller" : "buyer" })) };
    }
    if (path === "listings" && method === "POST") return this.publish(input, actor!);
    if (collection !== "listings" || !id || extra) throw new MarketError(404, "Listing not found.");
    const row = this.db.prepare(`SELECT ${publicFields}, owner, recipient, proof IS NOT NULL AS proofAvailable
      FROM fan_listings WHERE id = ?`).get(id) as Listing | undefined;
    if (!row) throw new MarketError(404, "Listing not found.");
    const seller = row.owner === actor;
    const recipient = Boolean(actor && actor === row.recipient);
    if (method === "GET" && !action) {
      const requested = Boolean(actor && this.db.prepare("SELECT 1 FROM fan_requests WHERE listing = ? AND buyer = ?").get(id, actor));
      const requests = seller ? this.db.prepare(`SELECT reference, email, buyer = ? AS selected FROM fan_requests
        WHERE listing = ? AND (? = 'open' OR buyer = ?) ORDER BY rowid`).all(row.recipient, id, row.status, row.recipient) : [];
      let payout = null;
      if (seller || (recipient && ["received", "payment-sent"].includes(row.status))) {
        const info = this.db.prepare("SELECT payout FROM fan_listings WHERE id = ?").get(id)?.payout;
        if (typeof info === "string") payout = JSON.parse(info);
      }
      return { ...listingView(row), role: seller ? "seller" : recipient ? "recipient" : requested ? "requester" : "visitor",
        requests, payout, canViewProof: Boolean(row.proofAvailable && (seller || recipient)) };
    }
    if (method === "GET" && action === "proof") {
      if (!seller && !recipient) throw new MarketError(403, "This receipt is private.");
      const proof: unknown = this.db.prepare("SELECT proof FROM fan_listings WHERE id = ?").get(id)?.proof;
      if (!(proof instanceof Uint8Array) && !(proof instanceof ArrayBuffer)) throw new MarketError(404, "Receipt unavailable.");
      return { jpeg: Buffer.from(new Uint8Array(proof)).toString("base64") };
    }
    if (method !== "POST" || !action) throw new MarketError(405, "Method not allowed.");
    const open = row.status === "open" && row.starts > Date.now();
    if (action === "request" && !seller && open && !JSON.parse(row.details).checkout) {
      const email = field(input.email, "recipient email", 254);
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return invalid("Enter the email you use with the ticket issuer.");
      this.db.prepare(`INSERT INTO fan_requests(listing, buyer, email, reference) VALUES(?, ?, ?, ?)
        ON CONFLICT(listing,buyer) DO UPDATE SET email = excluded.email`).run(id, actor!, email, crypto.randomUUID());
      return { ok: true };
    }
    if (action === "cancel-request" && !recipient && !seller) {
      this.db.prepare("DELETE FROM fan_requests WHERE listing = ? AND buyer = ?").run(id, actor!);
      return { ok: true };
    }
    if (row.version !== input.version) throw new MarketError(409, "This listing changed. Refresh and check its status.");
    let status: string;
    let selected = row.recipient;
    if (action === "withdraw" && seller && ["open", "reserved"].includes(row.status)) {
      status = "withdrawn";
      selected = null;
    } else if (action === "accept" && seller && open) {
      const request = this.db.prepare("SELECT buyer FROM fan_requests WHERE listing = ? AND reference = ?").get(id, String(input.reference));
      if (!request) throw new MarketError(409, "This request is no longer available.");
      selected = String(request.buyer);
      status = "reserved";
    } else if (action === "release" && (seller || recipient) && row.status === "reserved") {
      status = "open";
      selected = null;
    } else if (action === "sent" && seller && row.status === "reserved") {
      status = "sent";
    } else if (action === "received" && recipient && row.status === "sent") {
      status = "received";
    } else if (action === "payment-sent" && recipient && row.status === "received") {
      status = "payment-sent";
    } else if (action === "paid" && seller && row.status === "payment-sent") {
      status = "paid";
    } else throw new MarketError(409, "This action is unavailable for this listing.");
    const result = this.db.prepare(`UPDATE fan_listings SET status = ?, recipient = ?, version = version + 1,
      proof = CASE WHEN ? IN ('withdrawn','received') THEN NULL ELSE proof END,
      payout = CASE WHEN ? IN ('withdrawn','paid') THEN NULL ELSE payout END WHERE id = ? AND version = ?`)
      .run(status, selected, status, status, id, row.version);
    if (!result.changes) throw new MarketError(409, "This listing changed. Refresh and check its status.");
    return { ok: true };
  }

  private publish(input: Input, owner: string) {
    const { id } = input;
    if (typeof id !== "string" || !uuid.test(id)) return invalid("Invalid listing ID.");
    const existing = this.db.prepare("SELECT owner FROM fan_listings WHERE id = ?").get(id);
    if (existing?.owner === owner) return { id };
    if (existing) throw new MarketError(409, "This listing ID is already in use.");
    const name = field(input.name, "event name", 120);
    const starts = input.starts;
    if (typeof starts !== "number" || !Number.isSafeInteger(starts) || starts <= Date.now() || starts > 8640000000000000) return invalid("Choose a future event date and time.");
    const venue = field(input.venue, "venue or city", 160);
    const category = field(input.category, "ticket category or seat", 100);
    const issuer = field(input.issuer, "ticket issuer", 100);
    const currency = field(input.currency, "currency code", 3).toUpperCase();
    if (!currencies.has(currency)) return invalid("Use a valid three-letter currency code, for example IDR.");
    const amount = field(input.amount, "face value", 19);
    const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits!;
    if (!marketPricePattern.test(amount) || (amount.split(".")[1]?.length ?? 0) > digits || Number(amount) <= 0) {
      return invalid(`Enter the original price in ${currency}, with up to ${digits} decimal places.`);
    }
    if (input.transferable !== true) return invalid("Confirm that the issuer allows this ticket to be resold and transferred.");
    const checkout = resaleLink(input.checkout);
    const proof = checkout ? null : purchaseProof(input.proof);
    const payout = checkout ? null : JSON.stringify({ payee: field(input.payee, "account holder name", 100),
      account: field(input.paymentAccount, "bank name and account number or payment alias", 180) });
    this.db.prepare("INSERT INTO fan_listings(id, owner, name, starts, details, proof, payout) VALUES(?, ?, ?, ?, ?, ?, ?)")
      .run(id, owner, name, starts, JSON.stringify({ venue, category, issuer, currency, amount, checkout }), proof, payout);
    return { id };
  }
}
