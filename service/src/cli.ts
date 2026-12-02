import { configuredAgentRegistry, configuredQueueOperators, databasePath, setting } from "./config.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { encodeFunctionData, erc20Abi, hashMessage, isHash, parseEther, parseUnits, type LocalAccount } from "viem";
import {
  AEVUM_CHAIN_ID, TUSD8, address, assertChain, contract, json, loadDeployments, publicClient, sameAddress, uint,
  type ChainClient, type Deployment,
} from "./chain.js";
import type { AgentProofSource } from "./agent-verification.js";
import { runDemo } from "./demo.js";
import { runEscrowDemo } from "./escrow-demo.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import { syncEvent } from "./indexer.js";
import { auditCheckpointSchema, queueReceiptSchema, type AuditCheckpoint, type QueueReceipt } from "./queue-audit.js";
import { AuditFailure, fetchQueueAudit, verifyQueueAudit } from "./queue-verify.js";
import { buildReport, inspectReceipt, reportCsv } from "./report.js";
import { Store } from "./store.js";
import { accountFrom, assertWritableChain, checkIn, deployEvent, parseEventSetup, signCheckIn, transferUSD8, write, type Permit } from "./transactions.js";
import { Worker, workerOptions } from "./worker.js";

const [command, ...args] = process.argv.slice(2);
const manifest = setting("SEATRELIST_DEPLOYMENTS") ?? "deployments/aevum.json";
const chainId = Number(setting("SEATRELIST_CHAIN_ID") ?? AEVUM_CHAIN_ID);
const categories = [
  { name: "General", price: "2", capacity: 1 },
  { name: "Supporter", price: "3", capacity: 2 },
];

function out(value: unknown) {
  console.log(JSON.stringify(JSON.parse(json(value)), null, 2));
}

async function save(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(JSON.parse(json(value)), null, 2) + "\n");
}

async function connect(expected: number) {
  const client = publicClient(expected);
  await assertChain(client, expected);
  return client;
}

async function recordDeploy(result: { deployment: Deployment; constructorData: `0x${string}`; demoListing?: { title: string; category: string } }) {
  let existing: unknown[];
  try {
    existing = JSON.parse(await readFile(manifest, "utf8")) as unknown[];
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    existing = [];
  }
  await save(manifest, [...existing, {
    ...result.deployment,
    ...(result.demoListing ? { demoListing: result.demoListing } : {}),
    constructorData: result.constructorData,
    compiler: "0.8.28",
    evm: "shanghai",
    optimizerRuns: 200,
    viaIR: true,
    sourceRef: setting("SEATRELIST_SOURCE_REF") ?? undefined,
  }]);
  console.log(`Deployed ${result.deployment.name}: ${result.deployment.address} in ${result.deployment.deployTx}`);
  return result.deployment;
}

async function fundDemo(
  client: ChainClient, organizer: LocalAccount, token: Deployment["token"], wallets: ReturnType<typeof demoWallets>,
) {
  const nativeFloor = parseEther("0.015");
  for (const wallet of [wallets.seller, wallets.buyer, wallets.operator, wallets.gate]) {
    const balance = await client.getBalance({ address: wallet.address });
    if (balance < nativeFloor) await write(client, organizer, { to: wallet.address, value: nativeFloor - balance });
  }
  for (const wallet of [wallets.seller, wallets.buyer]) {
    const balance = await client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [wallet.address] });
    const price = parseUnits(categories[0].price, 6);
    if (balance < price) await transferUSD8(client, organizer, token, wallet.address, price - balance);
  }
}

function demoWallets() {
  return {
    seller: accountFrom("SEATRELIST_SELLER_KEY"),
    expiredBuyer: accountFrom("SEATRELIST_EXPIRED_BUYER_KEY"),
    buyer: accountFrom("SEATRELIST_BUYER_KEY"),
    operator: accountFrom("SEATRELIST_OPERATOR_KEY"),
    gate: accountFrom("SEATRELIST_GATE_KEY"),
  };
}

async function commandDeploy() {
  const path = args[0];
  if (!path) throw new Error("Use deploy <event-config.json>");
  const setup = parseEventSetup(JSON.parse(await readFile(path, "utf8")));
  const client = await connect(chainId);
  await recordDeploy(await deployEvent(client, accountFrom("SEATRELIST_DEPLOYER_KEY"), setup));
}

// Records escrow, gas-free checkout and refunds on Aevum, then adds the events to the manifest.
async function commandEscrowDemo() {
  const client = await connect(chainId);
  const token = chainId === AEVUM_CHAIN_ID ? TUSD8 : address(setting("SEATRELIST_TOKEN"));
  const result = await runEscrowDemo(client, token, {
    organizer: accountFrom("SEATRELIST_DEPLOYER_KEY"),
    treasury: accountFrom("SEATRELIST_EXPIRED_BUYER_KEY").address,
    seller: accountFrom("SEATRELIST_SELLER_KEY"),
    buyer: accountFrom("SEATRELIST_BUYER_KEY"),
    operator: accountFrom("SEATRELIST_OPERATOR_KEY").address,
    gate: accountFrom("SEATRELIST_GATE_KEY"),
    relayer: accountFrom("SEATRELIST_RELAYER_KEY"),
  }, workerOptions().gasPriceCap, setting("SEATRELIST_ESCROW_DEMO_PRICE") ?? undefined);
  for (const deployment of result.deployments) await recordDeploy(deployment);
  await save(args[0] ?? "deployments/escrow-testnet.json", { ...result.proof, sourceRef: setting("SEATRELIST_SOURCE_REF") ?? null });
}

async function commandDemo() {
  const client = await connect(chainId);
  const organizer = accountFrom("SEATRELIST_DEPLOYER_KEY");
  const wallets = demoWallets();
  const backup = setting("SEATRELIST_BACKUP_GATE_KEY") ? accountFrom("SEATRELIST_BACKUP_GATE_KEY") : null;
  const roles = [organizer.address, ...Object.values(wallets).map((wallet) => wallet.address), ...(backup ? [backup.address] : [])];
  if (new Set(roles.map((role) => role.toLowerCase())).size !== roles.length) throw new Error("Use distinct demo wallets");
  const token = chainId === AEVUM_CHAIN_ID ? TUSD8 : address(setting("SEATRELIST_TOKEN"));
  const common = {
    token, treasury: organizer.address, operator: wallets.operator.address,
    gates: [wallets.gate.address, ...(backup ? [backup.address] : [])], categories,
  };
  if (command === "showcase") {
    await recordDeploy(await deployEvent(client, organizer, {
      ...common, name: args[0] ?? "SeatRelist Showcase",
      saleSeconds: 30 * 86_400, resaleSeconds: 35 * 86_400, checkInSeconds: 86_400, maxOfferSeconds: 600,
    }));
    return;
  }

  const proof = args[0] ?? "data/demo-proof.json";
  const configured = workerOptions();
  const options = {
    ...configured,
    offerSeconds: setting("SEATRELIST_OFFER_SECONDS") ? Math.min(configured.offerSeconds, 120) : 32,
  };
  await fundDemo(client, organizer, token, wallets);
  const event = await recordDeploy(await deployEvent(client, organizer, {
    ...common, name: args[1] ?? "SeatRelist End-to-end Demo",
    saleSeconds: 120, resaleSeconds: Math.max(150, options.offerSeconds * 2 + 60),
    checkInSeconds: 1_800, maxOfferSeconds: options.offerSeconds,
  }));
  const report = await runDemo(client, event, wallets, `data/demo-${event.address}.sqlite`, options);
  await save(proof, report);
  console.log(`Public receipt evidence saved to ${proof}`);
}

async function knownEvents(): Promise<Deployment[]> {
  const deployments = await loadDeployments(manifest);
  const configured = databasePath(deployments[0].chainId);
  if (configured === ":memory:" || !existsSync(configured)) return deployments;
  const store = new Store(configured, deployments[0].chainId);
  try {
    return [...deployments, ...store.registeredEvents().filter((event) => !deployments.some(({ address }) => address === event.address))];
  } finally {
    store.close();
  }
}

async function existingEvent(): Promise<Deployment> {
  const deployments = await knownEvents();
  if (!args[0]) return deployments[0];
  const selected = deployments.find((entry) => sameAddress(entry.address, args[0]));
  if (!selected) throw new Error("Event address is not in the current deployment manifest");
  return selected;
}

async function cliAgentProofs(event: Deployment, store?: Store): Promise<AgentProofSource | undefined> {
  const registry = await configuredAgentRegistry(event.chainId);
  if (!registry) return;
  const origin = setting("SEATRELIST_RECEIPT_ORIGIN") ?? (event.chainId === AEVUM_CHAIN_ID ? "https://www.seatrelist.xyz" : undefined);
  return {
    registry,
    async find(orderRef, hash) {
      const local = store?.agentOrder(orderRef);
      if (local || !origin) return local;
      // The desk supplies the preimage. inspectReceipt checks it against our own RPC.
      const url = new URL(`/events/${event.address}/receipts/${hash}`, origin);
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) return;
        const receipt = await response.json() as Awaited<ReturnType<typeof inspectReceipt>>;
        return receipt.payments.find((payment) => payment.standbyOrder === orderRef)?.agent?.proof;
      } catch {
        return;
      }
    },
  };
}

async function commandQueueVerify() {
  const [base, eventAddress, category, issuer, ...files] = args;
  const usage = "Use queue-verify <api-origin> <event-address> <tier-id> <audit-signer> [evidence.json ...]";
  try {
    if (!base || !eventAddress || !category || !issuer) throw new AuditFailure(usage);
    const origin = new URL(base);
    const event = address(eventAddress);
    const tierId = String(uint(category));
    const signer = address(issuer);
    if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password || tierId === "0") throw new AuditFailure(usage);
    const receipts: QueueReceipt[] = [];
    const checkpoints: AuditCheckpoint[] = [];
    for (const file of files) {
      const input = JSON.parse(await readFile(file, "utf8"));
      const receipt = queueReceiptSchema.safeParse(input?.receipt ?? input);
      if (receipt.success) receipts.push(receipt.data);
      else {
        const prior = auditCheckpointSchema.safeParse(input?.checkpoint ?? input);
        if (!prior.success) throw new AuditFailure("Invalid evidence file. Supply a receipt, audit checkpoint, or its API response.");
        checkpoints.push(prior.data);
      }
    }
    const { checkpoint, records } = await fetchQueueAudit(origin, event, tierId, signer);
    const result = await verifyQueueAudit(publicClient(chainId), checkpoint, records,
      { event, tierId, signer, receipts, checkpoints, confirmations: workerOptions().confirmations });
    out(result);
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    out({ ok: false, reason: error instanceof AuditFailure ? error.message : "Could not read the audit endpoint or evidence files" });
    process.exitCode = 1;
  }
}

async function main() {
  if (command === "deploy") return commandDeploy();
  if (command === "escrow-demo") return commandEscrowDemo();
  if (command === "demo" || command === "showcase") return commandDemo();
  if (command === "purchase-id") return console.log(hashMessage(args[0] ?? crypto.randomUUID()));
  if (command === "queue-verify") return commandQueueVerify();
  if (!["report", "receipt", "permit", "check-in", "gate-role", "queue-operator", "queue-once", "queue-recover", "release-proceeds"].includes(command)) {
    console.log(`SeatRelist CLI
  deploy <event-config.json>
  showcase [event-name]
  demo [proof.json] [event-name]
  escrow-demo [proof.json]
  receipt <event-address> <tx-hash>
  report <event-address> [--csv]
  permit <event-address> <ticket-id> <gate-address>
  check-in <event-address> <permit.json>
  gate-role <event-address> <gate-address> <enable|disable>
  queue-operator <event-address> <operator-address>
  queue-once <event-address>
  queue-recover <event-address>
  release-proceeds <event-address>
  queue-verify <api-origin> <event-address> <tier-id> <audit-signer> [evidence.json ...]
  purchase-id [reference]`);
    return;
  }

  const event = await existingEvent();
  const client = await connect(event.chainId);
  if (command === "gate-role" || command === "queue-operator") {
    const organizer = accountFrom("SEATRELIST_DEPLOYER_KEY");
    const change = address(args[1]);
    let data;
    if (command === "gate-role") {
      if (args[2] !== "enable" && args[2] !== "disable") throw new Error("Specify enable or disable");
      const gateArgs = [change, args[2] === "enable"] as const;
      await client.simulateContract({ ...contract(event), account: organizer.address, functionName: "setGate", args: gateArgs });
      data = encodeFunctionData({ abi: seatRelistAbi, functionName: "setGate", args: gateArgs });
    } else {
      await client.simulateContract({ ...contract(event), account: organizer.address, functionName: "setQueueOperator", args: [change] });
      data = encodeFunctionData({ abi: seatRelistAbi, functionName: "setQueueOperator", args: [change] });
    }
    const result = await write(client, organizer, { to: event.address, data });
    if (command === "gate-role") {
      const [epoch, enabled] = await client.readContract({ ...contract(event), functionName: "gates", args: [change] });
      return out({ gate: change, enabled, epoch, hash: result.transactionHash });
    }
    return out({ operator: change, hash: result.transactionHash });
  }
  if (command === "queue-once" || command === "queue-recover") {
    assertWritableChain(event.chainId);
    const operators = configuredQueueOperators();
    if (!operators.length) throw new Error("Configure a queue operator in SEATRELIST_OPERATOR_KEY or SEATRELIST_OPERATOR_KEYS");
    const events = await knownEvents();
    const store = new Store(databasePath(event.chainId), event.chainId);
    try {
      const worker = new Worker(client, store, events, workerOptions(), operators);
      if (command === "queue-recover") return out(await worker.releaseExpired(event));
      const state = await worker.tick(event.address);
      return out({ state, ...worker.diagnostics(event) });
    } finally {
      store.close();
    }
  }
  if (command === "release-proceeds") {
    // The contract enforces the release deadline and lets any wallet submit the call.
    if ((event.version ?? 1) < 5) throw new Error("Escrow release needs a version 5 or later event");
    const caller = accountFrom("SEATRELIST_DEPLOYER_KEY");
    await client.simulateContract({ ...contract(event), account: caller.address, functionName: "releaseProceeds" });
    const result = await write(client, caller, {
      to: event.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "releaseProceeds" }),
    });
    return out(await inspectReceipt(client, event, result.transactionHash));
  }
  if (command === "receipt") {
    if (!args[1] || !isHash(args[1])) throw new Error("Provide a transaction hash");
    const path = databasePath(event.chainId);
    const store = existsSync(path) ? new Store(path, event.chainId) : undefined;
    try {
      return out(await inspectReceipt(client, event, args[1], await cliAgentProofs(event, store)));
    } finally {
      store?.close();
    }
  }
  if (command === "permit") {
    return out(await signCheckIn(client, event, accountFrom("SEATRELIST_BUYER_KEY"), address(args[2]), uint(args[1])));
  }
  if (command === "check-in") {
    if (!args[1]) throw new Error("Provide the signed permit JSON file");
    const input = JSON.parse(await readFile(args[1], "utf8")) as Permit;
    const permit = {
      ...input, gate: address(input.gate), holder: address(input.holder), ticketId: uint(input.ticketId),
      ownershipVersion: uint(input.ownershipVersion), gateEpoch: uint(input.gateEpoch), deadline: uint(input.deadline),
    };
    const receipt = await checkIn(client, event, accountFrom("SEATRELIST_GATE_KEY"), permit);
    return console.log(receipt.transactionHash);
  }
  const store = new Store(setting("SEATRELIST_REPORT_DB") ?? ":memory:", event.chainId);
  try {
    await syncEvent(client, store, event, workerOptions().confirmations);
    const report = await buildReport(client, store, event, await cliAgentProofs(event, store));
    if (args.includes("--csv")) process.stdout.write(reportCsv(report));
    else out(report);
  } finally {
    store.close();
  }
}

await main().catch((error: unknown) => {
  const message = error instanceof Error && "shortMessage" in error ? String(error.shortMessage)
    : error instanceof Error ? error.message : "unknown error";
  console.error(message.split("\n")[0]);
  process.exitCode = 1;
});
