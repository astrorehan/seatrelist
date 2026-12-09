import { isHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { api } from "./api.js";
import { assertChain, loadDeployments, publicClient, sameAddress, verifyDeployment } from "./chain.js";
import { Push } from "./push.js";
import { returnShowcaseSeat, type ShowcaseReturns } from "./showcase-returns.js";
import { Relay } from "./relay.js";
import { DemoFaucet } from "./demo-faucet.js";
import { Store } from "./store.js";
import { Worker, workerOptions } from "./worker.js";
import { assertWritableChain } from "./transactions.js";
import { configuredAgentRegistry, configuredQueueOperators, databasePath, setting } from "./config.js";

const isVercel = process.env.VERCEL === "1";
const deployments = await loadDeployments(setting("SEATRELIST_DEPLOYMENTS") ?? "deployments/aevum.json");
const client = publicClient(deployments[0].chainId);
await assertChain(client, deployments[0].chainId);
await Promise.all(deployments.map((event) => verifyDeployment(client, event)));
const dbPath = isVercel ? setting("SEATRELIST_DB") ?? ":memory:" : databasePath(client.chain.id);
const store = new Store(dbPath, client.chain.id);
for (const event of store.registeredEvents()) {
  if (!deployments.some(({ address }) => event.address === address)) {
    if (event.chainId !== client.chain.id) throw new Error("Registered event uses a different chain");
    await verifyDeployment(client, event);
    deployments.push(event);
  }
}
const operators = configuredQueueOperators();
if (operators.length) assertWritableChain(client.chain.id);
const options = workerOptions();
const worker = new Worker(client, store, deployments, options, operators);
const port = Number(process.env.PORT ?? (isVercel ? "80" : "8787"));
const deploymentHost = process.env.VERCEL_ENV === "production"
  ? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL
  : process.env.VERCEL_URL;
const defaultOrigin = isVercel && deploymentHost ? `https://${deploymentHost}` : `http://127.0.0.1:${port}`;
const origin = new URL(setting("SEATRELIST_ORIGIN") ?? defaultOrigin);
const relayKey = setting("SEATRELIST_RELAYER_KEY");
if (relayKey && (!isHex(relayKey) || relayKey.length !== 66)) throw new Error("Invalid relayer key");
const relayAccount = relayKey && isHex(relayKey) ? privateKeyToAccount(relayKey) : undefined;
if (relayAccount) assertWritableChain(client.chain.id);
if (relayAccount && operators.some(({ address }) => sameAddress(address, relayAccount.address))) {
  throw new Error("Use separate wallets for the queue worker and the payment relayer");
}
const relay = relayAccount ? new Relay(client, store, relayAccount, options.gasPriceCap, options.confirmations) : undefined;
const faucetKey = setting("SEATRELIST_FAUCET_KEY");
if (faucetKey && (!isHex(faucetKey) || faucetKey.length !== 66)) throw new Error("Invalid demo faucet key");
const faucetAccount = faucetKey && isHex(faucetKey) ? privateKeyToAccount(faucetKey) : undefined;
if (faucetAccount) assertWritableChain(client.chain.id);
if (faucetAccount && [...operators.map(({ address }) => address), relayAccount?.address].some((wallet) => wallet && sameAddress(wallet, faucetAccount.address))) {
  throw new Error("Use a separate wallet for the demo faucet");
}
const demoFaucet = faucetAccount ? new DemoFaucet(client, store, faucetAccount, deployments[0].token, undefined, undefined, options.gasPriceCap) : undefined;
const pushMode = setting("SEATRELIST_PUSH") ?? (isVercel ? "off" : "on");
const push = pushMode === "off" ? undefined : new Push(store, origin);
const agentRegistry = await configuredAgentRegistry(client.chain.id);
const inventorySetting = setting("SEATRELIST_SHOWCASE_RETURNS");
const showcaseReturns: ShowcaseReturns | undefined = inventorySetting && JSON.parse(inventorySetting);
const showcase = deployments.find(event => event.address === showcaseReturns?.event);
const server = api(client, store, deployments, origin, { worker, relay, push, confirmations: options.confirmations, agentRegistry, showcaseReturns, demoFaucet });

async function tick() {
  try {
    await worker.tick();
    if (showcase && showcaseReturns) await returnShowcaseSeat(client, store, showcase, showcaseReturns);
    void push?.tick(deployments).catch(() => console.warn("Waitlist notifications could not be processed"));
    void relay?.tick().catch(() => console.warn("Relayer reconciliation failed"));
  } catch (error) {
    const message = error instanceof Error && "shortMessage" in error ? String(error.shortMessage)
      : error instanceof Error ? error.message : "unknown";
    console.warn("Queue polling:", message.split("\n")[0]);
  }
}

if (isVercel) void tick();
else await tick();
const timer = setInterval(() => void tick(), 3_000);
const host = setting("SEATRELIST_HOST") ?? process.env.SEATRELIST_CONTAINER_HOST ?? "127.0.0.1";
server.listen(port, host, () => {
  const mode = operators.length ? `automatic queue with ${operators.length} operator(s)` : "read-only indexer";
  console.log(`SeatRelist API ready on port ${port}, ${mode}`);
});

function stop() {
  clearInterval(timer);
  server.close(() => process.exit(0));
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
