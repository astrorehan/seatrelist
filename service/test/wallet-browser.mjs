import assert from "node:assert/strict";
import { decodeFunctionData } from "viem";
import { walletClient } from "../../dist/service/src/chain.js";
import { seatRelistAbi } from "../../dist/service/src/generated/seatRelist.js";

export async function walletPage(browser, client, account, origin) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const calls = new Map();
  let chainId = 1;
  const afterSend = new Map();
  await context.exposeBinding("seatRelistTestWallet", async ({ frame }, { method, params }) => {
    if (new URL(frame.url()).origin !== origin) throw new Error("Invalid test wallet origin");
    switch (method) {
      case "eth_accounts":
      case "eth_requestAccounts": return [account.address];
      case "eth_chainId": return `0x${chainId.toString(16)}`;
      case "wallet_switchEthereumChain":
      case "wallet_addEthereumChain": chainId = Number(params[0].chainId); return null;
      case "personal_sign": return account.signMessage({ message: { raw: params[0] } });
      case "eth_gasPrice": return `0x${(await client.getGasPrice()).toString(16)}`;
      case "eth_call": return (await client.call(params[0])).data;
      case "eth_estimateGas": {
        const [{ from, to, data, value }] = params;
        return `0x${(await client.estimateGas({ account: from, to, data, value: BigInt(value) })).toString(16)}`;
      }
      case "eth_signTypedData_v4": {
        const { domain, types, primaryType, message } = JSON.parse(params[1]);
        return account.signTypedData({ domain, types, primaryType, message });
      }
      case "eth_sendTransaction": {
        assert.equal(chainId, client.chain.id);
        const [{ from, to, data, value }] = params;
        assert.equal(from.toLowerCase(), account.address.toLowerCase());
        const hash = await walletClient(client.chain.id, account).sendTransaction({ type: "legacy", to, data, value: BigInt(value) });
        const operation = to === undefined ? "deploy" : (() => {
          try { return decodeFunctionData({ abi: seatRelistAbi, data }).functionName; } catch { return "approve"; }
        })();
        if (!calls.has(operation)) calls.set(operation, []);
        calls.get(operation).push(hash);
        if (afterSend.has(operation)) {
          const callback = afterSend.get(operation);
          afterSend.delete(operation);
          await callback();
        }
        return hash;
      }
      default: throw new Error(`Unhandled test wallet method ${method}`);
    }
  });
  await context.addInitScript(() => {
    const listeners = new Map();
    let declined;
    window.ethereum = {
      isMetaMask: true,
      request: async (payload) => {
        if (declined === payload.method) {
          declined = undefined;
          throw Object.assign(new Error("User rejected the request."), { code: 4001 });
        }
        return window.seatRelistTestWallet(payload);
      },
      on(event, listener) { listeners.set(event, listener); },
    };
    window.switchTestWallet = (address) => listeners.get("accountsChanged")?.([address]);
    window.declineTestWalletRequest = (method) => { declined = method; };
  });
  return {
    page, context, calls,
    async switchAccount(next) {
      account = next;
      await page.evaluate((address) => window.switchTestWallet(address), next.address);
    },
    declineNext: (method) => page.evaluate((value) => window.declineTestWalletRequest(value), method),
    afterSend: (operation, callback) => { afterSend.set(operation, callback); },
    changeNetworkAfter: (operation) => { afterSend.set(operation, () => { chainId = 1; }); },
  };
}
