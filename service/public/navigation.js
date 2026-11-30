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
    <div class="navigation-content">
      <img class="navigation-icon" src="/assets/seatrelist.svg?v=2" width="56" height="56" alt="">
      <div class="navigation-track"><span class="navigation-fill"></span></div>
    </div>`;

  const status = document.createElement("div");
  status.className = "visually-hidden";
  status.setAttribute("role", "status");
  document.body.append(loader, status);

  const fill = loader.querySelector(".navigation-fill");
  let recovery;

  function show(phase, message, initialProgress) {
    loader.style.setProperty("--navigation-progress", initialProgress);
    loader.dataset.phase = phase;
    status.textContent = message;
    loader.hidden = false;
    // Establish the starting fill before applying the phase's progress.
    void getComputedStyle(fill).transform;
    loader.style.removeProperty("--navigation-progress");
  }

  function reset() {
    clearTimeout(recovery);
    loader.hidden = true;
    delete loader.dataset.phase;
    status.textContent = "";
  }

  function animationFinished(element = loader) {
    const animations = element.getAnimations?.() ?? [];
    return Promise.allSettled(animations.map((animation) => animation.finished));
  }

  async function reveal() {
    loader.dataset.phase = "complete";
    await animationFinished(fill);
    if (loader.dataset.phase !== "complete") return;
    loader.dataset.phase = "reveal";
    await animationFinished();
    if (loader.dataset.phase === "reveal") reset();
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
    show("cover", openingLabel(destination), "0");
    await animationFinished();
    if (loader.dataset.phase !== "cover") return;

    try {
      sessionStorage.setItem(handoffKey, JSON.stringify({ destination: destinationKey(url), timestamp: Date.now() }));
    } catch {
      // The outgoing animation still works when browser storage is unavailable.
    }
    recovery = setTimeout(reveal, 4_000);
    location.assign(url.href);
  }

  async function arrive() {
    show("arrive", openingLabel(currentPage), "var(--navigation-handoff-progress)");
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
    await ready;
    if (loader.dataset.phase === "arrive") await reveal();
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

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) reset();
  });

  if (takeHandoff() && !reducedMotion.matches) void arrive();
})();
