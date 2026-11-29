(() => {
  const handoffKey = "seatrelist-navigation";
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  function pageFor(pathname) {
    if (pathname === "/") return "home";
    if (pathname === "/app" || pathname === "/app/") return "app";
  }

  const currentPage = pageFor(location.pathname);
  const destinationKey = (url) => `${pageFor(url.pathname)}${url.search}${url.hash}`;
  const openingLabel = (destination) => destination === "app" ? "Opening ticket desk…" : "Returning to SeatRelist…";

  const loader = document.createElement("div");
  loader.className = "navigation-loader";
  loader.setAttribute("aria-hidden", "true");
  loader.hidden = true;
  loader.innerHTML = `
    <div class="navigation-frame"></div>
    <div class="navigation-scene">
      <div class="navigation-stage">
        <div class="navigation-ticket">
          <span class="navigation-ticket-brand">
            <img src="/assets/seatrelist.svg?v=2" width="32" height="32" alt="">
            SeatRelist
          </span>
          <span class="navigation-ticket-stub"></span>
        </div>
        <div class="navigation-scan"></div>
      </div>
      <p class="navigation-label"></p>
      <div class="navigation-track"></div>
    </div>`;

  const status = document.createElement("div");
  status.className = "visually-hidden";
  status.setAttribute("role", "status");
  document.body.append(loader, status);

  const label = loader.querySelector(".navigation-label");
  const scan = loader.querySelector(".navigation-scan");
  let recovery;

  function show(phase, message) {
    loader.dataset.phase = phase;
    label.textContent = message;
    status.textContent = phase === "tab" ? "" : message;
    loader.hidden = false;
  }

  function reset() {
    clearTimeout(recovery);
    loader.hidden = true;
    delete loader.dataset.phase;
    status.textContent = "";
  }

  function animationFinished(element) {
    const animations = element.getAnimations?.() ?? [];
    return Promise.allSettled(animations.map((animation) => animation.finished));
  }

  function takeHandoff() {
    try {
      const saved = sessionStorage.getItem(handoffKey);
      if (!saved) return false;
      sessionStorage.removeItem(handoffKey);
      const { destination, timestamp } = JSON.parse(saved);
      const age = Date.now() - timestamp;
      return destination === destinationKey(location) && age >= 0 && age < 15_000;
    } catch {
      return false;
    }
  }

  async function leave(url, destination) {
    if (loader.dataset.phase === "cover") return;
    show("cover", openingLabel(destination));
    await animationFinished(loader);
    if (loader.dataset.phase !== "cover") return;

    try {
      sessionStorage.setItem(handoffKey, JSON.stringify({ destination: destinationKey(url), timestamp: Date.now() }));
    } catch {
      // The outgoing animation still works when browser storage is unavailable.
    }
    recovery = setTimeout(reset, 4_000);
    location.assign(url.href);
  }

  async function arrive() {
    show("arrive", openingLabel(currentPage));
    const readyEvent = currentPage === "app" ? "seatrelist:app-ready" : "DOMContentLoaded";
    const ready = new Promise((resolve) => {
      // Let the page's own loading or error state take over if startup runs long.
      const deadline = setTimeout(finish, 1_500);
      function finish() {
        clearTimeout(deadline);
        document.removeEventListener(readyEvent, finish);
        resolve();
      }
      document.addEventListener(readyEvent, finish);
    });
    await Promise.all([ready, animationFinished(scan)]);
    if (loader.dataset.phase !== "arrive") return;
    loader.dataset.phase = "reveal";
    await animationFinished(loader);
    if (loader.dataset.phase === "reveal") reset();
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || reducedMotion.matches) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download") || (link.target && link.target.toLowerCase() !== "_self")) return;
    const url = new URL(link.href);
    const destination = pageFor(url.pathname);
    if (url.origin !== location.origin || !currentPage || !destination || destination === currentPage) return;
    event.preventDefault();
    void leave(url, destination);
  });

  document.addEventListener("seatrelist:view-change", async (event) => {
    if (reducedMotion.matches || (loader.dataset.phase && loader.dataset.phase !== "tab")) return;
    const alreadyShowing = loader.dataset.phase === "tab";
    show("tab", `Opening ${event.detail}…`);
    if (alreadyShowing) return;
    await animationFinished(loader);
    if (loader.dataset.phase === "tab") reset();
  });

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) reset();
  });

  if (takeHandoff() && !reducedMotion.matches) void arrive();
})();
