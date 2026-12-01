import type { Address } from "viem";
import { address, sameAddress, uint, type ChainClient } from "./chain.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import { readEventPage } from "./indexer.js";
import { QueueChain, type AuditEntry } from "./projection.js";
import {
  allocationKey, auditJson, auditPageSchema, auditRecordHash, confirmedAllocations, emptyAuditHead, enrollmentReceipt,
  verifyAuditCheckpoint, verifyQueueReceipt, type AuditAllocation, type AuditCheckpoint, type AuditRecord, type QueueReceipt,
} from "./queue-audit.js";
import type { ChainEvent, Checkpoint } from "./store.js";

interface VerificationScope {
  event: Address;
  tierId: string;
  signer: Address;
  confirmations: number;
  receipts?: QueueReceipt[];
  checkpoints?: AuditCheckpoint[];
}

export class AuditFailure extends Error {}

function requireEvidence(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AuditFailure(message);
}

export async function fetchQueueAudit(origin: URL, event: Address, tierId: string, signer: Address) {
  const url = new URL(`/events/${event}/tiers/${tierId}/queue/audit`, origin);
  const read = async (after: number) => {
    url.searchParams.set("after", String(after));
    url.searchParams.set("limit", "100");
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "error" });
    requireEvidence(response.ok, `Audit endpoint returned HTTP ${response.status}`);
    const parsed = auditPageSchema.safeParse(await response.json());
    requireEvidence(parsed.success, "Invalid audit response");
    return parsed.data;
  };
  const first = await read(0);
  const { checkpoint } = first;
  requireEvidence(sameAddress(checkpoint.event, event) && checkpoint.tierId === tierId &&
    await verifyAuditCheckpoint(checkpoint, signer), "Invalid signature or scope on the audit checkpoint");
  const records = first.records;
  while ((records.at(-1)?.index ?? 0) < checkpoint.index) {
    const after = records.at(-1)?.index ?? 0;
    const page = await read(after);
    requireEvidence(page.records[0]?.index === after + 1, "Audit pagination omitted a record");
    records.push(...page.records.filter(record => record.index <= checkpoint.index));
  }
  return { checkpoint, records };
}

function readTranscript(checkpoint: AuditCheckpoint, records: AuditRecord[]) {
  const active = new Map<string, AuditRecord<AuditAllocation>>();
  let head = emptyAuditHead;
  for (const record of records) {
    requireEvidence(record.index === head.index + 1 && record.previousHash === head.hash &&
      record.hash === auditRecordHash(checkpoint.event, checkpoint.tierId, record), `Invalid hash or position at audit record ${record.index}`);
    head = record;
    const { data } = record;
    if (data.kind === "rewind") {
      for (const [key, allocation] of active) if (allocation.data.block > data.aboveBlock) active.delete(key);
    } else if (data.kind === "allocation") {
      const key = allocationKey(data);
      requireEvidence(!active.has(key), `Duplicate allocation at audit record ${record.index}`);
      active.set(key, { ...record, data });
    }
  }
  requireEvidence(head.index === checkpoint.index && head.hash === checkpoint.hash, "Audit records do not reach the signed checkpoint");
  return active;
}

async function checkSavedEvidence(checkpoint: AuditCheckpoint, records: AuditRecord[], scope: VerificationScope) {
  for (const prior of scope.checkpoints ?? []) {
    requireEvidence(await verifyAuditCheckpoint(prior, scope.signer), `Invalid signature on saved checkpoint ${prior.index}`);
    const priorHash = prior.index === 0 ? emptyAuditHead.hash : records[prior.index - 1]?.hash;
    requireEvidence(prior.chainId === checkpoint.chainId && sameAddress(prior.event, checkpoint.event) &&
      prior.tierId === checkpoint.tierId && prior.deployBlock === checkpoint.deployBlock && prior.deployTx === checkpoint.deployTx &&
      prior.legacyThroughBlock === checkpoint.legacyThroughBlock && priorHash === prior.hash,
    `Saved checkpoint ${prior.index} contradicts the current audit log`);
  }
  for (const receipt of scope.receipts ?? []) {
    requireEvidence(await verifyQueueReceipt(receipt, scope.signer), `Invalid signature on receipt ${receipt.entryId}`);
    const record = records[receipt.sequence - 1];
    const { signer: _, signature: __, ...signed } = receipt;
    const { chainId, event, tierId } = checkpoint;
    requireEvidence(record?.data.kind === "enrolled" && auditJson(signed) ===
      auditJson(enrollmentReceipt({ chainId, event, tierId }, { ...record, data: record.data })),
    `Receipt ${receipt.entryId} is missing from or contradicts the audit log`);
  }
}

async function readCanonicalLogs(client: ChainClient, checkpoint: AuditCheckpoint, confirmations: number) {
  const [chainId, head, deployment, asOf] = await Promise.all([
    client.getChainId(), client.getBlockNumber(), client.getTransactionReceipt({ hash: checkpoint.deployTx }),
    client.getBlock({ blockNumber: BigInt(checkpoint.asOf.block) }),
  ]);
  const through = Number(head) - confirmations + 1;
  requireEvidence(chainId === checkpoint.chainId, "RPC chain ID does not match the audit checkpoint");
  requireEvidence(checkpoint.asOf.block <= through && asOf.hash === checkpoint.asOf.hash &&
    Number(asOf.timestamp) === checkpoint.asOf.time, "Audit checkpoint is unconfirmed or has been rewound");
  requireEvidence(deployment.status === "success" && deployment.contractAddress &&
    sameAddress(deployment.contractAddress, checkpoint.event) && Number(deployment.blockNumber) === checkpoint.deployBlock,
  "Deployment transaction does not match the audited event");
  const tierCount = await client.readContract({ address: checkpoint.event, abi: seatRelistAbi,
    functionName: "tierCount", blockNumber: BigInt(checkpoint.asOf.block) });
  requireEvidence(uint(checkpoint.tierId) <= tierCount, "Ticket category does not exist on chain");
  const anchor = through === checkpoint.asOf.block ? asOf : await client.getBlock({ blockNumber: BigInt(through) });
  const logs: ChainEvent[] = [];
  for (let start = checkpoint.deployBlock; start <= through; start += 1_000) {
    const page = await readEventPage(client, checkpoint.event, start, Math.min(through, start + 999));
    logs.push(...page.entries);
  }
  return { logs: logs.sort((first, second) => first.block - second.block || first.index - second.index), through, anchor: anchor.hash };
}

function matchAllocations(checkpoint: AuditCheckpoint, records: AuditRecord[], active: Map<string, AuditRecord<AuditAllocation>>,
  logs: ChainEvent[]) {
  const tiers = new Map(logs.filter(log => log.name === "PrimaryPurchased" || log.name === "TicketImported")
    .map(({ args }) => [String(uint(args.ticketId)), String(uint(args.tierId))]));
  const decisions = new Map<number, AuditAllocation>();
  let legacyAllocations = 0;
  let standbyFills = 0;
  for (const chain of confirmedAllocations(logs)) {
    const tier = tiers.get(chain.ticketId);
    requireEvidence(tier, `Missing ticket issuance for reservation ${chain.transactionHash}`);
    if (tier !== checkpoint.tierId) continue;
    requireEvidence(chain.block <= checkpoint.asOf.block, "Audit checkpoint is behind a confirmed allocation");
    const key = allocationKey(chain);
    const record = active.get(key);
    requireEvidence(record, `Confirmed reservation is missing from the log for ${key}`);
    const { kind: _, decisionIndex, ...published } = record.data;
    const legacy = chain.block <= checkpoint.legacyThroughBlock && decisionIndex === null;
    requireEvidence(auditJson(published) === auditJson({ ...chain, blockHash: legacy && published.blockHash === null ? null : chain.blockHash }),
      `Allocation does not match canonical reservation and standby logs for ${key}`);
    active.delete(key);
    if (chain.standbyLogIndex !== null) standbyFills++;
    if (legacy) {
      legacyAllocations++;
      continue;
    }
    requireEvidence(decisionIndex !== null && decisionIndex < record.index, `Confirmed reservation has no journaled queue decision for ${key}`);
    const decision = records[decisionIndex - 1]?.data;
    requireEvidence(!decisions.has(decisionIndex) && decision?.kind === "decision" &&
      decision.transactionHash === chain.transactionHash && decision.ticketId === chain.ticketId && decision.listingId === chain.listingId &&
      decision.basis.block >= checkpoint.deployBlock && decision.basis.block < chain.block,
    `Confirmed reservation does not match its queue decision for ${key}`);
    decisions.set(decisionIndex, record.data);
  }
  requireEvidence(active.size === 0, "Audit log contains allocations missing from the canonical chain");
  return { decisions, legacyAllocations, standbyFills };
}

async function replayDecisions(client: ChainClient, tierId: string, records: AuditRecord[], logs: ChainEvent[],
  decisions: Map<number, AuditAllocation>) {
  const entries = new Map<number, AuditEntry>();
  const current = new Map<Address, AuditEntry>();
  const bases = new Map<number, Checkpoint>();
  let lastEntryId = 0;
  let viewBlock = -1;
  let logIndex = 0;
  let chain = new QueueChain();
  for (const { index, data } of records) {
    if (data.kind === "enrolled") {
      requireEvidence(data.entryId > lastEntryId && (data.legacy || !data.withdrawn), `Invalid enrollment at audit record ${index}`);
      lastEntryId = data.entryId;
      const wallet = address(data.wallet);
      const previous = current.get(wallet);
      if (previous) previous.current = 0;
      const entry = { tier: tierId, id: data.entryId, buyer: wallet, afterBlock: data.joinedAfterBlock,
        current: 1, withdrawn: Number(data.withdrawn), restricted: data.restricted };
      entries.set(entry.id, entry);
      current.set(wallet, entry);
    } else if (data.kind === "withdrawn" || data.kind === "admission") {
      const entry = entries.get(data.entryId);
      requireEvidence(entry?.current && (data.kind === "admission" || !entry.withdrawn), `Invalid eligibility change at audit record ${index}`);
      if (data.kind === "withdrawn") entry.withdrawn = 1;
      else entry.restricted = data.restricted;
    } else if (data.kind === "decision") {
      const allocation = decisions.get(index);
      if (!allocation) continue;
      const entry = entries.get(data.entryId);
      requireEvidence(entry && sameAddress(entry.buyer, allocation.buyer) && entry.afterBlock <= data.basis.block,
        `Selected receipt does not match the allocation at audit record ${index}`);
      const { block, hash, time } = data.basis;
      if (!bases.has(block)) {
        const verified = await client.getBlock({ blockNumber: BigInt(block) });
        bases.set(block, { block, hash: verified.hash, time: Number(verified.timestamp) });
      }
      requireEvidence(bases.get(block)?.hash === hash && bases.get(block)?.time === time,
        `Decision basis at audit record ${index} was rewound or does not match the chain`);
      if (block < viewBlock) {
        chain = new QueueChain();
        logIndex = 0;
      }
      while (logIndex < logs.length && logs[logIndex].block <= block) chain.apply(logs[logIndex++]);
      viewBlock = block;
      const skipped = chain.decisionSkips(entries.values(), data.entryId, tierId, data.ticketId, data.listingId, time);
      requireEvidence(skipped && auditJson(skipped) === auditJson(data.skipped), `FIFO or skip evidence does not match at audit record ${index}`);
    }
  }
}

export async function verifyQueueAudit(client: ChainClient, checkpoint: AuditCheckpoint, records: AuditRecord[], scope: VerificationScope) {
  try {
    requireEvidence(sameAddress(checkpoint.event, scope.event) && checkpoint.tierId === scope.tierId &&
      checkpoint.chainId === client.chain.id && checkpoint.deployBlock <= checkpoint.legacyThroughBlock &&
      checkpoint.legacyThroughBlock <= checkpoint.asOf.block, "Audit scope is invalid or still being indexed");
    requireEvidence(await verifyAuditCheckpoint(checkpoint, scope.signer), "Invalid signature on the audit checkpoint");
    const active = readTranscript(checkpoint, records);
    await checkSavedEvidence(checkpoint, records, scope);
    const { logs, through, anchor } = await readCanonicalLogs(client, checkpoint, scope.confirmations);
    const { decisions, legacyAllocations, standbyFills } = matchAllocations(checkpoint, records, active, logs);
    await replayDecisions(client, checkpoint.tierId, records, logs, decisions);
    const [canonical, signedBlock] = await Promise.all([
      client.getBlock({ blockNumber: BigInt(through) }), client.getBlock({ blockNumber: BigInt(checkpoint.asOf.block) }),
    ]);
    requireEvidence(canonical.hash === anchor && signedBlock.hash === checkpoint.asOf.hash,
      "Chain changed during audit verification. Retry with a new checkpoint.");
    return { ok: true as const, records: records.length, receipts: scope.receipts?.length ?? 0, checkpoints: scope.checkpoints?.length ?? 0,
      auditedAllocations: decisions.size, legacyAllocations, standbyFills, legacyThroughBlock: checkpoint.legacyThroughBlock,
      checkedThroughBlock: through };
  } catch (error) {
    return { ok: false as const, reason: error instanceof AuditFailure ? error.message : "Could not verify the audit against the configured RPC" };
  }
}
