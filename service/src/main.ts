import { isHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { api } from "./api.js";
import { assertChain, loadDeployments, publicClient, sameAddress, verifyDeployment } from "./chain.js";
import { Push } from "./push.js";
import { Relay } from "./relay.js";
import { Store } from "./store.js";
import { Worker, workerOptions } from "./worker.js";
import { assertWritableChain } from "./transactions.js";

const deployments = await loadDeployments(process.env.SEATRELAY_DEPLOYMENTS ?? "deployments/aevum.json");
const client = publicClient(deployments[0].chainId);
await assertChain(client, deployments[0].chainId);
await Promise.all(deployments.map((event) => verifyDeployment(client, event)));
const store = new Store(process.env.SEATRELAY_DB ?? `data/seatrelay-${client.chain.id}.sqlite`, client.chain.id);
for (const event of store.registeredEvents()) {
  if (!deployments.some(({ address }) => event.address === address)) {
    if (event.chainId !== client.chain.id) throw new Error("Registered event uses a different chain");
    await verifyDeployment(client, event);
    deployments.push(event);
  }
}
const key = process.env.SEATRELAY_OPERATOR_KEY;
if (key && (!isHex(key) || key.length !== 66)) throw new Error("Invalid operator key");
const operator = key && isHex(key) ? privateKeyToAccount(key) : undefined;
if (operator) assertWritableChain(deployments[0].chainId);
const options = workerOptions();
const worker = new Worker(client, store, deployments, options, operator);
const port = Number(process.env.PORT ?? "8787");
const origin = new URL(process.env.SEATRELAY_ORIGIN ?? `http://127.0.0.1:${port}`);
const relayKey = process.env.SEATRELAY_RELAYER_KEY;
if (relayKey && (!isHex(relayKey) || relayKey.length !== 66)) throw new Error("Invalid relayer key");
const relayAccount = relayKey && isHex(relayKey) ? privateKeyToAccount(relayKey) : undefined;
if (relayAccount) assertWritableChain(client.chain.id);
if (operator && relayAccount && sameAddress(operator.address, relayAccount.address)) {
  throw new Error("Use separate wallets for the queue worker and the payment relayer");
}
const relay = relayAccount ? new Relay(client, store, relayAccount, options.gasPriceCap, options.confirmations) : undefined;
const push = process.env.SEATRELAY_PUSH === "off" ? undefined : new Push(store, origin);
const server = api(client, store, deployments, origin, { worker, relay, push, confirmations: options.confirmations });

let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    await worker.tick();
    void push?.tick(deployments).catch(() => console.warn("Waitlist notifications could not be processed"));
    void relay?.tick().catch(() => console.warn("Relayer reconciliation failed"));
  } catch (error) {
    const message = error instanceof Error && "shortMessage" in error ? String(error.shortMessage)
      : error instanceof Error ? error.message : "unknown";
    console.warn("Queue polling:", message.split("\n")[0]);
  } finally {
    busy = false;
  }
}

await tick();
const timer = setInterval(() => void tick(), 3_000);
server.listen(port, process.env.SEATRELAY_HOST ?? "127.0.0.1", () => {
  console.log(`SeatRelay API ready on port ${port}, ${operator ? "automatic queue" : "read-only indexer"}`);
});

function stop() {
  clearInterval(timer);
  server.close(() => process.exit(0));
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
