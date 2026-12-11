// Plain-word help for people who have never used crypto.
//
//   <button type="button" class="term" data-term="tusd8">tUSD8</button>   a word with a dotted underline
//   <button type="button" class="hint" data-term="face-value"></button>    a small (?) next to a label
//   <button type="button" class="hint" data-hint="Any short note."></button>
//   <button type="button" data-glossary-open>Plain-word guide</button>     opens every term in one list
//
// Each answer leads with everyday words and ends with the technical note, so the detail stays for readers who want it.
// Hover or focus shows the bubble; a tap pins it on touch screens; Escape or a tap elsewhere closes it.
// Scripts that render later can call window.seatHints.button("term-id") for a ready (?) button.
(() => {
  const TERMS = {
    "tusd8": { term: "tUSD8", plain: "Test dollars. Every price on SeatRelist is in tUSD8, the practice version of the USD8 digital dollar. On the testnet it is free and has no value.", tech: "An ERC-20 token with 6 decimals on QDay Aevum Testnet. It supports signed payments (EIP-3009), which is how SeatRelist can pay for you without a gas token." },
    "tqday": { term: "tQDAY (gas token)", plain: "The network charges a small fee in tQDAY to record an action. In sponsored checkout, a sponsor pays this fee.", tech: "The native coin of QDay Aevum Testnet, used for gas." },
    "gas": { term: "Network fee (gas)", plain: "The network charges this fee to record an action. The wallet that sends the transaction pays it in tQDAY.", tech: "The queue operator sends Standby purchases. A buyer’s wallet or a relayer sends manual checkout transactions." },
    "face-value": { term: "Face value", plain: "Face value is the fixed ticket price for this category. The seller receives that price when the resale settles.", tech: "The event contract stores each category’s price. listForResale has no price input, so markup is impossible." },
    "waitlist": { term: "Face-value waitlist", plain: "A free line for a sold-out category. When someone returns a ticket, the first eligible fan in line can buy it at face value. You sign to join for free.", tech: "On newer events the contract enforces confirmed queue order among entries eligible for each listing." },
    "standby": { term: "Auto-buy (Standby)", plain: "Allow one ticket in this category at its fixed price until the time shown. You can close the app. The purchase can complete while the permission is active and you have enough balance.", tech: "An EIP-3009 ReceiveWithAuthorization on tUSD8, bound to the category and event contract. The queue operator submits it with the purchase." },
    "returned-seats": { term: "Returned seats", plain: "Tickets that holders list for resale. The next eligible fan in line can pay face value. The seller gets paid as the ticket moves." },
    "offer": { term: "Offer", plain: "Your turn to buy a returned ticket. It is held for you until the deadline shown. If it expires, you pay nothing and the ticket can go to the next eligible fan." },
    "signature": { term: "Signature", plain: "Approving a message in your wallet. It’s free, sends nothing to the network and proves it’s you, like signing a form.", tech: "A signed message, often EIP-712 typed data. It is not a transaction, so it needs no gas." },
    "transaction": { term: "Transaction", plain: "An action written to the network’s public record, such as paying or moving a ticket. Sending one costs a network fee.", tech: "Its sender pays gas in tQDAY. SeatRelist sends them for you." },
    "testnet": { term: "Testnet", plain: "A practice network. Its tokens are free and worth nothing, so you can try everything safely.", tech: "QDay Aevum Testnet, chain ID 44005." },
    "demo-wallet": { term: "Demo wallet", plain: "A testnet wallet that SeatRelist creates in this browser. Return to this browser profile to open your demo ticket again. Forgetting the wallet removes its signing key from this browser.", tech: "A local private key in localStorage. The demo wallet signs approvals and the faucet sends 0.01 test tUSD8." },
    "faucet": { term: "Faucet", plain: "A service that hands out free test tokens. SeatRelist’s faucet sends 0.01 test tUSD8 to a fresh demo wallet. Visitors on the same network address share the limit.", tech: "By default, the faucet funds up to three fresh wallets per network address in 24 hours." },
    "locked-ticket": { term: "Locked ticket", plain: "Your ticket is a token in your wallet. It can’t be sent or sold anywhere else, only passed to the waitlist at face value. That is what stops scalping.", tech: "An ERC-721 token with the ERC-5192 lock: transfer and approve always revert." },
    "event-contract": { term: "Event contract", plain: "The program on the network that runs this event. It holds the rules for price, the line, payouts and check-in, and nobody can bend them, not even SeatRelist.", tech: "One contract per event, source-verified on the Aevum explorer." },
    "escrow": { term: "Escrow", plain: "The event contract holds payments from first sales and deposits for imported tickets. After a confirmed cancellation, each current holder can claim face value from escrow.", tech: "For active V6 events, proceeds can be released to the treasury when check-in closes." },
    "queue-worker": { term: "Queue worker", plain: "SeatRelist’s helper that watches the line and sends the purchase when your turn comes. It can only follow the contract’s rules: it can’t change the price or who is next.", tech: "The event’s registered queue operator. It sleeps when nobody uses the event and wakes when someone opens it." },
    "block": { term: "Block", plain: "A page in the network’s public record. A block number tells anyone exactly when something happened." },
    "explorer": { term: "Block explorer", plain: "A public website that shows every transaction and wallet. Our proof links open it, so you can check things yourself.", tech: "explorer-test.qday.info for QDay Aevum Testnet." },
    "receipt": { term: "Receipt", plain: "A page that reads one purchase straight from the network: who paid, who was paid and which ticket moved. Nobody can edit it." },
    "agent": { term: "AI agent", plain: "Software that can shop for you. On SeatRelist it can find an event and prepare the order, but you approve the payment yourself, and the receipt names the agent.", tech: "Agents are registered on chain (Agent Checkout). Their signed request is checked against the registry." },
    "verify": { term: "Verify", plain: "Checks that the named agent signed the ticket request. Anyone can review the signed request and the buyer’s separate payment and ticket transfer in the receipt.", tech: "Recovers the request signer and compares it with the agent’s registered signing key at the review block." },
    "mcp": { term: "MCP", plain: "A standard way to plug tools into AI assistants. Add SeatRelist’s MCP address and your assistant can search events and prepare an order for you to sign.", tech: "Model Context Protocol over Streamable HTTP." },
    "eth-call": { term: "Dry run (eth_call)", plain: "Asks the network “what would happen if…?” without sending anything or spending any money. The answer comes from the real, live contract.", tech: "eth_call at the latest block. Nothing is signed and nothing is sent." },
    "check-in-pass": { term: "Check-in pass", plain: "A fresh signature from the ticket’s current holder that the gate checks. After a resale, the old holder’s pass stops working.", tech: "An EIP-712 permit. The contract checks the signature, the holder version and the deadline before recording a check-in." },
    "holder-version": { term: "Holder version", plain: "A counter that goes up by one each time the ticket changes hands. A check-in pass made before a resale carries the old number, so the gate turns it away.", tech: "ownershipVersion in the event contract. Every resale increments it, and EIP-712 check-in permits must match it." },
    "aevum": { term: "QDay Aevum", plain: "The blockchain network SeatRelist runs on. Its testnet is the practice version used for this demo.", tech: "QDay Aevum Testnet, chain ID 44005, RPC rpc-test.qday.info." },
    "markup": { term: "0% markup", plain: "The buyer pays the fixed category price and the seller receives that price. SeatRelist takes no resale fee.", tech: "The wallet that lists the ticket pays the listing’s network fee." },
    "tx-count": { term: "Transactions sent", plain: "How many transactions this wallet has sent by itself. It stays at 0 here: SeatRelist sends them for you, so you never need a gas token.", tech: "The wallet’s nonce on QDay Aevum Testnet." },
    "wallet": { term: "Wallet", plain: "An app that holds your crypto and your tickets, and asks you to approve every action.", tech: "For example MetaMask or Rabby in your browser." },
    "categories": { term: "Ticket categories", plain: "Each category has its own price and seats. When one sells out you can still join its waitlist. Some categories can buy for you automatically (auto-buy); others send you an offer to accept." },
  };

  // The questions people ask first, answered in the same order as the terms: everyday words, then the detail.
  const QUESTIONS = [
    { q: "Is this real money?", plain: "No. SeatRelist runs on a test network and every price is in tUSD8, free test dollars with no value. Nothing here can cost you real money.", tech: "QDay Aevum Testnet, chain 44005. tUSD8 is a test ERC-20 token with 6 decimals." },
    { q: "Do I need a wallet?", plain: "You can verify a resale, open the replay or use the scalper lab without a wallet. To buy a ticket, connect a testnet wallet or choose “No wallet? Try a demo wallet”. SeatRelist creates a wallet in this browser and requests 0.01 test tUSD8.", tech: "Visitors on the same network address share the faucet limit. The default is three grants per network address in 24 hours." },
    { q: "Can someone resell my seat for more?", plain: "Resale uses the fixed price for the ticket’s category. The seller receives that price when the ticket moves.", tech: "listForResale takes no price, and the contract pays the seller the category price in the transaction that moves the ticket. On version 5 and 6 tickets are locked tokens (ERC-5192), so transfer and approve revert." },
    { q: "What happens after I join the waitlist?", plain: "You get a place in line. The first eligible fan in line can buy a returned seat with a manual offer or with Standby auto-buy. If a manual offer expires, the fan pays nothing and the seat can go to the next eligible fan.", tech: "On version 6 the event contract offers returned tickets in confirmed queue order, based on eligibility for each listing." },
    { q: "Do I pay a network fee?", plain: "Usually not. With gas-free checkout you only sign the tUSD8 payment and SeatRelist pays the fee.", tech: "When the event has a funded relayer: buying on version 5 and 6 events, and accepting a resale offer on version 2 and later. Otherwise you need a little tQDAY." },
    { q: "How do I sell a ticket I can’t use?", plain: "In My tickets, choose List for resale. You receive the category price if the ticket sells. You can withdraw it while resale is open and no buyer has a reserved offer. If you still hold the ticket when resale closes and the event goes ahead, you can use it at check-in." },
    { q: "How does the gate check my ticket?", plain: "Your QR is a free check-in pass you sign for one gate. The contract checks that you still hold the ticket, that the pass has not expired and that the ticket has not been used. A pass for a ticket you later sell stops working.", tech: "An EIP-712 permit scoped to the event, ticket, holder version, gate, gate epoch and deadline." },
  ];

  function techNote(text) {
    const tech = document.createElement("p");
    tech.className = "hint-tech";
    const label = document.createElement("span");
    label.textContent = "Technically";
    tech.append(label, text);
    return tech;
  }

  const icon = '<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg?v=5#help"></use></svg>';
  let bubble;
  let trigger;
  let pinned = false;
  let showTimer;
  let hideTimer;

  function content(el) {
    const entry = el.dataset.term && TERMS[el.dataset.term];
    const fragment = document.createDocumentFragment();
    if (entry) {
      const title = document.createElement("strong");
      title.textContent = entry.term;
      const plain = document.createElement("p");
      plain.textContent = entry.plain;
      fragment.append(title, plain);
      if (entry.tech) fragment.append(techNote(entry.tech));
      const more = document.createElement("button");
      more.type = "button";
      more.className = "hint-more";
      more.dataset.glossaryOpen = el.dataset.term;
      more.textContent = "All plain-word answers";
      fragment.append(more);
    } else {
      const note = document.createElement("p");
      note.textContent = el.dataset.hint ?? "";
      fragment.append(note);
    }
    return fragment;
  }

  function ensureBubble() {
    if (bubble) return bubble;
    bubble = document.createElement("div");
    bubble.id = "hint-bubble";
    bubble.className = "hint-bubble";
    bubble.setAttribute("role", "tooltip");
    bubble.hidden = true;
    bubble.addEventListener("pointerenter", () => clearTimeout(hideTimer));
    bubble.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse" && !pinned) scheduleHide(); });
    document.body.append(bubble);
    return bubble;
  }

  function place() {
    if (!trigger || !bubble || bubble.hidden) return;
    const gap = 8;
    const margin = 12;
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - margin * 2);
    bubble.style.width = `${width}px`;
    const height = bubble.offsetHeight;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    const below = rect.bottom + gap;
    const above = rect.top - gap - height;
    const top = below + height > window.innerHeight - margin && above > margin ? above : below;
    bubble.dataset.side = top === below ? "below" : "above";
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    bubble.style.setProperty("--arrow-x", `${Math.max(14, Math.min(width - 14, rect.left + rect.width / 2 - left))}px`);
  }

  // A dot on the header's help button until the visitor has used the help once.
  const SEEN_KEY = "seatrelist.help-seen";
  function helpSeen() {
    try { return localStorage.getItem(SEEN_KEY) === "1"; } catch { return true; }
  }
  function markHelpSeen() {
    try { localStorage.setItem(SEEN_KEY, "1"); } catch {}
    for (const el of document.querySelectorAll(".help-toggle[data-new]")) delete el.dataset.new;
  }

  function show(el, pin = false) {
    markHelpSeen();
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    ensureBubble();
    if (trigger && trigger !== el) trigger.setAttribute("aria-expanded", "false");
    trigger = el;
    pinned = pin;
    bubble.replaceChildren(content(el));
    bubble.hidden = false;
    el.setAttribute("aria-expanded", "true");
    el.setAttribute("aria-describedby", bubble.id);
    place();
  }

  function hide() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    if (!bubble || bubble.hidden) return;
    bubble.hidden = true;
    trigger?.setAttribute("aria-expanded", "false");
    trigger?.removeAttribute("aria-describedby");
    trigger = undefined;
    pinned = false;
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, 160);
  }

  function setup(el) {
    if (el.dataset.hintReady !== undefined) return;
    if (el.dataset.term && !TERMS[el.dataset.term]) return;
    el.dataset.hintReady = "";
    if (el.classList.contains("hint") && !el.firstElementChild) {
      el.innerHTML = icon;
      if (!el.hasAttribute("aria-label")) {
        const entry = TERMS[el.dataset.term];
        el.setAttribute("aria-label", entry ? `What is ${entry.term.replace(/ \(.*\)$/, "")}?` : "More about this");
      }
    }
    el.setAttribute("aria-expanded", "false");
  }

  function enhance(root = document) {
    if (root.nodeType !== 1 && root !== document) return;
    if (root !== document && root.matches?.("[data-term], [data-hint]")) setup(root);
    root.querySelectorAll?.("[data-term], [data-hint]").forEach(setup);
  }

  function hintFor(target) {
    return target instanceof Element ? target.closest("[data-term][data-hint-ready], [data-hint][data-hint-ready]") : null;
  }

  document.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const el = hintFor(event.target);
    if (!el || el === trigger) return;
    clearTimeout(showTimer);
    showTimer = setTimeout(() => show(el), 140);
  });
  document.addEventListener("pointerout", (event) => {
    if (event.pointerType !== "mouse") return;
    const el = hintFor(event.target);
    if (!el) return;
    clearTimeout(showTimer);
    if (el === trigger && !pinned && !bubble?.contains(event.relatedTarget)) scheduleHide();
  });
  document.addEventListener("focusin", (event) => {
    const el = hintFor(event.target);
    if (el) show(el);
    else if (trigger && !bubble?.contains(event.target)) hide();
  });
  document.addEventListener("focusout", (event) => {
    if (hintFor(event.target) === trigger && !pinned && !bubble?.contains(event.relatedTarget)) scheduleHide();
  });
  document.addEventListener("click", (event) => {
    const el = hintFor(event.target);
    if (el) {
      event.preventDefault();
      event.stopPropagation();
      if (el === trigger && pinned) hide();
      else show(el, true);
      return;
    }
    if (trigger && !bubble?.contains(event.target)) hide();
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !trigger) return;
    const el = trigger;
    hide();
    el.focus({ preventScroll: true });
  });
  window.addEventListener("resize", place);
  document.addEventListener("scroll", () => { if (pinned) place(); else hide(); }, { passive: true, capture: true });

  // The glossary: every term in one searchable list.
  let dialog;
  function glossary(focus) {
    hide();
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "glossary";
      dialog.setAttribute("aria-labelledby", "glossary-title");
      dialog.innerHTML = `<div class="glossary-head">
          <div><h2 id="glossary-title">Plain-word guide</h2><p>Plain answers first. Each one ends with the technical detail, for when you want it.</p></div>
          <button type="button" class="glossary-close" aria-label="Close">×</button>
        </div>
        <label class="glossary-search"><span class="visually-hidden">Search the guide</span><input class="control" type="search" placeholder="Search, for example gas or waitlist" autocomplete="off"></label>
        <div class="glossary-body">
          <h3 class="glossary-section" id="glossary-questions-title">Common questions</h3>
          <div class="glossary-questions" role="group" aria-labelledby="glossary-questions-title"></div>
          <h3 class="glossary-section" id="glossary-words-title">Words you may see</h3>
          <dl class="glossary-list" aria-labelledby="glossary-words-title"></dl>
          <p class="glossary-empty" hidden>No match. Try another word.</p>
        </div>`;
      const questions = dialog.querySelector(".glossary-questions");
      for (const entry of QUESTIONS) {
        const item = document.createElement("details");
        item.className = "glossary-q";
        const summary = document.createElement("summary");
        summary.textContent = entry.q;
        const answer = document.createElement("p");
        answer.textContent = entry.plain;
        item.append(summary, answer);
        if (entry.tech) item.append(techNote(entry.tech));
        item.dataset.search = `${entry.q} ${entry.plain} ${entry.tech ?? ""}`.toLowerCase();
        questions.append(item);
      }
      const list = dialog.querySelector(".glossary-list");
      for (const [id, entry] of Object.entries(TERMS)) {
        const term = document.createElement("dt");
        term.id = `glossary-${id}`;
        term.textContent = entry.term;
        const detail = document.createElement("dd");
        const plain = document.createElement("p");
        plain.textContent = entry.plain;
        detail.append(plain);
        if (entry.tech) detail.append(techNote(entry.tech));
        term.dataset.search = detail.dataset.search = `${entry.term} ${entry.plain} ${entry.tech ?? ""}`.toLowerCase();
        list.append(term, detail);
      }
      const input = dialog.querySelector("input");
      input.addEventListener("input", () => {
        const query = input.value.trim().toLowerCase();
        let words = 0;
        let asked = 0;
        for (const item of list.children) {
          const match = !query || item.dataset.search.includes(query);
          item.hidden = !match;
          if (match && item.tagName === "DT") words++;
        }
        for (const item of questions.children) {
          const match = !query || item.dataset.search.includes(query);
          item.hidden = !match;
          if (match) asked++;
        }
        const first = [...list.children].find((item) => item.tagName === "DT" && !item.hidden);
        for (const item of list.querySelectorAll("dt[data-first]")) if (item !== first) delete item.dataset.first;
        if (first) first.dataset.first = "";
        // While searching, open the matching questions so the answer shows without another tap.
        if (query) for (const item of questions.children) item.open = !item.hidden;
        else for (const item of questions.children) item.open = false;
        dialog.querySelector("#glossary-questions-title").hidden = !asked;
        dialog.querySelector("#glossary-words-title").hidden = !words;
        dialog.querySelector(".glossary-empty").hidden = words + asked > 0;
      });
      dialog.querySelector(".glossary-close").addEventListener("click", () => dialog.close());
      dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
      document.body.append(dialog);
    }
    for (const item of dialog.querySelectorAll("[data-current]")) delete item.dataset.current;
    dialog.querySelector("input").value = "";
    dialog.querySelector("input").dispatchEvent(new Event("input"));
    dialog.showModal();
    markHelpSeen();
    const target = focus && dialog.querySelector(`#glossary-${CSS.escape(focus)}`);
    if (target) {
      target.dataset.current = "";
      target.scrollIntoView({ block: "center" });
      dialog.querySelector(".glossary-close").focus();
    } else if (matchMedia("(pointer: coarse)").matches) dialog.querySelector(".glossary-close").focus();
    else dialog.querySelector("input").focus();
  }
  document.addEventListener("click", (event) => {
    const opener = event.target instanceof Element && event.target.closest("[data-glossary-open]");
    if (!opener) return;
    event.preventDefault();
    glossary(opener.dataset.glossaryOpen || undefined);
  });

  window.seatHints = {
    terms: TERMS,
    button(id, label) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "hint";
      el.dataset.term = id;
      if (label) el.setAttribute("aria-label", label);
      setup(el);
      return el;
    },
    enhance,
    open: glossary,
  };

  const start = () => {
    enhance();
    if (!helpSeen()) for (const el of document.querySelectorAll(".help-toggle")) el.dataset.new = "";
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) enhance(node);
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
