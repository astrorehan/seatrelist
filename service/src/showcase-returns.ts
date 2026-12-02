import { decodeFunctionData, keccak256, parseTransaction, type Address, type Hex } from "viem";
import { AEVUM_CHAIN_ID, contract, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import { Projection } from "./projection.js";
import type { Store } from "./store.js";

// The showcase seller pre-signs only listForResale for its own test tickets. The hosted desk
// holds no seller key. Allocation and payment continue through the ordinary FIFO worker.
export interface ShowcaseReturns {
  event: Address;
  seller: Address;
  tier: string;
  firstNonce: number;
  listings: Hex[];
}

export async function returnShowcaseSeat(
  client: ChainClient, store: Store, event: Deployment, inventory: ShowcaseReturns,
) {
  if (![AEVUM_CHAIN_ID, 440050].includes(client.chain.id) || event.chainId !== client.chain.id ||
      !sameAddress(event.address, inventory.event)) return;
  const view = new Projection(store, event);
  const cursor = view.cursor;
  if (!cursor || view.availableListings().some(listing => listing.tier === inventory.tier)) return;
  const orders = store.onchainEntries(event.address).flatMap(entry => {
    if (entry.tier !== inventory.tier) return [];
    const order = store.standbyOrder(entry.id);
    if (!order || Number(order.validBefore) <= cursor.time) return [];
    const status = view.status(inventory.tier, entry.buyer);
    return status.state === "waiting" && status.entryId === entry.id ? [{ buyer: entry.buyer, order }] : [];
  });
  if (!orders.length) return;

  // Use the indexed nonce so a retry or an indexer catching up reuses the same signed listing.
  const nonce = await client.getTransactionCount({ address: inventory.seller, blockNumber: BigInt(cursor.block) });
  const raw = inventory.listings[nonce - inventory.firstNonce];
  if (!raw) return;
  const target = contract(event);
  if (await client.readContract({ ...target, functionName: "cancelled" })) return;
  let armed = false;
  for (const { buyer, order } of orders) {
    const [current, , revoked] = await client.readContract({ ...target, functionName: "standbyAuthorization",
      args: [BigInt(inventory.tier), buyer, order.orderRef] });
    if (current === order.nonce && !revoked) { armed = true; break; }
  }
  if (!armed) return;
  const tx = parseTransaction(raw);
  const call = tx.data && decodeFunctionData({ abi: seatRelistAbi, data: tx.data });
  if (tx.chainId !== client.chain.id || tx.nonce !== nonce || !tx.to || !sameAddress(tx.to, event.address) ||
      tx.value || !call || call.functionName !== "listForResale") throw new Error("Invalid showcase listing");
  const hash = keccak256(raw);
  if (await client.getTransaction({ hash }).catch(() => null)) return;
  await client.sendRawTransaction({ serializedTransaction: raw });
}
