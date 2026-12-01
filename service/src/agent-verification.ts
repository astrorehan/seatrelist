import { verifyTypedData, zeroAddress, type Address, type Hash } from "viem";
import {
  agentOrderPreimage, agentOrderReference, agentRegistryAbi, agentRequestTypedData,
  type AdmittedAgentRequest, type AgentOrderProof, type SignedAgentRequest,
} from "./agent-checkout.js";
import { hasOnchainWaitlist, sameAddress, type ChainClient, type Deployment } from "./chain.js";

export interface AgentIdentity {
  id: string;
  name: string;
  endpoint: string;
  operator: Address;
  registry: Address;
  explorerUrl?: string;
}

export interface VerifiedAgent extends AgentIdentity {
  buyer: Address;
  orderRef: Hash;
  preimage: ReturnType<typeof agentOrderPreimage>;
  proof: AgentOrderProof;
}

export interface AgentProofSource {
  registry: Address;
  find(orderRef: Hash, hash: Hash): AgentOrderProof | undefined | Promise<AgentOrderProof | undefined>;
}

export async function authenticateAgent(
  client: ChainClient, registry: Address, signed: SignedAgentRequest, pinned?: AdmittedAgentRequest["registryBlock"],
) {
  const { request, signature } = signed;
  if (request.chainId !== client.chain.id || !sameAddress(registry, request.registry)) return;
  const block = await client.getBlock(pinned ? { blockNumber: BigInt(pinned.number) } : { blockTag: "latest" });
  if (!block.hash || (pinned && block.hash !== pinned.hash) || block.timestamp >= BigInt(request.validBefore)) return;
  const agent = await client.readContract({
    address: registry, abi: agentRegistryAbi, functionName: "getAgent", args: [BigInt(request.agentId)], blockNumber: block.number,
  }).catch(() => undefined);
  if (!agent || sameAddress(agent.operator, zeroAddress) ||
      !await verifyTypedData({ ...agentRequestTypedData(request), address: agent.operator, signature }).catch(() => false)) return;
  const base = client.chain.blockExplorers?.default.url;
  const identity: AgentIdentity = {
    id: request.agentId, ...agent, registry,
    ...(base && { explorerUrl: `${base}/token/${registry}/instance/${request.agentId}` }),
  };
  return { identity, registryBlock: { number: String(block.number), hash: block.hash } };
}

interface AgentFill {
  orderRef: Hash;
  buyer: Address;
  tierId: bigint;
  amount: bigint;
  blockNumber: bigint;
  blockHash: Hash;
  onchainEntryId?: bigint;
}

export async function verifyAgentPurchase(
  client: ChainClient, event: Deployment, registry: Address, proof: AgentOrderProof, fill: AgentFill,
): Promise<VerifiedAgent | undefined> {
  const { request, entryId, buyer } = proof;
  if (event.chainId !== request.chainId || !sameAddress(event.address, request.event) ||
      BigInt(request.tierId) !== fill.tierId || !sameAddress(buyer, fill.buyer) ||
      (!sameAddress(request.buyer, zeroAddress) && !sameAddress(request.buyer, buyer)) ||
      (request.entryId !== "0" && request.entryId !== entryId) ||
      (hasOnchainWaitlist(event) && String(fill.onchainEntryId) !== entryId) ||
      BigInt(entryId) <= 0n || fill.amount > BigInt(request.maxAmount) ||
      BigInt(proof.registryBlock.number) > fill.blockNumber || agentOrderReference(proof) !== fill.orderRef) return;
  const [verified, fillBlock] = await Promise.all([
    authenticateAgent(client, registry, proof, proof.registryBlock),
    client.getBlock({ blockNumber: fill.blockNumber }),
  ]);
  if (verified && fillBlock.hash === fill.blockHash && fillBlock.timestamp < BigInt(request.validBefore)) {
    return { ...verified.identity, buyer, orderRef: fill.orderRef, preimage: agentOrderPreimage(proof), proof };
  }
}
