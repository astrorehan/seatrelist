import { decodeAbiParameters, keccak256, size, slice, stringToHex, type Address, type Hash, type Hex } from "viem";
import { address, contract, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi, seatRelistBytecode } from "./generated/seatRelist.js";
import type { Store } from "./store.js";

const previousCreationSize = 15_880;
const previousCreationHash = "0x6004b4ebeec187579eae8f42839166d6ca0e33199cae3b279c601f90b2fb3371";

function creationSize(input: Hex) {
  if (input.toLowerCase().startsWith(seatRelistBytecode.toLowerCase())) return size(seatRelistBytecode);
  // An organizer may be registering a transaction prepared before the rebrand.
  if (size(input) >= previousCreationSize && keccak256(slice(input, 0, previousCreationSize)) === previousCreationHash) {
    return previousCreationSize;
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
  const bytecodeSize = creationSize(tx.input);
  if (receipt.status !== "success" || !receipt.contractAddress || !sameAddress(receipt.from, organizer) ||
      bytecodeSize === undefined || tx.to !== null) {
    throw new Error("Expected an event deployed from the connected organizer wallet");
  }
  const constructor = seatRelistAbi.find((entry) => entry.type === "constructor")!;
  const [config, tiers] = decodeAbiParameters(constructor.inputs, slice(tx.input, bytecodeSize));
  if (!sameAddress(config.organizer, organizer) || !sameAddress(config.paymentToken, token) || tiers.length !== categories.length) {
    throw new Error("Deployment token, organizer or categories do not match");
  }
  return {
    address: address(receipt.contractAddress), name, categories, details, chainId: client.chain.id, token,
    deployBlock: Number(receipt.blockNumber), deployTx: txHash, version: 2,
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
    return { wallet: address(wallet), identity: identity ? keccak256(stringToHex(identity)) : null };
  });
}
