import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { StatementSync } from "node:sqlite";
import type { Address, Hash, Hex } from "viem";
import type { AdmittedAgentRequest, AgentOrderProof } from "./agent-checkout.js";
import { address, json, parseDeployment, type Deployment, type EventDetails } from "./chain.js";
import { QueueChain, type AuditEntry } from "./projection.js";
import { auditRecordHash, confirmedAllocations, emptyAuditHead, type AuditData, type AuditRecord, type Enrollment } from "./queue-audit.js";

export interface ChainEvent {
  block: number;
  index: number;
  tx: Hash;
  blockHash?: Hash;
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
  onchainId?: string | null;
  joinedTx?: Hash | null;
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

const queueJobFields = "id, event, entry_id AS entryId, signer, nonce, raw, tx_hash AS hash, created_at AS createdAt";

export interface DecisionBasis {
  basis: Checkpoint;
  ticketId: string;
  listingId: string;
}

export interface SqlConnection {
  exec(sql: string): void;
  prepare(sql: string): Pick<StatementSync, "get" | "all" | "run">;
  close(): void;
  transactionSync?<T>(work: () => T): T;
}

export class Store {
  private readonly db: SqlConnection;

  constructor(source: string | SqlConnection, chainId?: number) {
    if (typeof source === "string") {
      if (source !== ":memory:") mkdirSync(dirname(source), { recursive: true });
      const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
      this.db = new sqlite.DatabaseSync(source);
      this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    } else this.db = source;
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
      CREATE INDEX IF NOT EXISTS chain_events_issuance ON chain_events(event, CAST(json_extract(args, '$.ticketId') AS TEXT))
        WHERE name IN ('PrimaryPurchased', 'TicketImported');
      CREATE TABLE IF NOT EXISTS queue_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event TEXT NOT NULL,
        tier TEXT NOT NULL,
        buyer TEXT NOT NULL,
        after_block INTEGER NOT NULL,
        withdrawn INTEGER NOT NULL DEFAULT 0,
        current INTEGER NOT NULL DEFAULT 1,
        onchain_id TEXT,
        joined_tx TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS queue_one_current ON queue_entries(event, tier, buyer) WHERE current = 1;
      CREATE INDEX IF NOT EXISTS queue_entries_order ON queue_entries(event, id);
      CREATE TABLE IF NOT EXISTS queue_audit_key (id INTEGER PRIMARY KEY CHECK(id = 1), key TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS queue_audit_scope (event TEXT PRIMARY KEY, legacy_through_block INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS queue_audit_log (
        event TEXT NOT NULL,
        tier TEXT NOT NULL,
        position INTEGER NOT NULL,
        previous_hash TEXT NOT NULL,
        hash TEXT NOT NULL,
        data TEXT NOT NULL,
        enrollment_id INTEGER,
        decision_tx TEXT,
        PRIMARY KEY (event, tier, position)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS queue_audit_enrollment ON queue_audit_log(enrollment_id) WHERE enrollment_id IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS queue_audit_decision ON queue_audit_log(decision_tx) WHERE decision_tx IS NOT NULL;
      CREATE TABLE IF NOT EXISTS standby_orders (
        entry_id INTEGER PRIMARY KEY,
        order_ref TEXT NOT NULL,
        nonce TEXT,
        valid_before TEXT,
        signature TEXT
      );
      CREATE TABLE IF NOT EXISTS agent_requests (
        request_id TEXT PRIMARY KEY,
        request TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS agent_orders (
        order_ref TEXT PRIMARY KEY,
        proof TEXT NOT NULL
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
      CREATE INDEX IF NOT EXISTS offer_jobs_signer_nonce ON offer_jobs(signer COLLATE NOCASE, nonce);
      CREATE INDEX IF NOT EXISTS offer_jobs_pending_event ON offer_jobs(event, id) WHERE outcome IS NULL;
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
    // Relayer limits count sponsored transactions by submission time. Rows from before this column count as old.
    if (!this.db.prepare("PRAGMA table_info(relay_jobs)").all().some(({ name }) => name === "created_at")) {
      this.db.exec("ALTER TABLE relay_jobs ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0");
    }
    if (!this.db.prepare("PRAGMA table_info(relay_submissions)").all().length) {
      this.transaction(() => this.db.exec(`
        CREATE TABLE IF NOT EXISTS relay_submissions (tx_hash TEXT PRIMARY KEY, buyer TEXT NOT NULL, created_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS relay_submissions_time ON relay_submissions(created_at);
        INSERT OR IGNORE INTO relay_submissions SELECT tx_hash, buyer, created_at FROM relay_jobs WHERE created_at > 0;
      `));
    }
    // Demo wallet grants. The faucet journals each signed transfer before broadcast, like the relayer.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS demo_grants (
        wallet TEXT PRIMARY KEY,
        client TEXT NOT NULL,
        tx_hash TEXT NOT NULL,
        raw TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS demo_grants_time ON demo_grants(created_at);
    `);
    const queueColumns = this.db.prepare("PRAGMA table_info(queue_entries)").all().map(({ name }) => name);
    if (!queueColumns.includes("onchain_id")) {
      this.db.exec("ALTER TABLE queue_entries ADD COLUMN onchain_id TEXT");
    }
    if (!queueColumns.includes("joined_tx")) {
      this.db.exec("ALTER TABLE queue_entries ADD COLUMN joined_tx TEXT");
    }
    this.db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS queue_onchain_entry
      ON queue_entries(event, tier, buyer, onchain_id, joined_tx) WHERE onchain_id IS NOT NULL`);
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
      const allocations: ChainEvent[] = [];
      const bind = this.db.prepare(`INSERT OR IGNORE INTO queue_entries(event, tier, buyer, after_block, current, onchain_id, joined_tx)
        VALUES (?, ?, ?, ?, 0, ?, ?)`);
      for (const log of logs) {
        if (!insert.run(event, log.block, log.index, log.tx, log.name, json(log.args)).changes) continue;
        if (log.name === "OfferReserved" || log.name === "StandbyFilled") allocations.push(log);
        if (log.name === "WaitlistJoined") {
          bind.run(event, String(log.args.tierId), address(log.args.buyer), log.block, String(log.args.entryId), log.tx);
        }
      }
      if (this.auditStart(event) !== undefined) this.recordAllocations(event, allocations);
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
      for (const { tier } of this.db.prepare("SELECT DISTINCT tier FROM queue_audit_log WHERE event = ?").all(event)) {
        this.appendAudit(event, String(tier), { kind: "rewind", aboveBlock: above });
      }
    });
  }

  auditStart(event: Address): number | undefined {
    return this.db.prepare("SELECT legacy_through_block AS block FROM queue_audit_scope WHERE event = ?")
      .get(event)?.block as number | undefined;
  }

  startQueueAudit(event: Address, legacyThroughBlock: number) {
    if (this.auditStart(event) !== undefined) return;
    this.transaction(() => {
      if (!this.db.prepare("INSERT OR IGNORE INTO queue_audit_scope VALUES (?, ?)").run(event, legacyThroughBlock).changes) return;
      for (const entry of this.auditEntries(event)) this.recordEnrollment(event, entry, true);
      const rows = this.db.prepare(`SELECT block, log_index AS 'index', tx, name, args FROM chain_events
        WHERE event = ? AND name IN ('OfferReserved', 'StandbyFilled') ORDER BY block, log_index`).all(event) as unknown as
        (Omit<ChainEvent, "args"> & { args: string })[];
      this.recordAllocations(event, rows.map((row) => ({ ...row, args: JSON.parse(row.args) })));
    });
  }

  queueAuditKey(load: () => Hex): Hex {
    const current = this.db.prepare("SELECT key FROM queue_audit_key WHERE id = 1").get();
    if (current) return current.key as Hex;
    this.db.prepare("INSERT OR IGNORE INTO queue_audit_key VALUES (1, ?)").run(load());
    return this.queueAuditKey(load);
  }

  private auditHead(event: Address, tier: string) {
    return (this.db.prepare(`SELECT position AS 'index', hash FROM queue_audit_log
      WHERE event = ? AND tier = ? ORDER BY position DESC LIMIT 1`).get(event, tier) as
      { index: number; hash: Hash } | undefined) ?? emptyAuditHead;
  }

  private appendAudit(event: Address, tier: string, data: AuditData) {
    const head = this.auditHead(event, tier);
    const record = { index: head.index + 1, previousHash: head.hash, data };
    const hash = auditRecordHash(event, tier, record);
    this.db.prepare("INSERT INTO queue_audit_log VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(event, tier, record.index, record.previousHash, hash, json(data),
        data.kind === "enrolled" ? data.entryId : null, data.kind === "decision" ? data.transactionHash : null);
  }

  auditEnrollment(event: Address, tier: string, entryId: number) {
    const row = this.db.prepare(`SELECT position AS 'index', previous_hash AS previousHash, hash, data
      FROM queue_audit_log WHERE enrollment_id = ? AND event = ? AND tier = ?`).get(entryId, event, tier) as
      (Omit<AuditRecord, "data"> & { data: string }) | undefined;
    return row && { ...row, data: JSON.parse(row.data) as Enrollment };
  }

  auditPage(event: Address, tier: string, after: number, limit: number) {
    return this.transaction(() => {
      const asOf = this.cursor(event);
      const legacyThroughBlock = this.auditStart(event);
      if (!asOf || legacyThroughBlock === undefined) return;
      const head = this.auditHead(event, tier);
      const rows = this.db.prepare(`SELECT position AS 'index', previous_hash AS previousHash, hash, data
        FROM queue_audit_log WHERE event = ? AND tier = ? AND position > ? ORDER BY position LIMIT ?`)
        .all(event, tier, after, limit) as unknown as (Omit<AuditRecord, "data"> & { data: string })[];
      const records = rows.map((row) => ({ ...row, data: JSON.parse(row.data) as AuditData }));
      const last = records.at(-1)?.index ?? after;
      return { head: { ...head, asOf, legacyThroughBlock }, records, nextAfter: last < head.index ? last : null };
    });
  }

  private recordAllocations(event: Address, logs: ChainEvent[]) {
    for (const allocation of confirmedAllocations(logs)) {
      const issued = this.db.prepare(`SELECT json_extract(args, '$.tierId') AS tier FROM chain_events
        WHERE event = ? AND name IN ('PrimaryPurchased', 'TicketImported') AND CAST(json_extract(args, '$.ticketId') AS TEXT) = ?`)
        .get(event, allocation.ticketId);
      if (issued?.tier == null) throw new Error("Allocation is missing its ticket issuance");
      const tier = String(issued.tier);
      const decision = this.db.prepare("SELECT position FROM queue_audit_log WHERE decision_tx = ? AND event = ? AND tier = ?")
        .get(allocation.transactionHash, event, tier);
      this.appendAudit(event, tier, { kind: "allocation", ...allocation, decisionIndex: decision ? Number(decision.position) : null });
    }
  }

  private auditEntries(event: Address, tier?: string, through?: number): AuditEntry[] {
    const entries = this.db.prepare(`SELECT id, tier, buyer, after_block AS afterBlock, withdrawn, current
      FROM queue_entries WHERE event = ? AND (? IS NULL OR tier = ?) AND (? IS NULL OR id <= ?) ORDER BY id`)
      .all(event, tier ?? null, tier ?? null, through ?? null, through ?? null) as unknown as (QueueEntry & { current: number })[];
    const access = this.access(event);
    return entries.map((entry) => ({ ...entry, restricted: access.restricted && !access.wallets.has(entry.buyer) }));
  }

  private recordEnrollment(event: Address, entry: Omit<AuditEntry, "current">, legacy: boolean) {
    this.appendAudit(event, entry.tier, { kind: "enrolled", entryId: entry.id, wallet: entry.buyer,
      joinedAfterBlock: entry.afterBlock, withdrawn: Boolean(entry.withdrawn), restricted: entry.restricted, legacy });
  }

  private auditAdmissionChanges(event: Address, before: ReturnType<Store["access"]>) {
    for (const entry of this.auditEntries(event)) {
      if (entry.current && entry.restricted !== (before.restricted && !before.wallets.has(entry.buyer))) {
        this.appendAudit(event, entry.tier, { kind: "admission", entryId: entry.id, restricted: entry.restricted });
      }
    }
  }

  currentEntries(event: Address): QueueEntry[] {
    return this.db.prepare(
      `SELECT id, tier, buyer, after_block AS afterBlock, withdrawn, onchain_id AS onchainId, joined_tx AS joinedTx
       FROM queue_entries WHERE event = ? AND current = 1 ORDER BY id`,
    ).all(event) as unknown as QueueEntry[];
  }

  onchainEntries(event: Address): QueueEntry[] {
    return this.db.prepare(
      `SELECT id, tier, buyer, after_block AS afterBlock, withdrawn, onchain_id AS onchainId, joined_tx AS joinedTx
       FROM queue_entries WHERE event = ? AND onchain_id IS NOT NULL`,
    ).all(event) as unknown as QueueEntry[];
  }

  enqueue(event: Address, tier: string, buyer: Address, afterBlock: number, replace?: number) {
    this.transaction(() => {
      if (replace !== undefined) {
        const old = this.db.prepare("UPDATE queue_entries SET current = 0 WHERE event = ? AND tier = ? AND buyer = ? AND id = ? AND current = 1")
          .run(event, tier, buyer, replace);
        if (!old.changes) return;
      }
      this.insertEntry(event, tier, buyer, afterBlock);
    });
  }

  private insertEntry(event: Address, tier: string, buyer: Address, afterBlock: number) {
    const insertion = this.db.prepare("INSERT OR IGNORE INTO queue_entries(event, tier, buyer, after_block) VALUES (?, ?, ?, ?)")
      .run(event, tier, buyer, afterBlock);
    if (insertion.changes && this.auditStart(event) !== undefined) {
      const access = this.db.prepare(`SELECT 1 FROM event_admission WHERE event = ? AND restricted = 1
        AND NOT EXISTS (SELECT 1 FROM allowed_wallets WHERE event = ? AND wallet = ?)`).get(event, event, buyer);
      this.recordEnrollment(event, { id: Number(insertion.lastInsertRowid), tier, buyer, afterBlock, withdrawn: 0, restricted: Boolean(access) }, false);
    }
    return Number(insertion.changes);
  }

  withdraw(entryId: number) {
    return this.transaction(() => {
      const result = this.db.prepare(
        `UPDATE queue_entries SET withdrawn = 1 WHERE id = ? AND current = 1 AND withdrawn = 0
         AND NOT EXISTS (SELECT 1 FROM offer_jobs WHERE entry_id = ? AND outcome IS NULL)`,
      ).run(entryId, entryId);
      if (result.changes) {
        this.db.prepare("DELETE FROM standby_orders WHERE entry_id = ?").run(entryId);
        const entry = this.db.prepare("SELECT event, tier FROM queue_entries WHERE id = ?").get(entryId)!;
        if (this.auditStart(entry.event as Address) !== undefined) {
          this.appendAudit(entry.event as Address, String(entry.tier), { kind: "withdrawn", entryId });
        }
      }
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

  saveAgentRequest(id: Hash, request: AdmittedAgentRequest) {
    this.db.prepare("INSERT OR IGNORE INTO agent_requests(request_id, request) VALUES (?, ?)")
      .run(id, json(request));
  }

  agentRequest(id: Hash): AdmittedAgentRequest | undefined {
    const row = this.db.prepare("SELECT request FROM agent_requests WHERE request_id = ?").get(id);
    if (row) return JSON.parse(String(row.request));
  }

  agentOrder(orderRef: Hash): AgentOrderProof | undefined {
    const row = this.db.prepare("SELECT proof FROM agent_orders WHERE order_ref = ?").get(orderRef);
    if (row) return JSON.parse(String(row.proof));
  }

  armStandby(entryId: number, order: StandbyOrder, agentProof?: AgentOrderProof) {
    const agentOrder = Number(Boolean(agentProof));
    return this.transaction(() => {
      const result = this.db.prepare(`INSERT INTO standby_orders(entry_id, order_ref, nonce, valid_before, signature)
        SELECT ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM queue_entries WHERE id = ? AND (current = 1 OR onchain_id IS NOT NULL) AND withdrawn = 0)
        AND NOT EXISTS (SELECT 1 FROM offer_jobs WHERE entry_id = ? AND outcome IS NULL)
        AND (? OR EXISTS (SELECT 1 FROM standby_orders WHERE entry_id = ? AND order_ref = ?))
        ON CONFLICT(entry_id) DO UPDATE SET order_ref = excluded.order_ref, nonce = excluded.nonce,
          valid_before = excluded.valid_before, signature = excluded.signature
        WHERE (standby_orders.order_ref = excluded.order_ref OR (? AND standby_orders.signature IS NULL))
        AND (standby_orders.signature IS NULL OR standby_orders.signature = excluded.signature)`)
        .run(entryId, order.orderRef, order.nonce, order.validBefore, order.signature,
          entryId, entryId, agentOrder, entryId, order.orderRef, agentOrder);
      if (result.changes !== 1) return false;
      if (agentProof) {
        this.db.prepare("INSERT OR IGNORE INTO agent_orders(order_ref, proof) VALUES (?, ?)").run(order.orderRef, json(agentProof));
      }
      return true;
    });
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
    const statement = this.db.prepare(
      `SELECT ${queueJobFields} FROM offer_jobs WHERE outcome IS NULL ${event ? "AND event = ?" : ""} ORDER BY id LIMIT 1`,
    );
    return statement.get(...(event ? [event] : [])) as unknown as Job | undefined;
  }

  nextJobForSigner(signer: Address): Job | undefined {
    return this.db.prepare(
      `SELECT ${queueJobFields} FROM offer_jobs WHERE signer = ? COLLATE NOCASE AND outcome IS NULL ORDER BY nonce, id LIMIT 1`,
    ).get(signer) as unknown as Job | undefined;
  }

  confirmedQueueTransaction(event: Address, hash: Hash): number | undefined {
    const log = this.db.prepare(
      "SELECT block FROM chain_events WHERE event = ? AND tx = ? AND name IN ('OfferReserved', 'WaitlistJoined', 'WaitlistLeft')",
    ).get(event, hash);
    return log ? Number(log.block) : undefined;
  }

  storeJob(job: Omit<Job, "id">, expectedStandbySignature?: Hex | null, target?: DecisionBasis): boolean {
    return this.transaction(() => {
      if (this.nextJobForSigner(job.signer) || this.nextJob(job.event)) return false;
      // Another caller could have resolved a job since this transaction's nonce was read.
      if (this.db.prepare("SELECT 1 FROM offer_jobs WHERE signer = ? COLLATE NOCASE AND nonce >= ? LIMIT 1")
        .get(job.signer, job.nonce)) return false;
      if (expectedStandbySignature !== undefined &&
          (this.standbyOrder(job.entryId)?.signature ?? null) !== expectedStandbySignature) return false;
      // Wallet-signed queue updates can be submitted before an entry has an ID.
      if (job.entryId !== 0) {
        const eligible = this.db.prepare(
          `SELECT tier, after_block AS afterBlock, onchain_id AS onchainId FROM queue_entries q WHERE id = ? AND event = ? AND (
             onchain_id IS NOT NULL OR (
               current = 1 AND withdrawn = 0 AND (
                 NOT EXISTS (SELECT 1 FROM event_admission a WHERE a.event = q.event AND a.restricted = 1)
                 OR EXISTS (SELECT 1 FROM allowed_wallets w WHERE w.event = q.event AND w.wallet = q.buyer)
               )
             )
           )`,
        ).get(job.entryId, job.event);
        if (!eligible) return false;

        if (!eligible.onchainId && this.auditStart(job.event) !== undefined) {
          const cursor = this.cursor(job.event);
          if (!target || !cursor || cursor.block !== target.basis.block || cursor.hash !== target.basis.hash ||
              Number(eligible.afterBlock) > cursor.block) return false;
          const tier = String(eligible.tier);
          const chain = new QueueChain(this.events(job.event));
          const skipped = chain.decisionSkips(this.auditEntries(job.event, tier, job.entryId), job.entryId, tier,
            target.ticketId, target.listingId, cursor.time);
          if (!skipped) return false;
          this.appendAudit(job.event, tier, { kind: "decision", ...target, basis: cursor,
            transactionHash: job.hash, entryId: job.entryId, skipped });
        }
      }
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
    this.transaction(() => {
      const before = this.auditStart(event) === undefined ? undefined : this.access(event);
      this.db.prepare("INSERT OR REPLACE INTO event_admission VALUES (?, ?)").run(event, Number(restricted));
      if (before && before.restricted !== restricted) this.auditAdmissionChanges(event, before);
    });
  }

  importWallets(
    event: Address, rows: { wallet: Address; identity: string | null }[], enrol?: { tier: string; block: number },
  ) {
    return this.transaction(() => {
      const before = this.auditStart(event) === undefined ? undefined : this.access(event);
      const invite = this.db.prepare(
        "INSERT INTO allowed_wallets VALUES (?, ?, ?) ON CONFLICT(event, wallet) DO UPDATE SET identity = COALESCE(excluded.identity, identity)",
      );
      for (const { wallet, identity } of rows) invite.run(event, wallet, identity);
      if (before?.restricted) this.auditAdmissionChanges(event, before);
      let enrolled = 0;
      if (enrol) {
        for (const { wallet } of rows) enrolled += this.insertEntry(event, enrol.tier, wallet, enrol.block);
      }
      return { allowed: rows.length, enrolled };
    });
  }

  removeWallet(event: Address, wallet: Address) {
    this.transaction(() => {
      const before = this.auditStart(event) === undefined ? undefined : this.access(event);
      const result = this.db.prepare("DELETE FROM allowed_wallets WHERE event = ? AND wallet = ?").run(event, wallet);
      if (result.changes && before?.restricted) this.auditAdmissionChanges(event, before);
    });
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

  saveRelay(job: Omit<RelayJob, "outcome">, createdAt = Date.now()) {
    this.transaction(() => {
      this.db.prepare(`
        INSERT OR REPLACE INTO relay_jobs(event, ticket_id, offer_id, buyer, signer, nonce, tx_hash, raw, outcome, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
      `).run(job.event, job.ticketId, job.offerId, job.buyer, job.signer, job.nonce, job.hash, job.raw, createdAt);
      this.db.prepare("INSERT OR IGNORE INTO relay_submissions VALUES (?, ?, ?)").run(job.hash, job.buyer, createdAt);
    });
  }

  /** Sponsored transactions submitted since the given time, for one buyer or for all buyers. */
  relayCount(since: number, buyer?: Address): number {
    const row = buyer
      ? this.db.prepare("SELECT COUNT(*) AS count FROM relay_submissions WHERE created_at >= ? AND lower(buyer) = lower(?)").get(since, buyer)
      : this.db.prepare("SELECT COUNT(*) AS count FROM relay_submissions WHERE created_at >= ?").get(since);
    return Number(row?.count ?? 0);
  }

  resolveRelay(hash: Hash, outcome: "success" | "reverted" | "nonce-used") {
    this.db.prepare("UPDATE relay_jobs SET outcome = ? WHERE tx_hash = ?").run(outcome, hash);
  }

  demoGrant(wallet: Address): DemoGrant | undefined {
    return this.db.prepare(`
      SELECT wallet, client, tx_hash AS hash, raw, created_at AS createdAt FROM demo_grants WHERE lower(wallet) = lower(?)
    `).get(wallet) as unknown as DemoGrant | undefined;
  }

  saveDemoGrant(grant: DemoGrant) {
    this.db.prepare("INSERT INTO demo_grants(wallet, client, tx_hash, raw, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(grant.wallet, grant.client, grant.hash, grant.raw, grant.createdAt);
  }

  /** Demo wallet grants since the given time, for one hashed client or for everyone. */
  demoGrantCount(since: number, client?: string): number {
    const row = client
      ? this.db.prepare("SELECT COUNT(*) AS count FROM demo_grants WHERE created_at >= ? AND client = ?").get(since, client)
      : this.db.prepare("SELECT COUNT(*) AS count FROM demo_grants WHERE created_at >= ?").get(since);
    return Number(row?.count ?? 0);
  }
}

export interface DemoGrant {
  wallet: Address;
  /** SHA-256 of the requester's network address with a per-database salt. Raw addresses are never stored. */
  client: string;
  hash: Hash;
  raw: Hex;
  createdAt: number;
}
