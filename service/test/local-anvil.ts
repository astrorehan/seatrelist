import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { createTestClient, encodeFunctionData, http, type Abi, type Address, type Hex, type LocalAccount } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { api } from "../src/api.js";
import { address, assertChain, json, publicClient, type ChainClient, type Deployment } from "../src/chain.js";
import type { Store } from "../src/store.js";
import { write } from "../src/transactions.js";

const mnemonic = "test test test test test test test test test test test junk";

export function localAccount(addressIndex: number) {
  return mnemonicToAccount(mnemonic, { addressIndex });
}

export async function startLocalAnvil() {
  const socket = createServer();
  await once(socket.listen(0, "127.0.0.1"), "listening");
  const { port } = socket.address() as AddressInfo;
  await new Promise<void>((resolve) => socket.close(() => resolve()));

  const rpc = `http://127.0.0.1:${port}`;
  const oldRpc = process.env.SEATRELIST_RPC;
  process.env.SEATRELIST_RPC = rpc;
  const child = spawn("anvil", [
    "--host", "127.0.0.1", "--port", String(port), "--chain-id", "31337", "--mnemonic", mnemonic,
    "--hardfork", "shanghai", "--gas-price", "1000000000", "--block-base-fee-per-gas", "1", "--silent",
  ], { stdio: "ignore", windowsHide: true });
  let error: Error | undefined;
  child.on("error", (cause) => { error = cause; });
  const closed = new Promise<void>((resolve) => child.on("close", () => resolve()));
  async function close() {
    child.kill();
    await closed;
    if (oldRpc === undefined) delete process.env.SEATRELIST_RPC;
    else process.env.SEATRELIST_RPC = oldRpc;
  }

  try {
    for (let attempt = 0; ; attempt++) {
      if (error) throw error;
      const response = await fetch(rpc, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: '{"jsonrpc":"2.0","method":"eth_chainId","id":1,"params":[]}', signal: AbortSignal.timeout(500),
      }).catch(() => undefined);
      if (response?.ok) break;
      if (attempt >= 30) throw new Error("Local Anvil did not start");
      await delay(100);
    }
    const client = publicClient(31337);
    await assertChain(client, 31337);
    const control = createTestClient({ chain: client.chain, transport: http(rpc), mode: "anvil" });
    return { client, control, close };
  } catch (cause) {
    await close();
    throw cause;
  }
}

export async function startLocalDesk(
  client: ChainClient, store: Store, events: Deployment[], services: Parameters<typeof api>[4],
) {
  const origin = new URL("http://127.0.0.1");
  const server = api(client, store, events, origin, services);
  await once(server.listen(0, origin.hostname), "listening");
  origin.port = String((server.address() as AddressInfo).port);
  return {
    origin,
    async request(path: string, method = "GET", body?: object, token?: string) {
      const response = await fetch(new URL(path, origin), {
        method, signal: AbortSignal.timeout(10_000),
        headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
        body: body && json(body),
      });
      const result = await response.json();
      if (!response.ok) throw Object.assign(new Error(JSON.stringify(result)), { status: response.status, code: result.code });
      return result;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export async function deployMockUSD8(client: ChainClient, owner: LocalAccount) {
  const artifact = JSON.parse(await readFile("out/MockUSD8.sol/MockUSD8.json", "utf8")) as {
    abi: Abi; bytecode: { object: Hex };
  };
  const token = address((await write(client, owner, { data: artifact.bytecode.object })).contractAddress);
  return {
    token,
    mint: (recipient: Address, amount: bigint) => write(client, owner, { to: token, data: encodeFunctionData({
      abi: artifact.abi, functionName: "mint", args: [recipient, amount],
    }) }),
  };
}
