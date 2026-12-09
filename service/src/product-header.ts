const primaryLinks = [
  ["discover", "Find events", "#discover", "search"],
  ["my-tickets", "My tickets", "#my-tickets", "wallet"],
  ["receipts", "Receipts", "#receipts", "receipt"],
  ["docs", "Docs", "/docs", "book"],
] as const;

const proofLinks = [
  ["lab", "Try to scalp", "#lab", "lock"],
  ["replay", "Ticket return replay", "#replay", "refresh"],
] as const;

const eventLinks = [
  ["gate", "Gate", "#gate", "shield"],
  ["organizer", "Organizer", "#organizer", "sliders"],
] as const;

function icon(name: string, extraClass = "") {
  const classes = extraClass ? `icon ${extraClass}` : "icon";
  return `<svg class="${classes}" aria-hidden="true"><use href="/assets/icons.svg?v=5#${name}"></use></svg>`;
}

export function productHeader(surface: "app" | "docs", view: string, options?: { homeHref?: string }) {
  const homeHref = options?.homeHref ?? "/";
  function links(items: readonly (readonly [string, string, string, string])[]) {
    return items.map(([id, label, path, symbol]) => {
      const deskLink = path.startsWith("#");
      const href = deskLink && surface !== "app" ? "/app" + path : path;
      const route = deskLink && surface === "app" ? ` data-view="${id}"` : "";
      const current = id === view ? ' aria-current="page"' : "";
      return `<a class="app-tab" href="${href}"${route}${current}>${icon(symbol)}${label}</a>`;
    }).join("\n");
  }
  const primary = links(primaryLinks);
  return `<header class="app-header">
    <div class="app-bar container">
      <a class="brand" href="${homeHref}" aria-label="SeatRelist home">
        <img class="brand-icon" src="/assets/seatrelist.svg?v=2" alt="" width="30" height="30">
        <span>SeatRelist</span>
      </a>
      <nav class="app-nav" aria-label="Main">
        <div class="primary-links">${primary}</div>
        <button class="app-menu-toggle app-tab" type="button" popovertarget="product-menu">
          <span class="desktop-menu-label">More</span><span class="mobile-menu-label">Menu</span>${icon("chevron")}
        </button>
        <div id="product-menu" class="product-menu" popover>
          <div class="mobile-primary-links">${primary}</div>
          <p class="text-label">Prove it</p>
          ${links(proofLinks)}
          <p class="text-label">Event operations</p>
          ${links(eventLinks)}
        </div>
      </nav>
      <div class="app-header-actions">
        <button class="theme-toggle help-toggle" type="button" data-glossary-open aria-label="Plain-word guide" title="Plain-word guide">
          ${icon("help")}
        </button>
        <button class="theme-toggle" type="button" data-theme-toggle aria-label="Switch color theme">
          ${icon("moon", "moon")}${icon("sun", "sun")}
        </button>
        ${surface === "app" ? `<button class="button button-small button-primary wallet-button" id="wallet" type="button" data-action="connect" aria-label="Connect wallet" hidden disabled>
          ${icon("wallet")}
          <img id="wallet-logo" alt="" width="16" height="16" hidden>
          <span id="wallet-label">Connect wallet</span>
        </button>` : ""}
      </div>
    </div>
  </header>`;
}

export function renderAppPage(template: string) {
  return template.replace("<!-- product-header -->", productHeader("app", ""));
}

export function renderDocsPage(template: string, options?: { homeHref?: string }) {
  const homeHref = options?.homeHref ?? "/";
  return template
    .replace("<!-- product-header -->", productHeader("docs", "docs", { homeHref }))
    .replaceAll('<a href="/" data-home-link>', `<a href="${homeHref}" data-home-link>`);
}
