import { parseEventLogs, type Address } from "viem";
import { hasOnchainWaitlist, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import type { ChainEvent, Store } from "./store.js";

const PAGE_SIZE = 1_000;

export async function readEventPage(client: ChainClient, event: Address, start: number, end: number) {
  const blockNumber = BigInt(end);
  const before = await client.getBlock({ blockNumber });
  const logs = await client.getLogs({ address: event, fromBlock: BigInt(start), toBlock: blockNumber });
  const after = await client.getBlock({ blockNumber });
  if (!before.hash || before.hash !== after.hash) throw new Error("Aevum changed while reading a log page");
  const entries: ChainEvent[] = parseEventLogs({ abi: seatRelistAbi, logs }).map((log) => ({
    block: Number(log.blockNumber),
    index: log.logIndex,
    tx: log.transactionHash,
    blockHash: log.blockHash,
    name: log.eventName,
    args: log.eventName === "EIP712DomainChanged" ? {} : log.args,
  }));
  return { checkpoint: { block: end, time: Number(after.timestamp), hash: before.hash }, entries };
}

export async function syncEvent(client: ChainClient, store: Store, deployment: Deployment, confirmations: number, maxPages = Infinity) {
  const head = Number(await client.getBlockNumber());
  const target = head - confirmations + 1;
  let cursor = store.cursor(deployment.address);

  if (cursor) {
    const block = cursor.block <= target ? await client.getBlock({ blockNumber: BigInt(cursor.block) }) : undefined;
    if (block?.hash !== cursor.hash) {
      const previous = store.checkpoints(deployment.address);
      cursor = undefined;
      for (const checkpoint of previous) {
        if (checkpoint.block > target) continue;
        const canonical = await client.getBlock({ blockNumber: BigInt(checkpoint.block) });
        if (canonical.hash === checkpoint.hash) {
          cursor = checkpoint;
          break;
        }
      }
      store.rewind(deployment.address, cursor?.block ?? deployment.deployBlock - 1);
    }
  }

  // Preserve the upgrade boundary before a multi-page catch-up, including across process restarts.
  if (!hasOnchainWaitlist(deployment) && target >= deployment.deployBlock) {
    store.startQueueAudit(deployment.address, cursor?.block ?? target);
  }
  let start = (cursor?.block ?? deployment.deployBlock - 1) + 1;
  for (let page = 0; start <= target && page < maxPages; page++) {
    const end = Math.min(target, start + PAGE_SIZE - 1);
    const { checkpoint, entries } = await readEventPage(client, deployment.address, start, end);
    store.commitPage(deployment.address, checkpoint, entries);
    start = end + 1;
  }
  return start > target;
}
