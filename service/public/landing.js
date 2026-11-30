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

  const diagram = document.querySelector(".agent-diagram");
  const svg = diagram.querySelector(".agent-connections");
  const hub = diagram.querySelector(".agent-hub-mark");
  const clients = Array.from(diagram.querySelectorAll(".agent-clients .agent-tile"));
  const outcomes = diagram.querySelector(".agent-outcomes");
  const destinations = Array.from(outcomes.querySelectorAll(".agent-tile"));
  const connections = [
    ...clients.map(tile => [tile, hub]),
    ...destinations.map(tile => [hub, tile]),
  ].map(([from, to], index) => {
    const track = document.createElementNS(svg.namespaceURI, "path");
    const signal = document.createElementNS(svg.namespaceURI, "path");
    track.setAttribute("class", "agent-track");
    signal.setAttribute("class", "agent-signal");
    signal.setAttribute("pathLength", "100");
    signal.setAttribute("stroke", "url(#agent-signal-gradient)");
    signal.style.animationDelay = `${index * -.6}s`;
    svg.append(track, signal);
    return { from, to, track, signal };
  });

  const observer = new ResizeObserver(() => {
    const bounds = diagram.getBoundingClientRect();
    const centers = new Map([hub, ...clients, ...destinations].map(tile => {
      const rect = tile.getBoundingClientRect();
      return [tile, { x: rect.left - bounds.left + rect.width / 2, y: rect.top - bounds.top + rect.height / 2 }];
    }));
    for (const { from, to, track, signal } of connections) {
      const start = centers.get(from);
      const end = centers.get(to);
      const bend = (end.x - start.x) * .45;
      const path = `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
      track.setAttribute("d", path);
      signal.setAttribute("d", path);
    }
  });
  observer.observe(diagram);
  observer.observe(outcomes);

  const connect = document.querySelector(".agent-connect");
  const url = connect.querySelector(".agent-url");
  const connectNote = connect.querySelector(".agent-connect-note");
  url.value = new URL("/mcp", location.origin).href;
  connect.querySelector(".agent-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url.value);
      url.hidden = true;
      connectNote.textContent = "MCP URL copied. Add it as a Streamable HTTP server.";
    } catch {
      url.hidden = false;
      url.focus();
      url.select();
      connectNote.textContent = "Copy the selected URL into your MCP client.";
    }
  });
  connect.hidden = false;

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
