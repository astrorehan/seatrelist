(() => {
  const preference = matchMedia("(prefers-color-scheme: dark)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let selected;
  try {
    const saved = localStorage.getItem("seatrelist-theme") ?? localStorage.getItem("seatrelay-theme");
    if (saved === "dark" || saved === "light") selected = saved;
  } catch {
    // The theme still follows the system when storage is unavailable.
  }

  function apply() {
    const theme = selected ?? document.documentElement.dataset.defaultTheme ?? (preference.matches ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
    });
  }

  function toggle(button) {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    function change() {
      selected = theme;
      try { localStorage.setItem("seatrelist-theme", selected); } catch {}
      apply();
    }
    if (reducedMotion.matches || !document.startViewTransition) {
      change();
      return;
    }

    const bounds = button.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const transition = document.startViewTransition(change);
    void transition.ready.then(() => {
      document.documentElement.animate({
        clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
      }, {
        duration: 450, easing: "cubic-bezier(.22, 1, .36, 1)", pseudoElement: "::view-transition-new(root)",
      });
    }).catch(() => {});
  }

  apply();
  preference.addEventListener("change", apply);
  document.addEventListener("DOMContentLoaded", () => {
    apply();
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.addEventListener("click", () => toggle(button));
    });
  });
})();

document.addEventListener("DOMContentLoaded", () => {
  const root = document.documentElement;
  const scrollbar = document.createElement("input");
  scrollbar.type = "range";
  scrollbar.className = "page-scrollbar";
  scrollbar.min = "0";
  scrollbar.step = "any";
  scrollbar.setAttribute("aria-label", "Scroll page");
  scrollbar.setAttribute("aria-orientation", "vertical");

  function syncPosition() {
    scrollbar.valueAsNumber = root.scrollTop;
  }

  function syncBounds() {
    const { clientHeight, scrollHeight } = root;
    const max = scrollHeight - clientHeight;
    scrollbar.hidden = max <= 0;
    scrollbar.max = String(Math.max(max, 0));
    scrollbar.dataset.thumbHeight = String(Math.max(32, clientHeight * clientHeight / scrollHeight));
    syncPosition();
  }

  scrollbar.addEventListener("input", () => { root.scrollTop = scrollbar.valueAsNumber; });
  addEventListener("scroll", syncPosition, { passive: true });
  addEventListener("resize", syncBounds, { passive: true });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(syncBounds).observe(document.body);
  document.body.append(scrollbar);
  syncBounds();
});
