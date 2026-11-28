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
const receiptInput = field("receipt");
const message = field("message");
const panels = [...document.querySelectorAll("[data-panel]")];
const viewLinks = [...document.querySelectorAll("[data-view]")];
const views = { tickets: "Tickets", gate: "Ticket & check-in", "my-tickets": "My tickets", receipts: "Transaction receipts", organizer: "Organizer" };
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
const tierChoice = () => tierPicker.querySelector("input:checked");
const tierPath = () => `${eventPath()}/tiers/${tierChoice()?.value}`;
const chainId = () => `0x${catalog.chain.id.toString(16)}`;
const explorerUrl = (kind, value) => catalog.chain.explorer && `${catalog.chain.explorer.replace(/\/$/, "")}/${kind}/${value}`;
const chainTime = () => Number(tier?.chainTime ?? Math.floor(Date.now() / 1000)) + (tier ? Math.floor((Date.now() - tierReadAt) / 1000) : 0);
const saleOpen = () => tier && !tier.cancelled && chainTime() < Number(tier.saleClose) && Number(tier.sold) < Number(tier.capacity);
const resaleOpen = () => tier && !tier.cancelled && chainTime() < Number(tier.resaleClose);
const activeOffer = () => queueEntry?.offer && Number(queueEntry.offer.expiresAt) > chainTime() ? queueEntry.offer : null;

function date(seconds) {
  const instant = new Date(Number(seconds) * 1000);
  return Number.isFinite(instant.valueOf()) ? dateFormat.format(instant) : `${seconds} (Unix time)`;
}

function writeMessage(text = "", state = "pending") {
  message.textContent = text;
  message.dataset.state = state;
}

function updateControls() {
  for (const [action, control] of Object.entries(controls)) {
    control.disabled = busy || (action !== "reload" && !catalog) || (!navigator.onLine && !["scan", "stop-scan", "copy-permit"].includes(action));
  }
  eventSelect.disabled = tierPicker.disabled = busy || !catalog;
  ticketInput.readOnly = receiptInput.readOnly = busy;
  controls.reload.hidden = Boolean(catalog) || busy;

  const primary = saleOpen();
  const reserved = Boolean(activeOffer());
  const waiting = queueEntry?.state === "waiting";
  controls.buy.hidden = Boolean(tier && !primary);
  controls.buy.disabled ||= !primary;
  controls.buy.classList.toggle("button-primary", !reserved);
  controls.buy.classList.toggle("button-outline", reserved);
  controls.join.hidden = waiting || reserved || queueEntry?.state === "assigning";
  controls.join.disabled ||= !tier || !resaleOpen() || tier.worker !== "ready" || queueEntry?.state === "restricted";
  controls.join.textContent = tier && !resaleOpen() ? "Resale closed" : tier && tier.worker !== "ready" ? "Waitlist paused" : "Join waitlist";
  controls.join.classList.toggle("button-primary", !primary);
  controls.join.classList.toggle("button-large", !primary);
  controls.join.classList.toggle("button-outline", Boolean(primary));
  controls.accept.hidden = !reserved;
  controls["accept-sponsored"].hidden = !reserved || !catalog || !selectedEvent()?.relay;
  controls.leave.hidden = !waiting && !(queueEntry?.entryId && ["restricted", "closed"].includes(queueEntry.state));
  controls["stop-scan"].hidden = !scanner;
  controls.notify.hidden = pushActive;
  controls.mute.hidden = !pushActive;
  const canCancel = admin && !admin.state.cancelled && Number(admin.state.time) < Number(admin.state.checkInOpen);
  controls["fund-cancellation"].hidden = !admin?.canFund || !canCancel;
  controls["cancel-event"].closest("form").hidden = !admin?.canManage || !canCancel;
  controls["remove-wallet"].disabled ||= !field("invited-wallet").value;
  field("notification-actions").hidden = !catalog?.pushKey || !("serviceWorker" in navigator) ||
    !("PushManager" in window) || !("Notification" in window);
  field("offline-status").hidden = navigator.onLine;
}

function viewFromHash() {
  const name = location.hash.slice(1);
  return Object.hasOwn(views, name) ? name : undefined;
}

function showView(name) {
  if (name !== "gate") stopScanner();
  view = name;
  field("desk-heading").textContent = views[name];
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
    throw new Error("Open SeatRelist in a browser with an injected EVM wallet.");
  }
  field("wallet-help").hidden = true;
  const [active] = await wallet.request({ method: "eth_requestAccounts" });
  if (!active) throw new Error("Select an account in your wallet.");
  setAccount(active);
  await selectChain();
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
  return session.token;
}

const queueText = {
  absent: ["No waitlist entry", "Join to be considered when a ticket is listed."],
  waiting: ["Waiting for an offer", "Offers go to eligible wallets in queue order."],
  assigning: ["Preparing your offer", "The reservation is awaiting confirmation."],
  reserved: ["You have an offer", "Accept the offer before it expires."],
  purchased: ["Offer accepted", "This wallet is now the ticket holder."],
  expired: ["Offer expired", "Join again for a future listing."],
  withdrawn: ["Waitlist entry withdrawn", "You can rejoin this category while resale is open."],
  closed: ["Waitlist closed", "This event is no longer accepting offers."],
  restricted: ["Invitation required", "Ask the organizer to approve your wallet."],
};

function showQueue(value) {
  queueEntry = value;
  let [title, description] = queueText[value?.state] ?? ["Waitlist status", "Sign in with your wallet to see your position or offer."];
  if (value?.offer) description = `Ticket #${value.offer.ticketId} · Offer #${value.offer.offerId} · Expires ${date(value.offer.expiresAt)}`;
  else if (value?.position) title = `Position ${value.position} on the waitlist`;
  const result = field("queue-status");
  if (result.firstElementChild.textContent !== title) result.firstElementChild.textContent = title;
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

function clearTier(text = "Loading availability…") {
  tierRevision++;
  tier = undefined;
  delete checkout.dataset.priced;
  field("tier-price").value = "—";
  field("sale-badge").hidden = true;
  field("tier-status").textContent = text;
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
    const remaining = tier.capacity - tier.sold;
    field("sale-dot").className = `status-dot ${saleOpen() ? "green" : "amber"}`;
    field("sale-state").textContent = tier.cancelled ? "Cancelled" : saleOpen() ? "On sale" : remaining === 0 ? "Sold out" : "Sale closed";
    field("sale-badge").hidden = false;
    const availability = saleOpen() ? `${remaining} remaining` : `${tier.sold} of ${tier.capacity} sold`;
    const resale = resaleOpen() ? `Resale closes ${date(tier.resaleClose)}${tier.worker === "ready" ? "" : " · Automatic offers paused"}` : "Resale closed";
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
  clearTier();
  resetQueue();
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
  field("selected-event").textContent = selected.name;
  const when = [selected.details?.startsAt ? date(selected.details.startsAt) : "", selected.details?.venue].filter(Boolean).join(" · ");
  field("event-when").textContent = when;
  field("event-when").hidden = !when;
  field("event-description").textContent = selected.details?.description ?? "";
  field("event-description").hidden = !selected.details?.description;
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

function ticketId() {
  const id = ticketInput.value.trim();
  if (!/^\d{1,78}$/.test(id)) throw new Error("Enter a numeric ticket ID.");
  return id;
}

function setTicket(id) {
  ticketInput.value = id;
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
  const operations = catalog ? pendingOperations(catalog.chain.id, account) : [];
  box.hidden = !operations.length;
  box.replaceChildren(...operations.map((operation) => {
    const row = document.createElement("div");
    const summary = document.createElement("span");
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
    row.append(summary, resume);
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
            if (action === "check-in") field("gate-progress").textContent = `${status}. Admit the attendee after confirmation.`;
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

function renderFields(container, entries) {
  const nodes = entries.flatMap(([label, value]) => {
    const term = document.createElement("dt");
    const definition = document.createElement("dd");
    term.textContent = label;
    definition.textContent = value;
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
  field("ticket-state").textContent = refunded ? "Refunded" : cancelled ? "Cancelled" : ticket.checkedIn ? "Checked in"
    : offer ? "Reserved" : ticket.listed && resaleOpen ? "Listed for resale" : "Held";
  renderFields(field("ticket-details"), [
    ["Category", category], ["Holder", ticket.holder], ["Version", ticket.ownershipVersion],
    ["Check-in", `${date(checkInOpen)} – ${date(checkInClose)}`],
    ...(offer ? [["Open offer", `#${offer.id} · Expires ${date(offer.expiresAt)}`]] : []),
  ]);
  field("ticket-status").textContent = JSON.stringify(data, null, 2);
  field("ticket-result").hidden = false;
  return data;
}

function receiptEntry(title, amount, details) {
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
  return entry;
}

function showReceipt(receipt, recorded = false) {
  const explorer = field("explorer");
  const url = explorerUrl("tx", receipt.hash);
  explorer.hidden = !url;
  if (url) explorer.href = url;
  field("receipt-source").textContent = recorded ? "Recorded demo receipt" : "Confirmed transaction";
  field("receipt-block").textContent = `Block ${receipt.block}`;
  const entries = [
    ...receipt.payments.map((payment) => receiptEntry(
      payment.kind === "refund" ? "Ticket refund" : payment.sponsored ? "Gas-sponsored resale payout"
        : payment.kind === "resale" ? "Resale payout" : "Primary purchase",
      `${payment.tUSD8} tUSD8`,
      [["Ticket", `#${payment.ticketId}`], ["From", payment.from], ["To", payment.to],
        ...(payment.offerId ? [["Offer", `#${payment.offerId}`]] : [])],
    )),
    ...receipt.offers.map((offer) => receiptEntry(`Offer #${offer.offerId} reserved`, undefined, [
      ["Ticket", `#${offer.ticketId}`], ["Buyer", offer.buyer], ["Expires", date(offer.expiresAt)],
    ])),
    ...receipt.checkIns.map((checkIn) => receiptEntry(`Ticket #${checkIn.ticketId} checked in`, undefined, [
      ["Holder", checkIn.holder], ["Gate", checkIn.gate], ["Version", checkIn.version],
    ])),
    ...(receipt.listings ?? []).map((listing) => receiptEntry(
      `Ticket #${listing.ticketId} ${listing.kind === "listed" ? "listed" : "listing withdrawn"}`, undefined, [
        ["Listing", `#${listing.listingId}`], ...(listing.holder ? [["Holder", listing.holder]] : []),
      ],
    )),
    ...(receipt.cancellations ?? []).map((cancellation) => receiptEntry("Cancellation funding", `${formatPrice(cancellation.amount)} tUSD8`, [
      ["Treasury", cancellation.treasury],
    ])),
  ];
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "This transaction has no SeatRelist activity for the selected event.";
    entries.push(empty);
  }
  field("receipt-entries").replaceChildren(...entries);
  field("receipt-status").textContent = JSON.stringify(receipt, null, 2);
  field("receipt-result").hidden = false;
}

const activityNames = {
  purchase: "Primary purchase", "resale-in": "Resale purchase", "resale-out": "Resale payout",
  listed: "Listed for resale", withdrawn: "Listing withdrawn", "check-in": "Checked in", refund: "Refund received",
};

async function loadMyTickets() {
  const who = account;
  const event = eventPath();
  const list = field("owned-tickets");
  const activity = field("ticket-activity");
  const status = field("owned-status");
  list.replaceChildren();
  activity.replaceChildren();
  if (!who) { status.textContent = "Connect your wallet to find your tickets."; return; }
  status.textContent = "Loading your tickets…";
  try {
    const [owned, state] = await Promise.all([
      request(`${event}/wallets/${who}/tickets`), request(`${tierPath()}?fresh`),
    ]);
    if (who !== account || event !== eventPath()) return;
    const { categories } = selectedEvent();
    status.textContent = owned.tickets.length ? `Indexed through block ${owned.asOfBlock}` : "This wallet has no tickets for this event.";
    list.replaceChildren(...owned.tickets.map((ticket) => {
      const card = document.createElement("article");
      card.className = "result-card owned-ticket";
      const title = document.createElement("h3");
      title.textContent = `Ticket #${ticket.ticketId} · ${categories[Number(ticket.tierId) - 1]}`;
      const caption = document.createElement("p");
      caption.textContent = ticket.refunded ? "Refunded" : state.cancelled ? "Refund available" : ticket.checkedIn ? "Checked in"
        : ticket.listed && Number(state.chainTime) < Number(state.resaleClose) ? "Listed for resale" : "Held in this wallet";
      const manage = document.createElement("button");
      manage.type = "button";
      manage.className = "text-link";
      manage.textContent = state.cancelled && !ticket.refunded ? "Claim refund" : "Open ticket";
      manage.addEventListener("click", () => void run(async () => {
        if (state.cancelled && !ticket.refunded) {
          const result = await send("refund", { ticketId: ticket.ticketId });
          await loadMyTickets();
          return finishAction("refund", result);
        }
        setTicket(ticket.ticketId);
        goTo("gate");
        await inspectTicket();
      }));
      card.append(title, caption, manage);
      return card;
    }));
    activity.replaceChildren(...owned.history.map((entry) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-link activity-entry";
      button.textContent = `${activityNames[entry.kind]} · Ticket #${entry.ticketId}${entry.amount ? " · " + formatPrice(entry.amount) + " tUSD8" : ""}`;
      button.addEventListener("click", () => void run(async () => {
        setReceiptHash(entry.hash);
        goTo("receipts");
        await inspectReceipt();
      }));
      return button;
    }));
    if (!owned.history.length) activity.textContent = "No activity for this wallet and event.";
  } catch (error) {
    if (who === account && event === eventPath()) status.textContent = "Tickets are temporarily unavailable. Refresh to try again.";
    throw error;
  }
}

// Keep saved permits available across an app update, including at an offline gate.
const permitKey = () => `seatrelay:gate-permit:${catalog.chain.id}/${eventSelect.value}`;

function readPermit(value) {
  let permit;
  try { permit = JSON.parse(value); } catch { throw new Error("Scan a SeatRelist check-in QR or paste the signed permit."); }
  if (!permit || !/^0x[0-9a-fA-F]{130}$/.test(permit.signature) || !ethAddress.test(permit.holder) || !ethAddress.test(permit.gate)
      || !/^\d+$/.test(permit.ticketId) || !/^\d+$/.test(permit.deadline)) throw new Error("Invalid signed check-in permit.");
  if ((permit.event && permit.event.toLowerCase() !== eventSelect.value.toLowerCase()) ||
      (permit.chain && Number(permit.chain) !== catalog.chain.id)) throw new Error("Select the event shown on this check-in QR.");
  return permit;
}

function restoreGatePermit() {
  const input = field("permit");
  input.value = "";
  field("permit-qr").hidden = true;
  field("gate-progress").textContent = "";
  const saved = readOperation(permitKey());
  if (!saved || Number(saved.deadline) <= Date.now() / 1000) return;
  input.value = JSON.stringify(saved);
  field("gate-progress").textContent = "Saved permit ready for verification. Wait for a confirmed check-in.";
}

function receivePermit(value) {
  const permit = readPermit(value);
  if (Number(permit.deadline) <= Date.now() / 1000) throw new Error("This permit expired. Ask the holder for a fresh QR.");
  field("permit").value = JSON.stringify(permit);
  field("permit-qr").hidden = true;
  setTicket(permit.ticketId);
  saveOperation(permitKey(), permit);
  field("gate-progress").textContent = navigator.onLine ? "Permit read. Complete check-in to verify it." : "Permit saved. Pause entry until connection returns.";
}

async function loadGates() {
  const event = eventPath();
  const { gates } = await request(`${event}/gates`);
  if (event !== eventPath()) return;
  field("gate-choice").replaceChildren(new Option("Choose an active gate", ""), ...gates.map(({ address }, index) =>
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
      try { receivePermit(value); } catch (error) { writeMessage(error.message, "error"); }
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
  field("gate-progress").textContent = `Ticket #${ticketId} confirmed. Admit this attendee once.`;
  void inspectTicket().catch(() => {});
}

function goTo(name) {
  const hash = `#${name}`;
  if (location.hash !== hash) history.pushState(null, "", hash);
  navigate(name);
  window.scrollTo(0, 0);
}

async function finishAction(action, result) {
  if (action === "buy") {
    await showTier().catch(() => {});
    return `Ticket #${result.ticketId} purchased. Find it under My tickets.`;
  }
  if (action === "accept" || action === "accept-sponsored") {
    await queue().catch(() => {});
    return `Ticket #${result.ticketId} transferred to your wallet.`;
  }
  if (action === "check-in") {
    gateResult(result.ticketId);
    return `Ticket #${result.ticketId} checked in.`;
  }
  if (action === "refund") return `Refund for ticket #${result.ticketId} confirmed.`;
  if (action === "create-event") return registerCreated(result.event);
  return "Transaction confirmed.";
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
  await request("/push/subscription", "PUT", subscription.toJSON(), token);
  pushActive = true;
  return "Offer notifications enabled on this device.";
}

async function muteOffers() {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await request("/push/subscription", "DELETE", { endpoint: subscription.endpoint }, await signIn());
    await subscription.unsubscribe();
  }
  pushActive = false;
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
    showView("gate");
    setTicket(proof.payments.find(({ kind }) => kind === "resale").ticketId);
    await inspectTicket();
    return;
  }
  const rows = {
    resale: proof.transactions.resale,
    "check-in": proof.transactions.checkIn,
    "first-offer": proof.evidence.find(({ offers }) => offers.some(({ offerId }) => offerId === "1"))?.hash,
    "second-offer": proof.evidence.find(({ offers }) => offers.some(({ offerId }) => offerId === "2"))?.hash,
  };
  const recorded = proof.evidence.find(({ hash }) => hash === rows[key]);
  if (!recorded) throw new Error("Unknown demo transaction.");
  showView("receipts");
  setReceiptHash(recorded.hash);
  try {
    await inspectReceipt();
  } catch {
    showReceipt(recorded, true);
    writeMessage("Showing the recorded receipt while the chain query is unavailable.");
  }
}

async function initialize() {
  catalog = await request("/events");
  eventSelect.replaceChildren(...catalog.events.map((event) => new Option(event.name, event.address)));
  const params = new URLSearchParams(location.search);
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
  if (demoKey) {
    const proof = await request("/demo-proof.json");
    const deployment = catalog.events.find(({ address }) => address.toLowerCase() === proof.deployment.address.toLowerCase());
    if (!deployment) throw new Error("This instance does not serve the recorded Aevum demo.");
    eventSelect.value = deployment.address;
    pickEvent();
    await demo(proof, demoKey);
  }
  if (view === "tickets" && navigator.onLine) await showTier();
  if (view === "gate" && navigator.onLine) await loadGates().catch(() => {});
}

function clearOrganizer() {
  admin = undefined;
  canCreate = false;
  field("admin-manage").hidden = field("admin-create").hidden = field("admin-cancel").hidden = true;
  field("admin-health").replaceChildren();
  field("report-totals").replaceChildren();
  field("admin-status").textContent = "Connect and sign in with your organizer or treasury wallet.";
}

function registerCreated(created) {
  if (!catalog.events.some(({ address }) => address === created.address)) {
    catalog.events.push(created);
    eventSelect.add(new Option(created.name, created.address));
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
  field, request, signIn, eventPath, selectedEvent, getAccount: () => account, getWorker: () => catalog.workerAddress,
  getAdmin: () => admin, date, formatPrice, renderFields, send, registerCreated, updateControls,
  setState(value, create) {
    admin = value;
    canCreate = create;
    field("admin-manage").hidden = !admin?.canManage;
    field("admin-cancel").hidden = !admin || selectedEvent().version !== 2;
    field("admin-create").hidden = !canCreate;
  },
});

const actions = {
  ...organizer,
  reload: initialize,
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
      holder: signer, gate: field("gate-wallet").value.trim(), ticketId: ticketId(),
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
    field("permit-expiry").textContent = `Valid until ${date(typed.message.deadline)}. Show this QR to the selected gate.`;
    return "Permit signed.";
  },
  async "check-in"() {
    const permit = readPermit(field("permit").value);
    saveOperation(permitKey(), permit);
    if (!account) await connect();
    if (account.toLowerCase() !== permit.gate.toLowerCase()) throw new Error("Connect the gate wallet authorized by this permit.");
    try {
      return finishAction("check-in", await send("check-in", permit));
    } catch (error) {
      field("gate-progress").textContent = "Entry still needs confirmation. Verify the receipt or request a fresh permit.";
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
    if (result) writeMessage(result, "success");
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

showView(viewFromHash() ?? "tickets");
for (const link of viewLinks) {
  link.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goTo(link.dataset.view);
  });
}
window.addEventListener("hashchange", () => {
  const name = viewFromHash();
  if (name || !location.hash) navigate(name ?? "tickets");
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
  field("ticket-result").hidden = true;
  pickEvent();
  navigate(view);
}));
tierPicker.addEventListener("change", () => {
  writeMessage();
  resetCategory();
  void showTier().catch(() => {});
});
ticketInput.addEventListener("input", () => { field("ticket-result").hidden = true; });
receiptInput.addEventListener("input", () => { field("receipt-result").hidden = true; });
field("gate-choice").addEventListener("change", (event) => { field("gate-wallet").value = event.target.value; });
field("invited-wallet").addEventListener("change", updateControls);
field("qr-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file) void run(async () => {
    if (file.size > 8_000_000) throw new Error("Choose a QR image smaller than 8 MB.");
    const { readQr } = await import("/qr.js");
    receivePermit(await readQr(file));
  });
});
for (const status of ["online", "offline"]) window.addEventListener(status, () => {
  updateControls();
  showPendingOperations();
  if (navigator.onLine) navigate(view);
});
window.addEventListener("storage", (event) => {
  if (isOperationKey(event.key)) showPendingOperations();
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
    void navigator.serviceWorker.register("/sw.js").then(async (registration) => {
      pushActive = Boolean(await registration.pushManager?.getSubscription());
      updateControls();
    }).catch(() => {});
  }
  const provider = getWallet();
  if (!provider || account) return;
  const [active] = await provider.request({ method: "eth_accounts" });
  if (active && !account && !busy) setAccount(active);
}).catch(() => {});
