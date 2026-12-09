import { DurableObject } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { privateKeyToAccount } from "viem/accounts";
import manifest from "../../deployments/aevum.json";
import { api } from "../../service/src/api.ts";
import { address, assertChain, contract, parseDeployment, publicClient, verifyDeployment } from "../../service/src/chain.ts";
import { configuredQueueOperators } from "../../service/src/config.ts";
import { Projection } from "../../service/src/projection.ts";
import { Push } from "../../service/src/push.ts";
import { returnShowcaseSeat } from "../../service/src/showcase-returns.ts";
import { Relay } from "../../service/src/relay.ts";
import { DemoFaucet, faucetLimits } from "../../service/src/demo-faucet.ts";
import { Store } from "../../service/src/store.ts";
import { Worker, workerOptions } from "../../service/src/worker.ts";

function connection(storage) {
  const { sql } = storage;
  return {
    exec: (query) => sql.exec(query),
    prepare(query) {
      return {
        all: (...args) => sql.exec(query, ...args).toArray(),
        get: (...args) => sql.exec(query, ...args).next().value,
        run(...args) {
          sql.exec(query, ...args);
          return sql.exec("SELECT changes() AS changes, last_insert_rowid() AS lastInsertRowid").one();
        },
      };
    },
    transactionSync: (work) => storage.transactionSync(work),
    close() {},
  };
}

export class TicketDesk extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const origin = new URL(env.SEATRELIST_ORIGIN);
    const legacyOrigin = env.SEATRELIST_LEGACY_ORIGIN && new URL(env.SEATRELIST_LEGACY_ORIGIN);
    this.events = manifest.map(parseDeployment);
    this.chainId = this.events[0].chainId;
    this.store = new Store(connection(ctx.storage), this.chainId);
    for (const event of this.store.registeredEvents()) {
      if (!this.events.some((item) => item.address === event.address)) this.events.push(event);
    }
    this.client = publicClient(this.chainId);
    const readSetting = (name) => env[name] ?? env[name.replace("SEATRELIST_", "SEATRELAY_")];
    const operators = configuredQueueOperators(readSetting);
    const sponsor = env.SEATRELIST_RELAYER_KEY && privateKeyToAccount(env.SEATRELIST_RELAYER_KEY);
    if (operators.some(({ address }) => address === sponsor?.address)) throw new Error("Configure separate operator and relayer wallets");
    const options = workerOptions(readSetting);
    this.worker = new Worker(this.client, this.store, this.events, options, operators);
    this.relay = sponsor && new Relay(this.client, this.store, sponsor, options.gasPriceCap, options.confirmations);
    const faucet = env.SEATRELIST_FAUCET_KEY && privateKeyToAccount(env.SEATRELIST_FAUCET_KEY);
    if (faucet && [...operators.map(({ address }) => address), sponsor?.address].includes(faucet.address)) {
      throw new Error("Configure a separate demo faucet wallet");
    }
    this.demoFaucet = faucet && new DemoFaucet(this.client, this.store, faucet, this.events[0].token, undefined,
      faucetLimits(readSetting), options.gasPriceCap);
    this.push = new Push(this.store, origin);
    this.showcaseReturns = env.SEATRELIST_SHOWCASE_RETURNS && JSON.parse(env.SEATRELIST_SHOWCASE_RETURNS);
    this.handler = httpServerHandler(api(this.client, this.store, this.events, origin, {
      showcaseReturns: this.showcaseReturns,
      worker: this.worker, relay: this.relay, push: this.push, confirmations: options.confirmations, legacyOrigin,
      agentRegistry: env.SEATRELIST_AGENT_REGISTRY && address(env.SEATRELIST_AGENT_REGISTRY),
      demoFaucet: this.demoFaucet,
      wakeEvent: async (event) => { this.warmEvent(event); await this.schedule(); },
    }));
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS tick_schedule (event TEXT PRIMARY KEY, due INTEGER NOT NULL, warm_until INTEGER NOT NULL DEFAULT 0, resale_close INTEGER)");
    for (const event of this.events) this.sql.exec("INSERT OR IGNORE INTO tick_schedule(event, due) VALUES (?, 0)", event.address);
  }

  async schedule() {
    const { due } = this.sql.exec("SELECT MIN(due) AS due FROM tick_schedule").one();
    if (due === null) return;
    const when = Math.max(Date.now() + 250, due);
    const current = await this.ctx.storage.getAlarm();
    if (current === null || when < current) await this.ctx.storage.setAlarm(when);
  }

  warmEvent(event) {
    const now = Date.now();
    this.sql.exec("INSERT OR IGNORE INTO tick_schedule(event, due) VALUES (?, 0)", event.address);
    this.sql.exec("UPDATE tick_schedule SET due = MIN(due, ?), warm_until = ? WHERE event = ? AND warm_until < ?",
      now, now + 60_000, event.address, now + 30_000);
  }

  async fetch(request) {
    const path = new URL(request.url).pathname.split("/");
    const event = path[1] === "events" && this.events.find((item) => item.address.toLowerCase() === path[2]?.toLowerCase());
    if (event) this.warmEvent(event);
    await this.schedule();
    return this.handler.fetch(request);
  }

  async alarm() {
    const now = Date.now();
    const items = this.sql.exec("SELECT * FROM tick_schedule WHERE due <= ? ORDER BY due, event LIMIT 2", now).toArray();
    // Arm recovery first. A process that stops after journaling a signed transaction will revisit it.
    for (const { event } of items) {
      this.sql.exec("UPDATE tick_schedule SET due = ? WHERE event = ?", now + 30_000, event);
    }
    await this.schedule();
    if (!items.length) return;
    const outcomes = await Promise.allSettled(items.map((item) => this.tickEvent(item, now)));
    await this.schedule();
    const indexed = [];
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === "rejected") console.warn(`Queue poll failed for ${items[index].event}`);
      else if (outcome.value) indexed.push(outcome.value);
    }
    await Promise.allSettled([this.relay?.tick(), this.push.tick(indexed)]);
  }

  async tickEvent(item, now) {
    const event = this.events.find((entry) => entry.address === item.event);
    if (!event) {
      this.sql.exec("DELETE FROM tick_schedule WHERE event = ?", item.event);
      return;
    }
    let close = item.resale_close;
    if (close === null) {
      await assertChain(this.client, this.chainId);
      await verifyDeployment(this.client, event);
      close = Number(await this.client.readContract({ ...contract(event), functionName: "resaleClose" }));
      this.sql.exec("UPDATE tick_schedule SET resale_close = ? WHERE event = ?", close, event.address);
    }
    const result = await this.worker.tick(event.address, 4);
    if (this.showcaseReturns && this.showcaseReturns.event === event.address && close * 1000 > now && result === "idle") {
      await returnShowcaseSeat(this.client, this.store, event, this.showcaseReturns).catch(() => {
        console.warn("Showcase seller listing will retry at the next event tick");
      });
    }
    const backlog = new Projection(this.store, event).backlog(close * 1000 <= now);
    const { warm_until: warmUntil } = this.sql.exec("SELECT warm_until FROM tick_schedule WHERE event = ?", event.address).one();
    const active = warmUntil > now || backlog.waiting + backlog.assigning + backlog.reserved > 0 || this.store.nextJob(event.address);
    const interval = result === "waiting-for-index" || result === "busy" ? 1000 : active ? 8000 : 600_000;
    this.sql.exec("UPDATE tick_schedule SET due = ? WHERE event = ?", Date.now() + interval, event.address);
    return event;
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/mcp" &&
        !/^\/(events|transactions|auth|organizer|push|health)(\/|$)/.test(url.pathname)) {
      return Response.redirect(new URL(url.pathname + url.search, env.SEATRELIST_ORIGIN), 302);
    }
    return env.QUEUE.getByName("aevum-44005").fetch(request);
  },
};
