export async function navigateProduct(page, name) {
  const nav = page.getByRole("navigation", { name: "Main", exact: true });
  const link = nav.getByRole("link", { name, exact: true });
  if (!await link.isVisible()) await nav.getByRole("button").click();
  await link.click();
}
