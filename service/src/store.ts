import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { StatementSync } from "node:sqlite";
import type { Address, Hash, Hex } from "viem";
import { json, parseDeployment, type Deployment, type EventDetails } from "./chain.js";
import { TicketMarket } from "./market.js";

export interface ChainEvent {
  block: number;
  index: number;
  tx: Hash;
  name: string;
  args: Record<string, unknown>;
}

export interface Checkpoint {
  block: number;
  time: number;
  hash: Hash;
}

export interface PushEndpoint {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface RelayJob {
  event: Address;
  ticketId: string;
  offerId: string;
  buyer: Address;
  signer: Address;
  nonce: number;
  hash: Hash;
  raw: Hex;
  outcome: string | null;
}

export interface QueueEntry {
  id: number;
  tier: string;
  buyer: Address;
  afterBlock: number;
  withdrawn: number;
}

export interface StandbyOrder {
  orderRef: Hash;
  nonce: Hash;
  validBefore: string;
  signature: Hex;
}

export interface Job {
  id: number;
  event: Address;
  entryId: number;
  signer: Address;
  nonce: number;
  raw: Hex;
  hash: Hash;
  createdAt?: number;
}

export interface SqlConnection {
  exec(sql: string): void;
  prepare(sql: string): Pick<StatementSync, "get" | "all" | "run">;
  close(): void;
  transactionSync?<T>(work: () => T): T;
}

export class Store {
  private readonly db: SqlConnection;
  readonly market: TicketMarket;

  constructor(source: string | SqlConnection, chainId?: number) {
    if (typeof source === "string") {
      if (source !== ":memory:") mkdirSync(dirname(source), { recursive: true });
      const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
      this.db = new sqlite.DatabaseSync(source);
      this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    } else this.db = source;
    this.market = new TicketMarket(this.db);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS wallet_login (
        id TEXT PRIMARY KEY, origin TEXT NOT NULL, buyer TEXT NOT NULL, message TEXT, expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS wallet_login_expiry ON wallet_login(expires);
      CREATE TABLE IF NOT EXISTS chain_cursors (
        event TEXT NOT NULL,
        block INTEGER NOT NULL,
        time INTEGER NOT NULL,
        hash TEXT NOT NULL,
        PRIMARY KEY (event, block)
      );
      CREATE TABLE IF NOT EXISTS chain_events (
        event TEXT NOT NULL,
        block INTEGER NOT NULL,
        log_index INTEGER NOT NULL,
        tx TEXT NOT NULL,
        name TEXT NOT NULL,
        args TEXT NOT NULL,
        PRIMARY KEY (event, tx, log_index)
      );
      CREATE INDEX IF NOT EXISTS chain_events_order ON chain_events(event, block, log_index);
      CREATE TABLE IF NOT EXISTS queue_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event TEXT NOT NULL,
        tier TEXT NOT NULL,
        buyer TEXT NOT NULL,
        after_block INTEGER NOT NULL,
        withdrawn INTEGER NOT NULL DEFAULT 0,
        current INTEGER NOT NULL DEFAULT 1
      );
      CREATE UNIQUE INDEX IF NOT EXISTS queue_one_current ON queue_entries(event, tier, buyer) WHERE current = 1;
      CREATE TABLE IF NOT EXISTS standby_orders (
        entry_id INTEGER PRIMARY KEY,
        order_ref TEXT NOT NULL,
        nonce TEXT,
        valid_before TEXT,
        signature TEXT
      );
      CREATE TABLE IF NOT EXISTS offer_jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event TEXT NOT NULL,
        entry_id INTEGER NOT NULL,
        signer TEXT NOT NULL,
        nonce INTEGER NOT NULL,
        raw TEXT NOT NULL,
        tx_hash TEXT NOT NULL UNIQUE,
        outcome TEXT,
        resolved_block INTEGER,
        created_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS event_registry (
        event TEXT PRIMARY KEY,
        manifest TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS event_metadata (event TEXT PRIMARY KEY, details TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS event_admission (event TEXT PRIMARY KEY, restricted INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS allowed_wallets (
        event TEXT NOT NULL,
        wallet TEXT NOT NULL,
        identity TEXT,
        PRIMARY KEY (event, wallet),
        UNIQUE (event, identity)
      );
      CREATE TABLE IF NOT EXISTS push_settings (id INTEGER PRIMARY KEY CHECK(id = 1), keys TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS push_endpoints (
        endpoint TEXT PRIMARY KEY,
        buyer TEXT NOT NULL,
        subscription TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS push_by_buyer ON push_endpoints(buyer);
      CREATE TABLE IF NOT EXISTS push_deliveries (
        endpoint TEXT NOT NULL,
        event TEXT NOT NULL,
        hash TEXT NOT NULL,
        PRIMARY KEY (endpoint, event, hash)
      );
      CREATE TABLE IF NOT EXISTS relay_jobs (
        event TEXT NOT NULL,
        ticket_id TEXT NOT NULL,
        offer_id TEXT NOT NULL,
        buyer TEXT NOT NULL,
        signer TEXT NOT NULL,
        nonce INTEGER NOT NULL,
        tx_hash TEXT NOT NULL,
        raw TEXT NOT NULL,
        outcome TEXT,
        PRIMARY KEY (event, ticket_id, offer_id)
      );
    `);
    if (!this.db.prepare("PRAGMA table_info(offer_jobs)").all().some(({ name }) => name === "created_at")) {
      this.db.exec("ALTER TABLE offer_jobs ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0");
    }
    if (chainId !== undefined) {
      this.db.prepare("INSERT OR IGNORE INTO settings VALUES ('chainId', ?)").run(chainId);
      if (this.db.prepare("SELECT value FROM settings WHERE key = 'chainId'").get()?.value !== chainId) {
        this.db.close();
        throw new Error("This SQLite database belongs to a different chain");
      }
    }
  }

  close() {
    this.db.close();
  }

  private transaction<T>(work: () => T): T {
    if (this.db.transactionSync) return this.db.transactionSync(work);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  checkpoints(event: Address): Checkpoint[] {
    return this.db.prepare("SELECT block, time, hash FROM chain_cursors WHERE event = ? ORDER BY block DESC")
      .all(event) as unknown as Checkpoint[];
  }

  saveLogin(id: string, origin: string, buyer: Address, message: string | null, expires: number) {
    this.db.prepare("DELETE FROM wallet_login WHERE expires <= ?").run(Date.now());
    const count = this.db.prepare("SELECT COUNT(*) AS n FROM wallet_login WHERE (message IS NULL) = ?").get(Number(message === null));
    if (Number(count?.n) >= (message === null ? 5000 : 2000)) throw new Error("Sign-in is busy. Try again shortly.");
    this.db.prepare("INSERT INTO wallet_login VALUES (?, ?, ?, ?, ?)").run(id, origin, buyer, message, expires);
  }

  login(id: string, origin: string) {
    return this.db.prepare("SELECT buyer, message, expires FROM wallet_login WHERE id = ? AND origin = ? AND expires > ?")
      .get(id, origin, Date.now()) as { buyer: Address; message: string | null; expires: number } | undefined;
  }

  consumeChallenge(id: string, origin: string) {
    return this.db.prepare("DELETE FROM wallet_login WHERE id = ? AND origin = ? AND message IS NOT NULL AND expires > ?")
      .run(id, origin, Date.now()).changes === 1;
  }

  cursor(event: Address): Checkpoint | undefined {
    return this.db.prepare("SELECT block, time, hash FROM chain_cursors WHERE event = ? ORDER BY block DESC LIMIT 1")
      .get(event) as unknown as Checkpoint | undefined;
  }

  events(event: Address): ChainEvent[] {
    const rows = this.db.prepare(
      "SELECT block, log_index AS 'index', tx, name, args FROM chain_events WHERE event = ? ORDER BY block, log_index",
    ).all(event) as unknown as (Omit<ChainEvent, "args"> & { args: string })[];
    return rows.map((row) => ({ ...row, args: JSON.parse(row.args) as ChainEvent["args"] }));
  }

  commitPage(event: Address, checkpoint: Checkpoint, logs: ChainEvent[]) {
    this.transaction(() => {
      const insert = this.db.prepare("INSERT OR IGNORE INTO chain_events VALUES (?, ?, ?, ?, ?, ?)");
      for (const log of logs) insert.run(event, log.block, log.index, log.tx, log.name, json(log.args));
      this.db.prepare("INSERT OR REPLACE INTO chain_cursors VALUES (?, ?, ?, ?)")
        .run(event, checkpoint.block, checkpoint.time, checkpoint.hash);
    });
  }

  rewind(event: Address, above: number) {
    this.transaction(() => {
      this.db.prepare("DELETE FROM chain_events WHERE event = ? AND block > ?").run(event, above);
      this.db.prepare("DELETE FROM chain_cursors WHERE event = ? AND block > ?").run(event, above);
      this.db.prepare("UPDATE offer_jobs SET outcome = NULL, resolved_block = NULL WHERE event = ? AND resolved_block > ?")
        .run(event, above);
    });
  }

  currentEntries(event: Address): QueueEntry[] {
    return this.db.prepare(
      "SELECT id, tier, buyer, after_block AS afterBlock, withdrawn FROM queue_entries WHERE event = ? AND current = 1 ORDER BY id",
    ).all(event) as unknown as QueueEntry[];
  }

  enqueue(event: Address, tier: string, buyer: Address, afterBlock: number, replace?: number) {
    this.transaction(() => {
      if (replace !== undefined) {
        this.db.prepare("UPDATE queue_entries SET current = 0 WHERE event = ? AND id = ?").run(event, replace);
      }
      this.db.prepare("INSERT INTO queue_entries(event, tier, buyer, after_block) VALUES (?, ?, ?, ?)")
        .run(event, tier, buyer, afterBlock);
    });
  }

  withdraw(entryId: number) {
    return this.transaction(() => {
      const result = this.db.prepare(
        `UPDATE queue_entries SET withdrawn = 1 WHERE id = ? AND current = 1 AND withdrawn = 0
         AND NOT EXISTS (SELECT 1 FROM offer_jobs WHERE entry_id = ? AND outcome IS NULL)`,
      ).run(entryId, entryId);
      if (result.changes) this.db.prepare("DELETE FROM standby_orders WHERE entry_id = ?").run(entryId);
      return result.changes === 1;
    });
  }

  standbyReference(entryId: number): Hash {
    return this.transaction(() => {
      this.db.prepare("INSERT OR IGNORE INTO standby_orders(entry_id, order_ref) VALUES (?, ?)")
        .run(entryId, "0x" + randomBytes(32).toString("hex"));
      return this.db.prepare("SELECT order_ref FROM standby_orders WHERE entry_id = ?").get(entryId)!.order_ref as Hash;
    });
  }

  standbyOrder(entryId: number): StandbyOrder | undefined {
    return this.db.prepare(`SELECT order_ref AS orderRef, nonce, valid_before AS validBefore, signature
      FROM standby_orders WHERE entry_id = ? AND signature IS NOT NULL`).get(entryId) as unknown as StandbyOrder | undefined;
  }

  armStandby(entryId: number, order: StandbyOrder) {
    return this.db.prepare(`UPDATE standby_orders SET nonce = ?, valid_before = ?, signature = ?
      WHERE entry_id = ? AND order_ref = ?
      AND (signature IS NULL OR signature = ?)
      AND EXISTS (SELECT 1 FROM queue_entries WHERE id = entry_id AND current = 1 AND withdrawn = 0)
      AND NOT EXISTS (SELECT 1 FROM offer_jobs j WHERE j.entry_id = standby_orders.entry_id AND j.outcome IS NULL)`)
      .run(order.nonce, order.validBefore, order.signature, entryId, order.orderRef, order.signature).changes === 1;
  }

  stopStandby(entryId: number, orderRef: Hash) {
    return this.transaction(() => {
      const current = this.db.prepare("SELECT order_ref FROM standby_orders WHERE entry_id = ?").get(entryId);
      if (current?.order_ref !== orderRef) return true;
      if (this.db.prepare("SELECT 1 FROM offer_jobs WHERE entry_id = ? AND outcome IS NULL").get(entryId)) return false;
      this.db.prepare("DELETE FROM standby_orders WHERE entry_id = ?").run(entryId);
      return true;
    });
  }

  pendingEntries(event: Address): Set<number> {
    const rows = this.db.prepare("SELECT entry_id FROM offer_jobs WHERE event = ? AND outcome IS NULL")
      .all(event) as unknown as { entry_id: number }[];
    return new Set(rows.map((row) => row.entry_id));
  }

  nextJob(event?: Address): Job | undefined {
    const fields = "id, event, entry_id AS entryId, signer, nonce, raw, tx_hash AS hash, created_at AS createdAt";
    const statement = this.db.prepare(
      `SELECT ${fields} FROM offer_jobs WHERE outcome IS NULL AND (? IS NULL OR event = ?) ORDER BY id LIMIT 1`,
    );
    return statement.get(event ?? null, event ?? null) as unknown as Job | undefined;
  }

  confirmedReservation(event: Address, hash: Hash): number | undefined {
    const log = this.db.prepare(
      "SELECT block FROM chain_events WHERE event = ? AND tx = ? AND name = 'OfferReserved'",
    ).get(event, hash);
    return log ? Number(log.block) : undefined;
  }

  storeJob(job: Omit<Job, "id">, expectedStandbySignature?: Hex | null): boolean {
    return this.transaction(() => {
      if (this.nextJob()) return false;
      if (expectedStandbySignature !== undefined &&
          (this.standbyOrder(job.entryId)?.signature ?? null) !== expectedStandbySignature) return false;
      const eligible = this.db.prepare(
        `SELECT id FROM queue_entries q
         WHERE id = ? AND event = ? AND current = 1 AND withdrawn = 0
         AND (
           NOT EXISTS (SELECT 1 FROM event_admission a WHERE a.event = q.event AND a.restricted = 1)
           OR EXISTS (SELECT 1 FROM allowed_wallets w WHERE w.event = q.event AND w.wallet = q.buyer)
         )`,
      ).get(job.entryId, job.event);
      if (!eligible) return false;
      this.db.prepare("INSERT INTO offer_jobs(event, entry_id, signer, nonce, raw, tx_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(job.event, job.entryId, job.signer, job.nonce, job.raw, job.hash, Date.now());
      return true;
    });
  }

  resolveJob(id: number, outcome: "mined" | "reverted" | "nonce-used", block: number) {
    this.db.prepare("UPDATE offer_jobs SET outcome = ?, resolved_block = ? WHERE id = ? AND outcome IS NULL")
      .run(outcome, block, id);
  }

  registeredEvents(): Deployment[] {
    return this.db.prepare("SELECT manifest FROM event_registry ORDER BY rowid").all()
      .map(({ manifest }) => parseDeployment(JSON.parse(String(manifest))));
  }

  registerEvent(deployment: Deployment) {
    this.db.prepare("INSERT OR IGNORE INTO event_registry VALUES (?, ?)").run(deployment.address, json(deployment));
  }

  details(event: Address): EventDetails | undefined {
    const row = this.db.prepare("SELECT details FROM event_metadata WHERE event = ?").get(event);
    return row ? JSON.parse(String(row.details)) as EventDetails : undefined;
  }

  saveDetails(event: Address, details: EventDetails) {
    this.db.prepare("INSERT OR REPLACE INTO event_metadata VALUES (?, ?)").run(event, json(details));
  }

  access(event: Address) {
    const mode = this.db.prepare("SELECT restricted FROM event_admission WHERE event = ?").get(event);
    const wallets = this.db.prepare("SELECT wallet FROM allowed_wallets WHERE event = ? ORDER BY rowid").all(event);
    return { restricted: mode?.restricted === 1, wallets: new Set(wallets.map(({ wallet }) => wallet as Address)) };
  }

  setAccess(event: Address, restricted: boolean) {
    this.db.prepare("INSERT OR REPLACE INTO event_admission VALUES (?, ?)").run(event, Number(restricted));
  }

  importWallets(
    event: Address, rows: { wallet: Address; identity: string | null }[], enrol?: { tier: string; block: number },
  ) {
    return this.transaction(() => {
      const invite = this.db.prepare(
        "INSERT INTO allowed_wallets VALUES (?, ?, ?) ON CONFLICT(event, wallet) DO UPDATE SET identity = COALESCE(excluded.identity, identity)",
      );
      const add = this.db.prepare("INSERT OR IGNORE INTO queue_entries(event, tier, buyer, after_block) VALUES (?, ?, ?, ?)");
      let enrolled = 0;
      for (const { wallet, identity } of rows) {
        invite.run(event, wallet, identity);
        if (enrol) enrolled += Number(add.run(event, enrol.tier, wallet, enrol.block).changes);
      }
      return { allowed: rows.length, enrolled };
    });
  }

  removeWallet(event: Address, wallet: Address) {
    this.db.prepare("DELETE FROM allowed_wallets WHERE event = ? AND wallet = ?").run(event, wallet);
  }

  pushKeys(load: () => { publicKey: string; privateKey: string }): ReturnType<typeof load> {
    const existing = this.db.prepare("SELECT keys FROM push_settings WHERE id = 1").get();
    if (existing) return JSON.parse(String(existing.keys));
    const keys = load();
    this.db.prepare("INSERT OR IGNORE INTO push_settings VALUES (1, ?)").run(json(keys));
    return this.pushKeys(load);
  }

  subscribe(buyer: Address, subscription: PushEndpoint) {
    this.db.prepare("INSERT OR REPLACE INTO push_endpoints VALUES (?, ?, ?)")
      .run(subscription.endpoint, buyer, json(subscription));
  }

  subscribed(endpoint: string, buyer: Address) {
    return Boolean(this.db.prepare("SELECT 1 FROM push_endpoints WHERE endpoint = ? AND buyer = ?").get(endpoint, buyer));
  }

  unsubscribe(endpoint: string, buyer: Address) {
    this.db.prepare("DELETE FROM push_endpoints WHERE endpoint = ? AND buyer = ?").run(endpoint, buyer);
  }

  undelivered(buyer: Address, event: Address, hash: Hash): PushEndpoint[] {
    return this.db.prepare(`
      SELECT subscription FROM push_endpoints p WHERE buyer = ? AND NOT EXISTS (
        SELECT 1 FROM push_deliveries d WHERE d.endpoint = p.endpoint AND d.event = ? AND d.hash = ?
      )
    `).all(buyer, event, hash).map(({ subscription }) => JSON.parse(String(subscription)));
  }

  delivered(endpoint: string, event: Address, hash: Hash) {
    this.db.prepare("INSERT OR IGNORE INTO push_deliveries VALUES (?, ?, ?)").run(endpoint, event, hash);
  }

  relayJob(event: Address, ticketId: string, offerId: string): RelayJob | undefined {
    return this.db.prepare(`
      SELECT event, ticket_id AS ticketId, offer_id AS offerId, buyer, signer, nonce, tx_hash AS hash, raw, outcome
      FROM relay_jobs WHERE event = ? AND ticket_id = ? AND offer_id = ?
    `).get(event, ticketId, offerId) as unknown as RelayJob | undefined;
  }

  pendingRelay(signer: Address): RelayJob | undefined {
    return this.db.prepare(`
      SELECT event, ticket_id AS ticketId, offer_id AS offerId, buyer, signer, nonce, tx_hash AS hash, raw, outcome
      FROM relay_jobs WHERE signer = ? AND outcome IS NULL ORDER BY nonce LIMIT 1
    `).get(signer) as unknown as RelayJob | undefined;
  }

  saveRelay(job: Omit<RelayJob, "outcome">) {
    this.db.prepare("INSERT OR REPLACE INTO relay_jobs VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)")
      .run(job.event, job.ticketId, job.offerId, job.buyer, job.signer, job.nonce, job.hash, job.raw);
  }

  resolveRelay(hash: Hash, outcome: "success" | "reverted" | "nonce-used") {
    this.db.prepare("UPDATE relay_jobs SET outcome = ? WHERE tx_hash = ?").run(outcome, hash);
  }
}
