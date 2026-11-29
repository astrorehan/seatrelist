import { decodeFunctionResult, encodeFunctionData } from "viem";
import { seatRelistAbi } from "../service/src/generated/seatRelist.ts";

export async function readStandbyTerms(wallet, event, tier, buyer, orderRef) {
  const call = { abi: seatRelistAbi, functionName: "standbyAuthorization" };
  const data = encodeFunctionData({ ...call, args: [BigInt(tier), buyer, orderRef] });
  const result = await wallet.request({ method: "eth_call", params: [{ to: event, data }, "latest"] });
  return decodeFunctionResult({ ...call, data: result });
}
