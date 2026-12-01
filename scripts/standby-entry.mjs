import { decodeFunctionResult, encodeFunctionData, verifyTypedData } from "viem";
import { agentRegistryAbi, agentRequestTypedData } from "../service/src/agent-checkout.ts";
export { agentOrderReference, agentRequestId } from "../service/src/agent-checkout.ts";
import { seatRelistAbi } from "../service/src/generated/seatRelist.ts";

export async function readStandbyTerms(wallet, event, tier, buyer, orderRef) {
  const call = { abi: seatRelistAbi, functionName: "standbyAuthorization" };
  const data = encodeFunctionData({ ...call, args: [BigInt(tier), buyer, orderRef] });
  const result = await wallet.request({ method: "eth_call", params: [{ to: event, data }, "latest"] });
  return decodeFunctionResult({ ...call, data: result });
}

export async function verifyAgentOperator(wallet, proof, name) {
  const call = { abi: agentRegistryAbi, functionName: "getAgent" };
  const data = encodeFunctionData({ ...call, args: [BigInt(proof.request.agentId)] });
  const result = await wallet.request({ method: "eth_call", params: [{ to: proof.request.registry, data }, "latest"] });
  const agent = decodeFunctionResult({ ...call, data: result });
  return agent.name === name && await verifyTypedData({
    ...agentRequestTypedData(proof.request), address: agent.operator, signature: proof.signature,
  });
}
