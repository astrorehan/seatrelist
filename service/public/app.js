import {
  finishOperation, isOperationKey, operationKey, pendingOperations, readOperation, saveOperation,
  waitForTransaction, withOperationLock, PendingTransaction, RevertedTransaction,
} from "/checkout.js";
import { organizerActions } from "/organizer.js";

const field = (id) => document.getElementById(id);
const eventSelect = field("event");
const tierPicker = field("tier");
const checkout = field("checkout");
const ticketInput = field("ticket");
const permitTicketInput = field("permit-ticket-id");
const receiptInput = field("receipt");
const message = field("message");
const panels = [...document.querySelectorAll("[data-panel]")];
const viewLinks = [...document.querySelectorAll("[data-view]")];
const views = { discover: "Find events", tickets: "Demo tickets", gate: "Ticket & check-in", "my-tickets": "My tickets", receipts: "Transaction receipts", organizer: "Organizer" };
const listingFilter = field("listing-filter");
const eventSearch = field("event-search");
const actionElements = [...document.querySelectorAll("[data-action]")];
const controls = Object.fromEntries(actionElements.map((element) => [
  element.dataset.action, element.matches("form") ? element.querySelector("button[type=submit]") : element,
]));
const txHash = /^0x[0-9a-fA-F]{64}$/;
const ethAddress = /^0x[0-9a-fA-F]{40}$/;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const walletProviders = new Map();

window.addEventListener("eip6963:announceProvider", (event) => {
  const { info, provider } = event.detail ?? {};
  if (typeof info?.uuid === "string" && typeof provider?.request === "function") walletProviders.set(info.uuid, { info, provider });
});
window.dispatchEvent(new Event("eip6963:requestProvider"));

let catalog;
let tier;
let tierRevision = 0;
let tierReadAt = 0;
let wallet;
let account;
let session;
let queueEntry;
let queueRevision = 0;
let polling = false;
let busy = false;
let view = "tickets";
let scanner;
let pushActive = false;
let pushRevision = 0;
let ticketsRevision = 0;
let ticketsRetry;
let admin;
let canCreate = false;
let balanceRevision = 0;

async function request(url, method = "GET", body, token) {
  const response = await fetch(url, {
    method,
    signal: AbortSignal.timeout(12_000),
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(payload.error ?? "SeatRelist could not complete the request."), { status: response.status });
  }
  return payload;
}

const eventPath = () => `/events/${eventSelect.value}`;
const selectedEvent = () => catalog.events.find(({ address }) => address === eventSelect.value);
const eventTitle = (event) => event.demoListing?.title ?? event.name;
const tierChoice = () => tierPicker.querySelector("input:checked");
const tierPath = () => `${eventPath()}/tiers/${tierChoice()?.value}`;
const chainId = () => `0x${catalog.chain.id.toString(16)}`;
const explorerUrl = (kind, value) => catalog.chain.explorer && `${catalog.chain.explorer.replace(/\/$/, "")}/${kind}/${value}`;
const chainTime = () => Number(tier?.chainTime ?? Math.floor(Date.now() / 1000)) + (tier ? Math.floor((Date.now() - tierReadAt) / 1000) : 0);
const saleOpen = () => tier && !tier.cancelled && chainTime() < Number(tier.saleClose) && Number(tier.sold) < Number(tier.capacity);
const resaleOpen = () => tier && !tier.cancelled && chainTime() < Number(tier.resaleClose);
const activeOffer = () => queueEntry?.offer && Number(queueEntry.offer.expiresAt) > chainTime() ? queueEntry.offer : null;
const standbyDeadline = () => Math.min(chainTime() + 3600, Number(tier.resaleClose));

function date(seconds) {
  const instant = new Date(Number(seconds) * 1000);
  return Number.isFinite(instant.valueOf()) ? dateFormat.format(instant) : `${seconds} (Unix time)`;
}

function writeMessage(text = "", state = "pending", next) {
  message.textContent = text;
  message.dataset.state = state;
  field("message-tickets").hidden = next !== "my-tickets" || view === "my-tickets";
}

function icon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(namespace, "use");
  use.setAttribute("href", `/assets/icons.svg#${name}`);
  svg.append(use);
  return svg;
}

function renderStatus(element, label, tone, symbol) {
  const className = tone ? `candy-pill candy-${tone}` : "";
  if (element.textContent === label && element.className === className) return;
  element.className = className;
  element.textContent = label;
  if (symbol) element.prepend(icon(symbol));
}

function timelineStep(content, tone, symbol) {
  const item = document.createElement("li");
  item.className = "step-item";
  const node = document.createElement("span");
  node.className = `step-node candy-${tone}`;
  node.append(icon(symbol));
  item.append(node, content);
  return item;
}

function updateControls() {
  for (const [action, control] of Object.entries(controls)) {
    control.disabled = busy || (action !== "reload" && !catalog) || (!navigator.onLine && !["scan", "stop-scan", "copy-permit"].includes(action));
  }
  eventSelect.disabled = tierPicker.disabled = busy || !catalog;
  ticketInput.readOnly = permitTicketInput.readOnly = receiptInput.readOnly = busy;
  controls.reload.hidden = Boolean(catalog) || busy;
  controls["retry-tier"].hidden = !checkout.hasAttribute("data-availability-error");
  controls["connect-tickets"].hidden = Boolean(account);
  controls["my-tickets"].disabled ||= !account;

  const primary = saleOpen();
  const reserved = Boolean(activeOffer());
  const waiting = queueEntry?.state === "waiting";
  const resale = resaleOpen();
  const offersReady = tier?.worker === "ready";
  const canJoin = resale && offersReady && !waiting && !reserved && !["assigning", "restricted"].includes(queueEntry?.state);
  controls["check-in"].disabled ||= !field("permit").value.trim();
  controls.buy.hidden = !primary;
  controls.buy.disabled ||= !primary;
  controls.buy.classList.toggle("button-primary", !reserved);
  controls.buy.classList.toggle("button-outline", reserved);
  controls.join.hidden = !canJoin;
  controls.join.disabled ||= !canJoin;
  controls.join.classList.toggle("button-primary", !primary);
  controls.join.classList.toggle("button-large", !primary);
  controls.join.classList.toggle("button-outline", Boolean(primary));
  showCheckoutGuidance({ primary, reserved, resale, offersReady, canJoin });
  controls.accept.hidden = !reserved;
  controls["accept-sponsored"].hidden = !reserved || !catalog || !selectedEvent()?.relay;
  controls.leave.hidden = !waiting && !(queueEntry?.entryId && ["restricted", "closed"].includes(queueEntry.state));
  const standby = queueEntry?.standby;
  controls.standby.hidden = !catalog || selectedEvent()?.version !== 3 || !tier ||
    !(waiting || (standby && ["restricted", "reserved"].includes(queueEntry.state)));
  controls.standby.disabled ||= !standby && (!resale || !offersReady);
  controls.standby.textContent = standby ? "Turn off standby" : tier ? `Auto-buy one for ${formatPrice(tier.price)} tUSD8` : "Enable standby";
  controls["revoke-standby"].hidden = !standby?.active;
  controls["stop-scan"].hidden = !scanner;
  controls.notify.hidden = pushActive;
  controls.mute.hidden = !pushActive;
  const canCancel = admin && !admin.state.cancelled && Number(admin.state.time) < Number(admin.state.checkInOpen);
  controls["fund-cancellation"].hidden = !admin?.canFund || !canCancel;
  controls["cancel-event"].closest("form").hidden = !admin?.canManage || !canCancel;
  controls["remove-wallet"].disabled ||= !field("invited-wallet").value;
  field("notification-actions").hidden = !catalog?.pushKey || !("serviceWorker" in navigator) ||
    !("PushManager" in window) || !("Notification" in window) || (!pushActive && !waiting && !reserved);
  field("offline-status").hidden = navigator.onLine;
}

function showCheckoutGuidance({ primary, reserved, resale, offersReady, canJoin }) {
  let guidance = "";
  let waitlist = "";
  if (tier) {
    if (tier.cancelled) guidance = "Check My tickets for any refund available to your wallet.";
    else if (reserved) guidance = "This offer is reserved for your wallet. Accept it before the timer ends.";
    else if (primary && !account) guidance = `To buy this test ticket, use a wallet with tUSD8 and ${catalog.chain.nativeCurrency.symbol} for gas.`;
    else if (!primary && canJoin) guidance = "Join the waitlist for the next available ticket at face value.";
    else if (!primary && !resale) guidance = "Sales for this test category have ended. Choose another demo event to try checkout.";
    else if (!primary && !offersReady && tier.worker !== "degraded") guidance = "No checkout is available for this category while automatic offers are paused.";

    if (resale && tier.worker === "degraded") waitlist = "Checking the queue service. Availability will refresh automatically.";
    else if (resale && !offersReady) waitlist = "Automatic offers are paused for this demo. You can explore the recorded resale to see how an offer works.";
    else if (!resale && !tier.cancelled) waitlist = "The waitlist closed when resale ended.";
  }
  for (const [id, copy] of [["checkout-guidance", guidance], ["waitlist-availability", waitlist]]) {
    const element = field(id);
    if (element.textContent !== copy) element.textContent = copy;
    element.hidden = !copy;
  }
}

function viewFromHash() {
  const name = location.hash.slice(1);
  return Object.hasOwn(views, name) ? name : undefined;
}

function defaultView() {
  const params = new URLSearchParams(location.search);
  const demo = params.get("demo");
  if (demo) return demo === "ticket" ? "gate" : "receipts";
  return params.has("event") ? "tickets" : "discover";
}

function searchText(value) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").replace(/['’]/g, "").toLowerCase();
}

const eventPhotos = new Map([
  ["rock-am-ring", {
    alt: "The festival grounds at Rock am Ring in 2017.",
    credit: "Andreas Lawen, Fotandi · CC BY-SA 4.0",
    source: "https://commons.wikimedia.org/wiki/File:Festivalgel%C3%A4nde_-_Rock_am_Ring_2017-AL3764.jpg",
  }],
  ["glastonbury", {
    alt: "People gathered on the hill above Glastonbury Festival in 2016.",
    credit: "Czampal · CC BY-SA 4.0",
    source: "https://commons.wikimedia.org/wiki/File:Glastonbury_Tribute_(cropped_and_straightened).jpg",
  }],
  ["maracana", {
    alt: "Maracanã stadium in Rio de Janeiro in 2022.",
    credit: "Arne Müseler · CC BY-SA 3.0 DE",
    source: "https://commons.wikimedia.org/wiki/File:Maracana_2022.jpg",
  }],
  ["world-cup", {
    alt: "Ecuador and Germany flags on the pitch before their 2026 World Cup match.",
    credit: "Jrinnyc · CC BY-SA 4.0",
    source: "https://commons.wikimedia.org/wiki/File:Ecuador_vs_Germany_FIFA_World_Cup_2026_at_New_York-New_Jersey_Stadium.jpg",
  }],
  ["java-jazz", {
    alt: "Hubert Laws playing flute at Java Jazz Festival in 2010.",
    credit: "Azwari Nugraha · CC BY 2.0",
    source: "https://commons.wikimedia.org/wiki/File:Hubert_Laws_at_the_Jakarta_International_Java_Jazz_Festival_2010.jpg",
  }],
  ["synchronize", {
    alt: "Barasuara performing under blue stage lights at Synchronize Fest in 2025.",
    credit: "David Wadie Fisher-Freberg · CC BY-SA 4.0",
    source: "https://commons.wikimedia.org/wiki/File:Barasuara_at_Synchronize_Fest,_October_2025.jpg",
  }],
]);

function sessionDate(details) {
  if (details?.startsAt) return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium", timeStyle: "long",
  }).format(new Date(details.startsAt * 1000));
  // A festival day is a venue calendar date, even for visitors in another time zone.
  if (!details?.sessionDate) return "";
  const formatter = new Intl.DateTimeFormat(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  const start = new Date(details.sessionDate + "T00:00:00Z");
  return details.endDate ? formatter.formatRange(start, new Date(details.endDate + "T00:00:00Z")) : formatter.format(start);
}

function eventSession(event) {
  return [sessionDate(event.details), event.details?.venue].filter(Boolean).join(" · ");
}

function ticketTerms(event, tierId) {
  const terms = event.details?.admission?.[Number(tierId) - 1];
  return [["Seating", terms?.seating], ["Access", terms?.access]].filter(([, value]) => value);
}

function showEventDetails(event) {
  for (const [id, text] of [["event-program", event.details?.program], ["event-when", eventSession(event)],
    ["event-description", event.details?.description]]) {
    field(id).textContent = text ?? "";
    field(id).hidden = !text;
  }
}

function showDirectoryStatus(text, state) {
  field("directory-status").dataset.state = state;
  field("event-count").textContent = text;
  field("event-loading").hidden = state !== "loading";
  field("event-results").setAttribute("aria-busy", String(state === "loading"));
  field("clear-event-search").hidden = state !== "empty" || !eventSearch.value.trim();
  field("show-all-events").hidden = state !== "empty" || directoryListing() === "all";
  field("show-all-events").textContent = eventSearch.value.trim() ? "Search all listings" : "Show all listings";
}

function directoryListing() {
  return listingFilter.querySelector("input:checked").value;
}

function writeDirectoryParams(params) {
  const query = eventSearch.value.trim();
  const listing = directoryListing();
  if (query) params.set("q", query);
  else params.delete("q");
  if (listing === "all") params.delete("listing");
  else params.set("listing", listing);
}

function updateDirectory() {
  const url = new URL(location.href);
  writeDirectoryParams(url.searchParams);
  history.replaceState(null, "", url);
  renderDirectory();
}

function renderDirectory() {
  if (!catalog) return;
  const terms = searchText(eventSearch.value).trim().split(/\s+/).filter(Boolean);
  const listing = directoryListing();
  const deskEvents = [...catalog.events].sort((a, b) =>
    Number(Boolean(b.demoListing)) - Number(Boolean(a.demoListing)) || eventTitle(a).localeCompare(eventTitle(b)));
  function matches(event) {
    const text = searchText([eventTitle(event), event.name, event.category ?? event.demoListing?.category, event.details?.venue,
      event.details?.program, event.details?.description, sessionDate(event.details), event.details?.sessionDate, event.details?.endDate,
      ...(event.details?.admission ?? []).flatMap(({ seating, access }) => [seating, access]), ...(event.categories ?? [])].join(" "));
    return terms.every((term) => text.includes(term));
  }

  const official = listing === "demo" ? [] : (catalog.officialListings ?? []).filter(matches);
  const demos = listing === "official" ? [] : deskEvents.filter(matches);
  for (const [id, events] of [["official-event-results", official], ["demo-event-results", demos]]) {
    const list = field(id);
    list.closest("section").hidden = !events.length;
    list.replaceChildren(...events.map(renderEventCard));
  }
  const total = official.length + demos.length;
  if (total) showDirectoryStatus(`${total} ${total === 1 ? "result" : "results"}`, "results");
  else showDirectoryStatus(terms.length ? "No matching events in this view." : "There are no listings in this view.", "empty");
}

function renderEventCard(event, index) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.className = "event-result";
  if (event.officialUrl) link.href = event.officialUrl;
  else {
    const params = new URLSearchParams({ event: event.address });
    writeDirectoryParams(params);
    link.href = `/app?${params}#tickets`;
  }

  const visual = document.createElement("span");
  visual.className = "event-visual";
  const copy = document.createElement("span");
  copy.className = "event-card-copy";
  const title = document.createElement("strong");
  title.textContent = eventTitle(event);
  const destination = document.createElement("span");
  destination.className = "event-destination text-link";
  destination.textContent = event.officialUrl ? event.officialLinkLabel ?? "Visit organizer website" : "Open testnet demo";
  destination.append(icon(event.officialUrl ? "arrow-up-right" : "arrow-right"));
  copy.append(title, destination);
  if (event.details?.program) {
    const program = document.createElement("span");
    program.className = "event-program";
    program.textContent = event.details.program;
    copy.append(program);
  }
  const seating = [...new Set((event.details?.admission ?? []).map((row) => row.seating).filter(Boolean))];
  for (const info of [eventSession(event), seating.length && `Sample seating · ${seating.join(" / ")}`].filter(Boolean)) {
    const detail = document.createElement("span");
    detail.className = "muted";
    detail.textContent = info;
    copy.append(detail);
  }
  if (event.details?.description) {
    const description = document.createElement("span");
    description.textContent = event.details.description;
    copy.append(description);
  }
  link.append(visual, copy);
  item.append(link);
  const photoKey = event.photo ?? event.demoListing?.photo;
  const photo = eventPhotos.get(photoKey);
  if (photo) {
    const image = document.createElement("img");
    image.className = "event-photo";
    image.src = `/assets/${photoKey}.webp`;
    image.alt = photo.alt;
    image.decoding = "async";
    image.loading = index < 3 ? "eager" : "lazy";
    visual.append(image);
    const credit = document.createElement("a");
    credit.className = "photo-credit";
    credit.href = photo.source;
    credit.textContent = photo.credit;
    credit.setAttribute("aria-label", `Photo credit for ${eventTitle(event)}: ${photo.credit}`);
    item.append(credit);
  } else {
    visual.classList.add("event-visual-fallback");
    visual.append(icon("ticket"));
  }
  return item;
}

function showView(name) {
  if (name !== "my-tickets") {
    clearTimeout(ticketsRetry);
    ticketsRevision++;
  }
  if (name !== "gate") stopScanner();
  view = name;
  document.title = `${views[name]} · SeatRelist`;
  field("desk-heading").textContent = views[name];
  field("event-switcher").hidden = name === "discover";
  field("wallet").hidden = name === "discover" || name === "receipts";
  field("test-ticket-note").hidden = name !== "tickets";
  field("offline-status").textContent = name === "gate"
    ? "Offline. Pause entry until you can verify the check-in receipt."
    : "Offline. Reconnect to load current event details or send a transaction.";
  if (name !== "tickets") field("message-tickets").hidden = true;
  if (name === "discover") {
    field("wallet-help").hidden = field("wallet-providers").hidden = true;
    field("pending-operations").hidden = true;
  } else showPendingOperations();
  if (name === "discover") renderDirectory();
  for (const panel of panels) panel.hidden = panel.id !== name;
  for (const link of viewLinks) {
    if (link.classList.contains("app-tab") && link.dataset.view === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function setProvider(provider) {
  if (wallet === provider) return;
  wallet = provider;
  provider.on?.("accountsChanged", ([next]) => {
    if (provider === wallet) setAccount(next);
  });
  provider.on?.("chainChanged", () => {
    if (provider === wallet && account) void refreshBalance();
  });
}

function getWallet() {
  if (!wallet) {
    const provider = window.ethereum ?? walletProviders.values().next().value?.provider;
    if (provider) setProvider(provider);
  }
  return wallet;
}

function setAccount(next) {
  const changed = next?.toLowerCase() !== account?.toLowerCase();
  account = next;
  if (changed) {
    session = undefined;
    pushRevision++;
    pushActive = false;
    resetQueue();
    clearOrganizer();
    if (view === "my-tickets") void loadMyTickets().catch(() => {});
    if (view === "tickets") void refreshBalance();
  }
  const button = field("wallet");
  const label = account ? `${account.slice(0, 6)}…${account.slice(-4)}` : "Connect wallet";
  field("wallet-label").textContent = label;
  button.toggleAttribute("data-connected", Boolean(account));
  button.setAttribute("aria-label", account ? `Connected wallet ${account}` : label);
  button.title = account ?? label;
  const logo = field("wallet-logo");
  logo.hidden = !account || !(wallet?.isRabby || wallet?.isMetaMask);
  if (!logo.hidden) logo.src = wallet.isRabby ? "/assets/rabby.png" : "/assets/metamask.svg";
  showPendingOperations();
}

async function selectChain() {
  const id = chainId();
  if (await wallet.request({ method: "eth_chainId" }) === id) return;
  try {
    await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: id }] });
  } catch (error) {
    if (error.code !== 4902) throw error;
    await wallet.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: id, chainName: catalog.chain.name, nativeCurrency: catalog.chain.nativeCurrency,
        rpcUrls: [catalog.chain.rpc], ...(catalog.chain.explorer ? { blockExplorerUrls: [catalog.chain.explorer] } : {}),
      }],
    });
    if (await wallet.request({ method: "eth_chainId" }) !== id) {
      await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: id }] });
    }
  }
}

async function connect() {
  if (!getWallet()) {
    field("wallet-help").hidden = false;
    throw new Error("Open this demo in your wallet’s browser or install a wallet such as MetaMask or Rabby.");
  }
  field("wallet-help").hidden = true;
  const [active] = await wallet.request({ method: "eth_requestAccounts" });
  if (!active) throw new Error("Select an account in your wallet.");
  await selectChain();
  setAccount(active);
  if (view === "tickets") await refreshBalance();
}

async function signIn() {
  if (!account) await connect();
  if (session && session.expiresAt > Date.now()) return session.token;
  await selectChain();
  const signer = account;
  const challenge = await request("/auth/nonce", "POST", { address: signer });
  const hex = "0x" + [...new TextEncoder().encode(challenge.message)]
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const signature = await wallet.request({ method: "personal_sign", params: [hex, signer] });
  const verified = await request("/auth/verify", "POST", { nonce: challenge.nonce, signature });
  if (account !== signer) throw new Error("Wallet changed during sign-in.");
  session = verified;
  void refreshPushStatus();
  return session.token;
}

const queueText = {
  absent: ["No waitlist entry", "Join to be considered when a ticket is listed."],
  waiting: ["Waiting for an offer", "Offers go to eligible wallets in queue order.", "amber", "clock"],
  assigning: ["Preparing your offer", "The reservation is awaiting confirmation.", "cobalt", "bolt"],
  reserved: ["You have an offer", "Accept the offer before it expires.", "cobalt", "ticket"],
  purchased: ["Offer accepted", "This wallet is now the ticket holder.", "green", "check"],
  expired: ["Offer expired", "Join again for a future listing.", "amber", "clock"],
  withdrawn: ["Waitlist entry withdrawn", "You can rejoin this category while resale is open.", "ember", "alert"],
  closed: ["Waitlist closed", "This event is no longer accepting offers.", "amber", "clock"],
  restricted: ["Invitation required", "Ask the organizer to approve your wallet.", "amber", "lock"],
};

function showQueue(value) {
  queueEntry = value;
  const [label, details, tone, symbol] = queueText[value?.state] ?? ["Waitlist status", "Sign in with your wallet to see your position or offer."];
  let title = label;
  let description = details;
  if (value?.offer) description = `Ticket #${value.offer.ticketId} · Offer #${value.offer.offerId} · Expires ${date(value.offer.expiresAt)}`;
  else if (value?.position) title = `Position ${value.position} on the waitlist`;
  if (value?.purchase?.standby) {
    title = `Standby purchased ticket #${value.purchase.ticketId}`;
    description = "Open My tickets for admission and the seller’s payment receipt.";
  } else if (value?.standby && value.state === "reserved") {
    description = `Standby did not settle. Accept ticket #${value.offer.ticketId} by ${date(value.offer.expiresAt)}.`;
  } else if (value?.standby && value.state === "waiting") {
    description = value.standby.active ? `Standby can buy one ticket for ${formatPrice(value.standby.amount)} tUSD8 until ${date(value.standby.validBefore)}.`
      : "Your standby authorization ended. You can still receive a regular offer.";
  } else if (value?.state === "waiting" && tier && selectedEvent()?.version === 3) {
    description = `Optional standby buys one ticket when your turn comes, even if you are offline. Valid until ${date(standbyDeadline())}.`;
  }
  const result = field("queue-status");
  renderStatus(result.firstElementChild, title, tone, symbol);
  if (result.lastElementChild.textContent !== description) result.lastElementChild.textContent = description;
  countdown();
  updateControls();
}

function countdown() {
  const element = field("offer-countdown");
  const offer = queueEntry?.offer;
  element.hidden = !offer;
  if (!offer) return;
  const seconds = Math.max(0, Number(offer.expiresAt) - chainTime());
  const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  element.dataset.state = seconds ? "active" : "expired";
  element.textContent = seconds ? `Offer expires in ${duration}` : "Offer expired";
}

function resetQueue() {
  queueRevision++;
  showQueue();
}

async function queue(method = "GET", sign = true, body) {
  if (!sign && !session) return;
  const token = sign ? await signIn() : session.token;
  const selected = tierPath();
  const revision = ++queueRevision;
  const value = await request(`${selected}/queue/me`, method, body, token);
  if (revision === queueRevision && selected === tierPath() && token === session?.token) showQueue(value);
  return value;
}

function formatPrice(value) {
  const units = BigInt(value);
  const decimals = (units % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${units / 1_000_000n}.${decimals}`;
}

async function refreshBalance() {
  const element = field("wallet-funds");
  const revision = ++balanceRevision;
  if (!account || !catalog) { element.hidden = true; return; }
  try {
    const { gas, tokens } = await request(`${eventPath()}/wallets/${account}/balance`);
    if (revision !== balanceRevision) return;
    element.hidden = false;
    const units = BigInt(gas);
    const gasBalance = units > 0n && units < 10n ** 12n ? "<0.000001" : formatPrice(units / 10n ** 12n);
    element.textContent = `Balance ${formatPrice(tokens)} tUSD8 · ${gasBalance} ${catalog.chain.nativeCurrency.symbol} for gas`;
  } catch {
    if (revision === balanceRevision) element.hidden = true;
  }
}

function clearTier(error) {
  tierRevision++;
  tier = undefined;
  delete checkout.dataset.priced;
  checkout.toggleAttribute("data-loading", !error);
  checkout.toggleAttribute("data-availability-error", Boolean(error));
  field("tier-price").value = "—";
  field("sale-badge").hidden = true;
  field("tier-status").textContent = error ?? "Loading availability…";
}

async function showTier() {
  const selected = tierPath();
  const revision = ++tierRevision;
  try {
    const data = await request(selected);
    if (revision !== tierRevision) return;
    tier = data;
    tierReadAt = Date.now();
    field("tier-price").value = formatPrice(tier.price);
    checkout.dataset.priced = "";
    delete checkout.dataset.loading;
    delete checkout.dataset.availabilityError;
    const remaining = tier.capacity - tier.sold;
    const onSale = saleOpen();
    const [label, tone, symbol] = tier.cancelled ? ["Cancelled", "ember", "alert"]
      : onSale ? ["On sale", "green", "check"] : [remaining === 0 ? "Sold out" : "Sale closed", "amber", "clock"];
    const badge = field("sale-badge");
    badge.className = `candy-pill sale-pill candy-${tone}`;
    field("sale-dot").setAttribute("href", `/assets/icons.svg#${symbol}`);
    field("sale-state").textContent = label;
    badge.hidden = false;
    const availability = onSale ? `${remaining} remaining` : `${tier.sold} of ${tier.capacity} sold`;
    const resale = resaleOpen() ? `Resale closes ${date(tier.resaleClose)}` : "Resale closed";
    field("tier-status").textContent = `${availability} · ${resale}`;
  } catch (error) {
    if (revision !== tierRevision) return;
    clearTier("Availability could not be loaded.");
    throw error;
  } finally {
    updateControls();
  }
}

function resetCategory() {
  const label = tierChoice()?.closest("label");
  field("checkout-category").textContent = label?.querySelector(".category-name").textContent ?? "Ticket";
  showCategoryTerms();
  clearTier();
  resetQueue();
}

function showCategoryTerms() {
  const event = selectedEvent();
  for (const [i, item] of [...tierPicker.querySelectorAll(".category-seating")].entries()) {
    item.textContent = event.details?.admission?.[i]?.seating ?? "";
    item.hidden = !item.textContent;
  }
  const rows = ticketTerms(event, tierChoice()?.value);
  renderFields(field("checkout-terms"), rows);
  field("checkout-terms").hidden = !rows.length;
  field("terms-label").hidden = !rows.length;
}

function pickEvent() {
  const selected = selectedEvent();
  const template = field("tier-option").content.firstElementChild;
  const choices = selected.categories.map((category, index) => {
    const option = template.cloneNode(true);
    const radio = option.querySelector("input");
    radio.value = String(index + 1);
    radio.checked = index === 0;
    option.querySelector(".category-name").textContent = category;
    return option;
  });
  field("tier-options").replaceChildren(...choices);
  field("selected-event").textContent = eventTitle(selected);
  field("selected-event").closest(".event-cover").removeAttribute("data-loading");
  showEventDetails(selected);
  const network = field("network");
  const contract = explorerUrl("address", selected.address);
  network.hidden = false;
  if (contract) {
    network.href = contract;
    network.target = "_blank";
    network.rel = "noopener noreferrer";
    network.title = "View event contract in explorer";
  } else {
    network.removeAttribute("href");
  }
  field("network-name").textContent = catalog.chain.id === 44005 ? "Aevum Testnet" : catalog.chain.name;
  field("network-logo").hidden = catalog.chain.id !== 44005;
  field("faucet").hidden = catalog.chain.id !== 44005;
  resetCategory();
  clearOrganizer();
  restoreGatePermit();
  if (view === "tickets") void refreshBalance();
  showPendingOperations();
}

function ticketId(input = ticketInput) {
  const id = input.value.trim();
  if (!/^\d{1,78}$/.test(id)) throw new Error("Enter a numeric ticket ID.");
  return id;
}

function setTicket(id) {
  ticketInput.value = permitTicketInput.value = id;
  field("ticket-result").hidden = true;
}

function setReceiptHash(hash) {
  receiptInput.value = hash;
  field("receipt-result").hidden = true;
}

async function verifyWallet(signer) {
  const [network, accounts] = await Promise.all([
    wallet.request({ method: "eth_chainId" }), wallet.request({ method: "eth_accounts" }),
  ]);
  if (account?.toLowerCase() !== signer.toLowerCase() || network !== chainId() || accounts[0]?.toLowerCase() !== signer.toLowerCase()) {
    throw new Error("Wallet or network changed. Switch back and resume the transaction.");
  }
}

async function broadcastWallet(transaction, operation) {
  const params = [{ from: operation.wallet, ...(transaction.to ? { to: transaction.to } : {}), data: transaction.data, value: "0x0" }];
  const insufficientGas = Object.assign(
    new Error(`This wallet needs more ${catalog.chain.nativeCurrency.symbol} for gas. Use Get test tokens on Aevum.`), { status: 409 },
  );
  const { gas } = await request(`/events/${operation.event}/wallets/${operation.wallet}/balance`);
  if (BigInt(gas) === 0n) throw insufficientGas;
  await verifyWallet(operation.wallet);
  const price = BigInt(await wallet.request({ method: "eth_gasPrice" }));
  if (BigInt(gas) < 21_000n * price) throw insufficientGas;
  let estimate;
  try {
    estimate = BigInt(await wallet.request({ method: "eth_estimateGas", params }));
  } catch (error) {
    if (/insufficient funds|insufficient balance/i.test(error?.message)) throw insufficientGas;
    throw error;
  }
  if (BigInt(gas) < estimate * price) throw insufficientGas;
  await verifyWallet(operation.wallet);
  writeMessage(`${transaction.label} in your wallet.`);
  return wallet.request({ method: "eth_sendTransaction", params });
}

function showPendingOperations() {
  const box = field("pending-operations");
  const operations = catalog && view !== "discover" ? pendingOperations(catalog.chain.id, account) : [];
  box.hidden = !operations.length;
  box.replaceChildren(...operations.map((operation) => {
    const row = document.createElement("div");
    row.className = "pending-operation";
    const heading = document.createElement("div");
    heading.className = "panel-line";
    const summary = document.createElement("span");
    summary.className = "text-mono";
    summary.textContent = `${operation.action.replaceAll("-", " ")} · ${operation.hash ? operation.hash.slice(0, 12) + "…" : "Saved"}`;
    const resume = document.createElement("button");
    resume.className = "text-link";
    resume.type = "button";
    resume.disabled = !navigator.onLine;
    resume.textContent = "Resume";
    resume.addEventListener("click", () => void run(async () => {
      if (eventSelect.value !== operation.event) {
        eventSelect.value = operation.event;
        if (!eventSelect.value) throw new Error("This event is missing from this instance.");
        pickEvent();
      }
      return finishAction(operation.action, await send(operation.action, operation.details, operation.key));
    }));
    const steps = document.createElement("ol");
    steps.className = "step-spine";
    if (operation.approvalHash) steps.append(timelineStep("tUSD8 approval confirmed", "green", "check"));
    if (operation.authorization) steps.append(timelineStep("Payment authorization signed", "green", "check"));
    const submitted = operation.phase === "approval" ? "Approval awaiting confirmation" : "Transaction awaiting confirmation";
    steps.append(timelineStep(operation.hash ? submitted : "Ready to resume", "cobalt", operation.hash ? "clock" : "wallet"));
    heading.append(summary, resume);
    row.append(heading, steps);
    return row;
  }));
}

async function settle(key, operation) {
  const { action, details, event, hash, wallet: signer } = operation;
  const endpoint = `/events/${event}`;
  if (action === "create-event") {
    const token = await signIn();
    if (account !== signer) throw new Error("Reconnect the event organizer wallet.");
    const { event: created } = await request("/organizer/register-event", "POST", { ...details, hash }, token);
    finishOperation(key);
    return { event: created };
  }
  let id = details.ticketId;
  if (["buy", "accept", "accept-sponsored", "refund", "check-in", "cancel-event"].includes(action) && hash) {
    try {
      const evidence = await request(`${endpoint}/receipts/${hash}`);
      if (evidence.payments.length) id = evidence.payments[0].ticketId;
      showReceipt(evidence);
    } catch {
      if (action === "buy") {
        const paid = await request(`${endpoint}/prepare`, "POST", { ...details, wallet: signer, action });
        if (!paid.existingTicket) throw new Error("Payment confirmed. Resume to recover the ticket ID.");
        id = paid.existingTicket;
      }
    }
  }
  if (id) setTicket(id);
  finishOperation(key);
  return { ticketId: id, hash };
}

async function send(action, details, resumeKey) {
  if (!account) await connect();
  const signingAccount = account;
  const event = eventSelect.value;
  const subject = details.offerId ? `${details.ticketId}-${details.offerId}`
    : details.tierId ?? details.ticketId ?? details.roleWallet ?? "event";
  const key = resumeKey ?? operationKey(catalog.chain.id, event, signingAccount, action, subject);
  await selectChain();
  return withOperationLock(key, async () => {
    let operation = readOperation(key);
    if (!operation) {
      if (action === "buy") {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        const purchaseId = "0x" + [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
        details = { ...details, purchaseId };
      }
      operation = { action, details, event, wallet: signingAccount };
    }
    if (operation.wallet.toLowerCase() !== signingAccount.toLowerCase() || operation.event !== event) {
      throw new Error("Select the event and wallet associated with this transaction.");
    }
    const endpoint = `/events/${event}`;
    try {
      for (let phase = 0; phase < 3; phase++) {
        if (operation.hash) {
          setReceiptHash(operation.hash);
          const confirmations = operation.phase === "approval" ? 1 : catalog.confirmations;
          await waitForTransaction(request, operation.hash, confirmations, (count) => {
            const status = count ? `${count} of ${confirmations} confirmations` : "Waiting for transaction";
            writeMessage(`${status} · ${operation.hash.slice(0, 12)}…`);
            if (action === "check-in") showGateProgress(`${status}. Admit the attendee after confirmation.`, "pending");
          });
          if (operation.phase !== "approval") return await settle(key, operation);
          operation = { ...operation, approvalHash: operation.hash, hash: undefined, phase: undefined };
          saveOperation(key, operation);
        }
        if (action === "accept-sponsored") {
          const token = await signIn();
          if (!operation.authorization) {
            const authorization = await request(`${endpoint}/resale-authorization`, "POST", operation.details, token);
            const { domain, types, primaryType, message } = authorization;
            await verifyWallet(signingAccount);
            writeMessage(`Sign payment of ${formatPrice(message.value)} tUSD8 for ticket #${details.ticketId}.`);
            const signature = await wallet.request({
              method: "eth_signTypedData_v4", params: [signingAccount, JSON.stringify({ domain, types, primaryType, message })],
            });
            operation.authorization = { validAfter: message.validAfter, validBefore: message.validBefore, signature };
            saveOperation(key, operation);
          }
          const { hash } = await request(`${endpoint}/relay`, "POST", { ...operation.details, ...operation.authorization }, token);
          operation.hash = hash;
          operation.phase = "settlement";
        } else {
          let transaction;
          if (action === "create-event") {
            const { data } = await request("/organizer/prepare-event", "POST", operation.details, await signIn());
            transaction = { label: "Deploy SeatRelist event", data };
          } else {
            const { requests, existingTicket } = await request(`${endpoint}/prepare`, "POST", {
              ...operation.details, wallet: signingAccount, action,
            });
            if (!requests.length) {
              if (existingTicket) setTicket(existingTicket);
              finishOperation(key);
              return { ticketId: existingTicket, hash: operation.approvalHash };
            }
            [transaction] = requests;
          }
          operation.phase = transaction.label === "Approve tUSD8" ? "approval" : "settlement";
          saveOperation(key, operation);
          operation.hash = await broadcastWallet(transaction, operation);
        }
        saveOperation(key, operation);
        showPendingOperations();
      }
      throw new Error("Resume the saved transaction to continue.");
    } catch (error) {
      if (error instanceof PendingTransaction && action === "buy" && operation.hash && operation.phase === "settlement") {
        const path = `${endpoint}/purchases/${operation.details.purchaseId}?wallet=${signingAccount}`;
        const indexed = await request(path).catch(() => null);
        if (indexed?.ticketId) {
          setReceiptHash(indexed.hash);
          setTicket(indexed.ticketId);
          finishOperation(key);
          return indexed;
        }
      }
      if (error instanceof RevertedTransaction || error?.code === 4001) finishOperation(key);
      if (!operation.hash && !operation.authorization && error.status >= 400 && error.status < 500) finishOperation(key);
      if (operation.approvalHash && !operation.hash && error.status === 409) {
        throw new Error(`Approval confirmed. Checkout stopped before payment. ${error.message}`);
      }
      throw error;
    } finally {
      showPendingOperations();
      void refreshBalance();
    }
  });
}

function renderFields(container, entries, { grouped = false } = {}) {
  const nodes = entries.flatMap(([label, value]) => {
    const term = document.createElement("dt");
    const definition = document.createElement("dd");
    term.textContent = label;
    definition.textContent = value;
    if (grouped) {
      const group = document.createElement("div");
      group.append(term, definition);
      return [group];
    }
    return [term, definition];
  });
  container.replaceChildren(...nodes);
}

async function inspectTicket() {
  const data = await request(`${eventPath()}/tickets/${ticketId()}`);
  const { ticket, offer, checkInOpen, checkInClose, cancelled, refunded, resaleOpen } = data;
  const event = catalog.events.find(({ address }) => address === eventSelect.value);
  const category = event.categories[Number(ticket.tierId) - 1] ?? `Category ${ticket.tierId}`;
  field("ticket-result-title").textContent = `Ticket #${data.ticketId}`;
  const state = refunded ? ["Refunded", "green", "check"] : cancelled ? ["Cancelled", "ember", "alert"]
    : ticket.checkedIn ? ["Checked in", "green", "check"] : offer ? ["Reserved", "amber", "clock"]
      : ticket.listed && resaleOpen ? ["Listed for resale", "cobalt", "refresh"] : ["Held", "cobalt", "ticket"];
  renderStatus(field("ticket-state"), ...state);
  renderFields(field("ticket-details"), [
    ["Category", category], ...ticketTerms(event, ticket.tierId), ["Holder", ticket.holder], ["Version", ticket.ownershipVersion],
    ["Check-in", `${date(checkInOpen)} – ${date(checkInClose)}`],
    ...(offer ? [["Open offer", `#${offer.id} · Expires ${date(offer.expiresAt)}`]] : []),
  ]);
  field("ticket-status").textContent = JSON.stringify(data, null, 2);
  field("ticket-result").hidden = false;
  return data;
}

function receiptEntry(title, amount, details, tone = "green", symbol = "check") {
  const entry = document.createElement("article");
  entry.className = "receipt-entry";
  const heading = document.createElement("h3");
  heading.textContent = title;
  if (amount) {
    const value = document.createElement("span");
    value.className = "text-amount";
    value.textContent = amount;
    heading.append(value);
  }
  const fields = document.createElement("dl");
  fields.className = "result-fields";
  renderFields(fields, details);
  entry.append(heading, fields);
  return timelineStep(entry, tone, symbol);
}

const paymentRoles = {
  primary: ["Buyer", "Event treasury"],
  resale: ["Buyer", "Seller"],
  refund: ["Event contract", "Ticket holder"],
};

function showReceipt(receipt, recorded = false) {
  const explorer = field("explorer");
  const url = explorerUrl("tx", receipt.hash);
  explorer.hidden = !url;
  if (url) explorer.href = url;
  field("receipt-source").textContent = recorded ? "Recorded receipt" : "Confirmed transaction";
  field("receipt-block").textContent = `Block ${receipt.block}`;
  field("receipt-recorded-note").hidden = !recorded;
  const entries = [
    ...receipt.payments.map((payment) => {
      const [payer, recipient] = paymentRoles[payment.kind] ?? ["From", "To"];
      return receiptEntry(
        payment.kind === "refund" ? "Ticket refund" : payment.standbyOrder ? "Standby purchase at face value" : payment.sponsored ? "Gas-sponsored resale payout"
          : payment.kind === "resale" ? "Resale payout" : "Primary purchase",
        `${payment.tUSD8} tUSD8`,
        [["Ticket", `#${payment.ticketId}`], [payer, payment.from], [recipient, payment.to],
          ...(payment.offerId ? [["Offer", `#${payment.offerId}`]] : [])],
        "green", "coins",
      );
    }),
    ...receipt.offers.map((offer) => receiptEntry(`Offer #${offer.offerId} reserved`, undefined, [
      ["Ticket", `#${offer.ticketId}`], ["Buyer", offer.buyer], ["Expires", date(offer.expiresAt)],
    ], "amber", "clock")),
    ...receipt.checkIns.map((checkIn) => receiptEntry(`Ticket #${checkIn.ticketId} checked in`, undefined, [
      ["Holder", checkIn.holder], ["Gate", checkIn.gate], ["Version", checkIn.version],
    ])),
    ...(receipt.listings ?? []).map((listing) => receiptEntry(
      `Ticket #${listing.ticketId} ${listing.kind === "listed" ? "listed" : "listing withdrawn"}`, undefined, [
        ["Listing", `#${listing.listingId}`], ...(listing.holder ? [["Holder", listing.holder]] : []),
      ], listing.kind === "listed" ? "cobalt" : "ember", listing.kind === "listed" ? "refresh" : "alert",
    )),
    ...(receipt.cancellations ?? []).map((cancellation) => receiptEntry("Cancellation funding", `${formatPrice(cancellation.amount)} tUSD8`, [
      ["Treasury", cancellation.treasury],
    ], "ember", "alert")),
  ];
  if (!entries.length) {
    const empty = document.createElement("li");
    empty.className = "muted empty-text";
    empty.textContent = "This transaction has no SeatRelist activity for the selected event.";
    entries.push(empty);
  }
  field("receipt-entries").replaceChildren(...entries);
  field("receipt-status").textContent = JSON.stringify(receipt, null, 2);
  field("receipt-result").hidden = false;
}

const activityStates = {
  purchase: ["Primary purchase", "green", "check"],
  "resale-in": ["Resale purchase", "green", "check"],
  "resale-out": ["Resale payout", "green", "coins"],
  listed: ["Listed for resale", "cobalt", "refresh"],
  withdrawn: ["Listing withdrawn", "ember", "alert"],
  "check-in": ["Checked in", "green", "shield"],
  refund: ["Refund received", "green", "coins"],
};

function showOwnedStatus(text, state) {
  field("owned-feedback").dataset.state = state;
  field("owned-status").textContent = text;
  const pending = state === "loading" || state === "syncing";
  field("owned-loading").hidden = !pending;
  field("owned-tickets").setAttribute("aria-busy", String(pending));
  field("owned-find-tickets").hidden = state !== "empty" || !account;
}

async function loadMyTickets(targetBlock) {
  clearTimeout(ticketsRetry);
  const revision = ++ticketsRevision;
  const who = account;
  const event = eventPath();
  const list = field("owned-tickets");
  const activity = field("ticket-activity");
  const activityNote = document.createElement("p");
  activityNote.className = "muted empty-text";
  activityNote.textContent = "No ticket activity yet.";
  list.replaceChildren();
  activity.replaceChildren(activityNote);
  if (!who) {
    showOwnedStatus("Connect your wallet to find your tickets.", "empty");
    return;
  }
  if (targetBlock === undefined) showOwnedStatus("Loading your tickets…", "loading");
  activityNote.classList.add("skeleton");
  activityNote.textContent = "Loading ticket activity…";
  try {
    const [owned, state] = await Promise.all([
      request(`${event}/wallets/${who}/tickets`), request(`${tierPath()}?fresh`),
    ]);
    if (revision !== ticketsRevision || who !== account || event !== eventPath()) return;
    const target = targetBlock ?? Math.max(0, Number(state.block) - catalog.confirmations + 1);
    if (owned.asOfBlock === null || owned.asOfBlock < target) {
      showOwnedStatus("Syncing confirmed tickets. This view will update automatically.", "syncing");
      activityNote.textContent = "Syncing ticket activity…";
      ticketsRetry = setTimeout(() => {
        if (view === "my-tickets" && revision === ticketsRevision && navigator.onLine) {
          void loadMyTickets(target).catch(() => {});
        }
      }, 2500);
      return;
    }
    const { categories } = selectedEvent();
    if (owned.tickets.length) showOwnedStatus(`Indexed through block ${owned.asOfBlock}`, "results");
    else showOwnedStatus("This wallet has no tickets for this event.", "empty");
    list.replaceChildren(...owned.tickets.map((ticket) => {
      const card = document.createElement("article");
      card.className = "owned-ticket";
      const heading = document.createElement("div");
      heading.className = "owned-ticket-heading";
      const title = document.createElement("h3");
      title.textContent = `Ticket #${ticket.ticketId} · ${categories[Number(ticket.tierId) - 1]}`;
      const caption = document.createElement("span");
      const status = ticket.refunded ? ["Refunded", "green", "check"] : state.cancelled ? ["Refund available", "amber", "coins"]
        : ticket.checkedIn ? ["Checked in", "green", "check"] : ticket.listed && Number(state.chainTime) < Number(state.resaleClose)
          ? ["Listed for resale", "cobalt", "refresh"] : ["Held in this wallet", "cobalt", "wallet"];
      renderStatus(caption, ...status);
      heading.append(icon("ticket"), title, caption);
      const seam = document.createElement("div");
      seam.className = "ticket-seam";
      seam.setAttribute("aria-hidden", "true");
      const body = document.createElement("div");
      body.className = "owned-ticket-body";
      const manage = document.createElement("button");
      manage.type = "button";
      manage.className = "text-link";
      manage.textContent = state.cancelled && !ticket.refunded ? "Claim refund" : "Open ticket";
      manage.append(icon("arrow-right"));
      manage.addEventListener("click", () => void run(async () => {
        if (state.cancelled && !ticket.refunded) {
          const result = await send("refund", { ticketId: ticket.ticketId });
          await loadMyTickets();
          return finishAction("refund", result);
        }
        setTicket(ticket.ticketId);
        goTo("gate");
        await inspectTicket();
        focusPanel("gate-inspect");
      }));
      const terms = ticketTerms(selectedEvent(), ticket.tierId);
      if (terms.length) {
        const details = document.createElement("dl");
        details.className = "result-fields";
        renderFields(details, terms);
        body.append(details);
      }
      body.append(manage);
      card.append(heading, seam, body);
      return card;
    }));
    const history = document.createElement("ol");
    history.className = "step-spine";
    history.replaceChildren(...owned.history.map((entry) => {
      const [title, tone, symbol] = activityStates[entry.kind];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "activity-entry";
      const summary = document.createElement("strong");
      summary.textContent = title;
      const detail = document.createElement("span");
      detail.className = "text-mono";
      detail.textContent = `Ticket #${entry.ticketId}${entry.amount ? " · " + formatPrice(entry.amount) + " tUSD8" : ""}`;
      button.append(summary, detail, icon("arrow-up-right"));
      button.addEventListener("click", () => void run(async () => {
        setReceiptHash(entry.hash);
        goTo("receipts");
        await inspectReceipt();
      }));
      return timelineStep(button, tone, symbol);
    }));
    if (owned.history.length) activity.replaceChildren(history);
    else {
      activityNote.classList.remove("skeleton");
      activityNote.textContent = "No activity for this wallet and event.";
    }
  } catch (error) {
    if (revision === ticketsRevision && who === account && event === eventPath()) {
      showOwnedStatus("Tickets are temporarily unavailable. Refresh to try again.", "error");
      activityNote.classList.remove("skeleton");
      activityNote.textContent = "Ticket activity is temporarily unavailable.";
    }
    throw error;
  }
}

// Keep saved permits available across an app update, including at an offline gate.
const permitKey = () => `seatrelay:gate-permit:${catalog.chain.id}/${eventSelect.value}`;

function showGateProgress(text = "", state = "") {
  const progress = field("gate-progress");
  progress.textContent = text;
  progress.dataset.state = state;
}

function readPermit(value) {
  let permit;
  try { permit = JSON.parse(value); } catch { throw new Error("Scan a SeatRelist check-in QR or paste the signed permit."); }
  if (!permit || !/^0x[0-9a-fA-F]{130}$/.test(permit.signature) || !ethAddress.test(permit.holder) || !ethAddress.test(permit.gate)
      || !/^\d+$/.test(permit.ticketId) || !/^\d+$/.test(permit.deadline)) throw new Error("Invalid signed check-in permit.");
  if (permit.chain && Number(permit.chain) !== catalog.chain.id) throw new Error(`This QR is for another network. Use a permit for ${catalog.chain.name}.`);
  if (permit.event && (typeof permit.event !== "string" || !ethAddress.test(permit.event))) throw new Error("This QR contains an invalid event address.");
  if (permit.event && permit.event.toLowerCase() !== eventSelect.value.toLowerCase()) {
    const event = catalog.events.find(({ address }) => address.toLowerCase() === permit.event.toLowerCase());
    throw new Error(event ? `This QR is for ${eventTitle(event)}. Select that event and scan again.` : "This QR belongs to an event outside this ticket desk.");
  }
  return permit;
}

function restoreGatePermit() {
  const input = field("permit");
  input.value = "";
  field("permit-qr").hidden = true;
  showGateProgress();
  const saved = readOperation(permitKey());
  if (!saved || Number(saved.deadline) <= Date.now() / 1000) return;
  input.value = JSON.stringify(saved);
  setTicket(saved.ticketId);
  showGateProgress("Saved permit ready for verification. Wait for a confirmed check-in.", "pending");
}

function receivePermit(value) {
  const permit = readPermit(value);
  if (Number(permit.deadline) <= Date.now() / 1000) throw new Error("This permit expired. Ask the holder for a fresh QR.");
  field("permit").value = JSON.stringify(permit);
  field("permit-qr").hidden = true;
  setTicket(permit.ticketId);
  saveOperation(permitKey(), permit);
  showGateProgress(navigator.onLine ? "Permit read. Complete check-in to verify it." : "Permit saved. Pause entry until connection returns.", "pending");
  updateControls();
}

async function loadGates() {
  const event = eventPath();
  const { gates } = await request(`${event}/gates`);
  if (event !== eventPath()) return;
  field("gate-choice").replaceChildren(new Option(gates.length ? "Choose an active gate" : "No active gates listed", ""), ...gates.map(({ address }, index) =>
    new Option(`Gate ${index + 1} · ${address.slice(0, 8)}…${address.slice(-4)}`, address)));
}

function stopScanner() {
  scanner?.stop();
  scanner = undefined;
  field("gate-video").hidden = true;
  field("gate-video").srcObject = null;
  controls["stop-scan"].hidden = true;
}

async function startScanner() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera needs HTTPS or localhost. You can also read a QR image.");
  stopScanner();
  const { scanQr } = await import("/qr.js");
  const video = field("gate-video");
  video.hidden = false;
  try {
    const controller = await scanQr(video, (value) => {
      stopScanner();
      try { receivePermit(value); } catch (error) {
        showGateProgress(error.message, "error");
        writeMessage(error.message, "error");
      }
    });
    if (video.hidden) controller.stop();
    else scanner = controller;
  } catch {
    stopScanner();
    throw new Error("Camera unavailable. Use Read QR image or paste the signed permit.");
  }
}

function gateResult(ticketId) {
  finishOperation(permitKey());
  field("permit").value = "";
  field("permit-qr").hidden = true;
  showGateProgress(`Ticket #${ticketId} confirmed. Admit this attendee once.`, "success");
  void inspectTicket().catch(() => {});
}

function goTo(name) {
  const hash = `#${name}`;
  if (location.hash !== hash) history.pushState(null, "", hash);
  if (!busy) writeMessage();
  navigate(name);
  field("desk-heading").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function focusPanel(id) {
  const panel = field(id);
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: "start" });
}

async function finishAction(action, result) {
  if (action === "buy") {
    await showTier().catch(() => {});
    return { message: `Ticket #${result.ticketId} purchased.`, next: "my-tickets" };
  }
  if (action === "accept" || action === "accept-sponsored") {
    await queue().catch(() => {});
    return { message: `Ticket #${result.ticketId} transferred to your wallet.`, next: "my-tickets" };
  }
  if (action === "check-in") {
    gateResult(result.ticketId);
    return `Ticket #${result.ticketId} checked in.`;
  }
  if (action === "refund") return `Refund for ticket #${result.ticketId} confirmed.`;
  if (action === "create-event") return registerCreated(result.event);
  return "Transaction confirmed.";
}

async function refreshPushStatus() {
  const revision = ++pushRevision;
  const token = session?.token;
  let subscribed = false;
  try {
    if (token && catalog?.pushKey && "serviceWorker" in navigator && window.Notification?.permission === "granted") {
      const registration = await navigator.serviceWorker.getRegistration();
      const sub = await registration?.pushManager?.getSubscription();
      if (sub) ({ subscribed } = await request("/push/subscription/status", "POST", { endpoint: sub.endpoint }, token));
    }
  } catch {
    // A fresh sign-in or an explicit opt-in can restore an expired subscription.
  }
  if (revision === pushRevision && token === session?.token) {
    pushActive = subscribed;
    updateControls();
  }
}

async function subscribeToOffers() {
  if (await Notification.requestPermission() !== "granted") throw new Error("Browser notification permission was declined.");
  const token = await signIn();
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const padded = (catalog.pushKey + "===").slice(0, Math.ceil(catalog.pushKey.length / 4) * 4);
  const applicationServerKey = Uint8Array.from(atob(padded.replaceAll("-", "+").replaceAll("_", "/")), (part) => part.charCodeAt(0));
  const subscription = await registration.pushManager.getSubscription() ??
    await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  if (token !== session?.token) throw new Error("Wallet changed. Enable notifications for the selected wallet.");
  await request("/push/subscription", "PUT", subscription.toJSON(), token);
  await refreshPushStatus();
  try { localStorage.setItem("seatrelist:push-updated", crypto.randomUUID()); } catch {}
  if (token === session?.token) return "Offer notifications enabled for this wallet on this device.";
}

async function muteOffers() {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await request("/push/subscription", "DELETE", { endpoint: subscription.endpoint }, await signIn());
  }
  await refreshPushStatus();
  try { localStorage.setItem("seatrelist:push-updated", crypto.randomUUID()); } catch {}
  return "Offer notifications turned off.";
}

async function inspectReceipt(event = eventPath()) {
  const hash = receiptInput.value.trim();
  if (!txHash.test(hash)) throw new Error("Enter a 32-byte transaction hash.");
  const receipt = await request(`${event}/receipts/${hash}`);
  showReceipt(receipt);
  return receipt;
}

async function demo(proof, key) {
  if (key === "ticket") {
    if (view !== "gate") return;
    setTicket(proof.payments.find(({ kind }) => kind === "resale").ticketId);
    await inspectTicket();
    if (view === "gate") focusPanel("gate-inspect");
    return;
  }
  if (view !== "receipts") return;
  const rows = {
    primary: proof.transactions.primary,
    resale: proof.transactions.resale,
    "check-in": proof.transactions.checkIn,
    "first-offer": proof.evidence.find(({ offers }) => offers.some(({ offerId }) => offerId === "1"))?.hash,
    "second-offer": proof.evidence.find(({ offers }) => offers.some(({ offerId }) => offerId === "2"))?.hash,
  };
  const recorded = proof.evidence.find(({ hash }) => hash === rows[key]);
  if (!recorded) throw new Error("Unknown demo transaction.");
  await replayReceipt(recorded);
}

async function replayReceipt(recorded) {
  setReceiptHash(recorded.hash);
  try {
    await inspectReceipt();
  } catch {
    showReceipt(recorded, true);
  }
  if (view === "receipts" && location.hash === "#receipts") focusPanel("receipt-result");
}

async function initialize() {
  showDirectoryStatus("Loading events…", "loading");
  try {
    catalog = await request("/events");
  } catch (error) {
    showDirectoryStatus("Events could not be loaded.", "error");
    throw error;
  }
  eventSelect.replaceChildren(...catalog.events.map((event) => new Option(eventTitle(event), event.address)));
  const params = new URLSearchParams(location.search);
  renderDirectory();
  const requested = catalog.events.find(({ address }) => address.toLowerCase() === params.get("event")?.toLowerCase());
  eventSelect.value = (requested ?? catalog.events.at(-1)).address;
  pickEvent();
  const sharedTier = params.get("tier");
  if (sharedTier && /^\d+$/.test(sharedTier)) {
    const choice = [...tierPicker.querySelectorAll("input")].find(({ value }) => value === sharedTier);
    if (choice) {
      choice.checked = true;
      resetCategory();
    }
  }
  if (params.get("ticket") && /^\d+$/.test(params.get("ticket"))) setTicket(params.get("ticket"));
  const demoKey = params.get("demo");
  if (params.has("event") && !requested && !demoKey) {
    const url = new URL(location.href);
    for (const key of ["event", "ticket", "tier"]) url.searchParams.delete(key);
    url.hash = "#discover";
    history.replaceState(null, "", url);
    showView("discover");
    writeMessage("That SeatRelist event is no longer listed. Choose another event.", "error");
  }
  if (demoKey) {
    const standby = demoKey === "standby";
    const proof = await request(standby ? "/standby-proof.json" : "/demo-proof.json");
    const address = standby ? proof.event : proof.deployment.address;
    const deployment = catalog.events.find((event) => event.address.toLowerCase() === address.toLowerCase());
    if (!deployment) throw new Error("This instance does not serve the recorded Aevum demo.");
    eventSelect.value = deployment.address;
    pickEvent();
    if (standby && view === "receipts") await replayReceipt(proof.receipt);
    else if (!standby) await demo(proof, demoKey);
  }
  if (view === "tickets" && navigator.onLine) await showTier();
  if (view === "gate" && navigator.onLine) await loadGates().catch(() => {});
}

function clearOrganizer() {
  admin = undefined;
  canCreate = false;
  field("admin-manage").hidden = field("admin-create").hidden = field("admin-cancel").hidden = true;
  field("admin-health").replaceChildren();
  field("admin-metrics").replaceChildren();
  field("report-totals").replaceChildren();
  field("admin-status").textContent = "Connect and sign in with your organizer or treasury wallet.";
  delete field("admin-status").dataset.state;
}

function registerCreated(created) {
  if (!catalog.events.some(({ address }) => address === created.address)) {
    catalog.events.push(created);
    eventSelect.add(new Option(eventTitle(created), created.address));
  }
  eventSelect.value = created.address;
  setEventUrl();
  pickEvent();
  return `${created.name} is registered. Open organizer tools to manage it.`;
}

function setEventUrl() {
  const url = new URL(location.href);
  url.searchParams.delete("demo");
  url.searchParams.delete("ticket");
  url.searchParams.delete("tier");
  url.searchParams.set("event", eventSelect.value);
  history.replaceState(null, "", url);
}

const organizer = organizerActions({
  refreshDetails() { showEventDetails(selectedEvent()); showCategoryTerms(); },
  field, request, signIn, eventPath, selectedEvent, getAccount: () => account, getWorker: () => catalog.workerAddress,
  getAdmin: () => admin, date, formatPrice, renderFields, send, registerCreated, updateControls,
  setState(value, create) {
    admin = value;
    canCreate = create;
    field("admin-manage").hidden = !admin?.canManage;
    field("admin-cancel").hidden = !admin || (selectedEvent().version ?? 1) < 2;
    field("admin-create").hidden = !canCreate;
  },
});

const actions = {
  ...organizer,
  reload: initialize,
  "retry-tier": showTier,
  "connect-tickets": () => actions.connect(),
  async connect() {
    if (walletProviders.size > 1) {
      const choices = field("wallet-providers");
      choices.hidden = false;
      choices.replaceChildren(...[...walletProviders.values()].map(({ info, provider }) => {
        const button = document.createElement("button");
        button.className = "button button-outline button-small";
        button.textContent = info.name;
        button.addEventListener("click", () => void run(async () => {
          setProvider(provider);
          await connect();
          choices.hidden = true;
          return `Wallet connected on ${catalog.chain.name}.`;
        }));
        return button;
      }));
      return;
    }
    await connect();
    return `Wallet connected on ${catalog.chain.name}.`;
  },
  async buy() {
    return finishAction("buy", await send("buy", { tierId: tierChoice().value }));
  },
  async "share-event"() {
    const url = new URL("/app", location.origin);
    url.searchParams.set("event", eventSelect.value);
    if (tierChoice()) url.searchParams.set("tier", tierChoice().value);
    await navigator.clipboard.writeText(url.href);
    return "Event link copied.";
  },
  "my-tickets": async () => { if (!account) await connect(); await loadMyTickets(); },
  notify: subscribeToOffers,
  mute: muteOffers,
  queue: () => queue().then(() => undefined),
  async join() {
    const current = await queue();
    await queue("PUT", true, { afterEntryId: current.entryId });
  },
  async leave() { await queue("DELETE"); },
  async standby() {
    const stopping = queueEntry?.standby?.orderRef;
    const token = await signIn();
    const signer = account;
    const path = `${tierPath()}/queue/me/standby`;
    const current = await queue();
    const entryId = current.entryId;
    if (stopping) {
      if (current.standby?.orderRef !== stopping) throw new Error("Your standby order changed. Check your waitlist status.");
      await request(path, "DELETE", { entryId, orderRef: stopping }, token);
      await queue();
      return "Standby turned off at the worker. Your waitlist position is preserved.";
    }
    if (current.standby) return "This entry already has a standby authorization.";
    if (current.state !== "waiting") throw new Error("Refresh your offer before enabling standby.");
    const validBefore = standbyDeadline();
    const { domain, types, primaryType, message, orderRef } = await request(path, "POST", { entryId, validBefore }, token);
    if (primaryType !== "ReceiveWithAuthorization" || domain.chainId !== catalog.chain.id ||
        domain.verifyingContract.toLowerCase() !== selectedEvent().token.toLowerCase() ||
        message.from.toLowerCase() !== signer.toLowerCase() || message.to.toLowerCase() !== eventSelect.value.toLowerCase() ||
        BigInt(message.value) !== BigInt(tier.price) || Number(message.validBefore) !== validBefore || BigInt(message.validAfter) !== 0n) {
      throw new Error("The payment terms changed. Refresh the category and try again.");
    }
    await verifyWallet(signer);
    const { readStandbyTerms } = await import("/standby.js");
    const [nonce, amount, revoked] = await readStandbyTerms(wallet, eventSelect.value, tierChoice().value, signer, orderRef);
    if (revoked || nonce !== message.nonce || amount !== BigInt(message.value)) {
      throw new Error("This authorization does not match the selected category. Refresh the waitlist.");
    }
    writeMessage(`Authorize one ${field("checkout-category").textContent} ticket for ${formatPrice(message.value)} tUSD8 until ${date(validBefore)}.`);
    const signature = await wallet.request({
      method: "eth_signTypedData_v4", params: [signer, JSON.stringify({ domain, types, primaryType, message })],
    });
    await verifyWallet(signer);
    await request(path, "PUT", { entryId, orderRef, validBefore, signature }, token);
    await queue();
    return "Standby enabled. You can close the ticket desk.";
  },
  async "revoke-standby"() {
    const { standby } = await queue();
    if (!standby) throw new Error("Refresh your waitlist status.");
    await send("revoke-standby", { tierId: tierChoice().value, orderRef: standby.orderRef, nonce: standby.nonce });
    await queue();
    return "Standby revocation confirmed on-chain. Check My tickets for any purchase confirmed first.";
  },
  async accept() {
    const { offer } = await queue();
    if (!offer) throw new Error("There is no active offer in this category.");
    return finishAction("accept", await send("accept", offer));
  },
  async "accept-sponsored"() {
    const { offer } = await queue();
    if (!offer) throw new Error("There is no active offer in this category.");
    return finishAction("accept-sponsored", await send("accept-sponsored", offer));
  },
  async inspect() { await inspectTicket(); },
  async list() {
    const id = ticketId();
    await send("list", { ticketId: id });
    await inspectTicket().catch(() => { field("ticket-result").hidden = true; });
    return `Ticket #${id} listed for resale.`;
  },
  async withdraw() {
    const { ticket, ticketId: id } = await inspectTicket();
    await send("withdraw", { ticketId: id, listingId: ticket.listingId });
    await inspectTicket().catch(() => { field("ticket-result").hidden = true; });
    return `Listing for ticket #${id} withdrawn.`;
  },
  async sign() {
    if (!account) await connect();
    await selectChain();
    const signer = account;
    const typed = await request(`${eventPath()}/check-in-permit`, "POST", {
      holder: signer, gate: field("gate-wallet").value.trim(), ticketId: ticketId(permitTicketInput),
    });
    typed.types.EIP712Domain = [
      { name: "name", type: "string" }, { name: "version", type: "string" },
      { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" },
    ];
    await verifyWallet(signer);
    const signature = await wallet.request({
      method: "eth_signTypedData_v4", params: [signer, JSON.stringify(typed)],
    });
    if (account !== signer) throw new Error("Wallet changed while signing the permit.");
    const permit = JSON.stringify({ event: eventSelect.value, chain: catalog.chain.id, ...typed.message, signature });
    field("permit").value = permit;
    const { drawQr } = await import("/qr.js");
    await drawQr(field("qr-code"), permit);
    field("permit-qr").hidden = false;
    field("permit-event").textContent = `Ticket #${typed.message.ticketId} · ${eventTitle(selectedEvent())}`;
    field("permit-expiry").textContent = `Valid until ${date(typed.message.deadline)}. Show this QR to the selected gate.`;
    if (view === "gate") focusPanel("permit-qr");
    return "Permit signed.";
  },
  async "check-in"() {
    try {
      const permit = readPermit(field("permit").value);
      saveOperation(permitKey(), permit);
      if (!account) await connect();
      if (account.toLowerCase() !== permit.gate.toLowerCase()) throw new Error("Connect the gate wallet authorized by this permit.");
      return finishAction("check-in", await send("check-in", permit));
    } catch (error) {
      showGateProgress("Entry still needs confirmation. Verify the receipt or request a fresh permit.", "error");
      throw error;
    }
  },
  scan: startScanner,
  "stop-scan": stopScanner,
  async "copy-permit"() { await navigator.clipboard.writeText(field("permit").value); return "Signed permit copied."; },
  async receipt() { await inspectReceipt(); },
};

async function run(action) {
  if (busy) return;
  busy = true;
  writeMessage();
  updateControls();
  try {
    const result = await action();
    if (typeof result === "string") writeMessage(result, "success");
    else if (result) writeMessage(result.message, "success", result.next);
  } catch (error) {
    writeMessage(error?.message ?? "SeatRelist could not complete the request.", "error");
  } finally {
    busy = false;
    updateControls();
  }
}

function navigate(name) {
  showView(name);
  if (!catalog || !navigator.onLine) return;
  if (view === "tickets") {
    void showTier().catch(() => {});
    void refreshBalance();
  } else if (view === "my-tickets") {
    void loadMyTickets().catch(() => {});
  } else if (view === "gate") {
    void loadGates().catch(() => {});
  }
}

const directoryParams = new URLSearchParams(location.search);
eventSearch.value = (directoryParams.get("q") ?? "").slice(0, 200);
const initialListing = [...listingFilter.querySelectorAll("input")].find(({ value }) => value === directoryParams.get("listing"));
if (initialListing) initialListing.checked = true;
showView(viewFromHash() ?? defaultView());
eventSearch.addEventListener("input", updateDirectory);
listingFilter.addEventListener("change", updateDirectory);
field("clear-event-search").addEventListener("click", () => {
  eventSearch.value = "";
  updateDirectory();
  eventSearch.focus();
});
field("show-all-events").addEventListener("click", () => {
  const all = listingFilter.querySelector('input[value="all"]');
  all.checked = true;
  updateDirectory();
  all.focus();
});
for (const link of viewLinks) {
  link.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goTo(link.dataset.view);
  });
}
for (const button of document.querySelectorAll("[data-gate-target]")) {
  button.addEventListener("click", () => focusPanel(button.dataset.gateTarget));
}
window.addEventListener("hashchange", () => {
  const name = viewFromHash();
  if (name || !location.hash) navigate(name ?? defaultView());
});

for (const element of actionElements) {
  const form = element.matches("form");
  element.addEventListener(form ? "submit" : "click", (event) => {
    if (form) event.preventDefault();
    void run(actions[element.dataset.action]);
  });
}
eventSelect.addEventListener("change", () => run(async () => {
  setEventUrl();
  setReceiptHash("");
  setTicket("");
  field("gate-wallet").value = "";
  pickEvent();
  navigate(view);
}));
tierPicker.addEventListener("change", () => {
  writeMessage();
  resetCategory();
  void showTier().catch(() => {});
});
ticketInput.addEventListener("input", () => {
  field("ticket-result").hidden = true;
  permitTicketInput.value = ticketInput.value;
});
receiptInput.addEventListener("input", () => { field("receipt-result").hidden = true; });
field("gate-choice").addEventListener("change", (event) => { field("gate-wallet").value = event.target.value; });
field("invited-wallet").addEventListener("change", updateControls);
field("qr-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file) void run(async () => {
    showGateProgress();
    if (file.size > 8_000_000) throw new Error("Choose a QR image smaller than 8 MB.");
    const { readQr } = await import("/qr.js");
    receivePermit(await readQr(file));
  });
});
field("permit").addEventListener("input", () => {
  showGateProgress();
  updateControls();
});
for (const status of ["online", "offline"]) window.addEventListener(status, () => {
  updateControls();
  showPendingOperations();
  if (navigator.onLine) navigate(view);
});
window.addEventListener("storage", (event) => {
  if (isOperationKey(event.key)) showPendingOperations();
  if (event.key === "seatrelist:push-updated") void refreshPushStatus();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && session) void refreshPushStatus();
});

setInterval(async () => {
  if (!catalog || !navigator.onLine || busy || polling || view !== "tickets") return;
  const active = session;
  polling = true;
  try {
    await Promise.all([showTier(), queue("GET", false)]);
  } catch (error) {
    if (error.status === 401 && session === active) {
      session = undefined;
      resetQueue();
    }
  } finally {
    polling = false;
  }
}, 3500);

setInterval(() => {
  if (!queueEntry?.offer) return;
  countdown();
  updateControls();
}, 1000);

void run(initialize).then(async () => {
  const mobile = field("open-mobile-wallet");
  if (location.protocol === "https:") {
    mobile.href = `https://metamask.app.link/dapp/${location.href.slice("https://".length)}`;
    mobile.hidden = false;
  }
  if ("serviceWorker" in navigator && navigator.onLine) {
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  const provider = getWallet();
  if (!provider || account) return;
  const [active] = await provider.request({ method: "eth_accounts" });
  if (active && !account && !busy) setAccount(active);
}).catch(() => {});
