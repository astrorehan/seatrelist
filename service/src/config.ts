import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { getAddress } from "viem";

export function setting(name: `SEATRELIST_${string}`): string | undefined {
  return process.env[name] ?? process.env[name.replace("SEATRELIST_", "SEATRELAY_")];
}

export function databasePath(chainId: number) {
  const configured = setting("SEATRELIST_DB");
  if (configured !== undefined) return configured;

  const current = `data/seatrelist-${chainId}.sqlite`;
  const legacy = `data/seatrelay-${chainId}.sqlite`;
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}

export async function configuredAgentRegistry(chainId: number) {
  const configured = setting("SEATRELIST_AGENT_REGISTRY");
  if (configured) return getAddress(configured);
  const file = "deployments/agent-registry.json";
  if (!existsSync(file)) return;
  const deployment = JSON.parse(await readFile(file, "utf8"));
  if (deployment.chainId === chainId) return getAddress(deployment.address);
}
