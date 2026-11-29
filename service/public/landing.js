(() => {
  const menu = document.querySelector(".nav-menu");
  const links = document.getElementById(menu.getAttribute("aria-controls"));
  const nav = menu.closest("nav");
  const isOpen = () => menu.getAttribute("aria-expanded") === "true";
  const closeMenu = () => menu.setAttribute("aria-expanded", "false");

  menu.addEventListener("click", () => menu.setAttribute("aria-expanded", String(!isOpen())));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !isOpen()) return;
    closeMenu();
    menu.focus();
  });
  document.addEventListener("click", (event) => {
    if (isOpen() && !nav.contains(event.target)) closeMenu();
  });
  links.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link || !isOpen() || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    closeMenu();
    const heading = document.getElementById(link.hash.slice(1))?.querySelector("h2");
    requestAnimationFrame(() => heading?.focus({ preventScroll: true }));
  });
  matchMedia("(max-width: 52rem)").addEventListener("change", closeMenu);
  menu.hidden = false;

  async function hydrateProof() {
    const response = await fetch("/demo-proof.json");
    if (!response.ok) return;
    const { evidence, payments, transactions } = await response.json();
    const primary = payments.find(({ hash }) => hash === transactions.primary);
    const resale = payments.find(({ hash }) => hash === transactions.resale);
    const checkIn = evidence.find(({ hash }) => hash === transactions.checkIn);
    if (!primary || !resale || !checkIn) return;

    const amount = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
    const block = new Intl.NumberFormat("en-US");
    const shortAddress = (address) => address.slice(0, 6) + "…" + address.slice(-4);
    const copy = {
      "primary-price": amount.format(primary.tUSD8) + " tUSD8",
      "resale-price": amount.format(resale.tUSD8) + " tUSD8",
      "resale-amount": amount.format(resale.tUSD8),
      "primary-block": block.format(primary.block),
      "resale-block": block.format(resale.block),
      "check-in-block": block.format(checkIn.block),
      buyer: shortAddress(resale.from),
      seller: shortAddress(resale.to),
    };
    for (const node of document.querySelectorAll("[data-proof]")) {
      node.textContent = copy[node.dataset.proof];
    }
  }

  void hydrateProof().catch(() => {
    // Keep the receipt values from the recorded run when the JSON is unavailable.
  });
})();
