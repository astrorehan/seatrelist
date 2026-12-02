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
  parseAbi,
  type Address,
  type ContractFunctionParameters,
  type ContractFunctionReturnType,
  type Hash,
  type LocalAccount,
  zeroAddress,
} from "viem";
import { seatRelistAbi } from "./generated/seatRelist.js";

export const AEVUM_CHAIN_ID = 44005;
export const AEVUM_RPC = "https://rpc-test.qday.info";
export const AEVUM_EXPLORER = "https://explorer-test.qday.info";
export const EVENT_CONTRACT_VERSION = 6;
export const TUSD8 = getAddress("0x456569838f1d43009A91ebA4263147Afd7233483");
// Multicall3 at its canonical address on Aevum Testnet. Read-only snapshots use it to read many views in one eth_call.
export const AEVUM_MULTICALL3 = getAddress("0xcA11bde05977b3631167028862bE2a173976CA11");
const multicallClockAbi = parseAbi([
  "function getBlockNumber() view returns (uint256)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
]);

export const legacyReservationAbi = parseAbi([
  "function reserveOffer(uint256 ticketId, uint64 listingId, uint64 lastOfferId, address buyer, uint64 expiresAt)",
  "function reserveStandbyOffer(uint256 ticketId, uint64 listingId, uint64 lastOfferId, address buyer, uint64 expiresAt, bytes32 orderRef, (uint64 validAfter, uint64 validBefore, uint8 v, bytes32 r, bytes32 s) authorization)",
]);

export interface Deployment {
  name: string;
  address: Address;
  chainId: number;
  token: Address;
  deployBlock: number;
  deployTx: Hash;
  categories: string[];
  version?: number;
  onchainWaitlist?: true;
  details?: EventDetails;
  demoListing?: { title: string; category: string };
}

export interface EventDetails {
  venue: string;
  description: string;
  startsAt: number | null;
  sessionDate?: string;
  program?: string;
  admission?: { seating: string; access: string }[];
}

export function eventDetails(value: unknown, categoryCount: number): EventDetails {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid event details");
  const { venue = "", description = "", startsAt = null, sessionDate = "", program = "", admission = [] } = value as Record<string, unknown>;
  if (typeof venue !== "string" || venue.length > 150 || typeof description !== "string" || description.length > 1_000 ||
      (startsAt !== null && (typeof startsAt !== "number" || !Number.isSafeInteger(startsAt) || startsAt <= 0 || startsAt > 253_402_300_799))) {
    throw new Error("Invalid venue, description or event start time");
  }
  if (typeof sessionDate !== "string" || (sessionDate && (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate) ||
      !Number.isFinite(Date.parse(sessionDate)) || new Date(sessionDate).toISOString().slice(0, 10) !== sessionDate || startsAt !== null))) {
    throw new Error("Use a calendar date or an exact start time");
  }
  if (typeof program !== "string" || program.length > 180) throw new Error("Invalid matchup or performance");
  if (!Array.isArray(admission) || admission.length > categoryCount) throw new Error("Admission must match the event categories");
  const terms = admission.map((row: unknown) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("Invalid category admission");
    const { seating = "", access = "" } = row as Record<string, unknown>;
    if (typeof seating !== "string" || seating.length > 120 || typeof access !== "string" || access.length > 300) {
      throw new Error("Invalid category seating or access");
    }
    return { seating: seating.trim(), access: access.trim() };
  });
  return { venue: venue.trim(), description: description.trim(), startsAt, sessionDate, program: program.trim(), admission: terms };
}

/**
 * Platform service fee written into new events. It is off unless both settings are present.
 * The contract caps it at 100 basis points and takes it only from released primary proceeds.
 */
export function serviceFee(): { serviceFeeRecipient: Address; serviceFeeBps: number } {
  const recipient = setting("SEATRELIST_SERVICE_FEE_RECIPIENT");
  const bps = Number(setting("SEATRELIST_SERVICE_FEE_BPS") ?? "0");
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 100) throw new Error("Service fee must be 0 to 100 basis points");
  if (!bps) return { serviceFeeRecipient: zeroAddress, serviceFeeBps: 0 };
  if (!recipient) throw new Error("Set SEATRELIST_SERVICE_FEE_RECIPIENT to charge a service fee");
  return { serviceFeeRecipient: address(recipient), serviceFeeBps: bps };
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
    contracts: isAevum ? { multicall3: { address: AEVUM_MULTICALL3 } } : undefined,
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
  const { name, chainId, deployBlock, deployTx, categories, version = 1, onchainWaitlist } = entry;
  if (
    typeof name !== "string" || !name.trim() || typeof chainId !== "number" || !Number.isSafeInteger(chainId) ||
    chainId <= 0 || typeof deployBlock !== "number" || !Number.isSafeInteger(deployBlock) || deployBlock < 0 ||
    typeof deployTx !== "string" || !isHash(deployTx) || !Array.isArray(categories) || categories.length === 0 ||
    !categories.every((category): category is string => typeof category === "string" && !!category.trim()) ||
    typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > EVENT_CONTRACT_VERSION ||
    (onchainWaitlist !== undefined && (onchainWaitlist !== true || version < 5))
  ) throw new Error("Invalid deployment manifest fields");
  const token = address(entry.token);
  let demoListing: Deployment["demoListing"];
  if (entry.demoListing !== undefined) {
    const listing = entry.demoListing as Partial<NonNullable<Deployment["demoListing"]>> | null;
    if (typeof listing?.title !== "string" || !listing.title.trim() ||
        typeof listing.category !== "string" || !listing.category.trim()) throw new Error("Invalid demo listing");
    demoListing = { title: listing.title.trim(), category: listing.category.trim() };
  }
  if (chainId === AEVUM_CHAIN_ID && !sameAddress(token, TUSD8)) throw new Error("Aevum requires official tUSD8");
  return {
    name, chainId, address: address(entry.address), token, deployBlock, deployTx, categories, version,
    ...(onchainWaitlist === true || version >= 6 ? { onchainWaitlist: true } : {}),
    ...(entry.details === undefined ? {} : { details: eventDetails(entry.details, categories.length) }),
    ...(demoListing ? { demoListing } : {}),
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

export function hasOnchainWaitlist(deployment: Deployment) {
  return deployment.onchainWaitlist === true || (deployment.version ?? 1) >= 6;
}

export function escrowDeadline(deployment: Deployment, state: { checkInOpen: bigint; checkInClose: bigint }) {
  return (deployment.version ?? 1) >= 6 ? state.checkInClose : state.checkInOpen;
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
  const version = deployment.version ?? 1;
  if (version >= 2 && await client.readContract({ ...target, functionName: "productVersion" }) !== BigInt(version)) {
    throw new Error(`Unexpected SeatRelist version at ${deployment.address}`);
  }
}

// Sale, resale and check-in windows are immutable in every contract version, so read them once per deployment.
const eventWindows = new Map<string, Promise<readonly [bigint, bigint, bigint, bigint]>>();

function windowsFor(client: ChainClient, deployment: Deployment, blockNumber: bigint) {
  const key = `${client.chain.id}:${deployment.address}:${deployment.deployTx}`;
  let windows = eventWindows.get(key);
  if (!windows) {
    const target = { ...contract(deployment), blockNumber };
    windows = Promise.all([
      client.readContract({ ...target, functionName: "saleClose" }),
      client.readContract({ ...target, functionName: "resaleClose" }),
      client.readContract({ ...target, functionName: "checkInOpen" }),
      client.readContract({ ...target, functionName: "checkInClose" }),
    ]);
    eventWindows.set(key, windows);
    windows.catch(() => { if (eventWindows.get(key) === windows) eventWindows.delete(key); });
  }
  return windows;
}

export async function eventState(client: ChainClient, deployment: Deployment) {
  const block = await client.getBlock({ blockTag: "latest" });
  const target = { ...contract(deployment), blockNumber: block.number };
  const [[saleClose, resaleClose, checkInOpen, checkInClose], cancelled] = await Promise.all([
    windowsFor(client, deployment, block.number),
    (deployment.version ?? 1) >= 2 ? client.readContract({ ...target, functionName: "cancelled" }) : false,
  ]);
  return { saleClose, resaleClose, checkInOpen, checkInClose, cancelled, time: block.timestamp, block: block.number };
}

type EventState = Awaited<ReturnType<typeof eventState>>;
type Tier = ContractFunctionReturnType<typeof seatRelistAbi, "view", "getTier">;

// Event state, queue operator and every category at one block. With Multicall3 this is a single eth_call.
export async function eventSnapshot(client: ChainClient, deployment: Deployment): Promise<{ state: EventState; operator: Address; tiers: Tier[] }> {
  const target = contract(deployment);
  const tierReads = deployment.categories.map((_, index) => ({ ...target, functionName: "getTier", args: [BigInt(index + 1)] }) as const);
  const multicall3 = client.chain.contracts?.multicall3?.address;
  if (!multicall3) {
    const [state, operator, ...tiers] = await Promise.all([
      eventState(client, deployment),
      client.readContract({ ...target, functionName: "queueOperator" }),
      ...tierReads.map((read) => client.readContract(read)),
    ]);
    return { state, operator, tiers };
  }
  const clock = { address: multicall3, abi: multicallClockAbi } as const;
  const versioned = (deployment.version ?? 1) >= 2;
  const reads: ContractFunctionParameters[] = [
    { ...clock, functionName: "getBlockNumber" },
    { ...clock, functionName: "getCurrentBlockTimestamp" },
    { ...target, functionName: "saleClose" },
    { ...target, functionName: "resaleClose" },
    { ...target, functionName: "checkInOpen" },
    { ...target, functionName: "checkInClose" },
    { ...target, functionName: "queueOperator" },
    ...tierReads,
    ...(versioned ? [{ ...target, functionName: "cancelled" } as const] : []),
  ];
  const results = await client.multicall({ contracts: reads, allowFailure: false, multicallAddress: multicall3 }) as unknown[];
  const [block, time, saleClose, resaleClose, checkInOpen, checkInClose, operator] =
    results as [bigint, bigint, bigint, bigint, bigint, bigint, Address];
  const tiers = results.slice(7, 7 + tierReads.length) as Tier[];
  const cancelled = versioned ? results[7 + tierReads.length] as boolean : false;
  return { state: { saleClose, resaleClose, checkInOpen, checkInClose, cancelled, time, block }, operator, tiers };
}
