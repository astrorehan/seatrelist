import {
  finishOperation, isOperationKey, operationKey, pendingOperations, readOperation, saveOperation,
  waitForTransaction, withOperationLock, PendingTransaction, RevertedTransaction,
} from "/checkout.js";
import { organizerActions } from "/organizer.js";
import { mountReplay } from "/replay.js";
import { mountLab } from "/scalper-lab.js";

const field = (id) => document.getElementById(id);
const eventSelect = field("event");
const tierPicker = field("tier");
const checkout = field("checkout");
const ticketInput = field("ticket");
const permitTicketInput = field("permit-ticket-id");
const receiptInput = field("receipt");
const message = field("message");
const organizerIntro = field("admin-status").textContent;
const panels = [...document.querySelectorAll("[data-panel]")];
const viewLinks = [...document.querySelectorAll("[data-view]")];
const views = { discover: "Find events", tickets: "Event tickets", gate: "Ticket & check-in", "my-tickets": "My tickets",
  receipts: "Transaction receipts", replay: "Ticket return replay", lab: "Try to scalp", organizer: "Organizer" };
const eventSearch = field("event-search");
const actionElements = [...document.querySelectorAll("[data-action]")];
const controls = Object.fromEntries(actionElements.map((element) => [
  element.dataset.action, element.matches("form") ? element.querySelector("button[type=submit]") : element,
]));
const txHash = /^0x[0-9a-fA-F]{64}$/;
const ethAddress = /^0x[0-9a-fA-F]{40}$/;
const maxWalletSignatureBytes = 2_048;
const maxPermitLength = 2 * maxWalletSignatureBytes + 512;
// Generated permit JSON is ASCII. Cap the QR payload to keep codes readable at the gate.
const maxPermitQrLength = 1_536;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const deadlineFormat = new Intl.DateTimeFormat(undefined, {
  year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short",
});
const wibDeadlineFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const walletProviders = new Map();

window.addEventListener("eip6963:announceProvider", (event) => {
  const { info, provider } = event.detail ?? {};
  if (typeof info?.uuid === "string" && typeof provider?.request === "function") walletProviders.set(info.uuid, { info, provider });
});
window.dispatchEvent(new Event("eip6963:requestProvider"));

let catalog;
let deskEvent;
let tier;
let tierRevision = 0;
let tierReadAt = 0;
// An idle event reports a degraded worker until its first tick after this page wakes it.
let workerWait = { path: "", since: 0 };
let wallet;
let account;
let walletChain;
let session;
let queueEntry;
let queueRevision = 0;
let polling = false;
let busy = false;
let view = "tickets";
let scanner;
let gateRevision = 0;
let gatePermit;
let holderPermit;
let pushState = "unknown";
let pushRevision = 0;
let ticketsRevision = 0;
let ticketsRetry;
let admin;
let canCreate = false;
let balanceRevision = 0;
let balance;
let checkoutFee;
let standbyConsent;
let registeredReview;
let revocation;
let receiptRevision = 0;
let shareReset;
let pagePositioned = false;
let replayLoaded = false;
let labLoaded = false;
// Demo wallet: a key kept in this browser that only signs. The faucet sends it one ticket's worth of tUSD8.
const DEMO_SESSION_KEY = "seatrelist.demo-wallet.active";
let demoFaucet;
let demoGrant;
let demoGrantLimited = false;
let demoRevision = 0;
let demoTrial;
let demoTimer;
let followTrial = false;

async function request(url, method = "GET", body, token, timeout = 12_000) {
  let response;
  try {
    response = await fetch(url, {
      method,
      signal: AbortSignal.timeout(timeout),
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    // Browsers report a dropped connection as "Failed to fetch"; say what happened instead.
    throw Object.assign(new Error(error?.name === "TimeoutError"
      ? "SeatRelist took too long to answer. Check your connection, then try again."
      : "Can’t reach SeatRelist right now. Check your connection, then try again."), { cause: error, code: "NETWORK" });
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(payload.error ?? "SeatRelist could not complete the request."), { status: response.status, code: payload.code });
  }
  return payload;
}

function walletSignature(value) {
  if (typeof value === "string" && value.length > 2 + 2 * maxWalletSignatureBytes) {
    throw new Error(`Wallet signature exceeds the ${maxWalletSignatureBytes}-byte limit.`);
  }
  if (typeof value !== "string" || value.length % 2 !== 0 || !/^0x[0-9a-fA-F]*$/.test(value)) {
    throw new Error("Expected a wallet signature in hex bytes.");
  }
  return value;
}

function paymentSignature(value) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(value)) {
    throw new Error("tUSD8 requires a 65-byte ECDSA payment signature. Choose wallet-paid checkout if your wallet supports transactions.");
  }
  return value;
}

const eventPath = () => `/events/${eventSelect.value}`;
const sameAddress = (a, b) => a?.toLowerCase() === b?.toLowerCase();
const eventByAddress = (value) => catalog?.events.find(({ address }) => sameAddress(address, value));
const selectedEvent = () => eventByAddress(eventSelect.value);
const eventTitle = (event) => event.demoListing?.title ?? event.name;
const tierChoice = () => tierPicker.querySelector("input:checked");
const categoryName = (event, id) => event?.categories?.[Number(id) - 1] ?? (id ? `Category ${id}` : "");
const tierPath = () => `${eventPath()}/tiers/${tierChoice()?.value}`;
const chainId = () => `0x${catalog.chain.id.toString(16)}`;
const networkName = () => catalog.chain.id === 44005 ? "Aevum Testnet" : catalog.chain.name;
const shortAddress = (address) => `${address.slice(0, 8)}…${address.slice(-4)}`;
const explorerUrl = (kind, value) => catalog.chain.explorer && `${catalog.chain.explorer.replace(/\/$/, "")}/${kind}/${value}`;
const chainTime = () => Number(tier?.chainTime ?? Math.floor(Date.now() / 1000)) + (tier ? Math.floor((Date.now() - tierReadAt) / 1000) : 0);
const saleOpen = () => tier && !tier.cancelled && chainTime() < Number(tier.saleClose) && Number(tier.sold) < Number(tier.capacity);
const resaleOpen = () => tier && !tier.cancelled && chainTime() < Number(tier.resaleClose);
const activeOffer = () => queueEntry?.offer && Number(queueEntry.offer.expiresAt) > chainTime() ? queueEntry.offer : null;

function date(seconds) {
  const instant = new Date(Number(seconds) * 1000);
  return Number.isFinite(instant.valueOf()) ? dateFormat.format(instant) : `${seconds} (Unix time)`;
}

const deadline = (seconds) => deadlineFormat.format(Number(seconds) * 1000);
const wibDeadline = (seconds) => `${wibDeadlineFormat.format(Number(seconds) * 1000)} WIB`;

function writeMessage(text = "", state = "pending", next, surface = "message") {
  const element = surface === "message" ? message : field(`${surface}-progress`);
  element.textContent = text;
  element.dataset.state = state;
  if (surface !== "message") field(`${surface}-tickets`).hidden = next !== "my-tickets" || view === "my-tickets";
}

function clearMessages() {
  for (const surface of ["message", "checkout", "waitlist"]) writeMessage("", "pending", undefined, surface);
}

function showHint(id, copy) {
  const element = field(id);
  element.hidden = !copy;
  if (element.textContent !== copy) element.textContent = copy;
}

function showActionContext() {
  const event = selectedEvent();
  if (!event) return;
  const identity = account ? `Wallet ${shortAddress(account)}` : "Wallet disconnected";
  const network = walletChain && walletChain !== chainId() && account ? `${networkName()} required` : networkName();
  const category = categoryName(event, tierChoice()?.value);
  for (const id of ["checkout-context", "waitlist-context", "gate-context", "holder-context", "owned-context"]) {
    const element = field(id);
    const copy = [eventTitle(event), ["checkout-context", "waitlist-context"].includes(id) ? category : null, identity, network].filter(Boolean).join(" · ");
    if (element.textContent !== copy) element.textContent = copy;
    element.title = account ?? "";
  }
}

function icon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(namespace, "use");
  use.setAttribute("href", `/assets/icons.svg?v=4#${name}`);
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
  field("receipt-event").disabled = busy || !catalog;
  field("gate-choice").disabled = busy || !catalog;
  field("gate-wallet").readOnly = busy;
  field("permit").readOnly = ticketInput.readOnly = permitTicketInput.readOnly = receiptInput.readOnly = busy;
  field("qr-file").disabled = busy || !catalog;
  controls.reload.hidden = Boolean(catalog) || busy;
  controls["retry-tier"].hidden = !checkout.hasAttribute("data-availability-error");
  controls["connect-tickets"].hidden = Boolean(account);
  field("owned-demo").hidden = Boolean(account);
  controls["my-tickets"].disabled ||= !account;
  for (const button of document.querySelectorAll(".pending-operation button, [data-ticket-action]")) {
    button.disabled = busy || !navigator.onLine;
  }

  const primary = saleOpen();
  const reserved = Boolean(activeOffer());
  const waiting = queueEntry?.state === "waiting";
  const resale = resaleOpen();
  const soldOut = tier && Number(tier.sold) >= Number(tier.capacity);
  const offersReady = tier?.worker === "ready";
  const canJoin = soldOut && resale && offersReady && !waiting && !reserved && !["assigning", "restricted"].includes(queueEntry?.state);
  controls["check-in"].disabled ||= !gatePermit || Number(gatePermit.deadline) <= Date.now() / 1000 ||
    Boolean(account && !sameAddress(account, gatePermit.gate));
  controls["copy-permit"].disabled ||= !holderPermit;
  controls["save-receipt"].disabled ||= !queueEntry?.receipt;
  showCheckoutGuidance(primary);
  // The checkout card holds the one Join button; the waitlist section shows status and the steps after joining.
  controls.join.hidden = true;
  controls.join.disabled ||= !canJoin;
  controls["checkout-join"].hidden = field("soldout-steps").hidden = !canJoin;
  controls["checkout-join"].disabled ||= !canJoin;
  field("soldout-standby").hidden = (selectedEvent()?.version ?? 1) < 3;
  const queued = ["waiting", "assigning", "reserved", "restricted"].includes(queueEntry?.state);
  const statusLink = field("checkout-waitlist-status");
  statusLink.hidden = !(soldOut && resale) || canJoin || !queued;
  if (!statusLink.hidden) {
    const copy = reserved ? "Review your offer" : queueEntry?.standby?.active ? "Auto-buy is on · see status" : "See your waitlist status";
    if (statusLink.textContent !== copy) statusLink.textContent = copy;
    statusLink.classList.toggle("button-primary", reserved);
    statusLink.classList.toggle("button-outline", !reserved);
  }
  showHint("waitlist-price", canJoin ? `Joining is free. A ${categoryName(selectedEvent(), tierChoice().value)} ticket costs ${formatPrice(tier.price)} tUSD8.` : "");
  field("offer-actions").hidden = !queueEntry?.offer;
  controls.accept.hidden = !reserved;
  controls["accept-sponsored"].hidden = !reserved || !catalog || !selectedEvent()?.relay;
  const offerFee = field("offer-fee");
  offerFee.hidden = !reserved;
  if (reserved && tier) {
    const price = `${formatPrice(tier.price)} tUSD8`;
    const symbol = catalog.chain.nativeCurrency.symbol;
    const copy = selectedEvent()?.relay ? `Both options cost ${price}. With sponsored gas, SeatRelist pays the network fee. With regular checkout, your wallet pays the fee in ${symbol}.`
      : `Your wallet pays ${price} plus a network fee in ${symbol}.`;
    if (offerFee.textContent !== copy) offerFee.textContent = copy;
  }
  showWaitlistGuidance({ primary, resale, offersReady, soldOut });
  controls.leave.hidden = !waiting && !(queueEntry?.entryId && ["restricted", "closed"].includes(queueEntry.state));
  const standby = queueEntry?.standby;
  const sponsoredStandby = (selectedEvent()?.version ?? 1) >= 6;
  const stoppingStandby = sponsoredStandby ? standby?.active : Boolean(standby);
  controls.standby.hidden = !catalog || (selectedEvent()?.version ?? 1) < 3 || !tier ||
    !(waiting || (stoppingStandby && ["restricted", "reserved", "assigning"].includes(queueEntry.state)));
  controls.standby.disabled ||= Boolean(revocation) || (!stoppingStandby && (!resale || !offersReady));
  controls.standby.textContent = !stoppingStandby ? "Allow auto-buy for one ticket"
    : sponsoredStandby && selectedEvent()?.relay ? "Turn off auto-buy · no gas needed" : "Turn off auto-buy and keep my place";
  controls["revoke-standby"].hidden = !standby?.active || Boolean(revocation) || (sponsoredStandby && !selectedEvent()?.relay);
  controls["revoke-standby"].textContent = sponsoredStandby ? "Revoke with wallet gas" : "Revoke signed permission";
  showStandbyTerms(!controls.standby.hidden && !stoppingStandby && resale && offersReady && queueEntry?.entryId);
  controls["stop-scan"].hidden = !scanner;
  showNotificationStatus();
  const canCancel = admin?.cancellation?.open ?? (admin && !admin.state.cancelled && Number(admin.state.time) < Number(admin.state.checkInOpen));
  const fundingReady = admin?.refundFunding?.authorized && admin.refundFunding.hasFunds;
  controls["fund-cancellation"].hidden = !admin?.canFund || !admin.refundFunding || Boolean(admin.escrow) || !canCancel || fundingReady;
  controls["fund-cancellation"].disabled ||= admin?.refundFunding?.hasFunds === false;
  controls["cancel-event"].closest("form").hidden = !admin?.canManage || !canCancel;
  controls["cancel-event"].disabled ||= admin?.refundFunding?.hasFunds === false ||
    (admin?.refundFunding?.authorized === false && !admin.canFund);
  controls["remove-wallet"].disabled ||= !field("invited-wallet").value;
  const supportsImport = (selectedEvent()?.version ?? 1) >= 4;
  const canImport = supportsImport && admin?.canManage && !admin.state.cancelled &&
    Number(admin.state.time) < Number(admin.state.saleClose);
  controls["import-tickets"].closest("form").hidden = !canImport;
  controls["import-tickets"].disabled ||= !canImport;
  const escrowImports = (selectedEvent()?.version ?? 1) >= 5;
  const importTerms = `Paste up to 50 rows, one per ticket. Use a category name or its number, such as #1. Each ticket uses one seat and ${escrowImports
    ? `your wallet deposits its face value into escrow. The deposit backs refunds, and proceeds release to the treasury when check-in ${(selectedEvent()?.version ?? 1) >= 6 ? "closes" : "opens"}.`
    : "adds its face value to the treasury’s cancellation liability."}`;
  if (field("ticket-import-terms").textContent !== importTerms) field("ticket-import-terms").textContent = importTerms;
  controls["release-proceeds"].hidden = !admin?.escrow?.releasable;
  controls["release-proceeds"].disabled ||= !admin?.escrow?.releasable;
  field("ticket-import-status").textContent = !supportsImport ? "Available on version 4 and later events."
    : canImport ? "Issue SeatRelist tickets to holders who paid through another issuer."
      : "Ticket imports close when primary sales end or the event is cancelled.";
  field("offline-status").hidden = navigator.onLine || view === "gate" || view === "replay";
  const demoReady = demoAvailable();
  controls["demo-wallet"].hidden = Boolean(account) || !demoReady || !tier || Boolean(tier.cancelled) || !(saleOpen() || resaleOpen());
  // A demo wallet never created an event, so it cannot open organizer tools.
  controls["demo-wallet-help"].hidden = !demoReady || view === "organizer";
  const demoQuotaReached = demoGrantLimited || (demoFaucet?.grantsLeftToday === 0 && !storedDemoWallet() &&
    (primary || resale || new URLSearchParams(location.search).has("trial")));
  field("demo-trial-fallback").hidden = !demoQuotaReached || (account && !wallet?.isSeatRelistDemo) ||
    !["tickets", "my-tickets"].includes(view);
  field("demo-trial").hidden = !(wallet?.isSeatRelistDemo && account) || !["tickets", "my-tickets"].includes(view);
  if (!field("demo-trial").hidden) placeDemoTrial();
  showActionContext();
}

function demoAvailable() {
  return Boolean(catalog && demoFaucet &&
    ((demoFaucet.funded && demoFaucet.grantsLeftToday > 0 && !demoGrantLimited) || storedDemoWallet()));
}

function storedDemoWallet() {
  try { return Boolean(localStorage.getItem("seatrelist.demo-wallet.v1")); } catch { return false; }
}

async function loadDemoFaucet() {
  try {
    demoFaucet = await request("/events/demo-wallet");
  } catch {
    demoFaucet = null;
  }
  updateControls();
}

function approveDemoSignature(details) {
  const dialog = field("demo-approval");
  field("demo-approval-title").textContent = details.title;
  field("demo-approval-summary").textContent = details.summary;
  field("demo-approval-fields").replaceChildren(...details.rows.flatMap(([label, value]) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = value;
    return [term, detail];
  }));
  return new Promise((resolve) => {
    dialog.returnValue = "";
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "approve"), { once: true });
    dialog.showModal();
    field("demo-approval-approve").focus();
  });
}

async function useDemoWallet() {
  if (!catalog) throw new Error("Events are still loading. Try again in a moment.");
  if (demoFaucet === undefined) await loadDemoFaucet();
  if (!demoAvailable()) throw new Error("Demo wallets are unavailable right now. Connect your own testnet wallet instead.");
  const { createDemoWallet } = await import("/demo-wallet.js");
  const provider = createDemoWallet({
    chainId: catalog.chain.id,
    rpc: async (method, params) => (await request("/events/demo-wallet/rpc", "POST", { method, params })).result,
    approve: approveDemoSignature,
  });
  provider.labels = Object.fromEntries(catalog.events.map((event) => [event.address.toLowerCase(), `${eventTitle(event)} (event contract)`]));
  try { sessionStorage.setItem(DEMO_SESSION_KEY, "1"); } catch {}
  setProvider(provider);
  await connect();
  field("wallet-help").hidden = field("wallet-providers").hidden = true;
  if (!await fundDemoWallet()) return;
  return saleOpen()
    ? "Demo wallet funded with 0.01 test tUSD8. Select Buy ticket · no gas needed."
    : "Demo wallet funded with 0.01 test tUSD8. Join the waitlist, then allow auto-buy.";
}

async function fundDemoWallet() {
  const revision = ++demoRevision;
  const signer = account;
  showDemoTrial("Requesting 0.01 test tUSD8 from the SeatRelist faucet…");
  let grant;
  try {
    grant = await request("/events/demo-wallet", "POST", { wallet: signer }, undefined, 45_000);
  } catch (error) {
    if (error.status === 429) {
      demoGrantLimited = true;
      await refreshDemoTrial().catch(() => showDemoTrial());
      return false;
    }
    // A wallet that already holds a ticket's worth of tUSD8 needs no grant.
    await refreshDemoTrial();
    if (error.status === 409 && demoTrial?.tokens >= 10_000n) return true;
    throw error;
  }
  demoGrantLimited = false;
  demoGrant = { hash: grant.hash, state: "pending" };
  showDemoTrial("Faucet transfer sent. Waiting for Aevum to confirm it…");
  for (let attempt = 0; attempt < 40 && revision === demoRevision; attempt++) {
    const { state } = await request(`/transactions/${grant.hash}`).catch(() => ({ state: "pending" }));
    if (state !== "pending") {
      demoGrant.state = state;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  if (demoGrant.state === "reverted") throw new Error("The faucet transfer failed. Try again shortly.");
  await refreshDemoTrial();
  void refreshBalance();
  return true;
}

async function refreshDemoTrial() {
  const provider = wallet;
  if (!provider?.isSeatRelistDemo || !account || !catalog || !selectedEvent()) return;
  const signer = account;
  const [{ gas, tokens }, nonce, owned] = await Promise.all([
    request(`${eventPath()}/wallets/${signer}/balance`),
    provider.request({ method: "eth_getTransactionCount", params: [signer, "latest"] }),
    request(`${eventPath()}/wallets/${signer}/tickets`).catch(() => ({ tickets: [] })),
  ]);
  if (provider !== wallet || !sameAddress(signer, account)) return;
  demoTrial = { gas: BigInt(gas), tokens: BigInt(tokens), nonce: Number(nonce), tickets: owned.tickets ?? [] };
  showDemoTrial();
}

// The demo wallet card sits above the checkout card (or beside My tickets), folded to one line by default:
// the current step and "0 transactions sent" stay visible, the balances and controls open on demand.
const DEMO_CARD_KEY = "seatrelist.demo-card";

function placeDemoTrial() {
  const panel = field("demo-trial");
  const host = view === "my-tickets" ? field("my-tickets-side") : field("checkout")?.parentElement;
  if (!host) return;
  if (view === "my-tickets" ? host.firstElementChild !== panel : panel.nextElementSibling !== field("checkout")) {
    if (view === "my-tickets") host.prepend(panel);
    else host.insertBefore(panel, field("checkout"));
  }
}

// On a phone the step card and the buy button start below the fold, so a one-tap trial link scrolls to them.
// A visitor who has already scrolled keeps their place.
function revealDemoTrial() {
  followTrial = false;
  const panel = field("demo-trial");
  if (window.scrollY > 8 || panel.getBoundingClientRect().bottom <= window.innerHeight) return;
  panel.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function setDemoCardOpen(open, remember = true) {
  field("demo-trial-toggle").setAttribute("aria-expanded", String(open));
  field("demo-trial-body").hidden = !open;
  field("demo-trial").dataset.open = open ? "true" : "false";
  if (remember) try { localStorage.setItem(DEMO_CARD_KEY, open ? "open" : "closed"); } catch {}
}

function demoCardRemembered() {
  try { return localStorage.getItem(DEMO_CARD_KEY) === "open"; } catch { return false; }
}

function showDemoTrial(status) {
  const panel = field("demo-trial");
  const active = Boolean(wallet?.isSeatRelistDemo && account);
  panel.hidden = !active || !["tickets", "my-tickets"].includes(view);
  clearTimeout(demoTimer);
  if (!active) return;
  placeDemoTrial();
  if (!panel.dataset.open) setDemoCardOpen(demoCardRemembered(), false);
  if (followTrial) revealDemoTrial();
  const link = field("demo-trial-address");
  link.textContent = shortAddress(account);
  link.href = explorerUrl("address", account) ?? "#";
  field("demo-trial-tokens").textContent = demoTrial ? `${formatPrice(demoTrial.tokens)} tUSD8` : "—";
  field("demo-trial-gas").textContent = demoTrial ? `${formatGas(demoTrial.gas)} ${catalog.chain.nativeCurrency.symbol}` : "—";
  field("demo-trial-nonce").textContent = demoTrial
    ? demoTrial.nonce === 0 ? "0 · this wallet has never sent a transaction" : String(demoTrial.nonce) : "—";
  const primary = saleOpen();
  const owned = demoTrial?.tickets.length > 0;
  const funded = demoGrant?.state === "success" || (demoTrial?.tokens ?? 0n) > 0n || owned;
  const grantLimited = demoGrantLimited && !funded;
  const price = tier ? formatPrice(tier.price) : "0.01";
  const steps = primary
    ? [["Get 0.01 free test tUSD8 from the SeatRelist faucet", funded, "Get free test tUSD8"],
      [`Buy the ticket: approve two signatures, sign in and pay ${price} tUSD8. SeatRelist pays the network fee.`, owned, "Buy the ticket"],
      ["See it in My tickets. It is a locked ticket token in this wallet.", owned, "See your ticket"]]
    : [["Get 0.01 free test tUSD8 from the SeatRelist faucet", funded, "Get free test tUSD8"],
      ["Join the waitlist with a free signature", Boolean(queueEntry?.entryId) || owned, "Join the waitlist"],
      ["Allow auto-buy for one ticket. You can close this tab afterwards.", Boolean(queueEntry?.standby?.active) || owned, "Allow auto-buy"],
      ["The queue buys the next returned seat for you and pays the seller in the same step", owned, "Wait for a returned seat"]];
  const current = steps.findIndex(([, done]) => !done);
  field("demo-trial-steps").replaceChildren(...steps.map(([copy, done], index) => {
    const item = document.createElement("li");
    item.textContent = copy;
    item.dataset.state = done ? "done" : index === current ? "current" : "next";
    return item;
  }));
  const doneCount = steps.filter(([, done]) => done).length;
  field("demo-trial-bar").style.width = `${Math.round(100 * doneCount / steps.length)}%`;
  panel.dataset.state = owned ? "done" : "active";
  field("demo-trial-summary").textContent = owned ? `Done · you own ticket #${demoTrial.tickets[0].ticketId}`
    : grantLimited ? "Faucet limit reached"
      : status && !funded ? "Getting free test tUSD8…"
        : `Step ${current + 1} of ${steps.length} · ${steps[current][2]}`;
  field("demo-trial-meta").textContent = demoTrial
    ? `${formatPrice(demoTrial.tokens)} tUSD8 · ${demoTrial.nonce} ${demoTrial.nonce === 1 ? "transaction" : "transactions"} sent` : "";
  const element = field("demo-trial-status");
  const grantLink = demoGrant?.hash && explorerUrl("tx", demoGrant.hash);
  element.replaceChildren(status ?? (owned
    ? `Done. This wallet owns ticket #${demoTrial.tickets[0].ticketId} and has still sent ${demoTrial.nonce} transactions of its own.`
    : funded ? "Funded. Continue with the highlighted step." : ""));
  if (grantLink && !owned) {
    const anchor = document.createElement("a");
    anchor.className = "text-link";
    anchor.href = grantLink;
    anchor.target = "_blank";
    anchor.rel = "noopener";
    anchor.textContent = " Faucet transaction";
    element.append(anchor);
  }
  if (!owned && !status && !grantLimited) demoTimer = setTimeout(() => void refreshDemoTrial().catch(() => {}), 5_000);
}

async function forgetDemo() {
  if (!wallet?.isSeatRelistDemo) return;
  if (demoTrial?.tickets.length && !confirm("This demo wallet holds a test ticket. Forgetting it removes the signing key and access to the ticket from this browser. Forget this demo wallet?")) return;
  const { forgetDemoWallet } = await import("/demo-wallet.js");
  forgetDemoWallet();
  try { sessionStorage.removeItem(DEMO_SESSION_KEY); } catch {}
  demoRevision++;
  demoGrant = demoTrial = undefined;
  setAccount(undefined);
  setWalletChain(undefined);
  wallet = undefined;
  showDemoTrial();
  return "Demo wallet removed from this browser.";
}

function gasFreeCheckout() {
  return (selectedEvent()?.version ?? 1) >= 5 && Boolean(selectedEvent()?.relay);
}

function showCheckoutGuidance(primary) {
  let guidance = "";
  const connected = primary && Boolean(account);
  const correctNetwork = connected && walletChain === chainId();
  const gasFree = primary && gasFreeCheckout();
  const pending = correctNetwork && pendingOperations(catalog.chain.id, account).some((operation) =>
    ["buy", "buy-sponsored"].includes(operation.action) && sameAddress(operation.event, eventSelect.value) &&
    String(operation.details.tierId) === tierChoice()?.value);
  const shortTokens = correctNetwork && balance && balance.tokens < BigInt(tier.price);
  const shortGas = correctNetwork && balance && (balance.gas === 0n || (checkoutFee && balance.gas < checkoutFee.cost));
  // Gas-free checkout needs only tUSD8. Paying gas from the wallet stays available as the second option.
  const shortFunds = shortTokens || (!gasFree && shortGas);
  controls["connect-checkout"].hidden = !primary || connected;
  controls["switch-network"].hidden = !connected || !walletChain || correctNetwork;
  if (connected) controls["switch-network"].textContent = `Switch to ${networkName()}`;
  field("faucet").hidden = !shortFunds || catalog.chain.id !== 44005 || pending;
  controls["check-funds"].hidden = !correctNetwork || pending || Boolean(balance && !shortFunds);
  controls.buy.hidden = !correctNetwork || Boolean(shortFunds) || pending || Boolean(gasFree && shortGas);
  controls.buy.disabled ||= !correctNetwork || !balance || Boolean(shortFunds) || pending;
  controls.buy.classList.toggle("button-primary", !gasFree);
  controls.buy.classList.toggle("button-outline", gasFree);
  const buyLabel = gasFree ? "Pay gas from my wallet" : "Buy ticket";
  if (field("buy-label").textContent !== buyLabel) field("buy-label").textContent = buyLabel;
  controls["buy-sponsored"].hidden = !gasFree || !correctNetwork || Boolean(shortFunds) || pending;
  controls["buy-sponsored"].disabled ||= controls["buy-sponsored"].hidden || !balance;
  field("checkout-cost").hidden = !primary;
  if (tier?.cancelled) guidance = "Check My tickets for any refund available to your wallet.";
  else if (pending) guidance = "Resume the saved purchase to check its confirmation or continue checkout.";
  else if (shortFunds) guidance = `Add ${shortTokens ? "tUSD8 for the ticket" : catalog.chain.nativeCurrency.symbol + " for gas"} to this wallet, then check your balance.`;
  else if (correctNetwork && !balance) guidance = "Checking wallet balance. Use Check test funds to refresh it.";
  if (primary) {
    field("checkout-amount").textContent = `${formatPrice(tier.price)} tUSD8`;
    const unit = catalog.chain.nativeCurrency.symbol;
    const fee = gasFree ? "None with gas-free checkout. You only sign the tUSD8 payment; SeatRelist pays the fee."
      : checkoutFee ? `About ${formatGas(checkoutFee.cost)} ${unit}${checkoutFee.approval ? " for permission. Your wallet estimates the purchase fee after approval." : " for purchase."}`
        : `Paid separately in ${unit}. Your wallet estimates it before you confirm.`;
    if (field("checkout-fee").textContent !== fee) field("checkout-fee").textContent = fee;
  }
  showHint("checkout-guidance", guidance);
}

function workerStarting() {
  return tier?.worker === "degraded" && workerWait.path === tierPath() && Date.now() - workerWait.since < 20_000;
}

function showWaitlistGuidance({ primary, resale, offersReady, soldOut }) {
  const starting = soldOut && resale && !offersReady && workerStarting();
  const failed = checkout.hasAttribute("data-availability-error") || (soldOut && resale && !offersReady && !starting);
  let copy = "";
  if (failed) copy = "Waitlist temporarily unavailable. Check again or view the recorded standby purchase.";
  else if (starting) copy = "Starting automatic offers for this event. This takes a few seconds.";
  else if (!tier && catalog) copy = "Checking waitlist availability…";
  else if (primary && !queueEntry?.entryId) copy = "Tickets are still on sale, so there is no line yet. The waitlist opens if this category sells out.";
  else if (tier?.cancelled) copy = "The waitlist closed when the event was cancelled.";
  else if (tier && !resale) copy = "The waitlist closed when resale ended.";
  else if (resale && !soldOut && !primary) copy = "Sales ended with tickets still available. No resale offers are expected for this category.";
  showHint("waitlist-availability", copy);
  field("waitlist-recovery").hidden = !failed;
  // While a category is on sale there is no line to join, so the section folds to its heading and this one note.
  // Offer alerts stay hidden until the visitor signs in, because before that they have no status to report.
  const section = field("waitlist-heading").closest("section");
  if (primary && !queueEntry?.entryId && !failed && !starting) section.dataset.quiet = session ? "signed-in" : "signed-out";
  else delete section.dataset.quiet;
}

function standbyReview() {
  const params = new URLSearchParams(location.search);
  const id = params.get("agentRequest");
  if (id !== null) return registeredReview?.id === id ? registeredReview : { id, issue: "Checking the registered agent request…" };
  if (!params.has("standbyScope") && !params.has("maxTUSD8") && !params.has("standbyUntil")) return;
  return {
    scope: params.get("standbyScope"), maxPrice: params.get("maxTUSD8") ?? "",
    until: Number(params.get("standbyUntil")), buyer: params.get("standbyBuyer"),
    entry: params.get("standbyEntry"), orderRef: params.get("standbyRef"),
  };
}

async function loadAgentReview() {
  const params = new URLSearchParams(location.search);
  const id = params.get("agentRequest");
  if (view !== "tickets" || id === null || !catalog) return;
  const event = eventByAddress(params.get("event"));
  let review;
  try {
    if (!event || !catalog.agentRegistry || !/^0x[0-9a-f]{64}$/.test(id)) throw new Error("This agent review link is invalid.");
    const [signed, { agentRequestId }] = await Promise.all([
      request(`/events/${event.address}/agent-requests/${id}`), import("/standby.js"),
    ]);
    const terms = signed.request;
    if (agentRequestId(signed) !== id || terms.chainId !== catalog.chain.id ||
        !sameAddress(terms.registry, catalog.agentRegistry) || !sameAddress(terms.event, event.address) ||
        signed.agent.id !== terms.agentId) throw new Error("This agent review link does not match the registered request.");
    review = {
      id, name: signed.agent.name, identityId: terms.agentId, registryBlockHash: signed.registryBlock.hash,
      scope: [terms.chainId, event.address, terms.tierId].join("/"), maxPrice: formatPrice(terms.maxAmount),
      until: terms.validBefore, buyer: /^0x0{40}$/i.test(terms.buyer) ? null : terms.buyer,
      entry: terms.entryId === "0" ? null : terms.entryId,
    };
  } catch (error) {
    review = { id, issue: error.message || "The registered agent request could not be checked." };
  }
  if (id === new URLSearchParams(location.search).get("agentRequest")) {
    registeredReview = review;
    updateControls();
  }
}

function reviewIssue(entry = queueEntry, review = standbyReview()) {
  if (!review) return "";
  if (review.issue) return review.issue;
  const { scope, maxPrice, until, buyer, entry: expectedEntry } = review;
  if (!tier || !catalog) return "Loading the contract price for your agent request…";
  if (scope !== [catalog.chain.id, eventSelect.value, tierChoice()?.value].join("/")) return "Select the event and category from the agent request.";
  if (!/^(?:0|[1-9]\d{0,17})(?:\.\d{1,6})?$/.test(maxPrice)) return "The agent request has an invalid price limit.";
  const [whole, fraction = ""] = maxPrice.split(".");
  if (BigInt(tier.price) > BigInt(whole + fraction.padEnd(6, "0"))) return "The ticket price exceeds the agent request's limit.";
  if (!Number.isSafeInteger(until) || until <= chainTime() || until > Number(tier.resaleClose)) return "The requested deadline is expired or outside this resale window.";
  if (buyer && account && !sameAddress(account, buyer)) return "Connect the wallet that requested this authorization.";
  if (expectedEntry && entry && String((review.id && entry.onchainEntryId) || entry.entryId) !== expectedEntry) {
    return "The waitlist entry has changed. Request a fresh authorization.";
  }
  return "";
}

function showStandbyTerms(available) {
  let copy = "";
  const review = standbyReview();
  const issue = reviewIssue(queueEntry, review);
  if (review) {
    const category = issue ? "" : categoryName(selectedEvent(), tierChoice().value);
    const label = issue || (review.id
      ? `Agent #${review.identityId} · ${review.name} requested one ${category} ticket at up to ${review.maxPrice} tUSD8 until ${wibDeadline(review.until)}.`
      : `Agent request for one ${category} ticket at up to ${review.maxPrice} tUSD8 until ${wibDeadline(review.until)}. Check your waitlist status to review the payment.`);
    showHint("agent-standby-review", label);
    if (issue) {
      controls.join.disabled = controls["checkout-join"].disabled = true;
      if (!queueEntry?.standby) controls.standby.disabled = true;
      standbyConsent = undefined;
    }
  } else showHint("agent-standby-review", "");
  if (available && !issue) {
    if (standbyConsent?.entryId !== queueEntry.entryId || standbyConsent?.validBefore <= chainTime() ||
        standbyConsent?.reviewUntil !== review?.until || standbyConsent?.agentRequest !== review?.id) {
      standbyConsent = { entryId: queueEntry.entryId, validBefore: review?.until ?? Math.min(chainTime() + 3600, Number(tier.resaleClose)),
        reviewUntil: review?.until, agentRequest: review?.id };
    }
    copy = `Allow one ${categoryName(selectedEvent(), tierChoice().value)} ticket at ${formatPrice(tier.price)} tUSD8 until ${wibDeadline(standbyConsent.validBefore)}. Keep that balance available. We charge when your turn comes and a seat settles. A confirmed revocation stops the authorization and keeps your place in line. If the permission expires, you may still receive a manual offer with its own deadline.`;
  } else if (queueEntry?.standby?.active && !revocation) {
    copy = (selectedEvent()?.version ?? 1) >= 6
      ? "A confirmed revocation stops the authorization and keeps your place in line."
      : "Turn off auto-buy to stop the queue from using your permission and keep your place. Revoke signed permission to cancel it on-chain.";
  }
  showHint("standby-terms", copy);
}

function viewFromHash() {
  const name = location.hash.slice(1);
  if (name === "tickets" && !new URLSearchParams(location.search).get("event")) {
    const url = new URL(location.href);
    url.hash = "discover";
    history.replaceState(null, "", url);
    return "discover";
  }
  return Object.hasOwn(views, name) ? name : undefined;
}

function defaultView() {
  const params = new URLSearchParams(location.search);
  const demo = params.get("demo");
  if (demo) return demo === "ticket" ? "gate" : "receipts";
  if (params.has("receipt")) return "receipts";
  return params.has("event") ? "tickets" : "discover";
}

function searchText(value) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").replace(/['’]/g, "").toLowerCase();
}

function sessionDate(details) {
  if (details?.startsAt) return new Intl.DateTimeFormat(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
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
  field("show-all-events").hidden = !["empty", "error"].includes(state) || directoryFilter === "all";
}

const directoryFilters = ["all", "on-sale", "waitlist"];
let directoryFilter = "all";
let directoryRevision = 0;
const eventSummaries = new Map();

function writeDirectoryParams(params) {
  const query = eventSearch.value.trim();
  if (query) params.set("q", query);
  else params.delete("q");
  if (directoryFilter !== "all") params.set("show", directoryFilter);
  else params.delete("show");
  params.delete("listing");
}

function updateDirectory() {
  const url = new URL(location.href);
  writeDirectoryParams(url.searchParams);
  history.replaceState(null, "", url);
  updateRecordedLinks();
  renderDirectory();
}

function setDirectoryFilter(value) {
  directoryFilter = directoryFilters.includes(value) ? value : "all";
  for (const chip of field("directory-filters").querySelectorAll("[data-filter]")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.filter === directoryFilter));
  }
}

function sessionStart(event) {
  if (event.details?.startsAt) return event.details.startsAt * 1000;
  if (event.details?.sessionDate) return new Date(event.details.sessionDate + "T00:00:00").getTime();
  return Infinity;
}

function eventKind(event) {
  const category = `${event.demoListing?.category ?? ""} ${event.details?.program ?? ""}`.toLowerCase();
  if (/music|concert|jazz|festival|session|gig/.test(category)) return "music";
  if (/sport|match| vs |cup|league/.test(category)) return "sport";
  if (/workshop|meetup|conference|talk|class|rehearsal/.test(category)) return "workshop";
  return "event";
}

function eventSeed(event) {
  return [...event.address.slice(2, 12)].reduce((seed, char) => (seed * 31 + parseInt(char, 16)) % 100_003, 7);
}

// RGB pairs for each poster's glow. Cards of the same kind still differ by event.
const posterTones = {
  music: [["59 98 246", "139 92 246"], ["124 58 237", "219 39 119"], ["37 99 235", "6 182 212"]],
  sport: [["46 160 82", "20 184 166"], ["22 163 74", "132 204 22"]],
  workshop: [["243 115 53", "222 64 22"], ["234 88 12", "219 39 119"]],
  event: [["59 98 246", "100 116 139"], ["79 70 229", "14 165 233"]],
};

function posterDate(details) {
  let instant;
  let timeZone;
  if (details?.startsAt) instant = new Date(details.startsAt * 1000);
  else if (details?.sessionDate) {
    instant = new Date(details.sessionDate + "T00:00:00Z");
    timeZone = "UTC";
  }
  if (!instant || Number.isNaN(instant.valueOf())) return null;
  const part = (options) => new Intl.DateTimeFormat(undefined, { ...options, timeZone }).format(instant);
  return { weekday: part({ weekday: "short" }), month: part({ month: "short" }), day: part({ day: "numeric" }) };
}

function tierState(item) {
  const now = Number(item.chainTime ?? item.time);
  const soldOut = Number(item.sold) >= Number(item.capacity);
  if (item.cancelled) return "cancelled";
  if (now < Number(item.saleClose) && !soldOut) return "on-sale";
  // A cold worker wakes when this summary is read, so only a missing or mismatched operator pauses the waitlist.
  if (soldOut && now < Number(item.resaleClose)) return ["disabled", "operator-mismatch"].includes(item.worker) ? "waitlist-paused" : "waitlist";
  return "closed";
}

function summarizeEvent(event, tiers) {
  const states = tiers.map(tierState);
  const prices = tiers.map((item) => BigInt(item.price));
  const min = prices.reduce((low, price) => price < low ? price : low);
  const remaining = tiers.reduce((sum, item, index) => sum + (states[index] === "on-sale" ? Number(item.capacity) - Number(item.sold) : 0), 0);
  return {
    tiers, states, min, remaining, samePrice: prices.every((price) => price === min),
    cancelled: states.includes("cancelled"), onSale: states.includes("on-sale"), waitlist: states.includes("waitlist"),
    autoBuy: states.includes("waitlist") && (event.version ?? 1) >= 3,
  };
}

function eventSummary(event) {
  const cached = eventSummaries.get(event.address);
  if (cached && Date.now() - cached.at < 30_000) return cached.value;
  const perTier = () => Promise.all(event.categories.map((_, index) => request(`/events/${event.address}/tiers/${index + 1}`)));
  // Older API deployments lack the summary route, so fall back to one request per category.
  const value = request(`/events/${event.address}/summary`, "GET", undefined, undefined, 25_000)
    .then(({ tiers }) => tiers, (error) => error.status === 404 ? perTier() : Promise.reject(error))
    .then((tiers) => summarizeEvent(event, tiers));
  eventSummaries.set(event.address, { at: Date.now(), value });
  value.catch(() => { if (eventSummaries.get(event.address)?.value === value) eventSummaries.delete(event.address); });
  return value;
}

function directoryMatch(summary) {
  if (directoryFilter === "on-sale") return summary.onSale;
  if (directoryFilter === "waitlist") return summary.waitlist;
  return true;
}

async function renderDirectory() {
  if (!catalog) return;
  const revision = ++directoryRevision;
  const terms = searchText(eventSearch.value).trim().split(/\s+/).filter(Boolean);
  const now = Date.now();
  const today = new Date(now).setHours(0, 0, 0, 0);
  const deskEvents = catalog.events.filter(event => sessionStart(event) >= (event.details?.startsAt ? now : today))
    .sort((a, b) => sessionStart(a) - sessionStart(b) || eventTitle(a).localeCompare(eventTitle(b)));
  function matches(event) {
    const text = searchText([eventTitle(event), event.name, event.demoListing?.category, event.details?.venue,
      event.details?.program, event.details?.description, sessionDate(event.details), event.details?.sessionDate, event.details?.endDate,
      ...(event.details?.admission ?? []).flatMap(({ seating, access }) => [seating, access]), ...(event.categories ?? [])].join(" "));
    return terms.every((term) => text.includes(term));
  }

  let events = deskEvents.filter(matches);
  const list = field("demo-event-results");
  if (directoryFilter !== "all" && events.length) {
    showDirectoryStatus("Checking availability…", "loading");
    list.closest("section").hidden = true;
    const summaries = await Promise.all(events.map((event) => eventSummary(event).catch(() => null)));
    if (revision !== directoryRevision) return;
    if (summaries.every((summary) => !summary)) {
      showDirectoryStatus("Availability could not be checked. Show all events or try again.", "error");
      field("clear-event-search").hidden = true;
      return;
    }
    events = events.filter((_, index) => summaries[index] && directoryMatch(summaries[index]));
  }
  list.closest("section").hidden = !events.length;
  list.replaceChildren(...events.map(renderEventCard));
  const total = events.length;
  const filtered = directoryFilter !== "all";
  if (total) showDirectoryStatus(`${total} ${total === 1 ? "event" : "events"}${filtered ? ` · ${directoryFilter === "on-sale" ? "on sale" : "waitlist open"}` : ""}`, "results");
  else showDirectoryStatus(filtered ? `No events match ${directoryFilter === "on-sale" ? "On sale" : "Waitlist open"} right now.`
    : terms.length ? "No matching events." : "No upcoming events.", "empty");
}

function statusChip(label, tone, symbol) {
  const chip = document.createElement("span");
  chip.className = `poster-chip poster-chip-${tone}`;
  if (symbol) chip.append(icon(symbol));
  chip.append(label);
  return chip;
}

async function fillEventCard(card, event) {
  const price = card.querySelector(".event-price");
  const status = card.querySelector(".poster-status");
  try {
    const summary = await eventSummary(event);
    if (!card.isConnected) return;
    const chips = [];
    if (summary.cancelled) chips.push(statusChip("Cancelled", "ember", "alert"));
    else {
      if (summary.onSale) chips.push(statusChip(`On sale · ${summary.remaining} left`, "green", "check"));
      if (summary.waitlist) chips.push(statusChip(summary.onSale ? "Waitlist open" : "Sold out · Waitlist open", "amber", "users"));
      if (summary.autoBuy) chips.push(statusChip("Standby auto-buy", "cobalt", "bolt"));
      if (!chips.length) chips.push(statusChip(summary.states.includes("waitlist-paused") ? "Waitlist paused" : "Sales closed", "ink", "clock"));
    }
    status.replaceChildren(...chips);
    status.hidden = false;
    price.textContent = `${summary.samePrice ? "" : "From "}${formatPrice(summary.min)} tUSD8`;
    price.dataset.state = "ready";
    card.dataset.availability = summary.cancelled ? "cancelled" : summary.onSale ? "on-sale" : summary.waitlist ? "waitlist" : "closed";
  } catch {
    if (!card.isConnected) return;
    price.textContent = "Prices on the event page";
    price.dataset.state = "error";
  }
}

function renderEventCard(event) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.className = "event-result";
  const params = new URLSearchParams({ event: event.address });
  writeDirectoryParams(params);
  link.href = `/app?${params}#tickets`;
  const kind = eventKind(event);
  const seed = eventSeed(event);
  link.dataset.kind = kind;

  const visual = document.createElement("span");
  visual.className = "event-visual event-poster";
  const [toneA, toneB] = posterTones[kind][seed % posterTones[kind].length];
  link.style.setProperty("--tone-a", toneA);
  link.style.setProperty("--tone-b", toneB);
  visual.style.setProperty("--poster-x", `${18 + seed % 64}%`);
  visual.style.setProperty("--poster-y", `${12 + (seed >> 3) % 50}%`);
  visual.style.setProperty("--poster-turn", `${(seed >> 5) % 90 - 45}deg`);
  const when = posterDate(event.details);
  if (when) {
    const badge = document.createElement("span");
    badge.className = "poster-date";
    badge.setAttribute("aria-hidden", "true");
    for (const [className, text] of [["poster-month", when.month], ["poster-day", when.day], ["poster-weekday", when.weekday]]) {
      const part = document.createElement("span");
      part.className = className;
      part.textContent = text;
      badge.append(part);
    }
    visual.append(badge);
  }
  const type = document.createElement("span");
  type.className = "poster-kind";
  type.append(icon(kind === "event" ? "ticket" : kind), event.demoListing?.category ?? "Event");
  const glyph = document.createElement("span");
  glyph.className = "poster-glyph";
  glyph.setAttribute("aria-hidden", "true");
  glyph.append(icon(kind === "event" ? "ticket" : kind));
  const status = document.createElement("span");
  status.className = "poster-status";
  status.hidden = true;
  visual.append(type, glyph, status);

  const copy = document.createElement("span");
  copy.className = "event-card-copy";
  const title = document.createElement("strong");
  title.textContent = eventTitle(event);
  copy.append(title);
  if (event.details?.program) {
    const program = document.createElement("span");
    program.className = "event-program";
    program.textContent = event.details.program;
    copy.append(program);
  }
  const session = eventSession(event);
  if (session) {
    const detail = document.createElement("span");
    detail.className = "event-when muted";
    detail.append(icon("calendar"), session);
    copy.append(detail);
  }
  if (event.details?.description) {
    const description = document.createElement("span");
    description.className = "event-description";
    description.textContent = event.details.description;
    copy.append(description);
  }
  const footer = document.createElement("span");
  footer.className = "event-card-footer";
  const price = document.createElement("span");
  price.className = "event-price text-mono";
  price.dataset.state = "loading";
  price.textContent = "Checking price…";
  const destination = document.createElement("span");
  destination.className = "event-destination text-link";
  destination.textContent = "View tickets";
  destination.append(icon("arrow-right"));
  footer.append(price, destination);
  copy.append(footer);
  link.append(visual, copy);
  item.append(link);
  void fillEventCard(link, event);
  return item;
}

function showView(name) {
  field("product-menu").hidePopover?.();
  if (name !== "my-tickets") {
    clearTimeout(ticketsRetry);
    ticketsRevision++;
  }
  if (view === "gate" && name !== "gate") interruptGateAttempt();
  view = name;
  document.title = `${name === "tickets" && selectedEvent() ? eventTitle(selectedEvent()) : views[name]} · SeatRelist`;
  field("desk-heading").textContent = views[name];
  field("desk-intro").hidden = name === "tickets";
  const noWallet = ["discover", "receipts", "replay", "lab"].includes(name);
  field("event-switcher").hidden = noWallet;
  field("wallet").hidden = noWallet;
  if (name === "replay" && !replayLoaded) {
    replayLoaded = true;
    void mountReplay(field("replay"), () => request("/demo-proof.json"));
  }
  if (name === "lab") openLab();
  field("offline-status").textContent = "Offline. Reconnect to load current event details or send a transaction.";
  if (name === "gate" && !navigator.onLine && !gatePermit) showGateProgress("Hold entry. Offline. Reconnect to verify check-in.", "pending");
  if (name === "discover" || name === "replay" || name === "lab") {
    field("wallet-help").hidden = field("wallet-providers").hidden = true;
    field("pending-operations").hidden = true;
  } else showPendingOperations();
  if (name === "discover") renderDirectory();
  for (const panel of panels) panel.hidden = panel.id !== name;
  for (const link of viewLinks) {
    if (link.classList.contains("app-tab") && link.dataset.view === name) link.setAttribute("aria-current", "page");
    else if (link.classList.contains("app-tab") && link.dataset.view === "discover" && name === "tickets") link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}

function openLab() {
  if (labLoaded || !catalog) return;
  const target = (selectedEvent()?.version ?? 0) >= 6 ? selectedEvent() : catalog.events.filter(({ version }) => version >= 6).at(-1);
  if (!target) return;
  labLoaded = true;
  const names = Object.fromEntries(catalog.events.map((event) => [event.address.toLowerCase(), `${eventTitle(event)} contract`]));
  names[target.token.toLowerCase()] = "tUSD8 token";
  const explorer = (catalog.chain.explorer ?? "https://explorer-test.qday.info").replace(/\/$/, "");
  void mountLab(field("lab"), { request, event: { ...target, name: eventTitle(target) }, explorer, names });
}

function setProvider(provider) {
  if (wallet === provider) return;
  if (wallet) {
    setAccount(undefined);
    setWalletChain(undefined);
  }
  wallet = provider;
  provider.on?.("accountsChanged", ([next]) => {
    if (provider !== wallet) return;
    setAccount(next);
    if (next) void provider.request({ method: "eth_chainId" }).then((id) => {
      if (provider === wallet && sameAddress(next, account)) setWalletChain(id);
    }).catch(() => {});
  });
  provider.on?.("chainChanged", (id) => {
    if (provider === wallet) setWalletChain(id);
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
  const previous = account;
  const changed = !sameAddress(next, previous);
  account = next;
  if (changed) {
    clearMessages();
    session = undefined;
    pushRevision++;
    pushState = "unknown";
    resetBalance();
    resetQueue();
    clearOrganizer();
    if (previous) interruptGateAttempt();
    else if (gatePermit) showPermitState();
    clearHolderQr();
    if (view === "my-tickets") void loadMyTickets().catch(() => {});
    if (view === "tickets") void refreshBalance();
    if (next) void refreshPushStatus();
  }
  const button = field("wallet");
  const label = account ? `${wallet?.isSeatRelistDemo ? "Demo " : ""}${shortAddress(account)}` : "Connect wallet";
  field("wallet-label").textContent = label;
  button.toggleAttribute("data-connected", Boolean(account));
  button.setAttribute("aria-label", account ? `Connected wallet ${account}` : label);
  button.title = account ?? label;
  const logo = field("wallet-logo");
  logo.hidden = !account || !(wallet?.isRabby || wallet?.isMetaMask);
  if (!logo.hidden) logo.src = wallet.isRabby ? "/assets/rabby.png" : "/assets/metamask.svg";
  showPendingOperations();
  updateControls();
}

function setWalletChain(id) {
  if (walletChain === id) return;
  const changed = walletChain !== undefined;
  walletChain = id;
  resetBalance();
  if (catalog && changed && id !== chainId()) {
    clearMessages();
    interruptGateAttempt();
    clearHolderQr();
  }
  if (view === "tickets") void refreshBalance();
  updateControls();
}

async function selectChain() {
  const id = chainId();
  const provider = wallet;
  try {
    if (await provider.request({ method: "eth_chainId" }) !== id) {
      try {
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: id }] });
      } catch (error) {
        if (Number(error.code) !== 4902) throw error;
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: id, chainName: catalog.chain.name, nativeCurrency: catalog.chain.nativeCurrency,
            rpcUrls: [catalog.chain.rpc], ...(catalog.chain.explorer ? { blockExplorerUrls: [catalog.chain.explorer] } : {}),
          }],
        });
        if (await provider.request({ method: "eth_chainId" }) !== id) {
          await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: id }] });
        }
      }
    }
    if (provider !== wallet || await provider.request({ method: "eth_chainId" }) !== id) {
      throw new Error(`Switch your wallet to ${networkName()} to continue.`);
    }
    setWalletChain(id);
  } catch (error) {
    if (walletRejected(error)) throw new Error(`Network switch declined. Select Switch to ${networkName()} to try again.`);
    throw error;
  }
}

const walletRejected = (error) => Number(error?.code) === 4001 || error?.code === "ACTION_REJECTED";

async function connect() {
  const provider = getWallet();
  if (!provider) {
    field("wallet-help").hidden = false;
    if (location.protocol === "https:") {
      const mobile = field("open-mobile-wallet");
      mobile.href = `https://metamask.app.link/dapp/${location.href.slice("https://".length)}`;
      mobile.hidden = false;
    }
    throw new Error("Open this demo in your wallet’s browser or install a wallet such as MetaMask or Rabby.");
  }
  field("wallet-help").hidden = true;
  let active;
  try {
    [active] = await provider.request({ method: "eth_requestAccounts" });
  } catch (error) {
    if (walletRejected(error)) throw new Error("Wallet connection declined. Select Connect a testnet wallet to try again.");
    throw error;
  }
  if (!active) throw new Error("Select an account in your wallet.");
  const network = await provider.request({ method: "eth_chainId" });
  if (provider !== wallet) throw new Error("Wallet changed during connection. Connect again to continue.");
  setWalletChain(network);
  setAccount(active);
}

async function signIn() {
  if (!account) await connect();
  await selectChain();
  if (session && session.expiresAt > Date.now()) return session.token;
  const signer = account;
  const challenge = await request("/auth/nonce", "POST", { address: signer });
  const hex = "0x" + [...new TextEncoder().encode(challenge.message)]
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
  let signature;
  try {
    signature = await wallet.request({ method: "personal_sign", params: [hex, signer] });
  } catch (error) {
    if (walletRejected(error)) throw new Error("Wallet sign-in declined. Repeat the action and approve sign-in to continue.");
    throw error;
  }
  const verified = await request("/auth/verify", "POST", { nonce: challenge.nonce, signature: walletSignature(signature) });
  if (!sameAddress(account, signer)) throw new Error("Wallet changed during sign-in.");
  session = verified;
  void refreshPushStatus();
  return session.token;
}

const queueText = {
  absent: ["No waitlist entry", "Join to be considered when a ticket is listed."],
  waiting: ["Waiting for an offer", "Offers go to eligible wallets in queue order.", "amber", "clock"],
  assigning: ["Preparing your offer", "The reservation is awaiting confirmation.", "cobalt", "bolt"],
  reserved: ["Offer ready", "Accept the offer before it expires.", "cobalt", "ticket"],
  purchased: ["Offer accepted", "This wallet is now the ticket holder.", "green", "check"],
  expired: ["Offer expired", "Join again for a future listing.", "amber", "clock"],
  withdrawn: ["Waitlist entry withdrawn", "You can rejoin this category while resale is open.", "ember", "alert"],
  closed: ["Waitlist closed", "This event is no longer accepting offers.", "amber", "clock"],
  restricted: ["Invitation required", "Ask the organizer to approve your wallet.", "amber", "lock"],
};

function showQueue(value) {
  queueEntry = value;
  const offer = activeOffer();
  const state = value?.offer && !offer ? "expired" : value?.state;
  const [label, details, tone, symbol] = queueText[state] ?? ["Waitlist status", "Sign in with your wallet to see your position or offer."];
  let title = label;
  let description = details;
  if (offer) {
    title = `Offer ready · pay by ${deadline(offer.expiresAt)}`;
    description = `Ticket #${offer.ticketId} · Offer #${offer.offerId}`;
  } else if (value?.position) title = `Position ${value.position} on the waitlist`;
  if (value?.purchase?.standby) {
    title = "Standby purchased · open My tickets";
    description = `Ticket #${value.purchase.ticketId} is in this wallet.`;
  } else if (value?.standby && value.state === "waiting" && !revocation) {
    description = value.standby.active ? `Auto-buy is on for one ${categoryName(selectedEvent(), tierChoice()?.value)} ticket at ${formatPrice(value.standby.amount)} tUSD8 until ${wibDeadline(value.standby.validBefore)}.`
      : value.standby.revoked ? "Signed permission revoked. You can still receive a manual offer."
        : value.standby.stale ? "Your auto-buy permission no longer applies. You can still receive a manual offer."
          : "Your auto-buy permission expired. You can still receive a manual offer.";
  } else if (value?.state === "waiting" && (selectedEvent()?.version ?? 1) >= 3 && !value.standby) {
    description = "Standby auto-buy is off. You can still receive a manual offer.";
  }
  const result = field("queue-status");
  renderStatus(result.firstElementChild, title, tone, symbol);
  if (result.lastElementChild.textContent !== description) result.lastElementChild.textContent = description;
  showQueueReceipt(value?.receipt);
  const proof = field("waitlist-proof");
  const mode = selectedEvent()?.waitlistMode;
  proof.hidden = !mode;
  field("waitlist-proof-id").textContent = mode === "onchain"
    ? value?.onchainEntryId ? `On-chain waitlist entry #${value.onchainEntryId}.` : "The event contract offers returned tickets in confirmed queue order, based on eligibility for each listing."
    : "SeatRelist keeps this line in order.";
  const proofLink = field("waitlist-proof-link");
  const proofUrl = mode === "onchain" && value?.joinedTx && explorerUrl("tx", value.joinedTx);
  proofLink.hidden = !proofUrl;
  if (proofUrl) proofLink.href = proofUrl;
  field("standby-tickets").hidden = !value?.purchase?.standby;
  countdown();
  updateControls();
}

// The service signs each enrollment. Attendees keep the receipt to check the public allocation log later.
function showQueueReceipt(receipt) {
  field("queue-receipt").hidden = !receipt;
  if (!receipt) return;
  const detail = `Entry #${receipt.entryId} · Journal record ${receipt.sequence} · Joined after block ${Number(receipt.joinedAfterBlock).toLocaleString()}`;
  if (field("queue-receipt-detail").textContent !== detail) field("queue-receipt-detail").textContent = detail;
  field("queue-audit-link").href = `/events/${receipt.event}/tiers/${receipt.tierId}/queue/audit`;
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
  if (!seconds) renderStatus(field("queue-status").firstElementChild, "Offer expired", "amber", "clock");
}

function resetQueue() {
  queueRevision++;
  standbyConsent = undefined;
  revocation = undefined;
  showQueue();
}

async function queue(method = "GET", sign = true, body) {
  if (!sign && !session) return;
  const selected = tierPath();
  const token = sign ? await signIn() : session.token;
  if (selected !== tierPath()) throw new Error("The selected category changed. Check status again.");
  const revision = ++queueRevision;
  const value = await request(`${selected}/queue/me${revocation && method === "GET" ? "?fresh" : ""}`, method, body, token);
  const current = selected === tierPath() && token === session?.token;
  if (sign && !current) throw new Error("The wallet or category changed. Check status to continue.");
  if (revision === queueRevision && current) {
    if (revocation && (value.standby?.orderRef !== revocation || value.standby?.active === false)) {
      revocation = undefined;
      writeMessage("Standby revocation confirmed on-chain.", "success", undefined, "waitlist");
    }
    showQueue(value);
  }
  return value;
}

async function relayWaitlistUpdate(path, operation, token) {
  const method = operation.action === "join" ? "PUT" : "DELETE";
  for (let attempt = 0; ; attempt++) {
    if (!operationIsCurrent(operation) || session?.token !== token) {
      throw new Error("The wallet or category changed. Check your waitlist status.");
    }
    try {
      return (await request(path, method, operation.authorization, token)).hash;
    } catch (error) {
      if (error.code !== "QueueTransactionPending" || attempt === 10) throw error;
      operationProgress(operation, "Waiting for the queue worker to confirm another transaction.");
      await new Promise((resolve) => setTimeout(resolve, 850));
    }
  }
}

function waitlistTypedData(authorization, operation) {
  const { domain, message } = authorization;
  const join = operation.action === "join";
  if (authorization.primaryType !== "WaitlistUpdate" || domain.name !== "SeatRelist" || domain.version !== "1" ||
      Number(domain.chainId) !== catalog.chain.id || !sameAddress(domain.verifyingContract, operation.event) ||
      !sameAddress(message.buyer, operation.wallet) || String(message.tierId) !== String(operation.details.tierId) || message.join !== join) {
    throw new Error("The waitlist signature does not match the selected event, category, or wallet.");
  }
  const types = {
    EIP712Domain: [
      { name: "name", type: "string" }, { name: "version", type: "string" },
      { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" },
    ],
    WaitlistUpdate: [
      { name: "tierId", type: "uint256" }, { name: "buyer", type: "address" }, { name: "join", type: "bool" },
      { name: "entryId", type: "uint64" }, { name: "deadline", type: "uint64" },
    ],
  };
  return { domain, types, primaryType: "WaitlistUpdate", message };
}

function standbyRevocationTypedData(authorization, operation) {
  const { domain, message } = authorization;
  const { tierId, orderRef, nonce, validBefore } = operation.details;
  if (authorization.primaryType !== "StandbyRevocation" || domain.name !== "SeatRelist" || domain.version !== "1" ||
      Number(domain.chainId) !== catalog.chain.id || !sameAddress(domain.verifyingContract, operation.event) ||
      !sameAddress(message.buyer, operation.wallet) || String(message.tierId) !== String(tierId) ||
      message.orderRef !== orderRef || message.nonce !== nonce || !/^[1-9]\d{0,19}$/.test(message.deadline) ||
      BigInt(message.deadline) > BigInt(validBefore)) {
    throw new Error("The revocation terms changed. Check your waitlist status again.");
  }
  const types = {
    EIP712Domain: [
      { name: "name", type: "string" }, { name: "version", type: "string" },
      { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" },
    ],
    StandbyRevocation: [
      { name: "tierId", type: "uint256" }, { name: "buyer", type: "address" }, { name: "orderRef", type: "bytes32" },
      { name: "nonce", type: "bytes32" }, { name: "deadline", type: "uint64" },
    ],
  };
  return { domain, types, primaryType: "StandbyRevocation", message };
}

function formatPrice(value) {
  const units = BigInt(value);
  const decimals = (units % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${units / 1_000_000n}.${decimals}`;
}

function formatGas(units) {
  return units > 0n && units < 10n ** 12n ? "<0.000001" : formatPrice(units / 10n ** 12n);
}

function resetBalance() {
  balanceRevision++;
  balance = checkoutFee = undefined;
  field("wallet-funds").hidden = true;
}

async function refreshBalance() {
  const element = field("wallet-funds");
  const revision = ++balanceRevision;
  const signer = account;
  if (!signer || !catalog || walletChain !== chainId() || !navigator.onLine) return;
  const path = eventPath();
  const tierId = tierChoice()?.value;
  try {
    const { gas, tokens } = await request(`${path}/wallets/${signer}/balance`);
    if (revision !== balanceRevision) return;
    balance = { gas: BigInt(gas), tokens: BigInt(tokens) };
    element.hidden = false;
    element.textContent = `Balance ${formatPrice(tokens)} tUSD8 · ${formatGas(balance.gas)} ${catalog.chain.nativeCurrency.symbol} for gas`;
    updateControls();
    if (saleOpen() && balance.tokens >= BigInt(tier.price) && balance.gas > 0n) {
      const { requests: [transaction] } = await request(`${path}/prepare`, "POST", {
        action: "buy", wallet: signer, tierId, purchaseId: newPurchaseId(),
      });
      const { cost } = await estimateWalletFee(transaction, signer);
      if (revision === balanceRevision) checkoutFee = { cost, approval: transaction.label === "Approve tUSD8" };
    }
  } catch {
    if (revision === balanceRevision) checkoutFee = undefined;
  } finally {
    if (revision === balanceRevision) updateControls();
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
    const firstRead = !tier;
    tier = data;
    tierReadAt = Date.now();
    if (data.worker !== "degraded") workerWait = { path: selected, since: 0 };
    else if (workerWait.path !== selected || !workerWait.since) workerWait = { path: selected, since: Date.now() };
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
    const inventory = tier.prepaidReturnsToList === undefined ? "" : tier.prepaidReturnsToList > 0
      ? `${tier.prepaidReturnsToList} demo ${tier.prepaidReturnsToList === 1 ? "seat" : "seats"} left: a demo seller returns one each time someone turns on auto-buy`
      : "All demo seats have been returned. Ticket holders can still resell.";
    field("tier-status").textContent = [availability, onSale && `Sales close ${date(tier.saleClose)}`, resale, inventory].filter(Boolean).join(" · ");
    showCategoryMeta(String(tier.tierId), tier);
    if (firstRead && view === "tickets") void refreshBalance();
  } catch (error) {
    if (revision !== tierRevision) return;
    clearTier("Availability could not be loaded.");
    throw error;
  } finally {
    updateControls();
  }
}

function categoryStock(item) {
  const state = tierState(item);
  if (state === "cancelled") return ["Cancelled", "ember"];
  if (state === "on-sale") return [`${Number(item.capacity) - Number(item.sold)} left`, "green"];
  if (state === "waitlist") return ["Sold out · waitlist open", "amber"];
  if (state === "waitlist-paused") return ["Sold out", "amber"];
  return ["Sales closed", "ink"];
}

function showCategoryMeta(tierId, item) {
  const radio = [...tierPicker.querySelectorAll("input")].find(({ value }) => value === String(tierId));
  const meta = radio?.closest("label").querySelector(".category-meta");
  if (!meta) return;
  const price = `${formatPrice(item.price)} tUSD8`;
  if (meta.firstElementChild.textContent !== price) meta.firstElementChild.textContent = price;
  const [label, tone] = categoryStock(item);
  const stock = meta.lastElementChild;
  if (stock.textContent !== label) stock.textContent = label;
  stock.dataset.tone = tone;
  meta.hidden = false;
}

async function fillCategoryOptions(event) {
  try {
    const summary = await eventSummary(event);
    if (selectedEvent() !== event) return;
    summary.tiers.forEach((item, index) => {
      if (String(index + 1) !== tierChoice()?.value || !tier) showCategoryMeta(index + 1, item);
    });
  } catch {
    // The selected category still loads its own price and availability.
  }
}

function resetCategory() {
  const label = tierChoice()?.closest("label");
  field("checkout-category").textContent = label?.querySelector(".category-name").textContent ?? "Ticket";
  showCategoryTerms();
  clearTier();
  resetBalance();
  resetQueue();
}

// Category cards say what a waitlist-only category does, instead of repeating its name.
const PLAIN_SEATING = {
  standby: "Standby auto-buy lets the queue buy one returned seat for you",
  waitlist: "Get an offer when someone returns a seat",
};

function showCategoryTerms() {
  const event = selectedEvent();
  for (const [i, item] of [...tierPicker.querySelectorAll(".category-seating")].entries()) {
    const seating = event.details?.admission?.[i]?.seating ?? "";
    item.textContent = PLAIN_SEATING[seating.trim().toLowerCase()] ?? seating;
    item.hidden = !item.textContent;
  }
  const rows = ticketTerms(event, tierChoice()?.value);
  renderFields(field("checkout-terms"), rows);
  field("checkout-terms").hidden = !rows.length;
  field("terms-label").hidden = !rows.length;
}

function pickEvent(tierId) {
  const selected = selectedEvent();
  deskEvent = selected.address;
  const template = field("tier-option").content.firstElementChild;
  const selectedTier = selected.categories[Number(tierId) - 1] && /^\d+$/.test(tierId) ? Number(tierId) : 1;
  const choices = selected.categories.map((category, index) => {
    const option = template.cloneNode(true);
    const radio = option.querySelector("input");
    radio.value = String(index + 1);
    radio.checked = index + 1 === selectedTier;
    option.querySelector(".category-name").textContent = category;
    return option;
  });
  field("tier-options").replaceChildren(...choices);
  void fillCategoryOptions(selected);
  field("selected-event").textContent = eventTitle(selected);
  if (view === "tickets") document.title = `${eventTitle(selected)} · SeatRelist`;
  const cover = field("selected-event").closest(".event-cover");
  cover.removeAttribute("data-loading");
  cover.dataset.kind = eventKind(selected);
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
  field("network-name").textContent = networkName();
  field("network-logo").hidden = catalog.chain.id !== 44005;
  clearMessages();
  setTicket("");
  field("gate-wallet").value = "";
  field("gate-choice").replaceChildren(new Option("Choose an active gate", ""));
  clearHolderQr();
  resetCategory();
  clearOrganizer();
  restoreGatePermit();
  showPendingOperations();
}

function ticketId(input = ticketInput) {
  const id = input.value.trim();
  if (!/^\d{1,78}$/.test(id)) throw new Error("Enter a ticket number, such as 1.");
  return id;
}

function setTicket(id) {
  ticketInput.value = permitTicketInput.value = id;
  field("ticket-result").hidden = true;
}

function setReceiptHash(hash, event) {
  receiptRevision++;
  receiptInput.value = hash;
  if (event && eventByAddress(event)) field("receipt-event").value = eventByAddress(event).address;
  field("receipt-result").hidden = true;
  field("receipt-feedback").hidden = true;
}

function newPurchaseId() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return "0x" + [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function operationSurface(action) {
  if (["buy", "buy-sponsored", "connect-checkout", "switch-network", "check-funds", "demo-wallet"].includes(action)) return "checkout";
  if (["join", "checkout-join", "queue", "leave", "standby", "revoke-standby", "revoke-standby-sponsored", "accept", "accept-sponsored", "notify", "mute", "retry-waitlist", "save-receipt"].includes(action)) return "waitlist";
  return "message";
}

function operationIsCurrent(operation) {
  return sameAddress(operation.event, eventSelect.value) && sameAddress(operation.wallet, account) &&
    (!operation.details.tierId || operationSurface(operation.action) === "message" || String(operation.details.tierId) === tierChoice()?.value);
}

function operationProgress(operation, text, gateAttempt) {
  if (!operationIsCurrent(operation)) return;
  if (operation.action === "check-in") {
    if (gateAttempt === gateRevision && view === "gate") showGateProgress(`Hold entry. ${text}`, "pending");
  } else writeMessage(text, "pending", undefined, operationSurface(operation.action));
}

async function verifyWallet(signer) {
  const [network, accounts] = await Promise.all([
    wallet.request({ method: "eth_chainId" }), wallet.request({ method: "eth_accounts" }),
  ]);
  if (!sameAddress(account, signer) || network !== chainId() || !sameAddress(accounts[0], signer)) {
    if (network !== chainId()) setWalletChain(network);
    throw new Error("Wallet or network changed. Switch back and resume the transaction.");
  }
}

async function estimateWalletFee(transaction, signer) {
  const params = [{ from: signer, ...(transaction.to ? { to: transaction.to } : {}), data: transaction.data, value: "0x0" }];
  const [price, estimate] = await Promise.all([
    wallet.request({ method: "eth_gasPrice" }), wallet.request({ method: "eth_estimateGas", params }),
  ]);
  return { params, cost: BigInt(price) * BigInt(estimate) };
}

async function broadcastWallet(transaction, operation, gateAttempt) {
  const symbol = catalog.chain.nativeCurrency.symbol;
  const help = operation.action === "accept" && eventByAddress(operation.event)?.relay ? " You can also accept with sponsored gas."
    : catalog.chain.id === 44005 ? " Use Get test funds to top up the wallet." : "";
  const insufficientGas = Object.assign(new Error(`This wallet needs more ${symbol} for gas.${help}`), { status: 409 });
  const { gas } = await request(`/events/${operation.event}/wallets/${operation.wallet}/balance`);
  if (BigInt(gas) === 0n) throw insufficientGas;
  await verifyWallet(operation.wallet);
  const { params, cost } = await estimateWalletFee(transaction, operation.wallet).catch((error) => {
    if (/insufficient funds|insufficient balance/i.test(error?.message)) throw insufficientGas;
    throw error;
  });
  if (BigInt(gas) < cost) throw insufficientGas;
  await verifyWallet(operation.wallet);
  if (!operationIsCurrent(operation) || (gateAttempt !== undefined && gateAttempt !== gateRevision)) {
    throw new Error("The action context changed. Return to the saved transaction to continue.");
  }
  const category = categoryName(eventByAddress(operation.event), operation.details.tierId);
  const amount = transaction.amount ?? (operation.phase === "approval" && ["buy", "accept"].includes(operation.action) ? tier?.price : undefined);
  const label = operation.phase === "approval"
    ? amount ? `Allow SeatRelist to use ${formatPrice(amount)} tUSD8` : transaction.label
    : ["buy", "buy-sponsored"].includes(operation.action) ? `Confirm purchase of one ${category} ticket` : transaction.label;
  operationProgress(operation, `${label} in your wallet. Estimated network fee ${formatGas(cost)} ${symbol}.`, gateAttempt);
  return wallet.request({ method: "eth_sendTransaction", params });
}

function showPendingOperations() {
  const box = field("pending-operations");
  const operations = catalog && !["discover", "replay"].includes(view) ? pendingOperations(catalog.chain.id, account) : [];
  box.hidden = !operations.length;
  box.replaceChildren(...operations.map((operation) => {
    const row = document.createElement("div");
    row.className = "pending-operation";
    const heading = document.createElement("div");
    heading.className = "panel-line";
    const event = eventByAddress(operation.event);
    const category = categoryName(event, operation.details.tierId);
    const title = event ? eventTitle(event) : operation.event;
    const target = operation.action === "buy" ? `${category} purchase` : operation.action === "buy-sponsored" ? `gas-free ${category} purchase`
      : ({ accept: "offer purchase", "accept-sponsored": "sponsored offer purchase", "check-in": `check-in for ticket #${operation.details.ticketId}`,
        list: "resale listing", withdraw: "listing withdrawal", "revoke-standby": "auto-buy revocation",
        "revoke-standby-sponsored": "gas-free auto-buy revocation", "refund-sponsored": `gas-free refund for ticket #${operation.details.ticketId}`,
      })[operation.action] ?? operation.action.replaceAll("-", " ");
    const summary = document.createElement("span");
    summary.className = "text-mono";
    summary.title = operation.hash ?? "Saved transaction";
    const hash = operation.hash ? `${operation.hash.slice(0, 12)}…` : "";
    summary.textContent = [title, category, shortAddress(operation.wallet), networkName(), hash].filter(Boolean).join(" · ");
    const resume = document.createElement("button");
    resume.className = "text-link";
    resume.type = "button";
    resume.disabled = busy || !navigator.onLine;
    resume.textContent = `Resume ${target} for ${title}`;
    resume.addEventListener("click", () => void run(async () => {
      if (!event) throw new Error("This event is missing from this ticket desk.");
      const { action, details } = operation;
      const ticket = !details.tierId && details.ticketId ? await request(`/events/${event.address}/tickets/${details.ticketId}`).catch(() => null) : null;
      selectDesk(event, details.tierId ?? ticket?.ticket?.tierId);
      const surface = operationSurface(action);
      const targetView = surface !== "message" ? "tickets" : operation.action === "check-in" ? "gate"
        : ["refund", "refund-sponsored", "list", "withdraw"].includes(operation.action) ? "my-tickets" : "organizer";
      goTo(targetView);
      if (action === "check-in") {
        interruptGateAttempt("Hold entry. Verifying the saved check-in.");
        focusPanel("gate-check-in");
        const attempt = gateRevision;
        try {
          const result = await send(action, details, operation.key);
          await finishAction(action, result);
          if (attempt === gateRevision && result.gateAttempt === undefined && view === "gate") {
            showGateProgress("Hold entry. The saved check-in is confirmed. Scan the current attendee’s QR.", "pending");
          }
        } catch (error) {
          if (attempt === gateRevision) showGateProgress(`Hold entry. ${error.message}`, "error");
        }
        return;
      }
      return finishAction(action, await send(action, details, operation.key));
    }, operationSurface(operation.action), true));
    const steps = document.createElement("ol");
    steps.className = "step-spine";
    if (operation.approvalHash) steps.append(timelineStep("tUSD8 approval confirmed", "green", "check"));
    if (operation.authorization) steps.append(timelineStep(
      ["join", "leave"].includes(operation.action) ? "Waitlist update signed"
        : operation.action === "revoke-standby-sponsored" ? "Auto-buy revocation signed" : "Payment authorization signed", "green", "check",
    ));
    const submitted = operation.phase === "approval" ? "Approval awaiting confirmation" : "Transaction awaiting confirmation";
    steps.append(timelineStep(operation.hash ? submitted : "Ready to resume", "cobalt", operation.hash ? "clock" : "wallet"));
    heading.append(resume, summary);
    row.append(heading, steps);
    return row;
  }));
}

async function settle(key, operation, confirmation, gateAttempt) {
  const { action, details, event, hash, wallet: signer } = operation;
  const endpoint = `/events/${event}`;
  if (action === "create-event") {
    const token = await signIn();
    if (!sameAddress(account, signer)) throw new Error("Reconnect the event organizer wallet.");
    const { event: created } = await request("/organizer/register-event", "POST", { ...details, hash }, token);
    finishOperation(key);
    return { event: created, operation };
  }
  let id = details.ticketId;
  const revokingStandby = action.startsWith("revoke-standby");
  if ((revokingStandby || ["buy", "buy-sponsored", "accept", "accept-sponsored", "refund", "refund-sponsored", "check-in", "cancel-event"].includes(action)) && hash) {
    try {
      const evidence = await request(`${endpoint}/receipts/${hash}`);
      if (evidence.payments.length) id = evidence.payments[0].ticketId;
      if (revokingStandby && !evidence.standbyRevocations?.some((entry) =>
        String(entry.tierId) === String(details.tierId) && sameAddress(entry.buyer, signer) && entry.nonce === details.nonce)) {
        throw new RevertedTransaction("This receipt did not revoke the signed permission. Check your waitlist status.");
      }
      if (action === "refund-sponsored" && !evidence.payments.some((payment) =>
        payment.kind === "refund" && payment.ticketId === String(details.ticketId) && sameAddress(payment.to, signer))) {
        throw new RevertedTransaction("This receipt did not refund this ticket. Check My tickets for the current status.");
      }
      if (action === "check-in" && !evidence.checkIns.some((entry) =>
        entry.ticketId === String(BigInt(details.ticketId)) && sameAddress(entry.gate, signer) &&
        sameAddress(entry.holder, details.holder) && entry.version === String(BigInt(details.ownershipVersion)))) {
        finishOperation(key);
        throw new RevertedTransaction("This receipt does not confirm this attendee’s check-in. Read a fresh QR.");
      }
      if (view !== "receipts" && operationIsCurrent(operation)) {
        setReceiptHash(hash, event);
        showReceipt(evidence, eventByAddress(event));
      }
    } catch (error) {
      if (revokingStandby) {
        if (error instanceof RevertedTransaction) throw error;
        throw new PendingTransaction("Revocation submitted. Resume to verify the receipt.");
      }
      if (action === "refund-sponsored") {
        if (error instanceof RevertedTransaction) throw error;
        throw new PendingTransaction("Refund submitted. Resume to verify the receipt.");
      }
      if (action === "check-in") {
        if (error instanceof RevertedTransaction) throw error;
        throw new PendingTransaction("Check-in submitted. Reconnect and resume to verify the receipt.");
      }
      if (action === "buy" || action === "buy-sponsored") {
        const paid = await request(`${endpoint}/prepare`, "POST", { ...details, wallet: signer, action: "buy" });
        if (!paid.existingTicket) throw new Error("Payment confirmed. Resume to recover the ticket ID.");
        id = paid.existingTicket;
      }
    }
  }
  finishOperation(key);
  if (id && action !== "check-in" && operationIsCurrent(operation)) setTicket(id);
  return { ticketId: id, hash, block: confirmation.block, operation, gateAttempt };
}

async function send(action, details, resumeKey) {
  const event = eventSelect.value;
  if (!account) await connect();
  const signingAccount = account;
  if (event !== eventSelect.value) throw new Error("The selected event changed. Repeat the action to continue.");
  const v6Refund = action.startsWith("refund") && (eventByAddress(event)?.version ?? 1) >= 6;
  const subject = details.offerId ? `${details.ticketId}-${details.offerId}`
    : action === "revoke-standby-sponsored" ? `${details.tierId}-${details.nonce}`
      : v6Refund ? details.ticketId : details.tierId ?? details.ticketId ?? details.roleWallet ?? "event";
  const key = resumeKey ?? operationKey(catalog.chain.id, event, signingAccount, action, subject);
  return withOperationLock(key, async () => {
    let operation = readOperation(key);
    if (!operation) {
      if (action === "buy" || action === "buy-sponsored") details = { ...details, purchaseId: newPurchaseId() };
      operation = { action, details, event, wallet: signingAccount };
    }
    if (!sameAddress(operation.wallet, signingAccount) || !sameAddress(operation.event, event)) {
      throw new Error("Select the event and wallet associated with this transaction.");
    }
    const adminRequests = action === "waitlist-admin" ? operation.details.requests : undefined;
    if (adminRequests && !resumeKey && JSON.stringify(adminRequests) !== JSON.stringify(details.requests)) {
      throw new Error("Resume the saved waitlist update before starting another.");
    }
    const waitlistUpdate = action === "join" || action === "leave";
    const sponsoredRevocation = action === "revoke-standby-sponsored";
    const gateAttempt = action === "check-in" && gatePermit?.signature === operation.details.signature ? gateRevision : undefined;
    const endpoint = `/events/${event}`;
    try {
      const phases = adminRequests ? adminRequests.length + 1 : 3;
      for (let phase = 0; phase < phases; phase++) {
        if (operation.hash) {
          const confirmations = operation.phase === "approval" ? 1 : catalog.confirmations;
          const result = await waitForTransaction(request, operation.hash, confirmations, (count) => {
            const status = count ? `${count} of ${confirmations} confirmations` : "Waiting for transaction";
            const step = operation.phase === "approval" ? "Permission" : action.startsWith("buy") ? "Purchase" : action === "check-in" ? "Check-in" : "Transaction";
            operationProgress(operation, `${step} submitted. ${status} · ${operation.hash.slice(0, 12)}…`, gateAttempt);
          });
          if (adminRequests && (operation.requestIndex ?? 0) + 1 < adminRequests.length) {
            operation = { ...operation, requestIndex: (operation.requestIndex ?? 0) + 1, hash: undefined };
          } else if (operation.phase === "approval") {
            operation = { ...operation, approvalHash: operation.hash, hash: undefined, phase: undefined };
          } else {
            return await settle(key, operation, result, gateAttempt);
          }
          saveOperation(key, operation);
          await verifyWallet(signingAccount);
        }
        if (!operationIsCurrent(operation)) throw new Error("The wallet or selection changed. Switch back to resume.");
        if (action === "check-in" && (gateAttempt !== gateRevision || view !== "gate")) {
          finishOperation(key);
          throw new Error("Read the attendee’s current permit before completing check-in.");
        }
        await selectChain();
        if (action === "buy-sponsored") {
          const token = await signIn();
          if (!operation.authorization) {
            const authorization = await request(`${endpoint}/primary-authorization`, "POST", operation.details, token);
            if (authorization.existingTicket) {
              if (operationIsCurrent(operation)) setTicket(authorization.existingTicket);
              finishOperation(key);
              return { ticketId: authorization.existingTicket, operation };
            }
            const { domain, types, primaryType, message } = authorization;
            await verifyWallet(signingAccount);
            operationProgress(operation, `Sign payment of ${formatPrice(message.value)} tUSD8 for one ticket. SeatRelist pays the network fee.`);
            const signature = paymentSignature(await wallet.request({
              method: "eth_signTypedData_v4", params: [signingAccount, JSON.stringify({ domain, types, primaryType, message })],
            }));
            operation.authorization = { validAfter: message.validAfter, validBefore: message.validBefore, signature };
            saveOperation(key, operation);
          }
          const { hash } = await request(`${endpoint}/relay`, "POST", { ...operation.details, ...operation.authorization }, token);
          operation.hash = hash;
          operation.phase = "settlement";
        } else if (action === "accept-sponsored") {
          const token = await signIn();
          if (!operation.authorization) {
            const authorization = await request(`${endpoint}/resale-authorization`, "POST", operation.details, token);
            const { domain, types, primaryType, message } = authorization;
            await verifyWallet(signingAccount);
            operationProgress(operation, `Sign payment of ${formatPrice(message.value)} tUSD8 for ticket #${details.ticketId}. SeatRelist pays the network fee.`);
            const signature = paymentSignature(await wallet.request({
              method: "eth_signTypedData_v4", params: [signingAccount, JSON.stringify({ domain, types, primaryType, message })],
            }));
            operation.authorization = { validAfter: message.validAfter, validBefore: message.validBefore, signature };
            saveOperation(key, operation);
          }
          const { hash } = await request(`${endpoint}/relay`, "POST", { ...operation.details, ...operation.authorization }, token);
          operation.hash = hash;
          operation.phase = "settlement";
        } else if (action === "refund-sponsored" || sponsoredRevocation) {
          const token = await signIn();
          if (sponsoredRevocation && !operation.authorization) {
            const draft = await request(`${endpoint}/standby-revocation`, "POST", operation.details, token);
            if (draft.completed) return settle(key, operation, {});
            const typed = standbyRevocationTypedData(draft, operation);
            await verifyWallet(signingAccount);
            if (!operationIsCurrent(operation)) throw new Error("The wallet or category changed. Check your waitlist status.");
            operationProgress(operation, "Sign to revoke this auto-buy permission. SeatRelist pays the network fee.");
            const signature = await wallet.request({
              method: "eth_signTypedData_v4", params: [signingAccount, JSON.stringify(typed)],
            });
            operation.authorization = { deadline: typed.message.deadline, signature };
          }
          await verifyWallet(signingAccount);
          if (!operationIsCurrent(operation)) throw new Error("The wallet or selection changed. Switch back to resume.");
          operation.phase = "settlement";
          saveOperation(key, operation);
          operationProgress(operation, sponsoredRevocation ? "Submitting your revocation…" : "Requesting your refund…");
          const { hash, completed } = await request(`${endpoint}/relay`, "POST", {
            ...operation.details, ...operation.authorization, action: sponsoredRevocation ? "revoke-standby" : "refund",
          }, token);
          if (completed) return settle(key, operation, {});
          operation.hash = hash;
        } else if (waitlistUpdate) {
          const token = await signIn();
          const path = `${endpoint}/tiers/${operation.details.tierId}/queue/me`;
          let transaction;
          if (!operation.authorization) {
            const join = action === "join";
            const prepared = await request(path, "POST", { join }, token);
            if (prepared.completed) return settle(key, operation, {});
            transaction = prepared.transaction;
            if (!transaction) {
              const typed = waitlistTypedData(prepared.authorization, operation);
              const { entryId, deadline } = typed.message;
              await verifyWallet(signingAccount);
              if (!operationIsCurrent(operation)) throw new Error("The wallet or selection changed. Check your waitlist status.");
              operationProgress(operation, `Sign to ${join ? "join" : "leave"} the waitlist. SeatRelist pays the network fee.`);
              const signature = walletSignature(await wallet.request({
                method: "eth_signTypedData_v4", params: [signingAccount, JSON.stringify(typed)],
              }));
              operation.authorization = { entryId, deadline, signature };
            }
          }
          operation.phase = "settlement";
          saveOperation(key, operation);
          operation.hash = transaction ? await broadcastWallet(transaction, operation)
            : await relayWaitlistUpdate(path, operation, token);
        } else {
          let transaction;
          if (adminRequests) {
            transaction = adminRequests[operation.requestIndex ?? 0];
          } else if (action === "create-event") {
            const { data } = await request("/organizer/prepare-event", "POST", operation.details, await signIn());
            transaction = { label: "Deploy SeatRelist event", data };
          } else {
            const { requests, existingTicket } = await request(`${endpoint}/prepare`, "POST", {
              ...operation.details, wallet: signingAccount, action,
            });
            if (!requests.length) {
              if (existingTicket && operationIsCurrent(operation)) setTicket(existingTicket);
              finishOperation(key);
              return { ticketId: existingTicket, hash: operation.approvalHash, operation };
            }
            [transaction] = requests;
          }
          operation.phase = transaction.label === "Approve tUSD8" ? "approval" : "settlement";
          saveOperation(key, operation);
          operation.hash = await broadcastWallet(transaction, operation, gateAttempt);
        }
        saveOperation(key, operation);
        showPendingOperations();
      }
      throw new Error("Resume the saved transaction to continue.");
    } catch (error) {
      if (error instanceof PendingTransaction && action.startsWith("buy") && operation.hash && operation.phase === "settlement") {
        const path = `${endpoint}/purchases/${operation.details.purchaseId}?wallet=${signingAccount}`;
        const indexed = await request(path).catch(() => null);
        if (indexed?.ticketId) {
          if (operationIsCurrent(operation)) {
            setReceiptHash(indexed.hash, event);
            setTicket(indexed.ticketId);
          }
          finishOperation(key);
          return { ...indexed, operation };
        }
        throw new PendingTransaction("Purchase submitted. Reconnect to check confirmation using Resume.");
      }
      if (error instanceof RevertedTransaction || walletRejected(error)) finishOperation(key);
      if (!operation.hash && !operation.authorization && error.status >= 400 && error.status < 500) finishOperation(key);
      if (waitlistUpdate && !operation.hash && error.status >= 400 && error.status < 500) finishOperation(key);
      if (sponsoredRevocation && !operation.hash && error.status === 409) finishOperation(key);
      if (walletRejected(error)) {
        const retry = action === "buy" ? `Select ${gasFreeCheckout() ? "Pay gas from my wallet" : "Buy ticket"} to try again.`
          : action === "buy-sponsored" ? "Select Buy ticket · no gas needed to try again." : action.startsWith("accept") ? "Select an offer checkout option to try again."
          : action === "check-in" ? "Select Complete check-in to try again." : "Repeat the action to try again.";
        const step = operation.phase === "approval" ? "Token permission declined." : ["buy", "buy-sponsored", "accept", "accept-sponsored"].includes(action)
          ? "Purchase confirmation declined." : "Wallet confirmation declined.";
        throw new Error(`${step} ${retry}`);
      }
      if (operation.approvalHash && !operation.hash && error.status === 409) {
        const reason = error.message.replace(/[.!?]$/, "");
        const retry = action === "accept" ? " Check status for your next offer." : "";
        throw new Error(`Approval confirmed. Checkout stopped before payment. ${reason}.${retry}`);
      }
      throw error;
    } finally {
      showPendingOperations();
      void refreshBalance();
    }
  });
}

// Labels that are glossary words get the same (?) hint as the rest of the page.
const fieldTerms = { Version: "holder-version", Permission: "standby", "Network fee paid by": "gas" };

function renderFields(container, entries, { grouped = false } = {}) {
  const nodes = entries.flatMap(([label, value]) => {
    const term = document.createElement("dt");
    const definition = document.createElement("dd");
    term.textContent = label;
    const hint = fieldTerms[label] && window.seatHints?.button(fieldTerms[label]);
    if (hint) term.append(" ", hint);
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
  const event = selectedEvent();
  const id = ticketId();
  const data = await request(`/events/${event.address}/tickets/${id}`);
  if (event !== selectedEvent() || ticketInput.value.trim() !== id) return;
  const { ticket, offer, checkInOpen, checkInClose, cancelled, refunded, resaleOpen } = data;
  const category = categoryName(event, ticket.tierId);
  field("ticket-result-title").textContent = `Ticket #${data.ticketId}`;
  const state = refunded ? ["Refunded", "green", "check"] : cancelled ? ["Cancelled", "ember", "alert"]
    : ticket.checkedIn ? ["Checked in", "green", "check"] : offer ? ["Reserved", "amber", "clock"]
      : ticket.listed && resaleOpen ? ["Listed for resale", "cobalt", "refresh"] : ["Held", "cobalt", "ticket"];
  renderStatus(field("ticket-state"), ...state);
  renderFields(field("ticket-details"), [
    ["Event", eventTitle(event)], ["Category", category], ...ticketTerms(event, ticket.tierId), ["Holder", ticket.holder], ["Version", ticket.ownershipVersion],
    ["Check-in", `${date(checkInOpen)} – ${date(checkInClose)}`],
    ...(offer ? [["Open offer", `#${offer.id} · Expires ${date(offer.expiresAt)}`]] : []),
  ]);
  field("ticket-status").textContent = JSON.stringify(data, null, 2);
  field("ticket-result").hidden = false;
  return data;
}

function agentEvidence(agent) {
  const section = document.createElement("div");
  section.className = "agent-evidence";
  const badge = document.createElement("span");
  renderStatus(badge, "Agent request verified", "green", "shield");
  const copy = document.createElement("p");
  copy.textContent = `Requested by Agent #${agent.id} · ${agent.name}.`;
  const agentHint = window.seatHints?.button("agent");
  if (agentHint) copy.append(" ", agentHint);
  section.append(badge, copy);
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.className = "text-link";
  summary.textContent = "Verify";
  const fields = document.createElement("dl");
  fields.className = "result-fields";
  renderFields(fields, [
    ["Agent registry", agent.registry], ["Agent signer at review", agent.operator],
    ["Registry block", agent.proof.registryBlock.number],
    ["Buyer", agent.buyer], ["Waitlist entry", `#${agent.preimage.entryId}`],
    ["Request deadline", wibDeadline(agent.proof.request.validBefore)], ["Standby order reference", agent.orderRef],
  ]);
  const proof = document.createElement("pre");
  proof.textContent = JSON.stringify({ preimage: agent.preimage, ...agent.proof }, null, 2);
  const plain = document.createElement("p");
  plain.className = "muted agent-verify-note";
  plain.textContent = "The signed request matches the agent’s signing key at the registry block shown below. The buyer authorized payment separately. You can review the proof without a wallet.";
  details.append(summary, plain, fields, proof);
  if (agent.explorerUrl) {
    const link = document.createElement("a");
    link.className = "text-link";
    link.href = agent.explorerUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.append("Agent token on the explorer ", icon("arrow-up-right"));
    section.append(link);
  }
  section.append(details);
  return section;
}

// Published Aevum Open House V6 joins remain available when viewing a receipt signed out.
const openHouseJoins = new Map([
  ["1", { hash: "0x0538894a3f7bbec4538658dc52e647798897adef7fccd96ff6f2c8a882c410e8", block: 4655374 }],
  ["2", { hash: "0x7a6feeddfa5656f7863d551e1f23559a8e6c4d5649ac9d27fc78852f19b28307", block: 4692344 }],
]);

function resaleEvidence(receipt, event, payment, settlementUrl) {
  const allocation = receipt.waitlist?.find((row) => row.kind === "allocated" &&
    row.ticketId === payment.ticketId && row.offerId === payment.offerId && row.tierId === payment.tierId && sameAddress(row.buyer, payment.from));
  const recordedJoin = catalog?.chain.id === 44005 && sameAddress(event.address, "0x22feee1148EBC4eC9727060649adF1711d04ECC3")
    ? openHouseJoins.get(allocation?.entryId) : undefined;
  const ownJoin = sameAddress(event.address, selectedEvent()?.address) && sameAddress(account, payment.from) &&
    String(tierChoice()?.value) === payment.tierId && queueEntry?.purchase?.hash === receipt.hash ? queueEntry.joinedTx : undefined;
  const joinHash = recordedJoin?.hash ?? ownJoin;
  const joinUrl = joinHash && (explorerUrl("tx", joinHash) ?? `/app?receipt=${joinHash}&receipt-event=${event.address}#receipts`);
  if (!allocation && !joinUrl && !payment.agent) return;
  const evidence = document.createDocumentFragment();
  if (payment.agent) evidence.append(agentEvidence(payment.agent));
  const heading = document.createElement("strong");
  heading.textContent = "Check this allocation";
  evidence.append(heading);
  if (allocation) {
    const rule = document.createElement("p");
    rule.className = "muted";
    rule.textContent = `Entry #${allocation.entryId} received this ticket. The contract selects the earliest confirmed entry eligible for each listing.`;
    evidence.append(rule);
  }
  const links = document.createElement("div");
  links.className = "tool-actions";
  const joinLabel = recordedJoin ? `Confirmed join · block ${recordedJoin.block.toLocaleString()}` : "Confirmed join";
  for (const [href, label] of [[joinUrl, joinLabel], [settlementUrl, "Settlement transaction"]]) {
    if (!href) continue;
    const link = document.createElement("a");
    link.className = "text-link";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    links.append(link);
  }
  if (payment.agent) {
    const signed = document.createElement("a");
    signed.className = "text-link";
    signed.textContent = "Download signed request";
    signed.download = `agent-request-${payment.agent.id}.json`;
    const { preimage, proof } = payment.agent;
    signed.href = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ preimage, ...proof }, null, 2))}`;
    links.append(signed);
  }
  if (links.childElementCount) evidence.append(links);
  return evidence;
}

function receiptEntry(title, amount, details, tone = "green", symbol = "check", evidence) {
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
  if (evidence) entry.append(evidence);
  return timelineStep(entry, tone, symbol);
}

const paymentRoles = {
  primary: ["Buyer", "Event treasury"],
  refund: ["Event contract", "Ticket holder"],
};

function showReceipt(receipt, event, { recorded = false, operator, explorerBase } = {}) {
  const explorer = field("explorer");
  const url = explorerBase ? `${explorerBase}/tx/${receipt.hash}` : explorerUrl("tx", receipt.hash);
  explorer.hidden = !url;
  if (url) explorer.href = url;
  field("receipt-source").textContent = recorded ? "Recorded receipt" : "Confirmed transaction";
  field("receipt-event-name").textContent = eventTitle(event);
  field("receipt-block").textContent = `Block ${Number(receipt.block).toLocaleString()}`;
  field("receipt-recorded-note").hidden = !recorded;
  const standby = receipt.payments.find(({ standbyOrder }) => standbyOrder);
  const ticketLink = field("receipt-ticket-link");
  ticketLink.hidden = !standby;
  if (standby) {
    const link = new URL("/app#gate", location.origin);
    link.searchParams.set("event", event.address);
    link.searchParams.set("tier", standby.tierId);
    link.searchParams.set("ticket", standby.ticketId);
    writeDirectoryParams(link.searchParams);
    ticketLink.href = link.href;
    ticketLink.textContent = `View ticket #${standby.ticketId}`;
  }
  const entries = [
    ...(receipt.waitlist ?? []).map(({ kind, entryId, tierId, buyer, ticketId, offerId }) => receiptEntry(
      kind === "allocated" ? `Waitlist entry #${entryId} received offer #${offerId}`
        : kind === "joined" ? `Waitlist entry #${entryId} joined` : `Waitlist entry #${entryId} left`,
      undefined, [["Category", categoryName(event, tierId)], ["Buyer", buyer], ...(ticketId ? [["Ticket", `#${ticketId}`]] : [])],
      "cobalt", "users",
    )),
    ...(receipt.imports ?? []).map(({ ticketId, tierId, holder }) => receiptEntry(
      `Replacement ticket #${ticketId} issued`, undefined,
      [["Category", categoryName(event, tierId)], ["Holder", holder]], "green", "ticket",
    )),
    ...(receipt.standbyRevocations ?? []).map(({ tierId, buyer, nonce }) => receiptEntry(
      "Signed auto-buy permission revoked", undefined,
      [["Category", categoryName(event, tierId)], ["Buyer", buyer], ["Authorization nonce", nonce], ["Network fee paid by", receipt.feePayer]],
      "green", "lock",
    )),
    ...receipt.payments.map((payment) => {
      const amount = `${payment.tUSD8} tUSD8`;
      if (payment.kind === "resale") {
        const standbyFill = Boolean(payment.standbyOrder);
        const feePayer = receipt.feePayer ?? (standbyFill ? operator : payment.sponsored ? undefined : payment.from);
        const feeRole = standbyFill ? "Queue operator" : sameAddress(feePayer, payment.from) ? "Buyer" : payment.sponsored ? "Sponsor" : "";
        const authorization = standbyFill ? `One ${categoryName(event, payment.tierId)} ticket at ${amount}` : amount;
        const buyerAuthorized = standbyFill || payment.sponsored;
        return receiptEntry("Resale receipt", amount, [
          ...(buyerAuthorized ? [["Buyer authorized payment", `${authorization} · ${payment.from}`]] : []),
          ["Buyer paid", `${amount} from ${payment.from}`],
          ["Seller received", `${amount} to ${payment.to}`],
          ["Ticket moved", `#${payment.ticketId} to ${payment.from}`],
          ["Network fee paid by", [feeRole, feePayer].filter(Boolean).join(" · ") || "Unavailable in this receipt"],
          ...(payment.offerId ? [["Offer", `#${payment.offerId}`]] : []),
        ], "green", "coins", resaleEvidence(receipt, event, payment, url));
      }
      const [payer, recipient] = paymentRoles[payment.kind] ?? ["From", "To"];
      // Version 5 holds primary payments in the event contract. A relayer that pays gas differs from the buyer.
      const escrowed = payment.kind === "primary" && event && sameAddress(payment.to, event.address);
      const gasFree = payment.kind === "primary" && receipt.feePayer && !sameAddress(receipt.feePayer, payment.from);
      const sponsoredRefund = payment.kind === "refund" && receipt.feePayer && !sameAddress(receipt.feePayer, payment.to);
      return receiptEntry(
        payment.kind === "refund" ? "Ticket refund" : gasFree ? "Gas-free primary purchase" : "Primary purchase",
        amount,
        [["Ticket", `#${payment.ticketId}`], [payer, payment.from], [escrowed ? "Held in escrow by" : recipient, payment.to],
          ...(payment.offerId ? [["Offer", `#${payment.offerId}`]] : []),
          ...(gasFree ? [["Network fee paid by", `SeatRelist’s fee wallet, not the buyer · ${receipt.feePayer}`]] : []),
          ...(sponsoredRefund ? [["Network fee paid by", receipt.feePayer]] : [])],
        "green", "coins",
      );
    }),
    ...receipt.offers.filter((offer) => !receipt.payments.some((payment) => payment.standbyOrder && payment.offerId === offer.offerId))
      .map((offer) => receiptEntry(`Offer #${offer.offerId} reserved`, undefined, [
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
    ...(receipt.cancellations ?? []).map((cancellation) => (event?.version ?? 1) >= 5
      ? receiptEntry("Event cancelled · refunds open", `${formatPrice(cancellation.amount)} tUSD8`, [
        ["Refunds held in escrow by", event.address],
      ], "ember", "alert")
      : receiptEntry("Cancellation funding", `${formatPrice(cancellation.amount)} tUSD8`, [
        ["Treasury", cancellation.treasury],
      ], "ember", "alert")),
    ...(receipt.releases ?? []).map((release) => receiptEntry("Escrow released", `${formatPrice(release.treasuryAmount)} tUSD8`, [
      ["Treasury", release.treasury], ["Ticket sales", `${formatPrice(release.primaryAmount)} tUSD8`],
      ["Imported ticket backing", `${formatPrice(release.importBacking)} tUSD8`],
      ...(BigInt(release.fee) ? [["Service fee", `${formatPrice(release.fee)} tUSD8 to ${release.feeRecipient}`]] : []),
    ], "green", "coins")),
  ];
  if (!entries.length) {
    const empty = document.createElement("li");
    empty.className = "muted empty-text";
    empty.textContent = "This transaction has no SeatRelist activity for this receipt event.";
    entries.push(empty);
  }
  field("receipt-entries").replaceChildren(...entries);
  field("receipt-status").textContent = JSON.stringify(receipt, null, 2);
  field("receipt-result").hidden = false;
  field("receipt-feedback").hidden = true;
  if (view === "receipts") focusPanel("receipt-result");
}

const activityStates = {
  purchase: ["Primary purchase", "green", "check"],
  "resale-in": ["Resale purchase", "green", "check"],
  import: ["Replacement ticket issued", "green", "check"],
  "resale-out": ["Sold", "green", "coins"],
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

function ticketButton(label, action, style = "button-outline") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `button button-small ${style}`;
  button.textContent = label;
  button.dataset.ticketAction = "";
  button.disabled = busy || !navigator.onLine;
  button.addEventListener("click", () => void run(action));
  return button;
}

async function loadMyTickets(targetBlock) {
  clearTimeout(ticketsRetry);
  const revision = ++ticketsRevision;
  const who = account;
  const event = eventPath();
  const tierId = tierChoice()?.value;
  const list = field("owned-tickets");
  const activity = field("ticket-activity");
  const activityNote = document.createElement("p");
  activityNote.className = "muted empty-text";
  activityNote.textContent = "No ticket activity yet.";
  list.replaceChildren();
  activity.replaceChildren(activityNote);
  if (!who) {
    showOwnedStatus("Choose your event and connect the wallet that holds your ticket.", "empty");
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
    const selection = selectedEvent();
    const resale = !state.cancelled && Number(state.chainTime) < Number(state.resaleClose);
    const tiers = new Map([[tierId, state]]);
    if (resale) {
      const extra = [...new Set(owned.tickets.filter((ticket) => !ticket.checkedIn && ticket.tierId !== tierId).map((ticket) => ticket.tierId))];
      await Promise.all(extra.map(async (id) => {
        const info = await request(`${event}/tiers/${id}`).catch(() => undefined);
        if (info) tiers.set(id, info);
      }));
    }
    if (revision !== ticketsRevision || who !== account || event !== eventPath()) return;
    if (owned.tickets.length) showOwnedStatus(`Indexed through block ${owned.asOfBlock}`, "results");
    else showOwnedStatus("This wallet has no tickets for the selected event. Check the event and wallet you used to buy your ticket.", "empty");
    list.replaceChildren(...owned.tickets.map((ticket) => {
      const card = document.createElement("article");
      card.className = "owned-ticket";
      const heading = document.createElement("div");
      heading.className = "owned-ticket-heading";
      const title = document.createElement("h3");
      title.textContent = `Ticket #${ticket.ticketId} · ${categoryName(selection, ticket.tierId)}`;
      const caption = document.createElement("span");
      const status = ticket.refunded ? ["Refunded", "green", "check"] : state.cancelled ? ["Refund available", "amber", "coins"]
        : ticket.checkedIn ? ["Checked in", "green", "check"] : ticket.listed && resale
          ? ["Listed · Waiting for a buyer", "cobalt", "refresh"] : ["Held in this wallet", "cobalt", "wallet"];
      renderStatus(caption, ...status);
      heading.append(icon("ticket"), title, caption);
      const seam = document.createElement("div");
      seam.className = "ticket-seam";
      seam.setAttribute("aria-hidden", "true");
      const body = document.createElement("div");
      body.className = "owned-ticket-body";
      const actions = document.createElement("div");
      actions.className = "tool-actions";
      const details = { ticketId: ticket.ticketId, tierId: ticket.tierId };
      const active = !state.cancelled && !ticket.checkedIn && !ticket.refunded;
      if (state.cancelled && !ticket.refunded) {
        const sponsored = (selection.version ?? 1) >= 6 && selection.relay;
        if (sponsored) {
          actions.append(ticketButton("Claim refund · no gas needed", async () => finishAction("refund-sponsored", await send("refund-sponsored", details))));
        }
        actions.append(ticketButton(sponsored ? "Pay gas from my wallet" : "Claim refund", async () => finishAction("refund", await send("refund", details))));
      } else if (active) {
        actions.append(ticketButton("Prepare check-in QR", () => {
          selectDesk(selection, ticket.tierId);
          setTicket(ticket.ticketId);
          field("gate-wallet").value = field("gate-choice").value = "";
          clearHolderQr();
          goTo("gate", { ticket: ticket.ticketId, "gate-task": "holder" });
          focusPanel("gate-holder");
        }));
      }
      actions.append(ticketButton("Read ticket details", async () => {
        setTicket(ticket.ticketId);
        goTo("gate", { ticket: ticket.ticketId });
        await inspectTicket();
        focusPanel("gate-inspect");
      }));
      const terms = ticketTerms(selection, ticket.tierId);
      if (terms.length) {
        const details = document.createElement("dl");
        details.className = "result-fields";
        renderFields(details, terms);
        body.append(details);
      }
      if (active) {
        const market = tiers.get(ticket.tierId);
        const note = document.createElement("p");
        note.className = "muted";
        if (!resale) {
          note.textContent = "Resale has closed. If the event goes ahead, you can use this ticket at check-in.";
        } else if (ticket.listed) {
          note.textContent = `You can withdraw this listing while resale is open and no buyer has a reserved offer.${market ? ` You receive ${formatPrice(market.price)} tUSD8 if it sells.` : ""}`;
          actions.append(ticketButton("Withdraw listing", async () => {
            const { ticket: current, offer } = await request(`${event}/tickets/${ticket.ticketId}?fresh`);
            if (who !== account || event !== eventPath()) throw new Error("Return to the wallet and event for this listing.");
            if (offer) throw new Error(`A buyer has a reserved offer until ${deadline(offer.expiresAt)}.`);
            return finishAction("withdraw", await send("withdraw", { ...details, listingId: current.listingId }));
          }));
        } else if (market && Number(market.sold) >= Number(market.capacity)) {
          const amount = `${formatPrice(market.price)} tUSD8`;
          note.textContent = `You receive ${amount} when the resale settles. Until then, the ticket stays in this wallet.`;
          actions.prepend(ticketButton("List at face value", async () => finishAction("list", await send("list", details)), "button-primary"));
        } else {
          note.textContent = market ? "Resale opens when this category sells out." : "Resale availability could not be loaded. Refresh tickets to try again.";
        }
        body.append(note);
      }
      // Version 5 tickets are locked ERC-721 tokens that wallets and the explorer can display.
      const token = (selection.version ?? 1) >= 5 && !ticket.refunded && explorerUrl("token", `${selection.address}/instance/${ticket.ticketId}`);
      if (token) {
        const link = document.createElement("a");
        link.className = "text-link";
        link.href = token;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.append("Ticket token on the explorer ", icon("arrow-up-right"));
        actions.append(link);
      }
      if (ticket.agent) body.append(agentEvidence(ticket.agent));
      body.append(actions);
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
      summary.textContent = entry.kind === "resale-out" ? `Sold · ${formatPrice(entry.amount)} tUSD8 received` : title;
      const detail = document.createElement("span");
      detail.className = "text-mono";
      detail.textContent = `Ticket #${entry.ticketId}${entry.amount && entry.kind !== "resale-out" ? " · " + formatPrice(entry.amount) + " tUSD8" : ""}`;
      button.append(summary, detail, icon("arrow-up-right"));
      if (entry.kind === "resale-out") {
        const receipt = document.createElement("span");
        receipt.className = "text-link";
        receipt.textContent = "View payment receipt";
        button.append(receipt);
      }
      button.addEventListener("click", () => void run(async () => {
        goTo("receipts", { receipt: entry.hash, "receipt-event": selection.address });
        await openRouteEvidence(new URLSearchParams(location.search));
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
  if (value.length > maxPermitLength) throw new Error("The check-in permit is too large. Ask the holder for a fresh permit.");
  let permit;
  try { permit = JSON.parse(value); } catch { throw new Error("Scan a SeatRelist check-in QR or paste the signed permit."); }
  if (!permit || ![permit.holder, permit.gate].every((value) => typeof value === "string" && ethAddress.test(value)) ||
      ![permit.ticketId, permit.deadline, permit.ownershipVersion, permit.gateEpoch].every((value) =>
        typeof value === "string" ? /^\d{1,78}$/.test(value) : Number.isSafeInteger(value) && value >= 0)) {
    throw new Error("This is not a valid check-in pass. Ask the holder for a fresh QR.");
  }
  walletSignature(permit.signature);
  if (permit.chain && Number(permit.chain) !== catalog.chain.id) throw new Error(`This QR is for another network. Use a permit for ${catalog.chain.name}.`);
  if (permit.event && (typeof permit.event !== "string" || !ethAddress.test(permit.event))) throw new Error("This QR contains an invalid event address.");
  if (permit.event && permit.event.toLowerCase() !== eventSelect.value.toLowerCase()) {
    const event = eventByAddress(permit.event);
    throw new Error(event ? `This QR is for ${eventTitle(event)}. Select that event and scan again.` : "This QR belongs to an event outside this ticket desk.");
  }
  if (Number(permit.deadline) <= Date.now() / 1000) throw new Error("This permit expired. Ask the holder for a fresh QR.");
  return permit;
}

function clearHolderQr() {
  holderPermit = undefined;
  field("permit-qr").hidden = true;
}

function forgetGatePermit() {
  gatePermit = undefined;
  try { finishOperation(permitKey()); } catch {}
}

function showPermitState(backOnline = false) {
  if (Number(gatePermit.deadline) <= Date.now() / 1000) {
    forgetGatePermit();
    showGateProgress("Hold entry. This permit expired. Ask the holder for a fresh QR.", "error");
  } else if (account && !sameAddress(account, gatePermit.gate)) {
    showGateProgress(`Hold entry. Connect the gate wallet ${shortAddress(gatePermit.gate)} to verify this permit.`, "error");
  } else if (!navigator.onLine) {
    showGateProgress("Permit saved. Hold entry until connection returns.", "pending");
  } else {
    showGateProgress(backOnline ? "Back online. Complete check-in to verify this permit." : "Permit read. Complete check-in to verify it.", "pending");
  }
}

function interruptGateAttempt(copy = "") {
  gateRevision++;
  stopScanner();
  if (copy) showGateProgress(copy, "pending");
  else if (gatePermit) showPermitState();
  else showGateProgress();
}

function beginGateAttempt(copy = "") {
  forgetGatePermit();
  field("permit").value = "";
  interruptGateAttempt(copy);
  updateControls();
  return gateRevision;
}

function restoreGatePermit() {
  gatePermit = undefined;
  field("permit").value = "";
  interruptGateAttempt();
  const saved = readOperation(permitKey());
  if (saved) receivePermit(JSON.stringify(saved), gateRevision);
  else if (!navigator.onLine) showGateProgress("Hold entry. Offline. Reconnect to verify check-in.", "pending");
}

function receivePermit(value, attempt) {
  if (attempt !== gateRevision) return;
  try {
    gatePermit = readPermit(value);
    field("permit").value = JSON.stringify(gatePermit);
    saveOperation(permitKey(), gatePermit);
    showPermitState();
  } catch (error) {
    forgetGatePermit();
    showGateProgress(`Hold entry. ${error.message}`, "error");
  }
  updateControls();
}

async function loadGates() {
  const event = eventPath();
  const { gates } = await request(`${event}/gates`);
  if (event !== eventPath()) return;
  const choice = field("gate-choice");
  choice.replaceChildren(new Option(gates.length ? "Choose an active gate" : "No active gates listed", ""), ...gates.map(({ address, number }, index) =>
    new Option(`Gate ${number ?? index + 1} · ${shortAddress(address)}`, address)));
  choice.value = [...choice.options].find(({ value }) => sameAddress(value, field("gate-wallet").value))?.value ?? "";
}

function stopScanner() {
  scanner?.stop();
  scanner = undefined;
  field("gate-video").hidden = true;
  field("gate-video").srcObject = null;
  controls["stop-scan"].hidden = true;
}

async function startScanner() {
  const attempt = beginGateAttempt("Hold entry. Point the camera at the attendee’s QR.");
  const video = field("gate-video");
  try {
    const { scanQr } = await import("/qr.js");
    if (attempt !== gateRevision) return;
    video.hidden = false;
    const controller = await scanQr(video, (value) => {
      if (attempt !== gateRevision) return;
      stopScanner();
      receivePermit(value, attempt);
    });
    if (video.hidden || attempt !== gateRevision) controller.stop();
    else scanner = controller;
  } catch {
    if (attempt !== gateRevision) return;
    stopScanner();
    showGateProgress("Hold entry. Camera unavailable. Read a QR image or paste the signed permit.", "error");
  }
}

function gateResult(ticketId) {
  forgetGatePermit();
  field("permit").value = "";
  showGateProgress(`Ticket #${ticketId} confirmed. Admit this attendee once.`, "success");
}

function goTo(name, params = {}) {
  const url = new URL(location.href);
  url.hash = name;
  if (name !== view || Object.keys(params).length) {
    if (view === "receipts" && name !== "receipts") {
      receiptRevision++;
      field("receipt-feedback").hidden = true;
      if (url.searchParams.has("demo")) setReceiptHash("");
    }
    for (const key of ["demo", "receipt", "receipt-event", "ticket", "gate-task"]) url.searchParams.delete(key);
    if (name !== "tickets" && name !== "my-tickets") url.searchParams.delete("wallet");
  }
  if (name === "replay") {
    for (const key of ["event", "tier", "q", "standbyScope", "maxTUSD8", "standbyUntil", "standbyBuyer", "standbyEntry", "standbyRef", "agentRequest"]) url.searchParams.delete(key);
  } else if (catalog && name !== "discover") writeDeskParams(url.searchParams);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  if (url.href !== location.href) history.pushState(null, "", url);
  if (!busy) writeMessage();
  navigate(name);
  field(name === "tickets" ? "selected-event" : "desk-heading").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function focusPanel(id) {
  pagePositioned = true;
  const panel = field(id);
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: "start" });
}

async function finishAction(action, result) {
  if (!operationIsCurrent(result.operation)) return;
  if (action === "buy" || action === "buy-sponsored") {
    await showTier().catch(() => {});
    if (operationIsCurrent(result.operation)) {
      const suffix = walletChain !== chainId() ? ` Confirmed on ${networkName()}.` : "";
      return { message: `Ticket #${result.ticketId} purchased.${suffix}`, context: result.operation, next: "my-tickets" };
    }
  }
  if (action === "accept" || action === "accept-sponsored") {
    await queue("GET", false).catch(() => {});
    return { message: `Ticket #${result.ticketId} transferred to your wallet.`, context: result.operation, next: "my-tickets" };
  }
  if (action === "join" || action === "leave") {
    for (let attempt = 0; attempt < 10 && operationIsCurrent(result.operation); attempt++) {
      const status = await queue("GET", false).catch(() => null);
      if (!result.block || Number(status?.asOfBlock) >= Number(result.block)) break;
      await new Promise((resolve) => setTimeout(resolve, 750));
    }
    return { message: action === "join" ? "Waitlist entry confirmed." : "Left the waitlist.", context: result.operation };
  }
  if (action === "check-in") {
    if (view === "gate" && result.gateAttempt === gateRevision && navigator.onLine && walletChain === chainId()) {
      gateResult(result.ticketId);
    }
    return;
  }
  if (action.startsWith("revoke-standby")) {
    revocation = result.operation.details.orderRef;
    writeMessage(session ? "Revocation confirmed. Updating status…" : "Revocation confirmed. Use Check status to refresh your waitlist.", "pending", undefined, "waitlist");
    showQueue(queueEntry);
    await queue("GET", false).catch(() => {});
    return;
  }
  if (["refund", "refund-sponsored", "list", "withdraw"].includes(action)) {
    if (view === "my-tickets") await loadMyTickets(result.block).catch(() => {});
    const ticket = `Ticket #${result.ticketId}`;
    return { message: action.startsWith("refund") ? `Refund for ticket #${result.ticketId} confirmed.`
      : action === "list" ? `${ticket} listed. Waiting for a buyer.` : `Listing for ${ticket.toLowerCase()} withdrawn.`, context: result.operation };
  }
  if (action === "create-event") return registerCreated(result.event);
  if (action === "import-tickets") {
    if (field("ticket-import-csv").value === result.operation.details.csv) {
      field("ticket-import-csv").value = "";
      field("confirm-ticket-import").checked = false;
    }
    void organizer.admin().catch(() => {});
    return { message: "Replacement tickets confirmed. Holders can open My tickets once the transaction is indexed.",
      context: result.operation };
  }
  return { message: "Transaction confirmed.", context: result.operation };
}

function pushSupported() {
  return Boolean(catalog?.pushKey && navigator.serviceWorker && window.PushManager && window.Notification);
}

function showNotificationStatus() {
  const supported = pushSupported();
  const unavailable = catalog && (!supported || Notification.permission === "denied" || pushState === "unavailable");
  const identity = account ? ` for wallet ${shortAddress(account)}` : "";
  const state = unavailable ? "Unavailable" : pushState === "on" ? "On" : pushState === "off" ? "Off" : "Check status";
  const fallback = unavailable ? ". Use Check status for offers and expiry times." : "";
  const copy = `Offer alerts${identity} on this browser · ${state}${fallback}`;
  showHint("notification-status", catalog ? copy : "");
  field("notification-status").title = account ?? "";
  controls.notify.hidden = !supported || unavailable || !account || pushState === "on";
  controls.mute.hidden = !supported || unavailable || pushState !== "on";
  field("notification-actions").hidden = controls.notify.hidden && controls.mute.hidden;
  field("notification-help").hidden = !supported || unavailable || !account;
  const expected = new URLSearchParams(location.search).get("wallet");
  const returnCopy = ethAddress.test(expected) && ["tickets", "my-tickets"].includes(view)
    ? sameAddress(expected, account) ? `Offer alert for wallet ${shortAddress(expected)}.`
      : `This alert was sent to wallet ${shortAddress(expected)}. ${account ? "Switch to" : "Connect"} that wallet to see its tickets or offers.` : "";
  showHint("notification-wallet", returnCopy);
  field("notification-wallet").title = returnCopy ? expected : "";
}

async function refreshPushStatus() {
  const revision = ++pushRevision;
  const token = session?.token;
  let status = "off";
  try {
    if (pushSupported() && Notification.permission === "granted") {
      const registration = await navigator.serviceWorker.getRegistration();
      const sub = await registration?.pushManager?.getSubscription();
      if (sub) {
        if (token) {
          const { subscribed } = await request("/push/subscription/status", "POST", { endpoint: sub.endpoint }, token);
          status = subscribed ? "on" : "off";
        } else status = "unknown";
      }
    }
  } catch {
    status = "unavailable";
  }
  if (revision === pushRevision && token === session?.token) {
    pushState = status;
    updateControls();
  }
}

async function subscribeToOffers() {
  if (await Notification.requestPermission() !== "granted") throw new Error("Browser notification permission was declined. Use Check status for offers and expiry times.");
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

function showReceiptPending() {
  field("receipt-result").hidden = true;
  const feedback = field("receipt-feedback");
  feedback.dataset.state = "pending";
  feedback.textContent = "Verifying receipt…";
  feedback.hidden = false;
}

async function inspectReceipt(saveRoute = false) {
  const event = eventByAddress(field("receipt-event").value);
  const hash = receiptInput.value.trim();
  if (!txHash.test(hash)) throw new Error("Paste the full transaction code: 0x followed by 64 letters and numbers.");
  if (!event) throw new Error("Select the event for this receipt.");
  const revision = ++receiptRevision;
  showReceiptPending();
  let receipt;
  try {
    receipt = await request(`/events/${event.address}/receipts/${hash}`);
  } catch (error) {
    if (revision !== receiptRevision || view !== "receipts") return;
    const feedback = field("receipt-feedback");
    feedback.dataset.state = "error";
    feedback.textContent = error.message;
    focusPanel("receipt-feedback");
    return;
  }
  if (revision !== receiptRevision || view !== "receipts") return;
  showReceipt(receipt, event);
  if (saveRoute) {
    const url = new URL(location.href);
    url.searchParams.delete("demo");
    url.searchParams.set("receipt", hash);
    url.searchParams.set("receipt-event", event.address);
    history.replaceState(null, "", url);
  }
}

function recordedReceipt(proof, key) {
  const rows = {
    primary: proof.transactions.primary,
    resale: proof.transactions.resale,
    "check-in": proof.transactions.checkIn,
    "first-offer": proof.evidence.find(({ offers }) => offers.some(({ offerId }) => offerId === "1"))?.hash,
    "second-offer": proof.evidence.find(({ offers }) => offers.some(({ offerId }) => offerId === "2"))?.hash,
  };
  const recorded = proof.evidence.find(({ hash }) => hash === rows[key]);
  if (!recorded) throw new Error("Unknown demo transaction.");
  return recorded;
}

async function replayReceipt(recorded, event, operator) {
  setReceiptHash(recorded.hash, event.address);
  showReceiptPending();
  const revision = receiptRevision;
  const explorerBase = catalog?.chain.id === 44005 ? undefined : "https://explorer-test.qday.info";
  let receipt;
  try {
    if (catalog?.chain.id === 44005 && eventByAddress(event.address)) receipt = await request(`/events/${event.address}/receipts/${recorded.hash}`);
    if (!receipt?.payments.length && recorded.payments.length) receipt = undefined;
  } catch { /* Use the recorded chain evidence when live verification is unavailable. */ }
  if (revision !== receiptRevision || view !== "receipts") return;
  showReceipt(receipt ?? recorded, event, { recorded: !receipt, operator, explorerBase });
}

async function openRouteEvidence(params) {
  const key = params.get("demo");
  const href = location.href;
  if (key && view === "receipts") {
    setReceiptHash("");
    showReceiptPending();
  }
  const revision = receiptRevision;
  if (key && (view === "receipts" || (key === "ticket" && view === "gate"))) {
    const standby = key === "standby";
    let proof;
    try {
      proof = await request(standby ? "/standby-proof.json" : "/demo-proof.json");
    } catch (error) {
      if (href !== location.href || revision !== receiptRevision) return;
      field("receipt-feedback").hidden = true;
      throw error;
    }
    if (href !== location.href || revision !== receiptRevision) return;
    const address = standby ? proof.event : proof.deployment.address;
    const event = eventByAddress(address) ?? (standby ? { address, name: proof.displayTitle ?? proof.eventName, categories: proof.categories } : proof.deployment);
    if (key === "ticket") {
      if (!eventByAddress(address)) throw new Error("This ticket is outside this ticket desk.");
      selectDesk(event, "1");
      setTicket(proof.payments.find(({ kind }) => kind === "resale").ticketId);
      await inspectTicket();
      if (view === "gate") focusPanel("gate-inspect");
    } else await replayReceipt(standby ? proof.receipt : recordedReceipt(proof, key), event, proof.operator);
  } else if (view === "receipts" && params.has("receipt")) {
    if (params.has("receipt-event") && !eventByAddress(params.get("receipt-event"))) throw new Error("This receipt event is outside this ticket desk.");
    setReceiptHash(params.get("receipt"), params.get("receipt-event"));
    await inspectReceipt();
  } else if (view === "gate" && /^\d{1,78}$/.test(params.get("ticket"))) {
    setTicket(params.get("ticket"));
    if (params.get("gate-task") === "holder") focusPanel("gate-holder");
    else if (navigator.onLine) {
      await inspectTicket();
      if (href === location.href) focusPanel("gate-inspect");
    }
  }
}

async function initialize() {
  showDirectoryStatus("Loading events…", "loading");
  try {
    catalog = await request("/events");
  } catch (error) {
    showDirectoryStatus("Events could not be loaded.", "error");
    const params = new URLSearchParams(location.search);
    if (view === "receipts" && params.has("demo")) {
      await openRouteEvidence(params);
      return;
    }
    if (view === "replay") return;
    throw error;
  }
  eventSelect.replaceChildren(...catalog.events.map((event) => new Option(eventTitle(event), event.address)));
  field("receipt-event").replaceChildren(...catalog.events.map((event) => new Option(eventTitle(event), event.address)));
  const params = new URLSearchParams(location.search);
  renderDirectory();
  const requested = eventByAddress(params.get("event"));
  const initial = requested ?? catalog.events.at(-1);
  if (initial) {
    eventSelect.value = field("receipt-event").value = initial.address;
    pickEvent(params.get("tier"));
  }
  if (params.has("event") && !requested && !params.has("demo")) {
    const url = new URL(location.href);
    for (const key of ["event", "ticket", "tier"]) url.searchParams.delete(key);
    url.hash = "#discover";
    history.replaceState(null, "", url);
    showView("discover");
    writeMessage("That SeatRelist event is no longer listed. Choose another event.", "error");
  }
  updateRecordedLinks();
  if (view === "tickets" && navigator.onLine && initial) {
    await Promise.all([showTier().catch(() => {}), loadAgentReview()]);
  }
  if (view === "gate" && navigator.onLine && initial) void loadGates().catch(() => {});
  if (view === "lab") openLab();
  if (params.toString() === new URLSearchParams(location.search).toString()) await openRouteEvidence(params);
  if (standbyReview() && view === "tickets") focusPanel("waitlist-heading");
}

function clearOrganizer() {
  admin = undefined;
  canCreate = false;
  field("admin-manage").hidden = field("admin-create").hidden = field("admin-cancel").hidden = true;
  field("admin-health").replaceChildren();
  field("admin-metrics").replaceChildren();
  field("report-totals").replaceChildren();
  field("ticket-import-csv").value = "";
  field("confirm-ticket-import").checked = false;
  field("admin-status").textContent = organizerIntro;
  delete field("admin-status").dataset.state;
  field("organizer-preview").hidden = false;
}

function registerCreated(created) {
  if (!catalog.events.some(({ address }) => address === created.address)) {
    catalog.events.push(created);
    eventSelect.add(new Option(eventTitle(created), created.address));
    field("receipt-event").add(new Option(eventTitle(created), created.address));
  }
  selectDesk(created);
  return `${created.name} is registered. Open organizer tools to manage it.`;
}

function writeDeskParams(params) {
  if (eventSelect.value) params.set("event", eventSelect.value);
  if (tierChoice()) params.set("tier", tierChoice().value);
}

function setDeskUrl() {
  const url = new URL(location.href);
  for (const key of ["ticket", "wallet", "gate-task"]) url.searchParams.delete(key);
  writeDeskParams(url.searchParams);
  history.replaceState(null, "", url);
  updateRecordedLinks();
}

function selectDesk(event, tierId, save = true) {
  eventSelect.value = event.address;
  if (deskEvent !== event.address) pickEvent(tierId);
  else if (tierId) {
    const choice = [...tierPicker.querySelectorAll("input")].find(({ value }) => value === String(tierId));
    if (choice && !choice.checked) {
      choice.checked = true;
      clearMessages();
      resetCategory();
    }
  }
  if (save) setDeskUrl();
}

function updateRecordedLinks() {
  for (const link of document.querySelectorAll("[data-recorded]")) {
    const url = new URL(link.href);
    writeDirectoryParams(url.searchParams);
    writeDeskParams(url.searchParams);
    link.href = url.href;
  }
}

const organizer = organizerActions({
  refreshDetails() { showEventDetails(selectedEvent()); showCategoryTerms(); },
  field, request, signIn, eventPath, selectedEvent, getAccount: () => account, getWorker: () => catalog.workerAddress,
  getAdmin: () => admin, date, formatPrice, renderFields, send, finishAction, registerCreated, updateControls,
  setState(value, create) {
    admin = value;
    canCreate = create;
    field("admin-manage").hidden = !admin?.canManage;
    field("admin-cancel").hidden = !admin || (selectedEvent().version ?? 1) < 2;
    field("admin-create").hidden = !canCreate;
    field("organizer-preview").hidden = Boolean(admin?.canManage || canCreate);
  },
});

const actions = {
  ...organizer,
  reload: initialize,
  "retry-tier": showTier,
  "retry-waitlist": async () => { await showTier(); await queue("GET", false); },
  "connect-tickets": () => actions.connect(),
  "demo-wallet": useDemoWallet,
  "demo-wallet-help": useDemoWallet,
  "forget-demo-wallet": forgetDemo,
  "connect-checkout": () => actions.connect("checkout"),
  async connect(surface = "message") {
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
          return "Wallet connected.";
        }, surface));
        return button;
      }));
      if (demoAvailable()) {
        const demo = document.createElement("button");
        demo.className = "button button-outline button-small";
        demo.textContent = "Demo wallet (no install)";
        demo.addEventListener("click", () => void run(async () => {
          choices.hidden = true;
          return useDemoWallet();
        }, surface));
        choices.append(demo);
      }
      return;
    }
    await connect();
    return "Wallet connected.";
  },
  "switch-network": async () => { await selectChain(); },
  "check-funds": refreshBalance,
  async buy() {
    return finishAction("buy", await send("buy", { tierId: tierChoice().value }));
  },
  async "buy-sponsored"() {
    return finishAction("buy-sponsored", await send("buy-sponsored", { tierId: tierChoice().value }));
  },
  async "share-event"() {
    const url = new URL("/app", location.origin);
    url.searchParams.set("event", eventSelect.value);
    if (tierChoice()) url.searchParams.set("tier", tierChoice().value);
    url.hash = "tickets";
    await navigator.clipboard.writeText(url.href);
    const label = field("share-event-label");
    label.textContent = "Link copied";
    controls["share-event"].dataset.copied = "";
    clearTimeout(shareReset);
    shareReset = setTimeout(() => {
      label.textContent = "Copy event link";
      delete controls["share-event"].dataset.copied;
    }, 2200);
  },
  "my-tickets": async () => { if (!account) await connect(); await loadMyTickets(); },
  notify: subscribeToOffers,
  mute: muteOffers,
  queue: () => queue().then(() => undefined),
  async join() {
    if (selectedEvent()?.waitlistMode === "onchain") return finishAction("join", await send("join", { tierId: tierChoice().value }));
    const current = await queue();
    const issue = reviewIssue(current);
    if (issue) throw new Error(issue);
    await queue("PUT", true, { afterEntryId: current.entryId });
  },
  async "checkout-join"() {
    const result = await actions.join();
    focusPanel("waitlist-heading");
    return result ?? (queueEntry?.state === "waiting" ? "You’re on the waitlist. Offers go out in queue order at face value." : undefined);
  },
  async leave() {
    if (selectedEvent()?.waitlistMode === "onchain") return finishAction("leave", await send("leave", { tierId: tierChoice().value }));
    await queue("DELETE");
  },
  async standby() {
    const event = selectedEvent();
    const onchainRevocation = (event?.version ?? 1) >= 6;
    const stopping = queueEntry?.standby && (!onchainRevocation || queueEntry.standby.active) ? queueEntry.standby.orderRef : undefined;
    const consent = standbyConsent;
    const token = await signIn();
    const signer = account;
    const path = `${tierPath()}/queue/me/standby`;
    const current = await queue();
    const entryId = current.entryId;
    if (stopping) {
      if (current.standby?.orderRef !== stopping) throw new Error("Your auto-buy changed. Check your waitlist status.");
      if (onchainRevocation) {
        const { orderRef, nonce, validBefore } = current.standby;
        const action = event.relay ? "revoke-standby-sponsored" : "revoke-standby";
        return finishAction(action, await send(action, { tierId: tierChoice().value, orderRef, nonce, validBefore }));
      }
      await request(path, "DELETE", { entryId, orderRef: stopping }, token);
      standbyConsent = undefined;
      await queue();
      return "Auto-buy is off. Your place in line is unchanged.";
    }
    if (current.standby && (!onchainRevocation || current.standby.active)) return "This entry already has a standby authorization.";
    const review = standbyReview();
    const issue = reviewIssue(current, review);
    if (issue) throw new Error(issue);
    if (current.state !== "waiting" || consent?.entryId !== entryId || consent.validBefore <= chainTime() ||
        consent.agentRequest !== review?.id || consent.reviewUntil !== review?.until) {
      throw new Error("The auto-buy terms changed. Review them and try again.");
    }
    const { validBefore, agentRequest } = consent;
    const terms = { entryId, validBefore, agentRequest };
    const { domain, types, primaryType, message, orderRef, agentProof } = await request(path, "POST", terms, token);
    if ((review?.orderRef && review.orderRef !== orderRef) ||
        primaryType !== "ReceiveWithAuthorization" || domain.chainId !== catalog.chain.id ||
        domain.verifyingContract.toLowerCase() !== selectedEvent().token.toLowerCase() ||
        message.from.toLowerCase() !== signer.toLowerCase() || message.to.toLowerCase() !== eventSelect.value.toLowerCase() ||
        BigInt(message.value) !== BigInt(tier.price) || Number(message.validBefore) !== validBefore || BigInt(message.validAfter) !== 0n) {
      throw new Error("The payment terms changed. Refresh the category and try again.");
    }
    await verifyWallet(signer);
    const { agentOrderReference, agentRequestId, readStandbyTerms, verifyAgentOperator } = await import("/standby.js");
    if (agentRequest && (!agentProof || agentRequestId(agentProof) !== agentRequest ||
        agentProof.registryBlock.hash !== review.registryBlockHash || !sameAddress(agentProof.buyer, signer) ||
        agentProof.entryId !== String(current.onchainEntryId ?? entryId) || agentOrderReference(agentProof) !== orderRef ||
        !await verifyAgentOperator(wallet, agentProof, review.name))) {
      throw new Error("The payment no longer matches this agent's registered request. Ask for a new review link.");
    }
    const [nonce, amount, revoked] = await readStandbyTerms(wallet, eventSelect.value, tierChoice().value, signer, orderRef);
    if (revoked || nonce !== message.nonce || amount !== BigInt(message.value)) {
      throw new Error("This authorization does not match the selected category. Refresh the waitlist.");
    }
    writeMessage("Review and sign the auto-buy permission in your wallet.", "pending", undefined, "waitlist");
    let signature;
    try {
      signature = await wallet.request({
        method: "eth_signTypedData_v4", params: [signer, JSON.stringify({ domain, types, primaryType, message })],
      });
    } catch (error) {
      if (walletRejected(error)) throw new Error("Auto-buy permission declined. Select Allow auto-buy for one ticket to try again.");
      throw error;
    }
    await verifyWallet(signer);
    if (path !== `${tierPath()}/queue/me/standby` || standbyReview()?.id !== agentRequest) {
      throw new Error("Return to the original review to authorize auto-buy.");
    }
    await request(path, "PUT", { ...terms, orderRef, signature: paymentSignature(signature) }, token);
    await queue();
    return "Standby auto-buy is on. You can close the ticket desk.";
  },
  async "revoke-standby"() {
    const { standby } = await queue();
    if (!standby) throw new Error("Refresh your waitlist status.");
    const result = await send("revoke-standby", { tierId: tierChoice().value, orderRef: standby.orderRef, nonce: standby.nonce });
    return finishAction("revoke-standby", result);
  },
  async accept() {
    const { offer } = await queue();
    if (!offer) throw new Error("There is no active offer in this category.");
    return finishAction("accept", await send("accept", { ...offer, tierId: tierChoice().value }));
  },
  async "accept-sponsored"() {
    const { offer } = await queue();
    if (!offer) throw new Error("There is no active offer in this category.");
    return finishAction("accept-sponsored", await send("accept-sponsored", { ...offer, tierId: tierChoice().value }));
  },
  async inspect() { await inspectTicket(); },
  async sign() {
    clearHolderQr();
    const event = selectedEvent();
    const id = ticketId(permitTicketInput);
    const gateAddress = field("gate-wallet").value.trim();
    const gateName = [...field("gate-choice").options].find(({ value }) => sameAddress(value, gateAddress))?.textContent;
    if (!account) await connect();
    await selectChain();
    const signer = account;
    const typed = await request(`/events/${event.address}/check-in-permit`, "POST", {
      holder: signer, gate: gateAddress, ticketId: id,
    });
    typed.types.EIP712Domain = [
      { name: "name", type: "string" }, { name: "version", type: "string" },
      { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" },
    ];
    await verifyWallet(signer);
    const signature = walletSignature(await wallet.request({
      method: "eth_signTypedData_v4", params: [signer, JSON.stringify(typed)],
    }));
    const permit = JSON.stringify({ event: event.address, chain: catalog.chain.id, ...typed.message, signature });
    const qr = field("qr-code");
    const hasQr = permit.length <= maxPermitQrLength;
    if (hasQr) {
      const { drawQr } = await import("/qr.js");
      await drawQr(qr, permit);
    }
    if (!sameAddress(account, signer) || event !== selectedEvent() || walletChain !== chainId()) return;
    holderPermit = permit;
    qr.hidden = !hasQr;
    field("permit-qr").hidden = false;
    field("permit-qr").querySelector("h2").textContent = hasQr ? "Check-in QR" : "Signed check-in permit";
    field("permit-event").textContent = `Ticket #${typed.message.ticketId} · ${eventTitle(event)}`;
    field("permit-gate").textContent = gateName ?? `Gate wallet · ${shortAddress(typed.message.gate)}`;
    const expires = deadline(typed.message.deadline);
    field("permit-expiry").textContent = hasQr ? `Show this QR at that gate by ${expires}.`
      : `This wallet signature is too large for a QR. Copy the signed permit for gate staff to paste by ${expires}.`;
    if (view === "gate") focusPanel("permit-qr");
    return "Permit signed.";
  },
  async "check-in"() {
    const attempt = gateRevision;
    showGateProgress("Hold entry. Check-in pending.", "pending");
    try {
      const permit = readPermit(field("permit").value);
      if (!account) await connect();
      if (!sameAddress(account, permit.gate)) throw new Error("Connect the gate wallet authorized by this permit.");
      await selectChain();
      if (attempt !== gateRevision || !navigator.onLine) return;
      return finishAction("check-in", await send("check-in", permit));
    } catch (error) {
      if (attempt !== gateRevision) return;
      let copy = error.message.split("\n")[0];
      if (/execution reverted/i.test(copy) && gatePermit) {
        showGateProgress("Hold entry. Checking the ticket’s current status.", "pending");
        const current = await request(`${eventPath()}/tickets/${gatePermit.ticketId}?fresh`).catch(() => null);
        if (attempt !== gateRevision) return;
        copy = current?.ticket?.checkedIn ? "This ticket has already been checked in." : "The transaction was rejected. Read the ticket or ask for a fresh QR.";
        if (current?.ticket?.checkedIn) forgetGatePermit();
      }
      if (["InvalidCheckInPermit", "InvalidTicket", "AlreadyCheckedIn"].includes(error.code) || error instanceof RevertedTransaction || !gatePermit) {
        forgetGatePermit();
        field("permit").value = "";
      }
      showGateProgress(`Hold entry. ${copy}`, error instanceof PendingTransaction ? "pending" : "error");
    }
  },
  scan: startScanner,
  "stop-scan": () => interruptGateAttempt("Hold entry. Scan, upload, or paste the attendee’s signed permit."),
  async "copy-permit"() { await navigator.clipboard.writeText(holderPermit); return "Signed permit copied."; },
  "save-receipt"() {
    const receipt = queueEntry?.receipt;
    if (!receipt) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`${JSON.stringify(receipt, null, 2)}\n`], { type: "application/json" }));
    link.download = `seatrelist-queue-receipt-${receipt.event.slice(2, 10).toLowerCase()}-${receipt.tierId}-${receipt.entryId}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    return "Receipt saved. Anyone can check it against the allocation log with pnpm cli queue-verify.";
  },
  async receipt() { await inspectReceipt(true); },
};

async function run(action, surface = "message", revealResult = false) {
  if (busy) return;
  const signer = account;
  const selection = tierPath();
  const stillCurrent = () => (!signer || sameAddress(signer, account)) &&
    (surface === "message" || revealResult || selection === tierPath());
  busy = true;
  writeMessage("", "pending", undefined, surface);
  updateControls();
  try {
    const result = await action();
    if (result?.context ? operationIsCurrent(result.context) : stillCurrent()) {
      if (typeof result === "string") writeMessage(result, "success", undefined, surface);
      else if (result) writeMessage(result.message, "success", result.next, surface);
    }
  } catch (error) {
    if (stillCurrent()) writeMessage(error?.message ?? "SeatRelist could not complete the request.", "error", undefined, surface);
  } finally {
    busy = false;
    updateControls();
    if (revealResult && surface !== "message" && view === "tickets" && field(`${surface}-progress`).textContent) {
      focusPanel(`${surface}-progress`);
    }
  }
}

function navigate(name) {
  showView(name);
  updateControls();
  if (!catalog || !navigator.onLine || !selectedEvent()) return;
  if (view === "tickets") {
    void showTier().catch(() => {});
    void refreshBalance();
    void refreshPushStatus();
  } else if (view === "my-tickets") {
    void loadMyTickets().catch(() => {});
  } else if (view === "gate") {
    void loadGates().catch(() => {});
  }
}

const directoryParams = new URLSearchParams(location.search);
eventSearch.value = (directoryParams.get("q") ?? "").slice(0, 200);
setDirectoryFilter(directoryParams.get("show"));
showView(viewFromHash() ?? defaultView());
eventSearch.addEventListener("input", updateDirectory);
field("demo-trial-toggle").addEventListener("click", () => {
  setDemoCardOpen(field("demo-trial-toggle").getAttribute("aria-expanded") !== "true");
});
field("clear-event-search").addEventListener("click", () => {
  eventSearch.value = "";
  updateDirectory();
  eventSearch.focus();
});
field("directory-filters").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-filter]");
  if (!chip || chip.dataset.filter === directoryFilter) return;
  setDirectoryFilter(chip.dataset.filter);
  updateDirectory();
});
field("checkout-waitlist-status").addEventListener("click", (event) => {
  event.preventDefault();
  focusPanel("waitlist-heading");
});
field("show-all-events").addEventListener("click", () => {
  setDirectoryFilter("all");
  updateDirectory();
  field("directory-filters").querySelector('[data-filter="all"]').focus();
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
for (const link of document.querySelectorAll("[data-recorded]")) {
  link.addEventListener("click", (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const url = new URL(link.href);
    if (url.href !== location.href) history.pushState(null, "", url);
    if (view !== "receipts") navigate("receipts");
    writeMessage();
    void openRouteEvidence(url.searchParams).catch(error => {
      if (url.href === location.href) writeMessage(error.message, "error");
    });
  });
}
window.addEventListener("popstate", () => {
  const name = viewFromHash();
  if (!name && location.hash) return;
  const params = new URLSearchParams(location.search);
  const event = eventByAddress(params.get("event")) ?? catalog?.events.at(-1);
  if (event) selectDesk(event, params.get("tier") || "1", false);
  receiptRevision++;
  navigate(name ?? defaultView());
  if (view === "receipts" && !params.has("demo") && !params.has("receipt")) setReceiptHash("");
  updateRecordedLinks();
  if (view === "tickets") void loadAgentReview();
  if (catalog || (view === "receipts" && params.has("demo"))) {
    const href = location.href;
    void openRouteEvidence(params).catch((error) => {
      if (location.href === href) writeMessage(error.message, "error");
    });
  }
});

for (const element of actionElements) {
  const form = element.matches("form");
  element.addEventListener(form ? "submit" : "click", (event) => {
    if (form) event.preventDefault();
    const action = element.dataset.action;
    void run(actions[action], operationSurface(action));
  });
}
eventSelect.addEventListener("change", () => run(async () => {
  selectDesk(selectedEvent());
  navigate(view);
}));
tierPicker.addEventListener("change", () => {
  clearMessages();
  resetCategory();
  setDeskUrl();
  void showTier().catch(() => {});
});
ticketInput.addEventListener("input", () => {
  field("ticket-result").hidden = true;
});
for (const id of ["receipt", "receipt-event"]) field(id).addEventListener("input", () => {
  receiptRevision++;
  field("receipt-result").hidden = true;
  field("receipt-feedback").hidden = true;
  const url = new URL(location.href);
  for (const key of ["demo", "receipt", "receipt-event"]) url.searchParams.delete(key);
  history.replaceState(null, "", url);
});
field("gate-choice").addEventListener("change", (event) => {
  field("gate-wallet").value = event.target.value;
  clearHolderQr();
  updateControls();
});
for (const id of ["gate-wallet", "permit-ticket-id"]) field(id).addEventListener("input", () => {
  if (id === "gate-wallet") field("gate-choice").value = field(id).value;
  clearHolderQr();
  updateControls();
});
field("invited-wallet").addEventListener("change", updateControls);
field("qr-file").addEventListener("click", () => beginGateAttempt("Hold entry. Choose the attendee’s QR image."));
field("qr-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file) void run(async () => {
    const attempt = beginGateAttempt("Hold entry. Reading the QR image…");
    try {
      if (file.size > 8_000_000) throw new Error("Choose a QR image smaller than 8 MB.");
      const { readQr } = await import("/qr.js");
      receivePermit(await readQr(file), attempt);
    } catch (error) {
      if (attempt === gateRevision) showGateProgress(`Hold entry. ${error.message}`, "error");
    }
  });
});
field("permit").addEventListener("input", (event) => {
  const value = event.target.value;
  const attempt = beginGateAttempt();
  event.target.value = value;
  if (value.trim()) receivePermit(value, attempt);
});
for (const status of ["online", "offline"]) window.addEventListener(status, () => {
  if (!navigator.onLine) {
    interruptGateAttempt("Hold entry. Offline. Reconnect to verify check-in.");
    if (gatePermit) showPermitState();
  } else if (gatePermit) showPermitState(true);
  else if (view === "gate") showGateProgress("Back online. Scan, upload, or paste the current attendee’s permit.", "pending");
  updateControls();
  showPendingOperations();
  if (navigator.onLine) navigate(view);
});
window.addEventListener("storage", (event) => {
  if (isOperationKey(event.key)) showPendingOperations();
  if (event.key === "seatrelist:push-updated") void refreshPushStatus();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (account) void refreshPushStatus();
  if (view === "tickets" && !busy) void refreshBalance();
});

setInterval(async () => {
  if (!catalog || !selectedEvent() || !navigator.onLine || busy || polling || view !== "tickets") return;
  const active = session;
  polling = true;
  try {
    await Promise.all([showTier(), queue("GET", false)]);
  } catch (error) {
    if (error.status === 401 && session === active) {
      session = undefined;
      void refreshPushStatus();
      resetQueue();
    }
  } finally {
    polling = false;
  }
}, 3500);

setInterval(() => {
  if (queueEntry?.offer || standbyConsent?.validBefore <= chainTime()) {
    countdown();
    updateControls();
  }
  if (!busy && view === "gate" && gatePermit && Number(gatePermit.deadline) <= Date.now() / 1000) {
    showPermitState();
    updateControls();
  }
}, 1000);

// View hashes route the app rather than mark scroll targets. Undo the browser's jump to the panel on first load
// unless the visitor or the app has already positioned the page.
for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) {
  addEventListener(type, () => { pagePositioned = true; }, { once: true, passive: true });
}
function settleViewScroll() {
  if (!pagePositioned && Object.hasOwn(views, location.hash.slice(1))) window.scrollTo(0, 0);
}
addEventListener("load", settleViewScroll, { once: true });

void run(initialize).then(async () => {
  settleViewScroll();
  document.dispatchEvent(new Event("seatrelist:app-ready"));
  if ("serviceWorker" in navigator && navigator.onLine) {
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  if (!catalog) return;
  await loadDemoFaucet();
  let resumeDemo = false;
  try { resumeDemo = sessionStorage.getItem(DEMO_SESSION_KEY) === "1"; } catch {}
  if ((resumeDemo || new URLSearchParams(location.search).has("trial")) && demoAvailable() && !account && !busy) {
    const url = new URL(location.href);
    if (url.searchParams.has("trial")) {
      url.searchParams.delete("trial");
      history.replaceState(null, "", url);
      followTrial = true;
    }
    await run(useDemoWallet, operationSurface("demo-wallet"));
    return;
  }
  const provider = getWallet();
  if (!catalog || !provider || account) return;
  const [[active], network] = await Promise.all([
    provider.request({ method: "eth_accounts" }), provider.request({ method: "eth_chainId" }),
  ]);
  if (active && !account && !busy) {
    setWalletChain(network);
    setAccount(active);
  }
}).catch(() => {});
