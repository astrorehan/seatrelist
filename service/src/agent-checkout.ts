import {
  encodeAbiParameters, hashTypedData, keccak256, parseAbi, parseAbiParameters,
  type Address, type Hash, type Hex,
} from "viem";

export const agentRegistryAbi = parseAbi([
  "function register(string name, string endpoint, address operator) returns (uint256 agentId)",
  "function getAgent(uint256 agentId) view returns ((string name, string endpoint, address operator))",
  "function setOperator(uint256 agentId, address operator)",
  "event AgentRegistered(uint256 indexed agentId, address indexed owner, string name, string endpoint)",
]);

export interface AgentRequest {
  chainId: number;
  registry: Address;
  agentId: string;
  event: Address;
  tierId: string;
  buyer: Address;
  entryId: string;
  maxAmount: string;
  validBefore: number;
  salt: Hash;
}

export interface SignedAgentRequest {
  request: AgentRequest;
  signature: Hex;
}

export interface AdmittedAgentRequest extends SignedAgentRequest {
  registryBlock: { number: string; hash: Hash };
}

export interface AgentOrderProof extends AdmittedAgentRequest {
  buyer: Address;
  entryId: string;
  orderSalt: Hash;
}

const types = {
  AgentStandbyRequest: [
    { name: "agentId", type: "uint256" },
    { name: "event", type: "address" },
    { name: "tierId", type: "uint256" },
    { name: "buyer", type: "address" },
    { name: "entryId", type: "uint256" },
    { name: "maxAmount", type: "uint256" },
    { name: "validBefore", type: "uint64" },
    { name: "salt", type: "bytes32" },
  ],
} as const;

export function agentRequestTypedData(request: AgentRequest) {
  return {
    domain: { name: "SeatRelist Agent Checkout", version: "1", chainId: request.chainId, verifyingContract: request.registry },
    types,
    primaryType: "AgentStandbyRequest" as const,
    message: {
      agentId: BigInt(request.agentId), event: request.event, tierId: BigInt(request.tierId),
      buyer: request.buyer, entryId: BigInt(request.entryId), maxAmount: BigInt(request.maxAmount),
      validBefore: BigInt(request.validBefore), salt: request.salt,
    },
  };
}

const requestIdParameters = parseAbiParameters("bytes32 requestHash, bytes signature");
const saltParameters = parseAbiParameters("bytes32 requestId, address buyer, bytes32 registryBlockHash");
const orderParameters = parseAbiParameters("uint256 chainId, address registry, uint256 agentId, address eventAddress, uint256 tierId, uint256 entryId, bytes32 salt");

export function agentRequestId(signed: SignedAgentRequest): Hash {
  return keccak256(encodeAbiParameters(requestIdParameters, [hashTypedData(agentRequestTypedData(signed.request)), signed.signature]));
}

export function agentOrderSalt(admitted: AdmittedAgentRequest, buyer: Address): Hash {
  return keccak256(encodeAbiParameters(saltParameters, [agentRequestId(admitted), buyer, admitted.registryBlock.hash]));
}

export function agentOrderPreimage(proof: AgentOrderProof) {
  const { chainId, registry, agentId, event, tierId } = proof.request;
  return { chainId, registry, agentId, event, tierId, entryId: proof.entryId, salt: proof.orderSalt };
}

export function agentOrderReference(proof: AgentOrderProof): Hash {
  const { chainId, registry, agentId, event, tierId, entryId, salt } = agentOrderPreimage(proof);
  if (salt !== agentOrderSalt(proof, proof.buyer)) throw new Error("The standby order salt does not match the signed agent request");
  return keccak256(encodeAbiParameters(orderParameters, [BigInt(chainId), registry, BigInt(agentId), event, BigInt(tierId), BigInt(entryId), salt]));
}
