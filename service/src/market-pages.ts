import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { MarketEvent, MarketListing, TicketMarket } from "./market.js";
import { productHeader } from "./product-header.js";

type MarketPage = {
  view: "browse" | "event" | "detail" | "sell" | "activity";
  heading: string;
  title?: string;
  description?: string;
  canonical?: string;
  content?: string;
  status?: number;
};

const demoPath = "/market/demo/lantern-sessions-bandung";
const demoName = "Lantern Sessions in Bandung";
const sitemapPages = ["/", "/market", demoPath];
const routes = new Set(["/market", "/market/", "/market/event", demoPath, "/robots.txt", "/sitemap.xml"]);
const timeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const markupEntities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function isMarketPagePath(pathname: string) {
  return routes.has(pathname);
}

function escapeMarkup(value: string) {
  return value.replace(/[&<>"']/g, (character) => markupEntities[character]);
}

function eventPath({ name, venue, starts }: MarketEvent) {
  return "/market/event?" + new URLSearchParams({ name, venue, starts: String(starts) });
}

function withCursor(path: string, before: number | null | undefined) {
  if (before == null) return path;
  return `${path}${path.includes("?") ? "&" : "?"}before=${before}`;
}

function eventTime(starts: number) {
  return `<time datetime="${new Date(starts).toISOString()}">${timeFormat.format(starts)} UTC</time>`;
}

function listingCard(listing: MarketListing, view: "browse" | "event" | "detail") {
  const { id, name, venue, starts, category, currency, amount, issuer, status } = listing;
  const path = `/market?ticket=${encodeURIComponent(id)}`;
  const title = view === "detail" ? "" : `<h2><a href="${path}">${escapeMarkup(view === "event" ? category : name)}</a></h2>`;
  const session = view === "event" ? "" : `<p>${eventTime(starts)} · ${escapeMarkup(venue)}</p>`;
  const price = escapeMarkup(`${currency} ${amount}`);
  const availability = status !== "open" ? "Listing unavailable" : starts <= Date.now() ? "Event has started" : "Available";
  const more = view === "browse" ? `<a href="${escapeMarkup(eventPath(listing))}">All tickets for this event</a>` : "";
  return `<article class="market-card">
    ${title}${session}
    <p class="text-amount">${view === "event" ? price : `${escapeMarkup(category)} · ${price}`}</p>
    <p class="muted">${escapeMarkup(issuer)} · ${availability}</p>
    ${more}
  </article>`;
}

function marketPage(url: URL, market: TicketMarket): MarketPage {
  if (url.pathname === demoPath) {
    return {
      view: "event",
      heading: "Lantern Sessions resale tickets",
      title: "Lantern Sessions resale tickets in Bandung · SeatRelist testnet demo",
      description: "See a sample Lantern Sessions resale ticket in Bandung priced at 2 tUSD8. Lantern Sessions is a fictional event for the SeatRelist search demo.",
      canonical: demoPath,
      content: `<section aria-label="Sample ticket">
        <p>Lantern Sessions is a fictional event in Bandung, Indonesia. This listing is a testnet demo.</p>
        <article class="market-card">
          <h2>General admission</h2>
          <p class="text-amount">2 tUSD8</p>
          <p class="muted">Sample resale price in Aevum testnet tokens</p>
        </article>
      </section>
      <section class="signature-frame market-demo-replay" aria-labelledby="checkout-replay">
        <span class="text-label">QDay Aevum · Block 4,420,007</span>
        <h2 id="checkout-replay">Testnet checkout replay</h2>
        <p>See a recorded resale from Lantern Sessions, where the buyer paid 2 tUSD8 and received the ticket.</p>
        <a class="button button-primary" href="/app?demo=standby#receipts">View recorded standby checkout</a>
      </section>`,
    };
  }

  const params = url.searchParams;
  const eventPage = url.pathname === "/market/event";
  if (!eventPage) {
    const id = params.get("ticket");
    if (id) {
      const item = market.publicListing(id);
      return item
        ? { view: "detail", heading: item.name, content: listingCard(item, "detail") }
        : { view: "detail", heading: "Ticket listing", content: "<p>Listing not found.</p>", status: 404 };
    }
    const view = params.get("view");
    if (view === "sell") return { view, heading: "Sell your ticket" };
    if (view === "activity") return { view, heading: "My activity" };
  }

  const before = params.has("before") ? Number(params.get("before")) : undefined;
  if (before !== undefined && (!Number.isSafeInteger(before) || before < 1)) {
    return { view: "browse", heading: "Browse fan tickets", content: '<p>Invalid page. <a href="/market">Browse resale tickets</a>.</p>', status: 400 };
  }

  if (eventPage) {
    const name = params.get("name");
    const venue = params.get("venue");
    const starts = Number(params.get("starts"));
    if (name && venue && Number.isSafeInteger(starts) && starts > 0) {
      const session = { name, venue, starts };
      const { listings, next } = market.search({ session, before });
      if (listings.length) {
        const path = eventPath(session);
        return {
          view: "event", heading: `${name} resale tickets`, title: `${name} resale tickets · ${venue} · SeatRelist`,
          description: `Fan resale tickets for ${name} at ${venue} on ${timeFormat.format(starts)} UTC. See ticket categories and listed prices.`,
          canonical: withCursor(path, before),
          content: `<section aria-label="Tickets for this event">
            <p>${escapeMarkup(venue)} · ${eventTime(starts)}</p>
            <div class="market-list">${listings.map((item) => listingCard(item, "event")).join("")}</div>
            ${nextPage(path, next)}
            <a class="text-link" href="/market">Browse all resale tickets</a>
          </section>`,
        };
      }
    }
    return { view: "event", heading: "Resale tickets", status: 404,
      content: '<p>No open resale listings are available on this page. <a href="/market">Browse all resale tickets</a>.</p>' };
  }

  const query = (params.get("q") ?? "").trim().slice(0, 120);
  const path = query ? "/market?" + new URLSearchParams({ q: query }) : "/market";
  const { listings, next } = market.search({ event: query, before });
  const cards = listings.map((item) => listingCard(item, "browse")).join("");
  const empty = query ? "No fan listings match this search." : "No fan tickets are listed yet.";
  const showDemo = before === undefined && query.toLowerCase().split(/\s+/).every((word) => demoName.toLowerCase().includes(word));
  return {
    view: "browse", heading: "Browse fan tickets", title: "Fan resale tickets · SeatRelist",
    canonical: query ? undefined : withCursor(path, before),
    content: `<section id="browse">
      <p>Find resale tickets listed by fans at their original price.</p>
      <form class="market-search" id="search-form" action="/market" method="get">
        <label class="field">Search by event name<input class="control" type="search" name="q" value="${escapeMarkup(query)}" maxlength="120" placeholder="Search events"></label>
        <button class="button button-outline">Search</button>
      </form>
      <div class="market-list" id="results">${cards || `<p>${empty}</p><a href="/market?view=sell">List a ticket</a>`}</div>
      ${nextPage(path, next)}
      ${showDemo ? `<a class="text-link" href="${demoPath}">${demoName} · Testnet demo</a>` : ""}
    </section>`,
  };
}

function nextPage(path: string, next: number | null) {
  return next === null ? "" : `<a class="button button-outline" href="${escapeMarkup(withCursor(path, next))}">Next page</a>`;
}

export async function serveMarketPage(
  method: IncomingMessage["method"], response: ServerResponse, url: URL, origin: URL, market: TicketMarket, template?: string,
) {
  if (url.pathname === "/robots.txt") {
    const body = `User-agent: *\nAllow: /\nSitemap: ${new URL("/sitemap.xml", origin).href}\n`;
    response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(method === "HEAD" ? undefined : body);
    return;
  }
  if (url.pathname === "/sitemap.xml") {
    const paths = [...sitemapPages, ...market.eventsWithListings(50_000 - sitemapPages.length).map(eventPath)];
    const entries = paths.map((path) => `<url><loc>${escapeMarkup(new URL(path, origin).href)}</loc></url>`).join("\n");
    response.writeHead(200, { "Content-Type": "application/xml; charset=utf-8" });
    response.end(method === "HEAD" ? undefined : `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`);
    return;
  }
  const page = marketPage(url, market);
  const fields: Record<string, string> = {
    view: page.view,
    header: productHeader("market", page.view),
    title: escapeMarkup(page.title ?? `${page.heading} · SeatRelist`),
    description: escapeMarkup(page.description ?? "Find transferable fan resale tickets at their original price."),
    canonical: page.canonical ? `<link rel="canonical" href="${escapeMarkup(new URL(page.canonical, origin).href)}">` : "",
    heading: escapeMarkup(page.heading),
    content: page.view === "detail" ? "" : page.content ?? "",
    detail: page.view === "detail" ? page.content ?? "" : "",
  };
  const layout = template ?? await readFile(new URL("../../../service/templates/market.html", import.meta.url), "utf8");
  const body = layout
    .replace(/<!-- view:(\w+) -->([\s\S]*?)<!-- endview -->/g, (_, view, section) => view === page.view ? section : "")
    .replace(/\{\{(\w+)\}\}/g, (marker, field) => fields[field] ?? marker);
  const formAction = page.view === "browse" ? "'self'" : "'none'";
  response.setHeader("Content-Security-Policy", `default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action ${formAction}`);
  if (!page.canonical) response.setHeader("X-Robots-Tag", "noindex");
  response.writeHead(page.status ?? 200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(method === "HEAD" ? undefined : body);
}
