/* Interactive Docs behaviors: Settlement Flow Explorer, Desk Anatomy, Search Filter & Copy */

const FLOWS = {
  standby: {
    leftLabel: "/ Buyer mode",
    rightLabel: "/ Outcome & tier",
    left: [
      { id: "offline", label: "Offline · 0 buyer gas", sub: "EIP-3009 standby armed" },
      { id: "revoke", label: "Revoke before fill", sub: "Invalidate nonce on chain" },
    ],
    right: [
      { id: "general", label: "General · 2 tUSD8", sub: "Recorded Lantern Sessions · V3" },
      { id: "supporter", label: "Supporter · 3 tUSD8", sub: "2 seats · Face value" },
      { id: "fallback", label: "Expired / short funds", sub: "Safe manual fallback" },
    ],
    resolve(leftId, rightId) {
      const price = rightId === "supporter" ? "3 tUSD8" : "2 tUSD8";
      const tier = rightId === "supporter" ? "Supporter" : "General";
      if (leftId === "revoke") {
        return {
          startIcon: "/assets/usd8.png",
          endIcon: "/assets/seatrelist.svg?v=2",
          from: "Buyer wallet (on-chain)",
          to: "Authorization nonce invalidated",
          hops: [
            { pos: "pos-left", label: "revokeStandby" },
            { pos: "pos-right", label: "Event contract" },
          ],
          tags: [
            { text: "1 on-chain tx", tone: "accent" },
            { text: "revokeStandby(tierId, orderRef, nonce)", tone: "plain" },
            { text: "0 tUSD8 moved", tone: "plain" },
          ],
          steps: [
            ["Buyer wallet", "calls <code>revokeStandby</code> with saved order reference and scoped nonce."],
            ["Contract", "records the revocation. The worker discards the standby order."],
          ],
          note: "A confirmed revocation stops the authorization and keeps your place in line. Versions 3–5 also let you discard the order at the worker.",
          specHref: "#doc-standby",
          appHref: "/app?event=0xA5BD4905195F03fa060BADbE3daC6E5b5b85c4D9&tier=1#tickets",
        };
      }
      if (rightId === "fallback") {
        return {
          startIcon: "/assets/usd8.png",
          endIcon: "/assets/qday.svg",
          from: `Waitlist · ${tier}`,
          to: "Fallback manual offer reserved",
          hops: [
            { pos: "pos-left", label: "Simulation fails" },
            { pos: "pos-right", label: "Manual offer" },
          ],
          tags: [
            { text: "0 charges taken", tone: "warn" },
            { text: "reserveOffer(...)", tone: "plain" },
            { text: "Push alert sent", tone: "accent" },
          ],
          steps: [
            ["Queue worker", "simulates <code>reserveStandbyOffer</code> and detects expired signature or short tUSD8 balance."],
            ["Contract", "reserves a manual offer with its own deadline. If it expires, the next eligible buyer can receive an offer."],
          ],
          note: "A failed payment rolls back atomically—ticket ownership and balances remain untouched.",
          specHref: "#doc-standby",
          appHref: "/app?demo=standby#receipts",
        };
      }
      return {
        startIcon: "/assets/usd8.png",
        endIcon: "/assets/seatrelist.svg?v=2",
        from: `Buyer wallet · offline (${price})`,
        to: `Seller +${price} · Ticket moved`,
        hops: [
          { pos: "pos-a", label: "EIP-3009 auth" },
          { pos: "pos-b", label: "Queue worker" },
          { pos: "pos-c", label: "SeatRelist v3" },
        ],
        tags: [
          { text: "1 signature · 0 buyer gas", tone: "accent" },
          { text: "reserveStandbyOffer(...)", tone: "plain" },
          { text: `${tier} · ${price}`, tone: "plain" },
        ],
        steps: [
          ["Buyer wallet", `signs one scoped EIP-3009 permission for exact face value (<code>${price}</code>) and deadline.`],
          ["Queue worker", "pays tQDAY gas when a holder lists a seat and submits <code>reserveStandbyOffer</code>."],
          ["Event contract", `transfers <code>${price}</code> directly to the seller and moves ticket ownership in one tx.`],
        ],
        note: "The recorded Lantern Sessions V3 General fill settled in QDay Aevum block 4,420,007. The browser alert arrived while the buyer’s tabs were closed.",
        specHref: "#doc-standby",
        appHref: "/app?demo=standby#receipts",
      };
    },
  },

  manual: {
    leftLabel: "/ Checkout path",
    rightLabel: "/ Offer outcome",
    left: [
      { id: "direct", label: "Regular wallet", sub: "Approve + acceptOffer" },
      { id: "sponsored", label: "Gas-sponsored (v2)", sub: "Relayer pays tQDAY gas" },
    ],
    right: [
      { id: "accept", label: "Accepted in window", sub: "Direct seller payout" },
      { id: "expire", label: "Offer expires", sub: "Auto-reassigned FIFO" },
      { id: "cancel", label: "Event cancelled", sub: "Refund from escrow" },
    ],
    resolve(leftId, rightId) {
      if (rightId === "cancel") {
        return {
          startIcon: "/assets/seatrelist.svg?v=2",
          endIcon: "/assets/usd8.png",
          from: "V6 event escrow",
          to: "Current holder receives face value",
          hops: [
            { pos: "pos-left", label: "cancelEvent()" },
            { pos: "pos-right", label: "claimRefund()" },
          ],
          tags: [
            { text: "Funded at sale or import", tone: "accent" },
            { text: "claimRefund(ticketId)", tone: "plain" },
            { text: "Version 6", tone: "plain" },
          ],
          steps: [
            ["Escrow", "holds the buyer’s face-value payment at primary sale or the organizer’s face-value deposit at import."],
            ["Organizer", "can call <code>cancelEvent</code> on chain before the first check-in and before check-in closes."],
            ["Anyone", "can submit <code>claimRefund</code> after a confirmed cancellation. Escrow pays the current holder face value once."],
          ],
          note: "Resale pays the seller directly and passes the refund right to the new holder. For a change of date, check the organizer’s instructions for admission and refunds.",
          specHref: "#doc-cancellation",
          appHref: "/app#my-tickets",
        };
      }
      if (rightId === "expire") {
        return {
          startIcon: "/assets/qday.svg",
          endIcon: "/assets/seatrelist.svg?v=2",
          from: "Offer #1 expires",
          to: "Offer #2 reserved automatically",
          hops: [
            { pos: "pos-left", label: "Deadline passes" },
            { pos: "pos-right", label: "Next FIFO buyer" },
          ],
          tags: [
            { text: "0 cost to expired buyer", tone: "warn" },
            { text: "OfferUnavailable", tone: "plain" },
            { text: "No seller re-sign", tone: "accent" },
          ],
          steps: [
            ["Contract clock", "expires offer #1 automatically by block time; late calls revert with <code>OfferUnavailable</code>."],
            ["Queue worker", "reserves the same listing for the next eligible wallet without asking the seller to sign again."],
          ],
          note: "Measured at 3 seconds after expiry on QDay Aevum Testnet during the browser rehearsal.",
          specHref: "#doc-recovery",
          appHref: "/app?demo=second-offer#receipts",
        };
      }
      if (leftId === "sponsored") {
        return {
          startIcon: "/assets/usd8.png",
          endIcon: "/assets/seatrelist.svg?v=2",
          from: "Reserved buyer · 0 gas",
          to: "Relayer settles tUSD8 + seat",
          hops: [
            { pos: "pos-left", label: "ReceiveWithAuth" },
            { pos: "pos-right", label: "Gas relayer" },
          ],
          tags: [
            { text: "1 typed signature · 0 gas", tone: "accent" },
            { text: "acceptOfferWithAuthorization", tone: "plain" },
            { text: "2 transfer legs", tone: "plain" },
          ],
          steps: [
            ["Reserved buyer", "signs EIP-3009 <code>ReceiveWithAuthorization</code> bound to offer ID, seller, and price."],
            ["Relayer", "submits the transaction, pays tQDAY gas, and settles payment + ticket atomically."],
          ],
          note: "Reconciliation verifies both tUSD8 transfer legs in the same confirmed receipt.",
          specHref: "#doc-contract-ops",
          appHref: "/app?demo=resale#receipts",
        };
      }
      return {
        startIcon: "/assets/usd8.png",
        endIcon: "/assets/seatrelist.svg?v=2",
        from: "Reserved buyer wallet",
        to: "Seller paid · Holder v2",
        hops: [
          { pos: "pos-left", label: "ERC-20 approve" },
          { pos: "pos-right", label: "acceptOffer()" },
        ],
        tags: [
          { text: "Exact allowance", tone: "accent" },
          { text: "acceptOffer(ticketId, offerId)", tone: "plain" },
          { text: "Atomic handoff", tone: "plain" },
        ],
        steps: [
          ["Reserved buyer", "approves exact tUSD8 face value and executes <code>acceptOffer</code> before expiry."],
          ["Event contract", "sends 100% to the recorded holder, clears listing/offer, and increments <code>ownershipVersion</code>."],
        ],
        note: "Checkout stores transaction hashes locally so reloads can safely resume confirmation tracking.",
        specHref: "#doc-prepare",
        appHref: "/app?demo=resale#receipts",
      };
    },
  },

  door: {
    leftLabel: "/ Permit signer",
    rightLabel: "/ Gate status",
    left: [
      { id: "current", label: "Current holder", sub: "Valid ownershipVersion" },
      { id: "former", label: "Former holder", sub: "Stale permit after resale" },
    ],
    right: [
      { id: "active", label: "Active gate epoch", sub: "Admission window open" },
      { id: "revoked", label: "Revoked / re-enabled", sub: "Gate epoch advanced" },
    ],
    resolve(leftId, rightId) {
      if (leftId === "former" || rightId === "revoked") {
        const why = leftId === "former"
          ? "Ownership version incremented when ticket resold"
          : "Gate role epoch incremented when organizer revoked gate";
        return {
          startIcon: "/assets/seatrelist.svg?v=2",
          endIcon: "/assets/qday.svg",
          from: leftId === "former" ? "Former holder QR" : "Pre-revocation QR",
          to: "Rejected · InvalidCheckInPermit",
          hops: [
            { pos: "pos-left", label: "Gate scan" },
            { pos: "pos-right", label: "Revert check" },
          ],
          tags: [
            { text: "InvalidCheckInPermit", tone: "warn" },
            { text: "0 admission granted", tone: "plain" },
            { text: "EIP-712 verified", tone: "accent" },
          ],
          steps: [
            ["Gate wallet", "submits scanned EIP-712 permit payload to <code>checkIn</code>."],
            ["Event contract", `rejects immediately: ${why}.`],
          ],
          note: "Staff ask the current holder to sign a fresh short-lived QR permit for the active gate address.",
          specHref: "#doc-gate-permits",
          appHref: "/app#gate",
        };
      }
      return {
        startIcon: "/assets/seatrelist.svg?v=2",
        endIcon: "/assets/qday.svg",
        from: "Holder signs EIP-712 QR",
        to: "Confirmed single check-in",
        hops: [
          { pos: "pos-a", label: "QR permit" },
          { pos: "pos-b", label: "Gate wallet" },
          { pos: "pos-c", label: "checkIn()" },
        ],
        tags: [
          { text: "1 off-chain signature", tone: "accent" },
          { text: "checkIn(id, ver, holder, epoch, exp, sig)", tone: "plain" },
          { text: "One check-in per ticket", tone: "plain" },
        ],
        steps: [
          ["Current holder", "selects the enabled gate wallet and signs a short-lived EIP-712 QR permit."],
          ["Gate staff", "scans QR (or reads QR image / pastes JSON) and submits <code>checkIn</code> on chain."],
          ["Event contract", "verifies holder, version, gate epoch, and deadline, then marks the ticket used permanently."],
        ],
        note: "Follow the venue’s ID and entry rules before confirming check-in. A repeat check-in during the window returns AlreadyCheckedIn.",
        specHref: "#doc-gate-permits",
        appHref: "/app?demo=check-in#receipts",
      };
    },
  },

  mcp: {
    leftLabel: "/ MCP client auth",
    rightLabel: "/ Budget check",
    left: [
      { id: "siwe", label: "Wallet-aware client", sub: "SIWE Bearer attached" },
      { id: "anon", label: "Anonymous client", sub: "Zero credentials stored" },
    ],
    right: [
      { id: "within", label: "Within 0.01 test tUSD8 cap", sub: "Draft + reviewUrl ready" },
      { id: "over", label: "1 unit below price", sub: "Blocked before signing" },
    ],
    resolve(leftId, rightId) {
      if (rightId === "over") {
        return {
          startIcon: "/assets/hermes-agent.png",
          endIcon: "/assets/seatrelist.svg?v=2",
          from: "Agent maxPrice · 0.009999",
          to: "Rejected before wallet prompt",
          hops: [
            { pos: "pos-left", label: "Contract read" },
            { pos: "pos-right", label: "Price guard" },
          ],
          tags: [
            { text: "Over budget rejected", tone: "warn" },
            { text: "0 signatures asked", tone: "accent" },
            { text: "On-chain price verified", tone: "plain" },
          ],
          steps: [
            ["MCP server", "reads the six-decimal category price from the registered V6 event contract."],
            ["Price check", "rejects a request with a budget even one base unit below the fixed category price."],
          ],
          note: "Event names and descriptions are display data; payment recipient and token are locked to the registered event & official tUSD8.",
          specHref: "#doc-mcp",
          appHref: "/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets",
        };
      }
      if (leftId === "anon") {
        return {
          startIcon: "/assets/hermes-agent.png",
          endIcon: "/assets/seatrelist.svg?v=2",
          from: "Anonymous MCP client",
          to: "Scoped review link handed to human",
          hops: [
            { pos: "pos-left", label: "search_testnet_events" },
            { pos: "pos-right", label: "wallet_required link" },
          ],
          tags: [
            { text: "Buyer holds wallet key", tone: "accent" },
            { text: "POST /mcp", tone: "plain" },
            { text: "Human signs in browser", tone: "plain" },
          ],
          steps: [
            ["Agent", "calls <code>search_testnet_events</code> and <code>prepare_standby_authorization</code> without an entry ID."],
            ["MCP server", "returns a <code>wallet_required</code> same-origin review link pre-scoped to event, category, price cap, and deadline."],
            ["Buyer", "opens the review link and signs in, joins the waitlist and approves payment in their own wallet."],
          ],
          note: "Agents can never submit arbitrary calldata, pick custom payees, or sign on behalf of the buyer.",
          specHref: "#doc-mcp",
          appHref: "/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets",
        };
      }
      return {
        startIcon: "/assets/hermes-agent.png",
        endIcon: "/assets/seatrelist.svg?v=2",
        from: "Wallet-aware MCP client",
        to: "Buyer approves one Standby ticket",
        hops: [
          { pos: "pos-a", label: "join_waitlist" },
          { pos: "pos-b", label: "Request draft" },
          { pos: "pos-c", label: "Wallet review" },
        ],
        tags: [
          { text: "Streamable HTTP /mcp", tone: "accent" },
          { text: "Buyer signs payment", tone: "plain" },
          { text: "0.01 test tUSD8", tone: "plain" },
        ],
        steps: [
          ["MCP client", "reads the price via <code>search_testnet_events</code>. The buyer signs their on-chain waitlist entry in the ticket desk."],
          ["MCP server", "prepares a one-ticket draft for the buyer’s deadline, at or before resale closes. A registered agent can sign a separate <code>AgentStandbyRequest</code>."],
          ["Buyer wallet", "reviews the category, exact price and deadline, then signs one EIP-3009 payment authorization."],
        ],
        note: "The buyer can close the app. The purchase can complete when their entry is eligible, the permission is active and the wallet has enough funds. The recorded V6 receipt links the agent’s request and the buyer’s payment authorization.",
        specHref: "#doc-mcp",
        appHref: "/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts",
      };
    },
  },
};

function initFlowExplorer() {
  const root = document.getElementById("flow-explorer");
  if (!root) return;
  const tabs = [...root.querySelectorAll("[data-flow-mode]")];
  const leftLabel = document.getElementById("flow-left-label");
  const rightLabel = document.getElementById("flow-right-label");
  const leftContainer = document.getElementById("flow-left-options");
  const rightContainer = document.getElementById("flow-right-options");
  const canvas = document.getElementById("flow-canvas");
  const startImg = document.querySelector("#flow-start-badge img");
  const endImg = document.querySelector("#flow-end-badge img");
  const hopsContainer = document.getElementById("flow-hops");
  const fromLabel = document.getElementById("flow-from-label");
  const toLabel = document.getElementById("flow-to-label");
  const tagsContainer = document.getElementById("flow-tags");
  const stepsContainer = document.getElementById("flow-steps");
  const noteEl = document.getElementById("flow-note");
  const specLink = document.getElementById("flow-spec-link");
  const appLink = document.getElementById("flow-app-link");

  let mode = "standby";
  let leftChoice = FLOWS[mode].left[0].id;
  let rightChoice = FLOWS[mode].right[0].id;

  function renderBank(container, items, current, onPick) {
    container.replaceChildren(...items.map((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "flow-option";
      btn.setAttribute("aria-pressed", String(item.id === current));
      const dot = document.createElement("span");
      dot.className = "flow-dot";
      dot.setAttribute("aria-hidden", "true");
      const wrap = document.createElement("span");
      const strong = document.createElement("span");
      strong.textContent = item.label;
      const small = document.createElement("small");
      small.textContent = item.sub;
      wrap.append(strong, small);
      btn.append(dot, wrap);
      btn.addEventListener("click", () => onPick(item.id));
      return btn;
    }));
  }

  function render() {
    const flow = FLOWS[mode];
    for (const tab of tabs) tab.setAttribute("aria-selected", String(tab.dataset.flowMode === mode));
    leftLabel.textContent = flow.leftLabel;
    rightLabel.textContent = flow.rightLabel;
    renderBank(leftContainer, flow.left, leftChoice, (id) => {
      leftChoice = id;
      render();
    });
    renderBank(rightContainer, flow.right, rightChoice, (id) => {
      rightChoice = id;
      render();
    });

    const data = flow.resolve(leftChoice, rightChoice);
    startImg.src = data.startIcon;
    endImg.src = data.endIcon;
    fromLabel.textContent = data.from;
    toLabel.textContent = data.to;

    // Sync rail sockets & semantic tone, and retrigger crisp rail draw animation (zero inline styles)
    canvas.dataset.hops = String(data.hops.length);
    canvas.dataset.tone = data.tags.some((tag) => tag.tone === "warn") ? "warn" : "active";
    delete canvas.dataset.anim;
    void canvas.offsetWidth;
    canvas.dataset.anim = "pulse";

    hopsContainer.replaceChildren(...data.hops.map((hop, index) => {
      const chip = document.createElement("span");
      chip.className = `flow-hop ${hop.pos}`;
      const num = document.createElement("span");
      num.className = "flow-hop-num";
      num.textContent = String(index + 1);
      const text = document.createElement("span");
      text.textContent = hop.label;
      chip.append(num, text);
      return chip;
    }));

    tagsContainer.replaceChildren(...data.tags.map((tag) => {
      const el = document.createElement("span");
      el.className = tag.tone === "accent"
        ? "flow-tag flow-tag-accent"
        : tag.tone === "warn"
          ? "flow-tag flow-tag-warn"
          : "flow-tag";
      el.textContent = tag.text;
      return el;
    }));

    stepsContainer.replaceChildren(...data.steps.map(([actor, html]) => {
      const li = document.createElement("li");
      const strong = document.createElement("strong");
      strong.textContent = `${actor}:`;
      const desc = document.createElement("span");
      // Safe static author content with inline <code> markers parsed cleanly without raw HTML injection risk
      const parts = html.split(/(<code>.*?<\/code>)/g);
      for (const part of parts) {
        if (part.startsWith("<code>") && part.endsWith("</code>")) {
          const code = document.createElement("code");
          code.textContent = part.slice(6, -7);
          desc.append(code);
        } else if (part) {
          desc.append(document.createTextNode(part));
        }
      }
      li.append(strong, desc);
      return li;
    }));

    noteEl.textContent = data.note;
    specLink.href = data.specHref;
    appLink.href = data.appHref;
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      mode = tab.dataset.flowMode;
      leftChoice = FLOWS[mode].left[0].id;
      rightChoice = FLOWS[mode].right[0].id;
      render();
    });
  }

  render();
}

function initAnatomy() {
  const root = document.getElementById("desk-anatomy");
  if (!root) return;
  const pins = [...root.querySelectorAll("[data-pin]")];
  const rows = [...root.querySelectorAll("[data-key]")];

  function highlight(id) {
    for (const pin of pins) pin.classList.toggle("is-lit", pin.dataset.pin === id);
    for (const row of rows) row.classList.toggle("is-lit", row.dataset.key === id);
  }

  for (const pin of pins) {
    const id = pin.dataset.pin;
    pin.addEventListener("mouseenter", () => highlight(id));
    pin.addEventListener("mouseleave", () => highlight(null));
    pin.addEventListener("focus", () => highlight(id));
    pin.addEventListener("blur", () => highlight(null));
    pin.addEventListener("click", () => {
      const target = rows.find((row) => row.dataset.key === id);
      if (target) location.hash = target.getAttribute("href");
    });
  }
  for (const row of rows) {
    const id = row.dataset.key;
    row.addEventListener("mouseenter", () => highlight(id));
    row.addEventListener("mouseleave", () => highlight(null));
    row.addEventListener("focus", () => highlight(id));
    row.addEventListener("blur", () => highlight(null));
  }
}

function initReader() {
  const filterInput = document.getElementById("docs-filter");
  const filterCount = document.getElementById("docs-filter-count");
  const emptyState = document.getElementById("docs-filter-empty");
  const articles = [...document.querySelectorAll(".doc-article")];
  const subs = [...document.querySelectorAll(".doc-sub")];
  const sidebarLinks = [...document.querySelectorAll(".reader-link")];

  function applyFilter() {
    const q = (filterInput?.value ?? "").trim().toLowerCase();
    let visibleSubs = 0;

    for (const sub of subs) {
      const match = !q || sub.textContent.toLowerCase().includes(q);
      sub.hidden = !match;
      if (match) visibleSubs++;
    }
    for (const article of articles) {
      const hasVisible = [...article.querySelectorAll(".doc-sub")].some((sub) => !sub.hidden);
      const headMatches = q && article.querySelector(".doc-article-head")?.textContent.toLowerCase().includes(q);
      if (headMatches && !hasVisible) {
        for (const sub of article.querySelectorAll(".doc-sub")) {
          sub.hidden = false;
          visibleSubs++;
        }
      }
      article.hidden = !([...article.querySelectorAll(".doc-sub")].some((sub) => !sub.hidden));
    }
    for (const link of sidebarLinks) {
      const id = link.getAttribute("href")?.slice(1);
      const target = id ? document.getElementById(id) : null;
      link.hidden = Boolean(target?.hidden);
    }
    if (emptyState) emptyState.hidden = visibleSubs > 0;
    if (filterCount) {
      filterCount.textContent = q
        ? `${visibleSubs} matching ${visibleSubs === 1 ? "section" : "sections"}`
        : `${subs.length} reference sections`;
    }
  }

  filterInput?.addEventListener("input", applyFilter);
  applyFilter();

  // Active section highlight in sidebar
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = entry.target.id;
        for (const link of sidebarLinks) {
          if (link.getAttribute("href") === `#${id}`) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        }
      }
    }, { rootMargin: "-20% 0px -65% 0px", threshold: 0 });
    for (const sub of subs) observer.observe(sub);
  }

  // Copy code blocks
  for (const button of document.querySelectorAll("[data-copy-code]")) {
    button.addEventListener("click", async () => {
      const code = button.closest(".doc-code")?.querySelector("pre code")?.textContent ?? "";
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        const original = button.textContent;
        button.textContent = "Copied";
        setTimeout(() => { button.textContent = original; }, 1600);
      } catch {}
    });
  }

  // Copy full chapter as clean Markdown
  for (const button of document.querySelectorAll("[data-copy-article]")) {
    button.addEventListener("click", async () => {
      const article = document.getElementById(button.dataset.copyArticle);
      if (!article) return;
      const lines = [];
      const h2 = article.querySelector("h2")?.textContent?.trim();
      const summary = article.querySelector(".doc-summary")?.textContent?.trim();
      if (h2) lines.push(`# ${h2}`, "");
      if (summary) lines.push(summary, "");
      for (const sub of article.querySelectorAll(".doc-sub")) {
        const h3 = sub.querySelector("h3")?.textContent?.trim();
        if (h3) lines.push(`## ${h3}`, "");
        for (const child of sub.children) {
          if (child.tagName === "P") lines.push(child.textContent.trim(), "");
          else if (child.tagName === "UL" || child.tagName === "OL") {
            [...child.children].forEach((li, i) => {
              const prefix = child.tagName === "OL" ? `${i + 1}. ` : "- ";
              lines.push(`${prefix}${li.textContent.trim()}`);
            });
            lines.push("");
          } else if (child.classList.contains("doc-code")) {
            const text = child.querySelector("pre code")?.textContent ?? "";
            lines.push("```", text.trim(), "```", "");
          } else if (child.classList.contains("doc-table-wrap")) {
            const rows = [...child.querySelectorAll("tr")];
            rows.forEach((tr, idx) => {
              const cells = [...tr.children].map((td) => td.textContent.trim().replace(/\s+/g, " "));
              lines.push(`| ${cells.join(" | ")} |`);
              if (idx === 0) lines.push(`| ${cells.map(() => "---").join(" | ")} |`);
            });
            lines.push("");
          }
        }
      }
      try {
        await navigator.clipboard.writeText(lines.join("\n").trim());
        const label = button.querySelector("span");
        if (label) {
          const prev = label.textContent;
          label.textContent = "Copied";
          setTimeout(() => { label.textContent = prev; }, 1600);
        }
      } catch {}
    });
  }
}

// Header search: every reference section, opened with Ctrl K, Cmd K or "/".
function initSearch() {
  const dialog = document.getElementById("docs-search");
  const opener = document.querySelector("[data-docs-search]");
  if (!dialog || !opener) return;
  const input = document.getElementById("docs-search-input");
  const list = document.getElementById("docs-search-results");
  const empty = document.getElementById("docs-search-empty");
  const filter = document.getElementById("docs-filter");
  const plain = (text) => text.replace(/\s+/g, " ").trim();
  const sections = [...document.querySelectorAll(".doc-sub")].map((section) => {
    const heading = section.querySelector("h3");
    // The sidebar names sections by topic; their headings can read differently, so the heading stays in the searched text.
    const title = plain((document.querySelector(`.reader-link[href="#${section.id}"]`) ?? heading).textContent);
    const body = plain([...section.children].map((child) => child.innerText ?? child.textContent).join(" "));
    const chapter = plain(section.closest(".doc-article").querySelector(".docs-kicker").textContent).replace(/^\/\s*/, "");
    return { section, heading, title, body, chapter, searchable: `${title} ${chapter} ${body}`.toLowerCase() };
  });
  let options = [];
  let active = 0;

  if (/Mac|iPhone|iPad/.test(navigator.platform)) {
    for (const key of document.querySelectorAll("[data-modifier-key]")) key.textContent = "⌘";
  }

  function highlighted(text, terms) {
    const fragment = document.createDocumentFragment();
    const pattern = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    for (const [index, part] of (pattern ? text.split(new RegExp(`(${pattern})`, "gi")) : [text]).entries()) {
      if (index % 2) {
        const mark = document.createElement("mark");
        mark.textContent = part;
        fragment.append(mark);
      } else fragment.append(part);
    }
    return fragment;
  }

  function excerpt(body, terms) {
    const found = terms.map((term) => body.toLowerCase().indexOf(term)).filter((index) => index >= 0);
    const start = found.length ? Math.max(0, Math.min(...found) - 36) : 0;
    const from = start ? body.indexOf(" ", start) + 1 : 0;
    return `${from ? "… " : ""}${body.slice(from, from + 130)}${body.length > from + 130 ? "…" : ""}`;
  }

  function setActive(index) {
    active = index;
    options.forEach((option, position) => option.setAttribute("aria-selected", String(position === index)));
    if (options[index]) input.setAttribute("aria-activedescendant", options[index].id);
    else input.removeAttribute("aria-activedescendant");
  }

  function go({ section, heading }) {
    dialog.close();
    if (section.hidden && filter) {
      filter.value = "";
      filter.dispatchEvent(new Event("input"));
    }
    if (location.hash === `#${section.id}`) section.scrollIntoView();
    else location.hash = section.id;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  function render() {
    const query = plain(input.value).toLowerCase();
    const terms = query ? query.split(" ") : [];
    // Sections whose name carries more of the query come first.
    const rank = ({ title }) => {
      const name = title.toLowerCase();
      return name.startsWith(query) ? -1 : terms.filter((term) => !name.includes(term)).length;
    };
    const matches = sections.filter(({ searchable }) => terms.every((term) => searchable.includes(term)));
    if (terms.length) matches.sort((a, b) => rank(a) - rank(b));
    let chapter;
    options = [];
    list.replaceChildren(...matches.flatMap((entry) => {
      const option = document.createElement("div");
      option.className = "docs-search-option";
      option.id = `docs-search-option-${entry.section.id}`;
      option.setAttribute("role", "option");
      const title = document.createElement("strong");
      title.append(highlighted(entry.title, terms));
      option.append(title);
      if (terms.length) {
        const context = document.createElement("span");
        context.className = "docs-search-chapter";
        context.textContent = entry.chapter;
        const text = document.createElement("span");
        text.className = "docs-search-excerpt";
        text.append(highlighted(excerpt(entry.body, terms), terms));
        option.append(context, text);
      }
      const position = options.push(option) - 1;
      option.addEventListener("click", () => go(entry));
      option.addEventListener("pointermove", () => { if (active !== position) setActive(position); });
      if (terms.length || entry.chapter === chapter) return [option];
      chapter = entry.chapter;
      const label = document.createElement("p");
      label.className = "docs-search-group";
      label.setAttribute("role", "presentation");
      label.textContent = chapter;
      return [label, option];
    }));
    list.hidden = !matches.length;
    list.scrollTop = 0;
    empty.textContent = matches.length ? "" : `No sections match “${plain(input.value)}”.`;
    setActive(matches.length ? 0 : -1);
  }

  function open() {
    if (dialog.open) return;
    input.value = "";
    render();
    dialog.showModal();
    input.focus();
  }

  opener.addEventListener("click", open);
  input.addEventListener("input", render);
  input.addEventListener("keydown", (event) => {
    if (event.isComposing || !options.length) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      setActive((active + step + options.length) % options.length);
      options[active].scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      options[active].click();
    }
  });
  dialog.querySelector(".docs-search-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  addEventListener("keydown", (event) => {
    const shortcut = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k";
    const typing = event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]");
    const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !typing;
    if (!shortcut && !slash) return;
    if (document.querySelector("dialog[open]:not(#docs-search)")) return;
    event.preventDefault();
    if (shortcut && dialog.open) dialog.close();
    else open();
  });
}

// Code blocks that scroll must be reachable from the keyboard.
function makeWideCodeFocusable() {
  for (const pre of document.querySelectorAll(".doc-code pre")) {
    if (pre.scrollWidth > pre.clientWidth + 1 || pre.scrollHeight > pre.clientHeight + 1) {
      pre.tabIndex = 0;
      pre.setAttribute("aria-label", "Code sample, scrollable");
    } else {
      pre.removeAttribute("tabindex");
      pre.removeAttribute("aria-label");
    }
  }
}

// Phones stack table rows, which hides the header row; keep the third column's name next to its value.
function labelStackedTableCells() {
  for (const table of document.querySelectorAll(".doc-table")) {
    const headers = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    for (const row of table.querySelectorAll("tbody tr")) {
      [...row.cells].forEach((cell, index) => {
        if (index >= 2 && headers[index]) cell.dataset.label = headers[index];
      });
    }
  }
}

labelStackedTableCells();
initFlowExplorer();
initAnatomy();
initReader();
initSearch();
makeWideCodeFocusable();
document.fonts?.ready.then(makeWideCodeFocusable);
addEventListener("resize", makeWideCodeFocusable, { passive: true });
