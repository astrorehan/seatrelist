const explorer = "https://explorer-test.qday.info";
const hashPattern = /^0x[\da-f]{64}$/i;
const addressPattern = /^0x[\da-f]{40}$/i;
const matches = (left, right) => typeof left === "string" && left.toLowerCase() === right?.toLowerCase();

function recordedSteps({ deployment, payments, evidence, transactions, assertions, roles }) {
  const primary = payments.find(({ kind }) => kind === "primary");
  const resale = payments.find(({ kind }) => kind === "resale");
  const reservations = evidence.flatMap(({ hash, block, offers }) => offers.map((offer) => ({ hash, block, ...offer })));
  const [first, second] = reservations;
  const checkInReceipt = evidence.find(({ hash }) => hash === transactions.checkIn);
  const checkIn = checkInReceipt?.checkIns[0];
  if (
    deployment.chainId !== 44005 || !addressPattern.test(deployment.address) || reservations.length !== 2 ||
    ![primary?.hash, transactions.listing, first?.hash, second?.hash, resale?.hash, transactions.checkIn].every((hash) => hashPattern.test(hash)) ||
    ![roles.seller, roles.expiredBuyer, roles.buyer, roles.gate].every((address) => addressPattern.test(address)) ||
    primary.hash !== transactions.primary || resale.hash !== transactions.resale ||
    !matches(primary.from, roles.seller) || !matches(resale.to, roles.seller) ||
    !matches(first.buyer, roles.expiredBuyer) || !matches(second.buyer, roles.buyer) || !matches(resale.from, second.buyer) ||
    first.offerId !== "1" || second.offerId !== "2" || resale.offerId !== second.offerId || first.listingId !== second.listingId ||
    ![first.ticketId, second.ticketId, checkIn?.ticketId].every((ticket) => ticket === primary.ticketId) || resale.ticketId !== primary.ticketId ||
    !(primary.block < first.block && first.block < second.block && second.block < resale.block && resale.block < checkInReceipt?.block) ||
    !(Number(second.expiresAt) > Number(first.expiresAt)) || primary.amount !== resale.amount ||
    assertions.expiredError !== "OfferUnavailable" || assertions.expiredBuyerTokenDelta !== "0" ||
    !matches(checkIn?.holder, resale.from) || !matches(checkIn?.gate, roles.gate) || checkIn.version !== "2"
  ) throw new Error("The saved evidence could not be matched to this replay.");

  const price = `${resale.tUSD8} tUSD8`;
  const ticket = `Ticket #${primary.ticketId}`;
  return {
    deployment, ticket, price,
    steps: [
      { short: "The seller holds the only ticket", status: "Sold out · 1 of 1 sold", holder: roles.seller, heading: "The seller holds the only General ticket",
        action: "Join as buyer 1", evidence: ["Original purchase", primary.hash] },
      { short: "Buyer 1 joins the waitlist", heading: "Buyer 1 joined", queue: ["#1 · Waiting", "Not joined"], action: "Join as buyer 2" },
      { short: "Buyer 2 joins behind them", heading: "Buyer 2 joined behind buyer 1", queue: ["#1 · Waiting", "#2 · Waiting"], action: "Return the seller’s ticket" },
      { short: "The seller can’t go and returns the ticket", status: "Listed for resale", heading: "The seller listed the ticket at face value",
        action: "Reserve for buyer 1", evidence: ["Seller’s listing", transactions.listing] },
      { short: "Buyer 1 gets the first offer", status: "Reserved for buyer 1", heading: "Buyer 1 received the first offer", queue: ["Offer #1 · Reserved", "Next in line"],
        action: "Advance past offer expiry", evidence: ["First reservation", first.hash] },
      { short: "Buyer 1 lets it expire and pays nothing", status: "Available again", heading: "Offer #1 expired. Buyer 1 paid 0 tUSD8.",
        queue: ["Offer #1 · Expired", "Next in line"], action: "Reserve for buyer 2" },
      { short: "Buyer 2 gets the next offer", status: "Reserved for buyer 2", heading: "Buyer 2 received the next offer on the same listing",
        queue: ["Offer #1 · Expired", "Offer #2 · Reserved"], action: `Accept offer and pay ${price}`, evidence: ["Second reservation", second.hash] },
      { short: "Buyer 2 pays face value; the seller is paid in the same step", status: "Transferred · holder version 2", holder: roles.buyer, heading: `Buyer 2 now holds the ticket. The seller received ${price}.`,
        queue: ["Offer #1 · Expired", "Offer #2 · Purchased"], action: "Verify buyer 2 at the gate", evidence: ["Resale and seller payout", resale.hash] },
      { short: "The gate lets buyer 2 in, once", status: "Checked in · holder version 2", heading: `Gate verified buyer 2. ${ticket} was admitted once.`,
        evidence: ["Gate check-in", transactions.checkIn] },
    ],
  };
}

export async function mountReplay(panel, loadProof) {
  const field = (id) => panel.querySelector(`#replay-${id}`);
  const next = field("next");
  const restart = field("restart");
  const headline = field("status");
  field("summary").hidden = true;
  next.hidden = restart.hidden = true;
  headline.textContent = "Loading saved Aevum evidence…";
  try {
    const { deployment, ticket, price, steps } = recordedSteps(await loadProof());
    const contract = field("contract");
    contract.textContent = deployment.name;
    contract.href = `${explorer}/address/${deployment.address}?tab=contract`;
    field("ticket").textContent = `${ticket} · ${deployment.categories[0]} · ${price}`;
    let index = 0;

    function render() {
      const completed = steps.slice(0, index + 1);
      const current = steps[index];
      const ticketState = completed.findLast((step) => step.status);
      const ownership = completed.findLast((step) => step.holder);
      const queue = completed.findLast((step) => step.queue)?.queue ?? ["Not joined", "Not joined"];
      field("state").textContent = ticketState.status;
      field("holder").textContent = ownership.holder;
      field("first").textContent = queue[0];
      field("second").textContent = queue[1];
      headline.textContent = current.heading;
      next.textContent = current.action ?? "";
      next.hidden = !current.action;
      restart.hidden = index === 0;
      field("timeline")?.replaceChildren(...steps.map((step, position) => {
        const item = document.createElement("li");
        item.textContent = step.short;
        item.dataset.state = position < index ? "done" : position === index ? "current" : "next";
        if (position === index) item.setAttribute("aria-current", "step");
        return item;
      }));
      field("receipts").replaceChildren(...completed.flatMap(({ evidence }) => {
        if (!evidence) return [];
        const [label, hash] = evidence;
        const link = document.createElement("a");
        link.className = "text-link";
        link.href = `${explorer}/tx/${hash}`;
        link.textContent = label;
        return [link];
      }));
    }
    next.onclick = () => {
      if (!steps[index].action) return;
      index++;
      render();
      if (next.hidden) restart.focus();
    };
    restart.onclick = () => { index = 0; render(); next.focus(); };
    field("summary").hidden = false;
    render();
  } catch {
    headline.textContent = "The saved replay evidence could not be loaded.";
    restart.textContent = "Retry loading evidence";
    restart.hidden = false;
    restart.onclick = () => {
      restart.textContent = "Start over";
      void mountReplay(panel, loadProof);
    };
  }
}
