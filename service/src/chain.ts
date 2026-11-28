import { setting } from "./config.js";
import { readFile } from "node:fs/promises";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  getAddress,
  http,
  isAddress,
  isHash,
  type Address,
  type Hash,
  type LocalAccount,
} from "viem";
import { seatRelistAbi } from "./generated/seatRelist.js";

export const AEVUM_CHAIN_ID = 44005;
export const AEVUM_RPC = "https://rpc-test.qday.info";
export const AEVUM_EXPLORER = "https://explorer-test.qday.info";
export const TUSD8 = getAddress("0x456569838f1d43009A91ebA4263147Afd7233483");

export interface Deployment {
  name: string;
  address: Address;
  chainId: number;
  token: Address;
  deployBlock: number;
  deployTx: Hash;
  categories: string[];
  version?: number;
  details?: EventDetails;
}

export interface EventDetails {
  venue: string;
  description: string;
  startsAt: number | null;
}

export function eventDetails(value: unknown): EventDetails {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid event details");
  const { venue = "", description = "", startsAt = null } = value as Record<string, unknown>;
  if (typeof venue !== "string" || venue.length > 150 || typeof description !== "string" || description.length > 1_000 ||
      (startsAt !== null && (typeof startsAt !== "number" || !Number.isSafeInteger(startsAt) || startsAt <= 0 || startsAt > 253_402_300_799))) {
    throw new Error("Invalid venue, description or event start time");
  }
  return { venue: venue.trim(), description: description.trim(), startsAt };
}

export function json(value: unknown): string {
  return JSON.stringify(value, (_key, entry) => typeof entry === "bigint" ? entry.toString() : entry);
}

export function address(value: unknown): Address {
  if (typeof value !== "string" || !isAddress(value, { strict: false })) throw new Error("Invalid address");
  return getAddress(value.toLowerCase());
}

export function uint(value: unknown): bigint {
  if (typeof value === "bigint" && value >= 0n && value < 2n ** 256n) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  if (typeof value !== "string" || !/^\d{1,78}$/.test(value)) throw new Error("Invalid unsigned integer");
  const parsed = BigInt(value);
  if (parsed >= 2n ** 256n) throw new Error("Value exceeds uint256");
  return parsed;
}

export function sameAddress(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

export function network(chainId: number) {
  if (!Number.isSafeInteger(chainId) || chainId <= 0) throw new Error("Invalid chain ID");
  const isAevum = chainId === AEVUM_CHAIN_ID;
  const rpc = setting("SEATRELIST_RPC") ?? (isAevum ? AEVUM_RPC : "http://127.0.0.1:8545");
  return defineChain({
    id: chainId,
    name: isAevum ? "QDay Aevum Testnet" : "SeatRelist Local",
    nativeCurrency: { name: isAevum ? "Test QDAY" : "Local Ether", symbol: isAevum ? "tQDAY" : "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
    blockExplorers: isAevum ? { default: { name: "Aevum Explorer", url: AEVUM_EXPLORER } } : undefined,
    testnet: true,
  });
}

export function publicClient(chainId: number) {
  return createPublicClient({ chain: network(chainId), transport: http(undefined, { timeout: 12_000 }), cacheTime: 0 });
}

export function walletClient(chainId: number, account: LocalAccount) {
  return createWalletClient({ chain: network(chainId), transport: http(undefined, { timeout: 12_000 }), account });
}

export type ChainClient = ReturnType<typeof publicClient>;

export async function assertChain(client: ChainClient, expected: number) {
  const actual = await client.getChainId();
  if (actual !== expected) throw new Error(`RPC chain is ${actual}; SeatRelist expected ${expected}`);
}

export function parseDeployment(value: unknown): Deployment {
  if (typeof value !== "object" || value === null) throw new Error("Invalid deployment");
  const entry = value as Record<string, unknown>;
  const { name, chainId, deployBlock, deployTx, categories, version = 1 } = entry;
  if (
    typeof name !== "string" || !name.trim() || typeof chainId !== "number" || !Number.isSafeInteger(chainId) ||
    chainId <= 0 || typeof deployBlock !== "number" || !Number.isSafeInteger(deployBlock) || deployBlock < 0 ||
    typeof deployTx !== "string" || !isHash(deployTx) || !Array.isArray(categories) || categories.length === 0 ||
    !categories.every((category): category is string => typeof category === "string" && !!category.trim()) ||
    (version !== 1 && version !== 2)
  ) throw new Error("Invalid deployment manifest fields");
  const token = address(entry.token);
  if (chainId === AEVUM_CHAIN_ID && !sameAddress(token, TUSD8)) throw new Error("Aevum requires official tUSD8");
  return {
    name, chainId, address: address(entry.address), token, deployBlock, deployTx, categories, version,
    ...(entry.details === undefined ? {} : { details: eventDetails(entry.details) }),
  };
}

export async function loadDeployments(path: string): Promise<Deployment[]> {
  const entries: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!Array.isArray(entries) || !entries.length) throw new Error("Deployment manifest must contain at least one event");
  const deployments = entries.map(parseDeployment);
  if (new Set(deployments.map((entry) => entry.address)).size !== deployments.length) {
    throw new Error("Event addresses must be unique");
  }
  if (deployments.some((entry) => entry.chainId !== deployments[0].chainId)) {
    throw new Error("Run one SeatRelist instance per chain");
  }
  return deployments;
}

export function contract(deployment: Deployment) {
  return { address: deployment.address, abi: seatRelistAbi } as const;
}

export async function verifyDeployment(client: ChainClient, deployment: Deployment) {
  const target = contract(deployment);
  const [token, tierCount] = await Promise.all([
    client.readContract({ ...target, functionName: "paymentToken" }),
    client.readContract({ ...target, functionName: "tierCount" }),
  ]);
  if (!sameAddress(token, deployment.token) || tierCount !== BigInt(deployment.categories.length)) {
    throw new Error(`Manifest does not match the contract at ${deployment.address}`);
  }
  if (deployment.version === 2 && await client.readContract({ ...target, functionName: "productVersion" }) !== 2n) {
    throw new Error(`Unexpected SeatRelist version at ${deployment.address}`);
  }
}

export async function eventState(client: ChainClient, deployment: Deployment) {
  const block = await client.getBlock({ blockTag: "latest" });
  const target = { ...contract(deployment), blockNumber: block.number };
  const [saleClose, resaleClose, checkInOpen, checkInClose, cancelled] = await Promise.all([
    client.readContract({ ...target, functionName: "saleClose" }),
    client.readContract({ ...target, functionName: "resaleClose" }),
    client.readContract({ ...target, functionName: "checkInOpen" }),
    client.readContract({ ...target, functionName: "checkInClose" }),
    deployment.version === 2 ? client.readContract({ ...target, functionName: "cancelled" }) : false,
  ]);
  return { saleClose, resaleClose, checkInOpen, checkInClose, cancelled, time: block.timestamp, block: block.number };
}
