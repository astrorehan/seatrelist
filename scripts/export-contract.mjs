import { mkdir, readFile, writeFile } from "node:fs/promises";

const artifact = new URL("../out/SeatRelay.sol/SeatRelay.json", import.meta.url);
const generated = new URL("../service/src/generated/", import.meta.url);
const { abi, bytecode } = JSON.parse(await readFile(artifact, "utf8"));
if (!Array.isArray(abi) || !/^0x[0-9a-f]+$/i.test(bytecode?.object ?? "")) {
  throw new Error("Forge artifact is missing SeatRelay ABI or creation bytecode");
}

await mkdir(generated, { recursive: true });
await writeFile(
  new URL("./seatRelay.ts", generated),
  "// Generated from forge build by scripts/export-contract.mjs.\n" +
    `export const seatRelayAbi = ${JSON.stringify(abi, null, 2)} as const;\n` +
    `export const seatRelayBytecode = "${bytecode.object}" as const;\n`,
);
