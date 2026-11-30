const byId = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const ticket = params.get("ticket");
const view = document.body.dataset.view;

function syncProductNav() {
  const nav = document.querySelector(".app-nav");
  if (!nav) return;
  const primaryItems = [
    ["discover", "Find events", "/app#discover", "search"],
    ["browse", "Marketplace", "/market", "ticket"],
    ["my-tickets", "My tickets", "/app#my-tickets", "wallet"],
    ["receipts", "Receipts", "/app#receipts", "receipt"],
    ["docs", "Docs", "/docs", "book"],
  ];
  const currentPrimary = [...nav.querySelectorAll(".primary-links > a")].map(a => a.getAttribute("href"));
  if (currentPrimary.length === primaryItems.length && currentPrimary.every((href, i) => href === primaryItems[i][2])) return;

  const eventItems = [
    ["gate", "Gate", "/app#gate", "shield"],
    ["organizer", "Organizer", "/app#organizer", "sliders"],
  ];
  const marketItems = [
    ["sell", "Sell your ticket", "/market?view=sell", "coins"],
    ["activity", "My activity", "/market?view=activity", "clock"],
  ];
  const nestedListing = view === "detail" || view === "event";
  const svgIcon = name => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `/assets/icons.svg?v=3#${name}`);
    svg.append(use);
    return svg;
  };
  const buildLinks = items => items.map(([id, label, href, symbol]) => {
    const a = document.createElement("a");
    a.className = "app-tab";
    a.href = href;
    if (id === view) a.setAttribute("aria-current", "page");
    else if (id === "browse" && nestedListing) a.setAttribute("aria-current", "location");
    a.append(svgIcon(symbol), label);
    return a;
  });

  const primaryDesktop = document.createElement("div");
  primaryDesktop.className = "primary-links";
  primaryDesktop.append(...buildLinks(primaryItems));

  const toggle = document.createElement("button");
  toggle.className = "app-menu-toggle app-tab";
  toggle.type = "button";
  toggle.setAttribute("popovertarget", "product-menu");
  const desktopLabel = document.createElement("span");
  desktopLabel.className = "desktop-menu-label";
  desktopLabel.textContent = "More";
  const mobileLabel = document.createElement("span");
  mobileLabel.className = "mobile-menu-label";
  mobileLabel.textContent = "Menu";
  toggle.append(desktopLabel, mobileLabel, svgIcon("chevron"));

  const menu = document.createElement("div");
  menu.id = "product-menu";
  menu.className = "product-menu";
  menu.setAttribute("popover", "");
  const primaryMobile = document.createElement("div");
  primaryMobile.className = "mobile-primary-links";
  primaryMobile.append(...buildLinks(primaryItems));
  const eventHeading = document.createElement("p");
  eventHeading.className = "text-label";
  eventHeading.textContent = "Event operations";
  const marketHeading = document.createElement("p");
  marketHeading.className = "text-label";
  marketHeading.textContent = "Fan resale";
  menu.append(primaryMobile, eventHeading, ...buildLinks(eventItems), marketHeading, ...buildLinks(marketItems));

  nav.replaceChildren(primaryDesktop, toggle, menu);
}
syncProductNav();

const statusNames = { open: "Available", reserved: "Reserved for transfer", sent: "Seller marked ticket sent", received: "Buyer confirmed receipt", "payment-sent": "Buyer marked payment sent", paid: "Seller confirmed payment", withdrawn: "Listing closed" };
const keyName = "seatrelist:fan-access";
const sellForm = byId("sell-form");
const notice = byId("notice");
const pageUrl = id => "/market?ticket=" + encodeURIComponent(id);
const listingPath = id => "/listings/" + encodeURIComponent(id);
const money = item => new Intl.NumberFormat(undefined, { style: "currency", currency: item.currency }).format(Number(item.amount));
const eventTime = starts => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(starts);
const statusText = item => item.status === "open" && item.starts <= Date.now() ? "Event has started" : statusNames[item.status];

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function link(label, href, style = "text-link") {
  const a = node("a", label, style);
  a.href = href;
  return a;
}
function tell(element, message, error = false) {
  element.textContent = message;
  element.dataset.error = String(error);
}
function savedAccess() {
  try { return localStorage.getItem(keyName); } catch { return null; }
}
function access() {
  const saved = savedAccess();
  if (saved) return saved;
  const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
  try { localStorage.setItem(keyName, key); }
  catch { throw new Error("Enable browser storage so you can manage this listing or request."); }
  return key;
}
async function api(path, body, key = body === undefined ? savedAccess() : access()) {
  const headers = {};
  if (key) headers.Authorization = "Bearer " + key;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch("/market-api" + path, { method: body === undefined ? "GET" : "POST", headers, body: JSON.stringify(body), cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "The ticket service is unavailable. Please retry.");
  return data;
}
function run(control, task, output = notice) {
  if (control.disabled) return;
  control.disabled = true;
  tell(output, "");
  Promise.resolve().then(task).catch(error => tell(output, error.message, true)).finally(() => { control.disabled = false; });
}
function button(label, task, primary = false) {
  const b = node("button", label, "button " + (primary ? "button-primary" : "button-outline"));
  b.type = "button";
  b.addEventListener("click", () => run(b, task));
  return b;
}
function card(item) {
  const el = node("article", undefined, "market-card");
  const heading = node("h2");
  heading.append(link(item.name, pageUrl(item.id)));
  el.append(heading, node("p", eventTime(item.starts) + " · " + item.venue),
    node("p", item.category + " · " + money(item), "text-amount"),
    node("p", (item.role ? (item.role === "seller" ? "Your listing · " : "Your request · ") : "") + statusText(item), "muted"));
  return el;
}
async function receiptImage(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw new Error("Choose a JPEG, PNG or WebP receipt image under 12 MB.");
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("This receipt could not be opened. Choose another image."); });
  try {
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [.84, .65, .45]) {
      const jpeg = canvas.toDataURL("image/jpeg", quality).split(",")[1];
      if (jpeg.length <= 524288) return jpeg;
    }
    throw new Error("Crop the receipt to the event and price, then try again.");
  } finally { bitmap.close(); }
}
function initSell() {
  const fields = sellForm.elements;
  const id = crypto.randomUUID();
  byId("currencies").replaceChildren(...Intl.supportedValuesOf("currency").map(code => new Option(code)));
  fetch("/events").then(r => r.json()).then(data => {
    byId("events").replaceChildren(...data.officialListings.map(event => new Option(event.name)));
  }).catch(() => {});
  function methodChanged() {
    const checkout = fields.method.value === "checkout";
    for (const control of [fields.receipt, fields.payee, fields.paymentAccount]) {
      control.disabled = checkout;
      control.required = !checkout;
    }
    fields.checkout.disabled = !checkout;
    fields.checkout.required = checkout;
    byId("receipt-field").hidden = checkout;
    byId("checkout-field").hidden = !checkout;
  }
  fields.method.addEventListener("change", methodChanged);
  methodChanged();
  sellForm.addEventListener("submit", e => {
    e.preventDefault();
    run(sellForm.querySelector("button"), async () => {
      const data = Object.fromEntries(new FormData(sellForm));
      const payload = { id, name: data.name, starts: new Date(data.starts).getTime(), venue: data.venue,
        issuer: data.issuer, category: data.category, amount: data.amount, currency: data.currency, transferable: fields.transferable.checked };
      tell(byId("publish-status"), "Publishing your ticket…");
      if (data.method === "checkout") payload.checkout = data.checkout;
      else {
        payload.proof = await receiptImage(data.receipt);
        payload.payee = data.payee;
        payload.paymentAccount = data.paymentAccount;
      }
      const result = await api("/listings", payload);
      location.assign(pageUrl(result.id));
    }, byId("publish-status"));
  });
}
async function activity() {
  const result = await api("/activity");
  byId("activity-list").replaceChildren(...result.listings.map(card));
  if (!result.listings.length) byId("activity-list").append(node("p", "No listings or transfer requests on this device."), link("Sell your ticket", "/market?view=sell"));
}
byId("copy-access")?.addEventListener("click", e => run(e.currentTarget, async () => {
  await navigator.clipboard.writeText(access());
  tell(notice, "Private access code copied.");
}));
byId("restore-form")?.addEventListener("submit", e => {
  e.preventDefault();
  const form = e.currentTarget;
  run(form.querySelector("button"), async () => {
    const key = form.elements.code.value.trim();
    if (!/^[0-9a-f]{64}$/.test(key) || !(await api("/activity", undefined, key)).listings.length) throw new Error("No activity was found for this code.");
    if (savedAccess() && savedAccess() !== key && (await api("/activity")).listings.length &&
        !confirm("Switch activity on this device? Save your current private access code first.")) return;
    localStorage.setItem(keyName, key);
    form.reset();
    await activity();
    tell(notice, "Activity restored.");
  });
});

async function detail() {
  const item = await api(listingPath(ticket));
  document.title = item.name + " · SeatRelist";
  byId("heading").textContent = item.name;
  const box = node("article", undefined, "market-card");
  const fields = node("dl", undefined, "result-fields");
  for (const [label, value] of [["Event starts", eventTime(item.starts)], ["Venue", item.venue], ["Category / seat", item.category],
    ["Original price", money(item)], ["Issuer", item.issuer], ["Listing status", statusText(item)]]) fields.append(node("dt", label), node("dd", value));
  box.append(fields);
  const tools = node("div", undefined, "tool-actions");
  const seller = item.role === "seller";
  const selected = item.role === "recipient";
  const open = item.status === "open" && item.starts > Date.now();
  const mutate = async (action, data = {}) => {
    await api(listingPath(ticket) + "/" + action, { ...data, version: item.version });
    await detail();
    tell(notice, "Listing updated.");
  };
  if (item.checkout) {
    box.append(node("p", "Seller-provided Ticketmaster US resale listing. Check the seat, price, fees and availability at checkout."));
    if (open) {
      const external = link("Open Ticketmaster resale", item.checkout, "button button-primary");
      external.rel = "external noreferrer";
      tools.append(external);
    }
  } else {
    box.append(node("p", "The seller reports the price and transfers the ticket through " + item.issuer + ". Pay the seller directly after the ticket appears in your issuer account. SeatRelist records each party’s confirmation.", "muted"));
  }
  if (seller) {
    box.append(node("h2", "Manage your listing"));
    if (item.payout) {
      const preview = node("details");
      preview.append(node("summary", "Your payment details"),
        node("p", item.payout.payee + " · " + item.payout.account));
      box.append(preview);
    }
    if (open && !item.checkout) {
      box.append(node("p", item.requests.length ? "Select a recipient to reserve your ticket." : "No transfer requests yet. Check My activity for new requests."));
      for (const req of item.requests) box.append(button("Accept request from " + req.email, () => mutate("accept", { reference: req.reference })));
    }
    if (item.status === "reserved") {
      const email = item.requests.find(req => req.selected)?.email;
      box.append(node("p", "Use " + item.issuer + " to transfer this ticket to " + email + ". Mark it sent after the issuer accepts the transfer."));
      tools.append(button("Mark transfer sent", () => mutate("sent"), true));
    }
    if (item.status === "sent") box.append(node("p", "Waiting for the buyer to confirm the ticket appeared in their issuer account."));
    if (item.status === "received") box.append(node("p", "The buyer can now see your payment details. Check My activity for their payment update."));
    if (item.status === "payment-sent") {
      box.append(node("p", "Check your payment account for " + money(item) + " before closing this sale."));
      tools.append(button("Confirm payment received", () => {
        if (confirm("Have you received the full payment in your account?")) return mutate("paid");
      }, true));
    }
    if (["open", "reserved"].includes(item.status)) tools.append(button("Close listing", () => {
      if (confirm("Close this listing and stop accepting requests?")) return mutate("withdraw");
    }));
  } else if (selected) {
    box.append(node("p", item.status === "reserved" ? "The seller selected you. Check your issuer account for the ticket." :
      item.status === "sent" ? "Check that the correct ticket is in your issuer account before you confirm receipt." : "You confirmed receipt of this ticket."));
    if (item.status === "sent") tools.append(button("Confirm ticket received", () => {
      if (confirm("Has the correct ticket appeared in your account with the original issuer?")) return mutate("received");
    }, true));
  } else if (item.role === "requester") {
    box.append(node("p", open ? "Request sent. Check My activity to see whether the seller selects you." : "This ticket is no longer available to request."));
    tools.append(button("Remove my request", () => mutate("cancel-request")));
  } else if (open && !item.checkout) {
    const form = node("form", undefined, "market-search");
    const label = node("label", "Your email at the ticket issuer", "field");
    const input = node("input", undefined, "control");
    input.type = "email"; input.required = true; input.maxLength = 254; input.autocomplete = "email";
    label.append(input);
    const submit = node("button", "Request transfer", "button button-primary");
    form.append(label, submit);
    box.append(form, node("p", "Your email is shared with the seller so they can send the ticket through the issuer. Requesting is free.", "muted"));
    form.addEventListener("submit", e => { e.preventDefault(); run(submit, () => mutate("request", { email: input.value })); });
  }
  if (item.payout && selected) {
    const payment = node("dl", undefined, "result-fields");
    for (const [label, value] of [["Amount to send", money(item)], ["Account holder", item.payout.payee], ["Payment account", item.payout.account]]) {
      payment.append(node("dt", label), node("dd", value));
    }
    box.append(node("h2", "Pay the seller"), payment, node("p", "Send this amount using your bank or payment app. Mark it sent after your payment goes through.", "muted"));
    if (item.status === "received") tools.append(button("Mark payment sent", () => {
      if (confirm("Have you sent the full amount to the seller?")) return mutate("payment-sent");
    }, true));
    else box.append(node("p", "Waiting for the seller to confirm the funds arrived."));
  }
  if ((seller || selected) && item.status === "reserved") tools.append(button("Release reservation", () => {
    if (confirm("Release this reservation and reopen the listing?")) return mutate("release");
  }));
  if (item.canViewProof) tools.append(button("View private purchase receipt", async () => {
    const data = await api(listingPath(ticket) + "/proof");
    const img = node("img", undefined, "market-proof");
    img.alt = "Redacted purchase receipt supplied by the seller";
    img.src = "data:image/jpeg;base64," + data.jpeg;
    if (!box.querySelector(".market-proof")) box.append(img);
  }));
  if (open) tools.append(button("Copy public listing link", async () => {
    await navigator.clipboard.writeText(new URL(pageUrl(ticket), location.origin).href);
    tell(notice, "Public listing link copied.");
  }));
  tools.append(button("Refresh status", detail));
  box.append(tools);
  if (seller || selected || item.role === "requester") box.append(link("Manage in My activity", "/market?view=activity"));
  byId("detail").replaceChildren(box);
}

for (const time of document.querySelectorAll("time[datetime]")) time.textContent = eventTime(Date.parse(time.dateTime));
async function load() {
  if (view === "sell") initSell();
  if (view === "activity") await activity();
  if (view === "detail") await detail();
}
load().catch(error => tell(notice, error.message + " Reload the page to try again.", true));
window.addEventListener("pageshow", event => {
  if (event.persisted) location.reload();
});
