import {
  encodeAbiParameters, encodeDeployData, encodeFunctionData, erc20Abi, isHex, parseUnits, size,
  type Address, type Hash, type Hex, type LocalAccount,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { AEVUM_CHAIN_ID, EVENT_CONTRACT_VERSION, TUSD8, address, contract, eventDetails, sameAddress, serviceFee, walletClient, type ChainClient, type Deployment, type EventDetails } from "./chain.js";
import { seatRelistAbi, seatRelistBytecode } from "./generated/seatRelist.js";
import { setting } from "./config.js";

export function accountFrom(name: `SEATRELIST_${string}`): LocalAccount {
  const value = setting(name);
  if (!value || !isHex(value) || value.length !== 66) throw new Error(`Set ${name} to a dedicated test wallet key`);
  return privateKeyToAccount(value);
}

export function assertWritableChain(chainId: number) {
  if (![AEVUM_CHAIN_ID, 31337, 440050].includes(chainId)) throw new Error("SeatRelist only submits to Aevum or local development chains");
}

export async function write(
  client: ChainClient, wallet: LocalAccount, request: { to?: Address; data?: Hex; value?: bigint },
) {
  assertWritableChain(client.chain.id);
  const sender = walletClient(client.chain.id, wallet);
  const hash = await sender.sendTransaction({ ...request, type: "legacy" });
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 45_000, pollingInterval: 750 });
  if (receipt.status !== "success") throw new Error(`Transaction reverted: ${hash}`);
  return receipt;
}

export interface EventSetup {
  name: string;
  token: Address;
  treasury: Address;
  operator: Address;
  gates: Address[];
  categories: { name: string; price: string; capacity: number }[];
  saleSeconds: number;
  resaleSeconds: number;
  checkInSeconds: number;
  maxOfferSeconds: number;
  details?: EventDetails;
}

export function parseEventSetup(value: Record<string, unknown>, paymentToken = value.token): EventSetup {
  const { name, gates, categories, saleSeconds, resaleSeconds, checkInSeconds, maxOfferSeconds, details } = value;
  const durations = [saleSeconds, resaleSeconds, checkInSeconds, maxOfferSeconds];
  if (typeof name !== "string" || !name.trim() || name.length > 100 ||
      !Array.isArray(gates) || gates.length > 64 || !Array.isArray(categories) || categories.length < 1 || categories.length > 64 ||
      !durations.every((seconds) => typeof seconds === "number" && Number.isSafeInteger(seconds) && seconds > 0) ||
      Number(saleSeconds) > Number(resaleSeconds)) throw new Error("Invalid event name, categories, gates or durations");
  const gateAddresses = [...new Set(gates.map(address))];
  const operator = address(value.operator);
  if (gateAddresses.includes(operator)) throw new Error("Use separate gate and queue operator wallets");
  const tiers = categories.map((category: unknown) => {
    if (typeof category !== "object" || !category) throw new Error("Invalid ticket category");
    const { name, price, capacity } = category as Record<string, unknown>;
    if (typeof name !== "string" || !name.trim() || name.length > 60 || typeof price !== "string" ||
        !/^\d{1,30}(?:\.\d{1,6})?$/.test(price) || parseUnits(price, 6) <= 0n ||
        typeof capacity !== "number" || !Number.isSafeInteger(capacity) || capacity <= 0 || capacity > 0xffffffff) {
      throw new Error("Invalid category name, price or capacity");
    }
    return { name: name.trim(), price, capacity };
  });
  if (new Set(tiers.map(({ name }) => name.toLowerCase())).size !== tiers.length) throw new Error("Use unique category names");
  return {
    name: name.trim(), token: address(paymentToken), treasury: address(value.treasury), operator,
    gates: gateAddresses, categories: tiers, saleSeconds: Number(saleSeconds), resaleSeconds: Number(resaleSeconds),
    checkInSeconds: Number(checkInSeconds), maxOfferSeconds: Number(maxOfferSeconds),
    ...(details === undefined ? {} : { details: eventDetails(details, tiers.length) }),
  };
}

export async function prepareDeployment(client: ChainClient, organizer: Address, setup: EventSetup, fee = serviceFee()) {
  if (client.chain.id === AEVUM_CHAIN_ID && !sameAddress(setup.token, TUSD8)) throw new Error("Use official Aevum tUSD8");
  const decimals = await client.readContract({ address: setup.token, abi: erc20Abi, functionName: "decimals" });
  if (decimals !== 6) throw new Error("SeatRelist expects a six-decimal ERC-20");
  const now = (await client.getBlock()).timestamp;
  const saleClose = now + BigInt(setup.saleSeconds);
  const resaleClose = now + BigInt(setup.resaleSeconds);
  const checkInClose = resaleClose + BigInt(setup.checkInSeconds);
  const config = {
    paymentToken: setup.token, organizer, treasury: setup.treasury, queueOperator: setup.operator,
    saleClose, resaleClose, checkInOpen: resaleClose, checkInClose, maxOfferDuration: BigInt(setup.maxOfferSeconds),
    name: setup.name, ...fee,
  };
  const tiers = setup.categories.map((category) => {
    if (!/^\d+(?:\.\d{1,6})?$/.test(category.price) || !Number.isSafeInteger(category.capacity) ||
        category.capacity <= 0 || category.capacity > 0xffffffff) throw new Error("Invalid tier price or capacity");
    return { price: parseUnits(category.price, 6), capacity: category.capacity, name: category.name };
  });
  const constructorArgs = [config, tiers, setup.gates] as const;
  const constructor = seatRelistAbi.find((item) => item.type === "constructor")!;
  const constructorData = encodeAbiParameters(constructor.inputs, constructorArgs);
  const data = encodeDeployData({ abi: seatRelistAbi, bytecode: seatRelistBytecode, args: constructorArgs });
  if (size(data) > 49_152) throw new Error("Event deployment exceeds the Shanghai initcode limit");
  return { data, constructorArgs, constructorData };
}

export async function deployEvent(client: ChainClient, organizer: LocalAccount, setup: EventSetup, fee?: ReturnType<typeof serviceFee>) {
  const { data, constructorArgs, constructorData } = await prepareDeployment(client, organizer.address, setup, fee);
  const receipt = await write(client, organizer, { data });
  if (!receipt.contractAddress) throw new Error("Deployment receipt has no contract address");
  const deployment: Deployment = {
    name: setup.name, address: address(receipt.contractAddress), chainId: client.chain.id, token: setup.token,
    deployBlock: Number(receipt.blockNumber), deployTx: receipt.transactionHash,
    categories: setup.categories.map(({ name }) => name), version: EVENT_CONTRACT_VERSION, onchainWaitlist: true,
    ...(setup.details ? { details: setup.details } : {}),
  };
  return { deployment, constructorArgs, constructorData };
}

export function transferUSD8(client: ChainClient, wallet: LocalAccount, token: Address, to: Address, amount: bigint) {
  return write(client, wallet, {
    to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }),
  });
}

export function approveUSD8(client: ChainClient, wallet: LocalAccount, deployment: Deployment, amount: bigint) {
  return write(client, wallet, {
    to: deployment.token, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [deployment.address, amount] }),
  });
}

const checkInTypes = {
  CheckIn: [
    { name: "ticketId", type: "uint256" },
    { name: "ownershipVersion", type: "uint64" },
    { name: "holder", type: "address" },
    { name: "gate", type: "address" },
    { name: "gateEpoch", type: "uint64" },
    { name: "deadline", type: "uint64" },
  ],
} as const;

export interface Permit {
  gate: Address;
  holder: Address;
  ticketId: bigint;
  ownershipVersion: bigint;
  gateEpoch: bigint;
  deadline: bigint;
  signature: Hex;
}

export async function prepareCheckIn(
  client: ChainClient, event: Deployment, holder: Address, gate: Address, ticketId: bigint,
) {
  const target = contract(event);
  const [ticket, [gateEpoch, enabled], open, close, block, cancelled, [, name, version]] = await Promise.all([
    client.readContract({ ...target, functionName: "getTicket", args: [ticketId] }),
    client.readContract({ ...target, functionName: "gates", args: [gate] }),
    client.readContract({ ...target, functionName: "checkInOpen" }),
    client.readContract({ ...target, functionName: "checkInClose" }),
    client.getBlock(),
    (event.version ?? 1) >= 2 ? client.readContract({ ...target, functionName: "cancelled" }) : false,
    client.readContract({ ...target, functionName: "eip712Domain" }),
  ]);
  if (cancelled) throw new Error("This event was cancelled");
  if (!enabled || ticket.checkedIn || !sameAddress(ticket.holder, holder)) {
    throw new Error("Check-in requires the current holder and an active gate");
  }
  const start = block.timestamp > open ? block.timestamp : open;
  const deadline = start + 120n < close ? start + 120n : close;
  if (deadline <= block.timestamp) throw new Error("Check-in window is closed");
  return {
    domain: { name, version, chainId: event.chainId, verifyingContract: event.address },
    types: checkInTypes,
    primaryType: "CheckIn" as const,
    message: { ticketId, ownershipVersion: ticket.ownershipVersion, holder, gate, gateEpoch, deadline },
  };
}

export async function signCheckIn(
  client: ChainClient, event: Deployment, holder: LocalAccount, gate: Address, ticketId: bigint,
): Promise<Permit> {
  const typedData = await prepareCheckIn(client, event, holder.address, gate, ticketId);
  const signature = await holder.signTypedData(typedData);
  return { ...typedData.message, signature };
}

export function permitArgs(permit: Permit) {
  return [permit.ticketId, permit.ownershipVersion, permit.holder, permit.gateEpoch, permit.deadline, permit.signature] as const;
}

export async function checkIn(client: ChainClient, event: Deployment, gate: LocalAccount, permit: Permit) {
  if (!sameAddress(gate.address, permit.gate)) throw new Error("This permit belongs to a different gate");
  const args = permitArgs(permit);
  await client.simulateContract({ ...contract(event), account: gate.address, functionName: "checkIn", args });
  return write(client, gate, {
    to: event.address,
    data: encodeFunctionData({ abi: seatRelistAbi, functionName: "checkIn", args }),
  });
}

export function explorerTx(hash: Hash) {
  return `https://explorer-test.qday.info/tx/${hash}`;
}
