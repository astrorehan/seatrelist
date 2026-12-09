import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { renderAppPage, renderDocsPage } from "../service/src/product-header.ts";

const directory = new URL("../dist/site/", import.meta.url);
await rm(directory, { recursive: true, force: true });
await mkdir(directory, { recursive: true });
await cp(new URL("../service/public/", import.meta.url), directory, { recursive: true });
const app = new URL("app.html", directory);
await writeFile(app, renderAppPage(await readFile(app, "utf8")));
const docs = new URL("docs.html", directory);
await writeFile(docs, renderDocsPage(await readFile(docs, "utf8"), { homeHref: "https://www.seatrelist.xyz/" }));
await cp(new URL("../deployments/proof.json", import.meta.url), new URL("demo-proof.json", directory));
await cp(new URL("../deployments/standby-testnet.json", import.meta.url), new URL("standby-proof.json", directory));
for (const extension of ["png", "svg"]) {
  await cp(new URL(`assets/seatrelist.${extension}`, directory), new URL(`assets/seatrelay.${extension}`, directory));
}
await build({
  entryPoints: { qr: "scripts/qr-entry.mjs", standby: "scripts/standby-entry.mjs", "demo-wallet": "scripts/demo-wallet-entry.mjs" },
  bundle: true, format: "esm", minify: true, outdir: "dist/site",
});
