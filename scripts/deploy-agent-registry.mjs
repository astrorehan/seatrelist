import { readFile, writeFile } from "node:fs/promises";
import { encodeFunctionData, keccak256 } from "viem";
import { agentRegistryAbi } from "../dist/service/src/agent-checkout.js";
import { AEVUM_CHAIN_ID, address, assertChain, publicClient, sameAddress } from "../dist/service/src/chain.js";
import { accountFrom, write } from "../dist/service/src/transactions.js";

const manifest = "deployments/agent-registry.json";
const agentName = "SeatRelist Concierge";
const endpoint = "https://www.seatrelist.xyz/mcp";

async function main() {
  const client = publicClient(AEVUM_CHAIN_ID);
  await assertChain(client, AEVUM_CHAIN_ID);
  const deployer = accountFrom("SEATRELIST_DEPLOYER_KEY");
  const agent = accountFrom("SEATRELIST_AGENT_KEY");
  if (sameAddress(deployer.address, agent.address)) throw new Error("Use a dedicated agent wallet");

  const save = (record) => writeFile(manifest, JSON.stringify(record, null, 2) + "\n");
  let record;
  try {
    record = JSON.parse(await readFile(manifest, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (!record) {
    const artifact = JSON.parse(await readFile("out/AgentRegistry.sol/AgentRegistry.json", "utf8"));
    const data = artifact.bytecode.object;
    const receipt = await write(client, deployer, { data });
    record = {
      chainId: AEVUM_CHAIN_ID, address: address(receipt.contractAddress),
      deployBlock: Number(receipt.blockNumber), deployTx: receipt.transactionHash,
      compiler: "0.8.28", evm: "shanghai", optimizerRuns: 200, viaIR: true,
      creationBytecodeHash: keccak256(data), sourceVerified: false,
    };
    await save(record);
    console.log(`Agent Registry ${record.address} deployed in ${record.deployTx}`);
  }
  if (record.chainId !== AEVUM_CHAIN_ID || !await client.getCode({ address: record.address })) {
    throw new Error("Registry manifest does not point to an Aevum contract");
  }
  const target = { address: record.address, abi: agentRegistryAbi };
  const readRegistration = () => client.getContractEvents({
    ...target, eventName: "AgentRegistered", args: { agentId: 1n }, fromBlock: BigInt(record.deployBlock), toBlock: "latest", strict: true,
  });
  let [registration] = await readRegistration();
  if (!registration) {
    const data = encodeFunctionData({ abi: agentRegistryAbi, functionName: "register", args: [agentName, endpoint, agent.address] });
    const [gas, gasPrice, balance] = await Promise.all([
      client.estimateGas({ account: agent.address, to: target.address, data }),
      client.getGasPrice(),
      client.getBalance({ address: agent.address }),
    ]);
    const gasBudget = 2n * gas * gasPrice;
    if (balance < gasBudget) await write(client, deployer, { to: agent.address, value: gasBudget - balance });
    const receipt = await write(client, agent, { to: target.address, data });
    [registration] = await readRegistration();
    if (!registration) throw new Error(`Registration event has not indexed for ${receipt.transactionHash}`);
  }
  const identity = await client.readContract({ ...target, functionName: "getAgent", args: [1n] });
  if (!sameAddress(registration.args.owner, agent.address) || !sameAddress(identity.operator, agent.address) ||
      identity.name !== agentName || identity.endpoint !== endpoint) {
    throw new Error("Agent #1 differs from the SeatRelist Concierge registration");
  }
  record.agent = {
    id: "1", name: agentName, endpoint, owner: agent.address, operator: identity.operator,
    registerTx: registration.transactionHash, registerBlock: Number(registration.blockNumber),
  };
  await save(record);
  console.log(`Agent #1 ${agent.address} registered in ${registration.transactionHash}`);
}

await main().catch((error) => {
  console.error(String(error.shortMessage ?? error.message).split("\n")[0]);
  process.exitCode = 1;
});
