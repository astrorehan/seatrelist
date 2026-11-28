import { existsSync } from "node:fs";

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
