import { decodeAbiParameters, keccak256, stringToHex, type Address, type Hash, type Hex } from "viem";
import { address, contract, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import { seatRelayAbi, seatRelayBytecode } from "./generated/seatRelay.js";
import type { Store } from "./store.js";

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
  const bytecode = seatRelayBytecode.toLowerCase();
  if (receipt.status !== "success" || !receipt.contractAddress || !sameAddress(receipt.from, organizer) ||
      !tx.input.toLowerCase().startsWith(bytecode) || tx.to !== null) {
    throw new Error("Expected an event deployed from the connected organizer wallet");
  }
  const constructor = seatRelayAbi.find((entry) => entry.type === "constructor")!;
  const [config, tiers] = decodeAbiParameters(constructor.inputs, `0x${tx.input.slice(bytecode.length)}` as Hex);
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
