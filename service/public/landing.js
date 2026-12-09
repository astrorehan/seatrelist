(() => {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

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

  /* ── Hero Phone 4-Stage Product Story Loop ──────────────────────── */
  const heroStage = document.querySelector(".hero-stage");
  if (heroStage) {
    const scenes = Array.from(heroStage.querySelectorAll(".ps-scene"));
    const segments = Array.from(heroStage.querySelectorAll(".ps-progress-seg"));
    const durations = [3400, 3400, 3600, 4800];
    let stage = 0;
    let timer = null;
    let paused = false;

    const renderPhoneStage = (index, animateBar) => {
      stage = index;
      heroStage.dataset.phoneStage = String(index);
      scenes.forEach((scene, i) => {
        scene.classList.toggle("is-active", i === index);
      });
      segments.forEach((seg, i) => {
        seg.classList.remove("is-running", "is-done");
        if (i < index || (!animateBar && i === index)) {
          seg.classList.add("is-done");
        } else if (animateBar && i === index) {
          seg.style.setProperty("--seg-duration", `${durations[index]}ms`);
          void seg.offsetWidth;
          seg.classList.add("is-running");
        }
      });
    };

    const scheduleNext = () => {
      clearTimeout(timer);
      if (reducedMotion.matches || paused || document.hidden) return;
      timer = setTimeout(() => {
        renderPhoneStage((stage + 1) % scenes.length, true);
        scheduleNext();
      }, durations[stage]);
    };

    const syncPhoneMotion = () => {
      clearTimeout(timer);
      if (reducedMotion.matches) {
        renderPhoneStage(3, false);
        return;
      }
      renderPhoneStage(0, true);
      scheduleNext();
    };

    heroStage.addEventListener("pointerenter", () => {
      paused = true;
      clearTimeout(timer);
      segments[stage]?.classList.remove("is-running");
      segments[stage]?.classList.add("is-done");
    });
    heroStage.addEventListener("pointerleave", () => {
      paused = false;
      if (!reducedMotion.matches) {
        renderPhoneStage(stage, true);
        scheduleNext();
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) clearTimeout(timer);
      else if (!paused && !reducedMotion.matches) {
        renderPhoneStage(stage, true);
        scheduleNext();
      }
    });
    reducedMotion.addEventListener("change", syncPhoneMotion);
    syncPhoneMotion();
  }

  /* ── Interactive "How standby checkout works" Split Walkthrough ─── */
  const howSplit = document.querySelector(".how-split");
  if (howSplit) {
    const items = Array.from(howSplit.querySelectorAll(".how-rail-item"));
    const triggers = Array.from(howSplit.querySelectorAll(".how-step-trigger"));
    const panels = Array.from(howSplit.querySelectorAll(".how-panel"));
    const counter = document.querySelector("[data-how-index]");
    const stageLabel = howSplit.querySelector("[data-how-stage-label]");
    const stageLabels = ["Queue · first come, first served", "Sign once · pay only on a match", "Swap while you’re away"];
    const stepDuration = 5600;
    let activeStep = 0;
    let howTimer = null;
    let howVisible = false;
    let howPaused = false;

    const setStep = (index, restartAutoplay) => {
      activeStep = index;
      howSplit.dataset.activeStep = String(index);
      if (counter) counter.textContent = String(index + 1).padStart(2, "0");
      if (stageLabel) stageLabel.textContent = stageLabels[index];
      items.forEach((item, i) => {
        item.classList.toggle("is-active", i === index);
      });
      triggers.forEach((trigger, i) => {
        trigger.setAttribute("aria-pressed", String(i === index));
      });
      panels.forEach((panel, i) => {
        panel.classList.toggle("is-active", i === index);
      });

      howSplit.classList.remove("is-playing");
      if (restartAutoplay && !reducedMotion.matches && howVisible && !howPaused && !document.hidden) {
        void howSplit.offsetWidth;
        howSplit.classList.add("is-playing");
      }
    };

    const scheduleHow = () => {
      clearTimeout(howTimer);
      if (reducedMotion.matches || !howVisible || howPaused || document.hidden) {
        howSplit.classList.remove("is-playing");
        return;
      }
      howSplit.classList.remove("is-playing");
      void howSplit.offsetWidth;
      howSplit.classList.add("is-playing");
      howTimer = setTimeout(() => {
        setStep((activeStep + 1) % triggers.length, true);
        scheduleHow();
      }, stepDuration);
    };

    triggers.forEach((trigger) => {
      trigger.addEventListener("click", () => {
        const index = Number(trigger.dataset.step);
        howPaused = true;
        clearTimeout(howTimer);
        setStep(index, false);
      });
    });

    howSplit.addEventListener("pointerenter", () => {
      howPaused = true;
      clearTimeout(howTimer);
      howSplit.classList.remove("is-playing");
    });
    howSplit.addEventListener("pointerleave", () => {
      howPaused = false;
      scheduleHow();
    });
    howSplit.addEventListener("focusin", () => {
      howPaused = true;
      clearTimeout(howTimer);
      howSplit.classList.remove("is-playing");
    });
    howSplit.addEventListener("focusout", (event) => {
      if (!howSplit.contains(event.relatedTarget)) {
        howPaused = false;
        scheduleHow();
      }
    });

    if (typeof IntersectionObserver !== "undefined") {
      const howObserver = new IntersectionObserver((entries) => {
        howVisible = entries.some((entry) => entry.isIntersecting);
        if (howVisible) scheduleHow();
        else {
          clearTimeout(howTimer);
          howSplit.classList.remove("is-playing");
        }
      }, { threshold: 0.25 });
      howObserver.observe(howSplit);
    }

    reducedMotion.addEventListener("change", () => {
      clearTimeout(howTimer);
      if (reducedMotion.matches) howSplit.classList.remove("is-playing");
      else scheduleHow();
    });
    setStep(0, false);
  }

  /* ── MCP Diagram Connections (Faster Blue Lines) ────────────────── */
  const diagram = document.querySelector(".agent-diagram");
  const svg = diagram.querySelector(".agent-connections");
  const hub = diagram.querySelector(".agent-hub-mark");
  const clients = Array.from(diagram.querySelectorAll(".agent-clients .agent-tile"));
  const outcomes = diagram.querySelector(".agent-outcomes");
  const destinations = Array.from(outcomes.querySelectorAll(".agent-tile"));
  const connections = [
    ...clients.map((tile) => [tile, hub]),
    ...destinations.map((tile) => [hub, tile]),
  ].map(([from, to], index) => {
    const track = document.createElementNS(svg.namespaceURI, "path");
    const signal = document.createElementNS(svg.namespaceURI, "path");
    track.setAttribute("class", "agent-track");
    signal.setAttribute("class", "agent-signal");
    signal.setAttribute("pathLength", "100");
    signal.setAttribute("stroke", "url(#agent-signal-gradient)");
    signal.style.animationDelay = `${index * -0.18}s`;
    svg.append(track, signal);
    return { from, to, track, signal };
  });

  const observer = new ResizeObserver(() => {
    const bounds = diagram.getBoundingClientRect();
    const centers = new Map([hub, ...clients, ...destinations].map((tile) => {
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

  /* ── Custom Footer Interactive Contract Copy ────────────────────── */
  const copyAddressBtn = document.querySelector(".footer-address-copy");
  const copyAddressStatus = document.querySelector(".footer-copy-status");
  if (copyAddressBtn) {
    let resetTimer = null;
    copyAddressBtn.addEventListener("click", async () => {
      const address = copyAddressBtn.dataset.copyAddress;
      try {
        await navigator.clipboard.writeText(address);
        copyAddressBtn.classList.add("is-copied");
        if (copyAddressStatus) copyAddressStatus.textContent = "Contract address copied";
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          copyAddressBtn.classList.remove("is-copied");
          if (copyAddressStatus) copyAddressStatus.textContent = "";
        }, 2400);
      } catch {
        if (copyAddressStatus) copyAddressStatus.textContent = address;
      }
    });
  }

  /* ── Hydrate Recorded Proof Values ──────────────────────────────── */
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
