import { cp, mkdir } from "node:fs/promises";
import { build } from "esbuild";

const directory = new URL("../dist/site/", import.meta.url);
await mkdir(directory, { recursive: true });
await cp(new URL("../service/public/", import.meta.url), directory, { recursive: true });
await cp(new URL("../deployments/proof.json", import.meta.url), new URL("demo-proof.json", directory));
await cp(new URL("../deployments/standby-testnet.json", import.meta.url), new URL("standby-proof.json", directory));
for (const extension of ["png", "svg"]) {
  await cp(new URL(`assets/seatrelist.${extension}`, directory), new URL(`assets/seatrelay.${extension}`, directory));
}
await build({
  entryPoints: { qr: "scripts/qr-entry.mjs", standby: "scripts/standby-entry.mjs" },
  bundle: true, format: "esm", minify: true, outdir: "dist/site",
});
