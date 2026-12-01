import { keccak256, stringToHex, verifyTypedData, zeroHash, type Address, type Hash, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { z } from "zod";
import { address, json, sameAddress, uint } from "./chain.js";
import type { ChainEvent } from "./store.js";

const wallet = z.custom<Address>(value => typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value));
const hash = z.custom<Hash>(value => typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value));
const signature = z.custom<Hex>(value => typeof value === "string" && /^0x[0-9a-fA-F]{130}$/.test(value));
const id = z.int().positive();
const height = z.int().nonnegative();
const quantity = z.string().regex(/^[1-9]\d{0,77}$/);
const block = z.strictObject({ block: height, time: height, hash });
const scope = { chainId: id, event: wallet, tierId: quantity };

export const queueReceiptSchema = z.strictObject({
  ...scope, wallet, entryId: id, sequence: id, joinedAfterBlock: height, legacy: z.boolean(), enrollmentHash: hash,
  signer: wallet, signature,
});
export type QueueReceipt = z.infer<typeof queueReceiptSchema>;

export const auditCheckpointSchema = z.strictObject({
  ...scope, deployBlock: height, deployTx: hash, legacyThroughBlock: height, asOf: block, index: height, hash,
  signer: wallet, signature,
});
export type AuditCheckpoint = z.infer<typeof auditCheckpointSchema>;

const skipReason = z.enum(["listing_holder", "active_offer", "withdrawn", "restricted", "expired", "purchased", "superseded"]);
export type SkipReason = z.infer<typeof skipReason>;

const allocationFields = {
  block: height, blockHash: hash.nullable(), logIndex: height, transactionHash: hash,
  ticketId: quantity, listingId: quantity, offerId: quantity, buyer: wallet, expiresAt: height,
  standbyLogIndex: height.nullable(),
};
export type ChainAllocation = z.infer<z.ZodObject<typeof allocationFields>>;

const auditData = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("enrolled"), entryId: id, wallet, joinedAfterBlock: height,
    legacy: z.boolean(), withdrawn: z.boolean(), restricted: z.boolean() }),
  z.strictObject({ kind: z.literal("withdrawn"), entryId: id }),
  z.strictObject({ kind: z.literal("admission"), entryId: id, restricted: z.boolean() }),
  z.strictObject({ kind: z.literal("decision"), entryId: id, transactionHash: hash, ticketId: quantity,
    listingId: quantity, basis: block, skipped: z.array(z.strictObject({ entryId: id, reason: skipReason })) }),
  z.strictObject({ kind: z.literal("allocation"), ...allocationFields, decisionIndex: id.nullable() }),
  z.strictObject({ kind: z.literal("rewind"), aboveBlock: z.int().min(-1) }),
]);
export type AuditData = z.infer<typeof auditData>;
export type Enrollment = Extract<AuditData, { kind: "enrolled" }>;
export type AuditDecision = Extract<AuditData, { kind: "decision" }>;
export type AuditAllocation = Extract<AuditData, { kind: "allocation" }>;

const recordSchema = z.strictObject({ index: id, previousHash: hash, hash, data: auditData });
export type AuditRecord<T = AuditData> = Omit<z.infer<typeof recordSchema>, "data"> & { data: T };

export const auditPageSchema = z.strictObject({
  checkpoint: auditCheckpointSchema, records: z.array(recordSchema), nextAfter: height.nullable(),
});

export const emptyAuditHead: { index: number; hash: Hash } = { index: 0, hash: zeroHash };

// Sort object keys so the wire encoding and property insertion order cannot change a digest.
export function auditJson(value: unknown) {
  return JSON.stringify(value, (_key, field: unknown) => {
    if (field === null || typeof field !== "object" || Array.isArray(field)) return field;
    return Object.fromEntries(Object.entries(field).sort(([first], [second]) => first < second ? -1 : first > second ? 1 : 0));
  });
}

function digest(value: unknown) {
  return keccak256(stringToHex(auditJson(value)));
}

export function auditRecordHash(event: Address, tierId: string, record: Omit<AuditRecord, "hash">) {
  return digest(["SeatRelistQueueAudit/1", event.toLowerCase(), tierId, record.index, record.previousHash, record.data]);
}

type Signed<T> = Omit<T, "signer" | "signature">;

function domain({ event, chainId }: { event: Address; chainId: number }) {
  return { name: "SeatRelist Queue Audit", version: "1", chainId, verifyingContract: event };
}

export function queueReceiptTypedData(receipt: Signed<QueueReceipt>) {
  return {
    domain: domain(receipt),
    types: { QueueReceipt: [
      { name: "tierId", type: "uint256" }, { name: "wallet", type: "address" },
      { name: "entryId", type: "uint256" }, { name: "sequence", type: "uint256" },
      { name: "joinedAfterBlock", type: "uint256" }, { name: "legacy", type: "bool" },
      { name: "enrollmentHash", type: "bytes32" },
    ] },
    primaryType: "QueueReceipt",
    message: { tierId: uint(receipt.tierId), wallet: receipt.wallet, entryId: BigInt(receipt.entryId),
      sequence: BigInt(receipt.sequence), joinedAfterBlock: BigInt(receipt.joinedAfterBlock), legacy: receipt.legacy,
      enrollmentHash: receipt.enrollmentHash },
  } as const;
}

function checkpointTypedData(checkpoint: Signed<AuditCheckpoint>) {
  return {
    domain: domain(checkpoint),
    types: { QueueAuditCheckpoint: [{ name: "checkpointHash", type: "bytes32" }] },
    primaryType: "QueueAuditCheckpoint",
    message: { checkpointHash: digest(checkpoint) },
  } as const;
}

export function enrollmentReceipt(scope: Pick<QueueReceipt, "chainId" | "event" | "tierId">, record: AuditRecord<Enrollment>) {
  const { entryId, wallet, joinedAfterBlock, legacy } = record.data;
  return { ...scope, wallet, entryId, sequence: record.index, joinedAfterBlock, legacy, enrollmentHash: record.hash };
}

export function queueAuditSigner(key: Hex) {
  const account = privateKeyToAccount(key);
  return {
    async receipt(receipt: Signed<QueueReceipt>): Promise<QueueReceipt> {
      return { ...receipt, signer: account.address, signature: await account.signTypedData(queueReceiptTypedData(receipt)) };
    },
    async checkpoint(value: Signed<AuditCheckpoint>): Promise<AuditCheckpoint> {
      return { ...value, signer: account.address, signature: await account.signTypedData(checkpointTypedData(value)) };
    },
  };
}

export function verifyAuditCheckpoint({ signer, signature, ...rest }: AuditCheckpoint, expected: Address) {
  return sameAddress(signer, expected) && verifyTypedData({ ...checkpointTypedData(rest), address: expected, signature }).catch(() => false);
}

export async function verifyQueueReceipt({ signer, signature, ...rest }: QueueReceipt, expected: Address) {
  try {
    return sameAddress(signer, expected) && await verifyTypedData({ ...queueReceiptTypedData(rest), address: expected, signature });
  } catch {
    return false;
  }
}

export function allocationKey({ transactionHash, logIndex }: ChainAllocation) {
  return `${transactionHash}/${logIndex}`;
}

// A standby fill and its reservation share a transaction. Publish the two log positions in one allocation.
export function confirmedAllocations(logs: ChainEvent[]): ChainAllocation[] {
  const offerKey = ({ tx, args }: ChainEvent) => `${tx}/${uint(args.ticketId)}/${uint(args.offerId)}`;
  const fills = new Map(logs.filter(({ name }) => name === "StandbyFilled").map(log => [offerKey(log), log]));
  const allocations = logs.filter(({ name }) => name === "OfferReserved").map((log) => {
    const fill = fills.get(offerKey(log));
    const { args } = log;
    const buyer = address(args.buyer);
    if (fill && (fill.block !== log.block || fill.index <= log.index || !sameAddress(address(fill.args.buyer), buyer))) {
      throw new Error("Standby fill does not match its reservation");
    }
    fills.delete(offerKey(log));
    return { block: log.block, blockHash: log.blockHash ?? null, logIndex: log.index, transactionHash: log.tx,
      ticketId: String(uint(args.ticketId)), listingId: String(uint(args.listingId)), offerId: String(uint(args.offerId)),
      buyer, expiresAt: Number(uint(args.expiresAt)), standbyLogIndex: fill?.index ?? null };
  });
  if (fills.size) throw new Error("Standby fill is missing its reservation");
  return allocations.sort((first, second) => first.block - second.block || first.logIndex - second.logIndex);
}
