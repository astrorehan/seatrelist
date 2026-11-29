import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { accountFrom } from "../../dist/service/src/transactions.js";

// Run after the public standby rehearsal, within the one-day purchase notification window.
const origin = new URL(process.env.SEATRELIST_ORIGIN ?? "https://aevum-ticketing.vercel.app").origin;
const buyer = accountFrom("SEATRELIST_BUYER_KEY");
const catalog = await (await fetch(origin + "/events")).json();
const event = catalog.events.find((item) => item.name === "SeatRelist Standby Showcase" && item.version === 3);
assert.ok(event && catalog.pushKey);
const profile = await mkdtemp(join(tmpdir(), "seatrelist-notification-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: "msedge", headless: true, ignoreDefaultArgs: ["--disable-background-networking", "--disable-component-update"],
});
async function api(path, method, body, token) {
  const response = await fetch(origin + path, {
    method, headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.json();
}
let token;
let subscription;
try {
  await context.grantPermissions(["notifications"], { origin });
  const page = await context.newPage();
  await page.goto(origin + "/app?event=" + event.address + "#tickets");
  subscription = await page.evaluate(async (key) => {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: Uint8Array.fromBase64(key, { alphabet: "base64url" }),
    });
    return subscription.toJSON();
  }, catalog.pushKey);
  const worker = context.serviceWorkers().find((item) => item.url() === origin + "/sw.js");
  assert.ok(worker);
  await page.close();
  assert.ok(context.pages().every((tab) => !tab.url().startsWith(origin)));
  const { nonce, message } = await api("/auth/nonce", "POST", { address: buyer.address });
  ({ token } = await api("/auth/verify", "POST", { nonce, signature: await buyer.signMessage({ message }) }));
  await api("/push/subscription", "PUT", subscription, token);
  const deadline = Date.now() + 120_000;
  do {
    await delay(2500);
    const notifications = await worker.evaluate(async () => (await self.registration.getNotifications())
      .map((item) => ({ title: item.title, body: item.body, url: item.data?.url })));
    const delivered = notifications.find((item) => item.title === "Standby purchased your ticket" &&
      item.url?.includes(event.address) && item.url.endsWith("#my-tickets"));
    if (delivered) {
      console.log("Received native Edge notification with the ticket desk closed:", delivered.title, delivered.body);
      break;
    }
    assert.ok(Date.now() < deadline, "No standby notification appeared on this browser");
  } while (true);
} finally {
  try {
    if (token && subscription) await api("/push/subscription", "DELETE", { endpoint: subscription.endpoint }, token);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
