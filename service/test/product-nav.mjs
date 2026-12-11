import assert from "node:assert/strict";

export async function navigateProduct(page, name) {
  const nav = page.getByRole("navigation", { name: "Main", exact: true });
  const link = nav.getByRole("link", { name, exact: true });
  if (!await link.isVisible()) await nav.getByRole("button").click();
  await link.click();
}

export async function verifyRefundDocs(page) {
  await navigateProduct(page, "Docs");
  await page.waitForURL("**/docs");

  const flow = page.locator("#flow-explorer");
  await flow.getByRole("tab", { name: "Manual waitlist" }).click();
  const option = flow.getByRole("button", { name: /^Event cancelled/ });
  await option.click();
  assert.equal(await option.getAttribute("aria-pressed"), "true");
  assert.equal(await flow.locator("#flow-from-label").innerText(), "V6 event escrow");
  assert.equal(await flow.locator("#flow-to-label").innerText(), "Current holder receives face value");
  const steps = await flow.locator("#flow-steps").innerText();
  assert.match(steps, /buyer’s face-value payment at primary sale or the organizer’s face-value deposit at import/);
  assert.match(steps, /before the first check-in and before check-in closes/);
  assert.match(steps, /Anyone:\s*can submit claimRefund after a confirmed cancellation/);
  assert.doesNotMatch(await flow.innerText(), /treasury/i);

  await flow.getByRole("link", { name: "Read the spec" }).click();
  await page.waitForURL("**/docs#doc-cancellation");
  const cancellation = await page.locator("#doc-cancellation").innerText();
  assert.match(cancellation, /before the first check-in and before check-in closes/);
  assert.match(cancellation, /After a confirmed cancellation, each current holder can claim face value from escrow, or someone can submit the claim for them/);
  assert.match(cancellation, /In V5, escrow backs refunds and cancellation closes when check-in opens/);
  assert.match(cancellation, /Versions 2–4 .* require treasury funding/);

  await page.locator(".contents-grid").getByRole("link", { name: "Replace sold tickets" }).click();
  await page.waitForURL("**/docs#doc-ticket-migration");
  const migration = page.locator("#doc-ticket-migration");
  const paragraphs = (await migration.locator("p").allTextContents()).map((text) => text.trim());
  const migrationText = paragraphs.join("\n");
  assert.match(migrationText, /At import, the organizer deposits its face value into escrow/);
  assert.match(migrationText, /After a confirmed cancellation, the current holder can claim face value from escrow, or someone can submit the claim for them/);
  assert.doesNotMatch(migrationText, /treasury/i);

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const pilot = page.locator("#part-pilot");
  await pilot.getByRole("button", { name: "Copy Markdown" }).click();
  await pilot.getByRole("button", { name: "Copied", exact: true }).waitFor();
  const markdown = await page.evaluate(() => navigator.clipboard.readText());
  const expectedMarkdown = ["## Replace tickets sold elsewhere", ...paragraphs].join("\n\n");
  assert.ok(markdown.replaceAll("\r\n", "\n").includes(expectedMarkdown));
}
