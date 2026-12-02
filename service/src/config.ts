import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { getAddress, type Hex, type LocalAccount } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export function setting(name: `SEATRELIST_${string}`): string | undefined {
  return process.env[name] ?? process.env[name.replace("SEATRELIST_", "SEATRELAY_")];
}

export function configuredQueueOperators(read = setting): LocalAccount[] {
  const primary = read("SEATRELIST_OPERATOR_KEY");
  const additional = read("SEATRELIST_OPERATOR_KEYS");
  const operators = new Map<string, LocalAccount>();
  function add(key: unknown, name: string) {
    try {
      if (typeof key !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error();
      const account = privateKeyToAccount(key as Hex);
      operators.set(account.address.toLowerCase(), account);
    } catch {
      throw new Error(`Invalid queue operator key in ${name}`);
    }
  }

  if (primary) add(primary, "SEATRELIST_OPERATOR_KEY");
  if (additional) {
    let keys: unknown;
    try { keys = JSON.parse(additional); } catch {}
    if (!Array.isArray(keys)) throw new Error("SEATRELIST_OPERATOR_KEYS must be a JSON array of private keys");
    for (const key of keys) add(key, "SEATRELIST_OPERATOR_KEYS");
  }
  return [...operators.values()];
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
