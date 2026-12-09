// Projector view: the live waitlist, recent settlements, and a QR code for the no-wallet trial.
import { drawQr } from "/qr.js";

const field = (id) => document.getElementById(id);
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const tUSD8 = (units) => {
  const value = BigInt(units);
  const fraction = (value % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${value / 1_000_000n}.${fraction} tUSD8`;
};
const params = new URLSearchParams(location.search);
const seen = new Set();
let catalog;
let event;
let firstRender = true;
let trialTier = 0;
let blockTimes = { block: 0, time: 0 };

async function json(path) {
  const response = await fetch(path, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function categoryName(tierId) {
  return event.categories?.[Number(tierId) - 1] ?? `Category ${tierId}`;
}

function ago(block) {
  // Aevum produces a block about every second. Use the latest block time as the reference.
  const seconds = Math.max(0, blockTimes.block - block);
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86_400)}d ago`;
}

function describe(item) {
  const category = item.tierId ? categoryName(item.tierId) : "";
  switch (item.kind) {
    case "resale": return {
      icon: "⇄", title: `Ticket #${item.ticketId} resold at face value`,
      detail: `${short(item.counterparty)} paid ${tUSD8(item.amount)} by ${short(item.wallet)} in the same transaction`,
      badge: item.agent ?? (item.standby ? "Auto-buy" : undefined),
    };
    case "purchase": return { icon: "✓", title: `Ticket #${item.ticketId} sold · ${category}`, detail: `${short(item.wallet)} paid ${tUSD8(item.amount)}` };
    case "joined": return { icon: "+", title: `New buyer in line · ${category}`, detail: short(item.wallet) };
    case "listed": return { icon: "↺", title: `Ticket #${item.ticketId} returned to the queue`, detail: `Holder ${short(item.wallet)}` };
    default: return { icon: "▣", title: `Ticket #${item.ticketId} checked in`, detail: short(item.wallet) };
  }
}

// An empty line is the moment to recruit, so it fills the panel instead of leaving a blank gap.
// The QR always opens the trial for one category, so only that category's card points at it.
function emptyQueue(tier) {
  const onSale = tier && tier.sold < tier.capacity;
  const scannable = tier && Number(tier.tierId) === trialTier;
  const item = element("li", "board-empty board-empty-hero");
  item.append(element("span", "board-empty-mark", onSale ? "✓" : "1"),
    element("strong", "", onSale ? `Still on sale at ${tUSD8(tier.price)}` : "Nobody in line yet"),
    element("span", "", onSale
      ? scannable ? "Scan the code to buy one with a demo wallet. No app, no gas." : "Buy one at the ticket desk, at face value."
      : "When a holder returns a seat, whoever is first in line gets it."));
  return item;
}

function render(board) {
  blockTimes = { block: Number(board.block), time: Number(board.chainTime) };
  field("board-block").textContent = `#${Number(board.block).toLocaleString()}`;
  document.body.removeAttribute("data-offline");
  const select = field("board-tier");
  if (!select.options.length) {
    select.append(...board.tiers.map(({ tierId }) => new Option(categoryName(tierId), String(tierId))));
    select.value = params.get("tier") ?? String(board.tiers.find(({ sold, capacity }) => sold >= capacity)?.tierId ?? 1);
    select.addEventListener("change", () => {
      const url = new URL(location.href);
      url.searchParams.set("tier", select.value);
      history.replaceState(null, "", url);
      render(board);
    });
  }
  const queue = board.queues.find(({ tierId }) => tierId === select.value) ?? { waiting: [], listed: [] };
  const tier = board.tiers.find(({ tierId }) => String(tierId) === select.value);
  field("board-queue-note").textContent = tier && tier.sold < tier.capacity
    ? `${tier.capacity - tier.sold} tickets still on sale. The waitlist opens when this category sells out.`
    : `${queue.waiting.length} waiting · ${queue.listed.length} returned ticket${queue.listed.length === 1 ? "" : "s"} listed · served oldest first by the contract`;
  field("board-entries").replaceChildren(...(queue.waiting.length ? queue.waiting.slice(0, 9).map((entry, index) => {
    const item = element("li");
    item.append(element("span", "board-position", `${index + 1}`), element("span", "", short(entry.buyer)),
      element("span", "board-tag", index === 0 ? "Next offer" : `Entry #${entry.entryId}`));
    return item;
  }) : [emptyQueue(tier)]));
  if (queue.waiting.length > 9) field("board-entries").append(element("li", "board-empty", `+ ${queue.waiting.length - 9} more in line`));

  field("board-tiers").replaceChildren(...board.tiers.map((current) => {
    const box = element("div");
    const bar = element("span", "board-bar");
    const fill = element("span");
    fill.style.width = `${Math.min(100, (current.sold / current.capacity) * 100)}%`;
    bar.append(fill);
    box.append(element("dt", "", `${categoryName(current.tierId)} · ${tUSD8(current.price)}`),
      element("dd", "", current.sold >= current.capacity ? "Sold out" : `${current.sold} / ${current.capacity} sold`));
    box.lastElementChild.append(bar);
    return box;
  }));

  const activity = field("board-activity");
  activity.replaceChildren(...board.activity.slice(0, 8).map((item) => {
    const { icon, title, detail, badge } = describe(item);
    const row = element("li");
    row.dataset.kind = item.kind;
    const key = `${item.tx}:${item.kind}:${item.ticketId ?? item.wallet}`;
    if (!firstRender && !seen.has(key)) row.classList.add("fresh");
    seen.add(key);
    const text = element("div");
    const heading = element("strong", "", title);
    if (badge) heading.append(element("span", "board-badge", badge));
    text.append(heading, element("span", "board-detail", detail));
    row.append(element("span", "board-icon", icon), text, element("span", "board-time", ago(item.block)));
    return row;
  }));
  firstRender = false;

  const totals = [["Tickets issued", board.totals.issued], ["Resold at face value", board.totals.resales], ["Bought by auto-buy", board.totals.standby]];
  if (board.demoWallets) totals.push(["Demo wallets today", board.demoWallets.grantsToday]);
  field("board-totals").replaceChildren(...totals.map(([label, value]) => {
    const pair = element("div", "");
    pair.append(element("dt", "", label), element("dd", "", String(value)));
    return pair;
  }));
}

async function refresh() {
  try {
    render(await json(`/events/${event.address}/board`));
  } catch (error) {
    field("board-block").textContent = "reconnecting…";
    document.body.dataset.offline = "";
  }
}

async function start() {
  catalog = await json("/events");
  const requested = params.get("event")?.toLowerCase();
  event = catalog.events.find(({ address }) => address.toLowerCase() === requested) ??
    catalog.events.filter(({ version }) => (version ?? 1) >= 6).at(-1) ?? catalog.events.at(-1);
  const title = event.demoListing?.title ?? event.name;
  field("board-event").textContent = title;
  document.title = `${title} · live queue board`;
  const trial = new URL("/app", location.origin);
  trial.searchParams.set("event", event.address);
  const primary = trialTier = Number(params.get("trial-tier") ?? 0) || event.categories.length;
  trial.searchParams.set("tier", String(primary));
  trial.searchParams.set("trial", "1");
  trial.hash = "tickets";
  await drawQr(field("board-qr"), trial.href);
  field("board-url").textContent = `${location.host}/app · ${categoryName(primary)}`;
  await refresh();
  setInterval(refresh, Number(params.get("every") ?? 3) * 1000);
}

// A wall screen has nobody to press reload: keep trying until SeatRelist answers.
function boot() {
  start().catch(() => {
    field("board-event").textContent = "Reconnecting to SeatRelist…";
    field("board-block").textContent = "offline";
    document.body.dataset.offline = "";
    setTimeout(boot, 5000);
  });
}
boot();
