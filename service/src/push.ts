import { setting } from "./config.js";
import * as webPush from "web-push";
import { keccak256, stringToHex } from "viem";
import { Projection } from "./projection.js";
import type { Deployment } from "./chain.js";
import type { PushEndpoint, Store } from "./store.js";

export function pushSubscription(value: Record<string, unknown>): PushEndpoint {
  const endpoint = typeof value.endpoint === "string" && value.endpoint.length < 2_000 ? new URL(value.endpoint) : null;
  const allowed = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
  if (!endpoint || endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.port ||
      (!allowed.includes(endpoint.hostname) && !endpoint.hostname.endsWith(".notify.windows.com"))) {
    throw new Error("Unsupported browser push service");
  }
  const keys = value.keys as Partial<PushEndpoint["keys"]> | undefined;
  if (typeof keys?.p256dh !== "string" || !/^[\w-]{87}$/.test(keys.p256dh) ||
      typeof keys.auth !== "string" || !/^[\w-]{22}$/.test(keys.auth)) {
    throw new Error("Invalid notification keys");
  }
  return { endpoint: endpoint.href, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

export class Push {
  readonly publicKey: string;
  private readonly options: webPush.RequestOptions;
  private busy = false;

  constructor(
    private readonly store: Store,
    origin: URL,
    private readonly send: typeof webPush.sendNotification = webPush.sendNotification,
  ) {
    const keys = store.pushKeys(() => webPush.generateVAPIDKeys());
    this.publicKey = keys.publicKey;
    this.options = {
      timeout: 3_000, TTL: 60, urgency: "high",
      vapidDetails: { ...keys, subject: setting("SEATRELIST_PUSH_SUBJECT") ?? `https://${origin.host}` },
    };
  }

  async tick(deployments: Deployment[]) {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Math.floor(Date.now() / 1000);
      let attempted = 0;
      for (const event of deployments) {
        const logs = this.store.events(event.address);
        if (logs.some(({ name }) => name === "EventCancelled")) continue;
        const view = new Projection(this.store, event, logs);
        for (const offer of view.notifications(Math.max(now, view.cursor?.time ?? 0))) {
          const pending = this.store.undelivered(offer.buyer, event.address, offer.hash);
          for (const { endpoint, keys } of pending) {
            if (++attempted > 10) return;
            const tag = keccak256(stringToHex(event.address + offer.hash)).slice(2, 34);
            const tab = offer.standbyFilled ? "my-tickets" : "tickets";
            const url = `/app?event=${event.address}&tier=${offer.tierId}&ticket=${offer.ticketId}&wallet=${offer.buyer}#${tab}`;
            const data = JSON.stringify({ url, tag, expiresAt: offer.expiresAt, event: event.demoListing?.title ?? event.name, wallet: offer.buyer,
              ...(offer.standbyFilled ? { purchasedTicket: offer.ticketId } : {}) });
            try {
              await this.send({ endpoint, keys }, data, {
                ...this.options, TTL: Math.min(offer.standbyFilled ? 86_400 : 60, offer.expiresAt - now), topic: tag,
              });
              this.store.delivered(endpoint, event.address, offer.hash);
            } catch (error) {
              if (error instanceof webPush.WebPushError && [404, 410].includes(error.statusCode)) {
                this.store.unsubscribe(endpoint, offer.buyer);
              }
            }
          }
        }
      }
    } finally {
      this.busy = false;
    }
  }
}
