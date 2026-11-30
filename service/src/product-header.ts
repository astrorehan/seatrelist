const primaryLinks = [
  ["discover", "Find events", "#discover", "search"],
  ["browse", "Marketplace", "/market", "ticket"],
  ["my-tickets", "My tickets", "#my-tickets", "wallet"],
  ["receipts", "Receipts", "#receipts", "receipt"],
  ["docs", "Docs", "/docs", "book"],
] as const;

const eventLinks = [
  ["gate", "Gate", "#gate", "shield"],
  ["organizer", "Organizer", "#organizer", "sliders"],
] as const;

const marketLinks = [
  ["sell", "Sell your ticket", "/market?view=sell", "coins"],
  ["activity", "My activity", "/market?view=activity", "clock"],
] as const;

function icon(name: string, extraClass = "") {
  const classes = extraClass ? `icon ${extraClass}` : "icon";
  return `<svg class="${classes}" aria-hidden="true"><use href="/assets/icons.svg?v=3#${name}"></use></svg>`;
}

export function productHeader(surface: "app" | "market" | "docs", view: string) {
  const nestedListing = view === "detail" || view === "event";
  function links(items: readonly (readonly [string, string, string, string])[]) {
    return items.map(([id, label, path, symbol]) => {
      const deskLink = path.startsWith("#");
      const href = deskLink && surface !== "app" ? "/app" + path : path;
      const route = deskLink && surface === "app" ? ` data-view="${id}"` : "";
      let current = "";
      if (id === view) current = ' aria-current="page"';
      if (id === "browse" && nestedListing) current = ' aria-current="location"';
      return `<a class="app-tab" href="${href}"${route}${current}>${icon(symbol)}${label}</a>`;
    }).join("\n");
  }
  const primary = links(primaryLinks);
  return `<header class="app-header">
    <div class="app-bar container">
      <a class="brand" href="/" aria-label="SeatRelist home">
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
          <p class="text-label">Event operations</p>
          ${links(eventLinks)}
          <p class="text-label">Fan resale</p>
          ${links(marketLinks)}
        </div>
      </nav>
      <div class="app-header-actions">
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

export function renderDocsPage(template: string) {
  return template.replace("<!-- product-header -->", productHeader("docs", "docs"));
}
