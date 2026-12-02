import { decodeAbiParameters, encodeFunctionData, encodePacked, keccak256, parseAbiParameters, size, slice, stringToHex, zeroAddress, zeroHash, type Address, type Hash, type Hex } from "viem";
import { EVENT_CONTRACT_VERSION, address, contract, sameAddress, serviceFee, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi, seatRelistBytecode } from "./generated/seatRelist.js";
import type { Store } from "./store.js";

const previousBuilds = [
  { version: 2, length: 15_880, hash: "0x6004b4ebeec187579eae8f42839166d6ca0e33199cae3b279c601f90b2fb3371" },
  { version: 2, length: 15_881, hash: "0x1f0643ad508a610c23e5b85902779ab5fc224f434e7456d076423b5114dbcff4" },
  { version: 3, length: 17_163, hash: "0xaf5fad6a02ddafdc36cf75ad923aa5349d15ef4c91ee34b58ad1e4ee53661a1c" },
  { version: 4, length: 18_141, hash: "0xd08d357c991607658ba212067954634475f3b08b453d59cdb0b6302b0f2aeb86" },
  { version: 5, length: 26_573, hash: "0x408658077869e21067c6447201c8c2d3d025717ba2db6221e34b8dac451c974a" },
  { version: 5, length: 27_999, hash: "0xca0d4f9b08966f3cb28324f16a374dbf7e63723d6e3fcc3f5886440ab5e5911a", onchainWaitlist: true },
];

const legacyConstructor = parseAbiParameters(
  "(address paymentToken, address organizer, address treasury, address queueOperator, uint64 saleClose, uint64 resaleClose, uint64 checkInOpen, uint64 checkInClose, uint64 maxOfferDuration) config, (uint256 price, uint32 capacity)[] categories, address[] initialGates",
);

function creationBuild(input: Hex): { length: number; version: number; onchainWaitlist?: true } | undefined {
  if (input.toLowerCase().startsWith(seatRelistBytecode.toLowerCase())) {
    return { length: size(seatRelistBytecode), version: EVENT_CONTRACT_VERSION, onchainWaitlist: true };
  }
  const length = size(input);
  for (const build of previousBuilds) {
    if (length >= build.length && keccak256(slice(input, 0, build.length)) === build.hash) {
      return { length: build.length, version: build.version, ...(build.onchainWaitlist && { onchainWaitlist: true }) };
    }
  }
}

export async function eventRoles(client: ChainClient, event: Deployment) {
  const target = contract(event);
  const [organizer, treasury, operator] = await Promise.all([
    client.readContract({ ...target, functionName: "organizer" }),
    client.readContract({ ...target, functionName: "treasury" }),
    client.readContract({ ...target, functionName: "queueOperator" }),
  ]);
  return { organizer: address(organizer), treasury: address(treasury), operator: address(operator) };
}

export async function verifiedEvent(
  client: ChainClient, organizer: Address, token: Address, txHash: Hash, name: string,
  categories: string[], details: Deployment["details"],
) {
  const [receipt, tx] = await Promise.all([
    client.getTransactionReceipt({ hash: txHash }),
    client.getTransaction({ hash: txHash }),
  ]);
  const build = creationBuild(tx.input);
  if (receipt.status !== "success" || !receipt.contractAddress || !sameAddress(receipt.from, organizer) ||
      !build || tx.to !== null) {
    throw new Error("Expected an event deployed from the connected organizer wallet");
  }
  const constructor = seatRelistAbi.find((entry) => entry.type === "constructor")!;
  const encoded = slice(tx.input, build.length);
  // Both V5 escrow builds and V6 accept the same constructor arguments.
  const [config, tiers] = build.version >= 5
    ? decodeAbiParameters(constructor.inputs, encoded)
    : decodeAbiParameters(legacyConstructor, encoded);
  if (!sameAddress(config.organizer, organizer) || !sameAddress(config.paymentToken, token) || tiers.length !== categories.length) {
    throw new Error("Deployment token, organizer or categories do not match");
  }
  if (("name" in config && config.name !== name) ||
      tiers.some((tier, index) => "name" in tier && tier.name !== categories[index])) {
    throw new Error("Event or category names do not match the deployment");
  }
  if ("serviceFeeBps" in config && "serviceFeeRecipient" in config) {
    const fee = serviceFee();
    if (config.serviceFeeBps !== fee.serviceFeeBps || !sameAddress(String(config.serviceFeeRecipient), fee.serviceFeeRecipient)) {
      throw new Error("The event's service fee does not match this SeatRelist deployment");
    }
  }
  return {
    address: address(receipt.contractAddress), name, categories, details, chainId: client.chain.id, token,
    deployBlock: Number(receipt.blockNumber), deployTx: txHash, version: build.version,
    ...(build.onchainWaitlist ? { onchainWaitlist: build.onchainWaitlist } : {}),
  } satisfies Deployment;
}

export function gatesFor(store: Store, event: Deployment) {
  const roles = new Map<Address, { address: Address; epoch: string; enabled: boolean }>();
  for (const log of store.events(event.address)) {
    if (log.name !== "GateChanged") continue;
    const gate = address(log.args.gate);
    roles.set(gate, { address: gate, epoch: String(log.args.epoch), enabled: log.args.enabled === true });
  }
  return [...roles.values()];
}

export function importRows(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 500) throw new Error("Provide 1 to 500 wallets");
  return value.map((row: unknown) => {
    if (typeof row !== "object" || !row || Array.isArray(row)) throw new Error("Invalid wallet row");
    const { wallet, reference } = row as Record<string, unknown>;
    if (reference !== undefined && (typeof reference !== "string" || reference.length > 120)) {
      throw new Error("Invalid attendee reference");
    }
    const identity = typeof reference === "string" ? reference.trim().toLowerCase() : "";
    const buyer = address(wallet);
    if (buyer === zeroAddress) throw new Error("Invalid wallet address");
    return { wallet: buyer, identity: identity ? keccak256(stringToHex(identity)) : null };
  });
}

export function prepareWaitlistImport(store: Store, event: Deployment, tierId: bigint, rows: ReturnType<typeof importRows>) {
  const owners = new Map<Hash, Address>();
  const references = new Map<Address, Hash>();
  function update(wallet: Address, reference: Hash) {
    const previous = references.get(wallet);
    if (previous) owners.delete(previous);
    references.delete(wallet);
    if (reference !== zeroHash) {
      references.set(wallet, reference);
      owners.set(reference, wallet);
    }
  }
  for (const { name, args } of store.events(event.address)) {
    if (name === "WaitlistInvitationChanged") update(address(args.buyer), args.referenceHash as Hash);
  }
  const invitations = rows.map(({ wallet, identity }) => {
    const referenceHash = identity ? keccak256(encodePacked(["address", "bytes32"], [event.address, identity])) : zeroHash;
    if (identity) {
      const owner = owners.get(referenceHash);
      if (owner && owner !== wallet) throw new Error("This attendee reference already belongs to a different wallet");
      update(wallet, referenceHash);
    }
    return { wallet, referenceHash };
  });

  const requests = [];
  for (let start = 0; start < invitations.length; start += 32) {
    const data = encodeFunctionData({ abi: seatRelistAbi, functionName: "importWaitlist", args: [tierId, invitations.slice(start, start + 32)] });
    requests.push({ to: event.address, data, label: "Import waitlist wallets" });
  }
  return { requests, allowed: rows.length };
}

export function ticketImportRows(value: unknown, categories: string[]) {
  if (typeof value !== "string") throw new Error("Provide ticket rows as wallet,category");
  const lines = value.split(/\r?\n/).map((line, index) => ({ line: line.trim(), number: index + 1 }))
    .filter(({ line }) => line);
  if (/^wallet\s*,\s*category$/i.test(lines[0]?.line ?? "")) lines.shift();
  if (!lines.length || lines.length > 50) throw new Error("Provide 1 to 50 tickets per batch");

  return lines.map(({ line, number }) => {
    const comma = line.indexOf(",");
    if (comma < 0) throw new Error(`Line ${number}: use wallet,category`);
    const category = line.slice(comma + 1).trim().toLowerCase();
    let holder: Address;
    try {
      holder = address(line.slice(0, comma).trim());
      if (holder === zeroAddress) throw new Error();
    } catch {
      throw new Error(`Line ${number}: invalid wallet address`);
    }
    const matches = /^#[1-9]\d*$/.test(category) ? [Number(category.slice(1))] : categories.flatMap((name, i) =>
      name.toLowerCase() === category ? [i + 1] : []);
    const [tierId] = matches;
    if (matches.length !== 1 || tierId > categories.length) {
      throw new Error(`Line ${number}: use a unique category name or its number (for example #1)`);
    }
    return { holder, tierId: BigInt(tierId) };
  }).sort((a, b) => Number(a.tierId - b.tierId) || a.holder.localeCompare(b.holder));
}
