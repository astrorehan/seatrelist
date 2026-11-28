(() => {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function initPageScrollbar() {
    const root = document.documentElement;
    // Native overlay scrollbars already let the content reach the viewport edge.
    if (typeof ResizeObserver === "undefined" ||
        !CSS.supports("scrollbar-width", "none") ||
        !matchMedia("(any-pointer: fine) and (forced-colors: none)").matches ||
        root.clientWidth === innerWidth) return;

    const scrollbar = document.createElement("input");
    scrollbar.type = "range";
    scrollbar.className = "landing-scrollbar";
    scrollbar.min = "0";
    scrollbar.step = "any";
    scrollbar.setAttribute("aria-label", "Scroll page");
    scrollbar.setAttribute("aria-orientation", "vertical");

    function syncPosition() {
      scrollbar.valueAsNumber = root.scrollTop;
    }

    function syncBounds() {
      const { clientHeight, scrollHeight } = root;
      scrollbar.hidden = scrollHeight <= clientHeight;
      scrollbar.max = String(scrollHeight - clientHeight);
      const thumbHeight = Math.max(28, clientHeight * clientHeight / scrollHeight);
      scrollbar.style.setProperty("--scrollbar-thumb-height", `${thumbHeight}px`);
      syncPosition();
    }

    scrollbar.addEventListener("input", () => scrollTo(0, scrollbar.valueAsNumber));
    addEventListener("scroll", syncPosition, { passive: true });
    addEventListener("resize", syncBounds, { passive: true });
    new ResizeObserver(syncBounds).observe(document.body);

    root.classList.add("has-overlay-scrollbar");
    document.body.append(scrollbar);
    syncBounds();
  }

  // 1. Scroll-lit statement word reveal (strictly class-based for zero inline styles under CSP)
  function initScrollReveal() {
    const pin = document.querySelector("[data-scroll-reveal]");
    const paragraph = document.querySelector("[data-reveal-text]");
    if (!pin || !paragraph) return;

    const words = (paragraph.textContent ?? "").trim().split(/\s+/).filter(Boolean);
    paragraph.textContent = "";
    const spans = words.map((word) => {
      const span = document.createElement("span");
      span.className = "reveal-word";
      span.textContent = word;
      paragraph.append(span, " ");
      return span;
    });

    let raf = 0;
    function update() {
      raf = 0;
      const staticMode = reducedMotion.matches || innerWidth <= 672;
      pin.classList.toggle("is-static", staticMode);
      if (staticMode) {
        spans.forEach((span) => span.classList.add("is-lit"));
        return;
      }
      const rect = pin.getBoundingClientRect();
      const scrollable = Math.max(1, pin.offsetHeight - innerHeight);
      const progress = Math.min(1, Math.max(0, -rect.top / scrollable));
      const litCount = Math.max(1, Math.round(progress * spans.length));
      for (let i = 0; i < spans.length; i++) {
        spans[i].classList.toggle("is-lit", i < litCount);
      }
    }

    function schedule() {
      if (!raf) raf = requestAnimationFrame(update);
    }

    update();
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule, { passive: true });
  }

  // 2. Curved animated SVG beams for Waitlist-to-Door flow diagram
  function initFlowBeams() {
    const diagram = document.querySelector("[data-flow-diagram]");
    const svg = diagram?.querySelector("[data-flow-svg]");
    const hub = diagram?.querySelector("[data-beam-hub]");
    if (!diagram || !svg || !hub) return;

    const inputs = [...diagram.querySelectorAll("[data-beam-from]")];
    const outputs = [...diagram.querySelectorAll("[data-beam-to]")];
    const ns = "http://www.w3.org/2000/svg";

    function el(tag, attrs) {
      const node = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      return node;
    }

    function centerOf(target, root) {
      const r = target.getBoundingClientRect();
      return { x: r.left - root.left + r.width / 2, y: r.top - root.top + r.height / 2 };
    }

    function draw() {
      const root = diagram.getBoundingClientRect();
      if (!root.width || !root.height) return;
      svg.setAttribute("viewBox", `0 0 ${root.width} ${root.height}`);
      svg.setAttribute("width", String(root.width));
      svg.setAttribute("height", String(root.height));
      svg.textContent = "";

      const defs = el("defs", {});
      const gIn = el("linearGradient", { id: "beam-grad-in", x1: "0%", y1: "0%", x2: "100%", y2: "0%" });
      gIn.append(
        el("stop", { offset: "0%", "stop-color": "#486dff", "stop-opacity": "0" }),
        el("stop", { offset: "35%", "stop-color": "#274bdb" }),
        el("stop", { offset: "75%", "stop-color": "#58a6ff" }),
        el("stop", { offset: "100%", "stop-color": "#fdc830", "stop-opacity": "0" }),
      );
      const gOut = el("linearGradient", { id: "beam-grad-out", x1: "0%", y1: "0%", x2: "100%", y2: "0%" });
      gOut.append(
        el("stop", { offset: "0%", "stop-color": "#274bdb", "stop-opacity": "0" }),
        el("stop", { offset: "35%", "stop-color": "#486dff" }),
        el("stop", { offset: "75%", "stop-color": "#50b224" }),
        el("stop", { offset: "100%", "stop-color": "#50b224", "stop-opacity": "0" }),
      );
      defs.append(gIn, gOut);
      svg.append(defs);

      const hubPt = centerOf(hub, root);

      const inputCurves = [-58, -12, 58, 12];
      inputs.forEach((node, i) => {
        const tile = node.querySelector(".flow-tile") ?? node;
        const a = centerOf(tile, root);
        const curve = inputCurves[i] ?? 0;
        const midX = (a.x + hubPt.x) / 2;
        const midY = (a.y + hubPt.y) / 2 + curve;
        const d = `M ${a.x.toFixed(1)},${a.y.toFixed(1)} Q ${midX.toFixed(1)},${midY.toFixed(1)} ${hubPt.x.toFixed(1)},${hubPt.y.toFixed(1)}`;
        svg.append(el("path", { d, class: "beam-base" }));
        svg.append(el("path", { d, class: `beam-pulse beam-pulse-in d-${(i % 4) + 1}` }));
      });

      outputs.forEach((tile, i) => {
        const b = centerOf(tile, root);
        const curve = (i - 1) * -26;
        const midX = (hubPt.x + b.x) / 2;
        const midY = (hubPt.y + b.y) / 2 + curve;
        const d = `M ${hubPt.x.toFixed(1)},${hubPt.y.toFixed(1)} Q ${midX.toFixed(1)},${midY.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
        svg.append(el("path", { d, class: "beam-base" }));
        svg.append(el("path", { d, class: `beam-pulse beam-pulse-out d-${(i % 4) + 1}` }));
      });
    }

    draw();
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(draw).observe(diagram);
    } else {
      addEventListener("resize", draw, { passive: true });
    }
  }

  // 3. Interactive auto-advancing Guarantees showcase
  function initGuarantees() {
    const tabList = document.querySelector("[data-trust-tabs]");
    const stage = document.querySelector("[data-trust-stage]");
    if (!tabList || !stage) return;

    const buttons = [...tabList.querySelectorAll("[data-trust-btn]")];
    const panels = [...stage.querySelectorAll("[data-trust-panel]")];
    const labelEl = stage.querySelector("[data-trust-label]");
    const countEl = stage.querySelector("[data-trust-count]");
    const titles = [
      "Price locked at face value",
      "Expired offers cost nothing",
      "One admission, current holder only",
      "Sponsored resale & refunds built in",
    ];
    let current = 0;

    function activate(index) {
      current = ((index % buttons.length) + buttons.length) % buttons.length;
      buttons.forEach((btn, i) => {
        const active = i === current;
        btn.classList.remove("is-playing");
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
        if (active && !reducedMotion.matches) {
          void btn.offsetWidth;
          btn.classList.add("is-playing");
        }
      });
      panels.forEach((panel, i) => {
        const active = i === current;
        panel.hidden = !active;
        panel.classList.toggle("is-active", active);
      });
      if (labelEl) labelEl.textContent = `/ 0${current + 1} — ${titles[current] ?? ""}`;
      if (countEl) countEl.textContent = `${current + 1} / ${buttons.length}`;
    }

    buttons.forEach((btn, i) => {
      btn.addEventListener("click", () => activate(i));
      const bar = btn.querySelector(".trust-progress");
      bar?.addEventListener("animationend", () => {
        if (i === current && !reducedMotion.matches) activate(current + 1);
      });
    });

    const pause = () => tabList.classList.add("is-paused");
    const resume = () => tabList.classList.remove("is-paused");
    tabList.addEventListener("mouseenter", pause);
    tabList.addEventListener("mouseleave", resume);
    tabList.addEventListener("focusin", pause);
    tabList.addEventListener("focusout", resume);

    activate(0);
  }

  // 4. Hydrate live on-chain demo proof numbers if available
  async function hydrateProof() {
    try {
      const response = await fetch("/demo-proof.json");
      if (!response.ok) return;
      const proof = await response.json();
      const resale = proof?.payments?.find((p) => p.kind === "resale");
      if (!resale) return;
      const amount = Number(resale.tUSD8);
      if (Number.isFinite(amount)) {
        const formatted = `${amount.toFixed(2)} tUSD8`;
        document.querySelectorAll('[data-proof="price"], [data-proof="payout"]').forEach((node) => {
          node.textContent = formatted;
        });
      }
      if (resale.block) {
        const raw = String(resale.block);
        const pretty = Number(resale.block).toLocaleString("en-US");
        document.querySelectorAll('[data-proof="resale-block"]').forEach((node) => { node.textContent = raw; });
        document.querySelectorAll('[data-proof="resale-block-formatted"]').forEach((node) => { node.textContent = pretty; });
      }
    } catch {
      // Static verified numbers remain visible if proof JSON is unavailable.
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initPageScrollbar();
    initScrollReveal();
    initFlowBeams();
    initGuarantees();
    void hydrateProof();
  });
})();
