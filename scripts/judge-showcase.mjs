import assert from "node:assert/strict";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { encodeFunctionData, erc20Abi, keccak256, parseEther, parseTransaction, size, slice } from "viem";
import { AEVUM_CHAIN_ID, AEVUM_RPC, TUSD8, address, assertChain, publicClient, walletClient } from "../dist/service/src/chain.js";
import { seatRelistAbi, seatRelistBytecode } from "../dist/service/src/generated/seatRelist.js";
import { accountFrom, prepareDeployment } from "../dist/service/src/transactions.js";

// Run once against a local Aevum fork first. Each signed transaction is checkpointed before
// broadcast, so a restart reuses its nonce and hash, including interrupted deployments.
const endpoint = new URL(process.env.SEATRELIST_RPC ?? AEVUM_RPC);
const fork = ["127.0.0.1", "localhost"].includes(endpoint.hostname);
assert.ok(fork || endpoint.href === new URL(AEVUM_RPC).href, "Use the official testnet RPC or its loopback fork");
const chainId = fork ? 440050 : AEVUM_CHAIN_ID;
const client = publicClient(chainId);
await assertChain(client, chainId);
const dir = "data/judge-showcase" + (fork ? "-fork-" + endpoint.port : "");
await mkdir(dir, { recursive: true });
async function load(path, fallback) {
  try { return JSON.parse(await readFile(path, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return fallback; throw error; }
}
async function save(path, value, compact = false) {
  await writeFile(path + ".tmp", JSON.stringify(value, null, compact ? 0 : 2) + "\n", { mode: 0o600 });
  await rename(path + ".tmp", path);
}

const journalPath = dir + "/transactions.json";
const journal = await load(journalPath, {});
const organizer = accountFrom("SEATRELIST_DEPLOYER_KEY");
const donor = accountFrom("SEATRELIST_SELLER_KEY");
const seller = accountFrom("SEATRELIST_JUDGE_SELLER_KEY");
const operator = accountFrom("SEATRELIST_JUDGE_OPERATOR_KEY").address;
const { roles } = await load("deployments/escrow-testnet.json");
assert.equal(organizer.address, roles.organizer);
assert.equal(new Set([organizer.address, donor.address, seller.address, operator, roles.gate, roles.treasury]).size, 6);
const now = Number((await client.getBlock()).timestamp);
const end = Date.parse("2026-12-22T16:59:00Z") / 1000;
const categories = [
  { name: "Standby", price: "0.01", capacity: 12 },
  { name: "Returned seats", price: "0.01", capacity: 6 },
  { name: "General", price: "0.01", capacity: 24 },
];
const name = "Aevum Open House";
const setup = {
  name, token: TUSD8, treasury: roles.treasury, operator, gates: [roles.gate], categories,
  saleSeconds: end - now - 86400, resaleSeconds: end - now, checkInSeconds: 86400, maxOfferSeconds: 120,
  details: { venue: "QDay Aevum Testnet", program: "Agent Checkout and face-value resale", startsAt: end,
    description: "Try Standby with 0.01 tUSD8. Join the queue, allow auto-buy, then close the desk. A demo seller releases a prepaid ticket when a buyer authorizes standby. For a manual offer, choose Returned seats. General has primary tickets.",
    admission: [{ seating: "Standby", access: "12 prepaid demo returns, then returns from ticket holders." },
      { seating: "Waitlist", access: "6 tickets listed at launch. Current holders can list them again." },
      { seating: "General admission", access: "Primary checkout with sponsored gas." }] },
};
assert.ok(setup.saleSeconds > 0, "The judging showcase sale has closed");
const gasPrice = await client.getGasPrice();
assert.ok(gasPrice <= 2_000_000_000n, "Testnet gas exceeds the showcase budget");
const fees = raw => { const tx = parseTransaction(raw); return tx.gas * tx.gasPrice; };
async function submit(step, signer, request) {
  if (!journal[step]) {
    const tx = await walletClient(chainId, signer).prepareTransactionRequest({ ...request, type: "legacy", gasPrice });
    tx.gas = tx.gas * 12n / 10n;
    const raw = await signer.signTransaction(tx);
    // Includes operator and seller gas top-ups as well as maximum fees of the setup transactions.
    const reserved = [...Object.values(journal), raw].reduce((n, r) => n + fees(r) + (parseTransaction(r).value ?? 0n), 0n);
    assert.ok(reserved <= parseEther("0.08"), "Showcase setup exceeds the approved native budget");
    journal[step] = raw;
    await save(journalPath, journal);
  }
  const raw = journal[step];
  const hash = keccak256(raw);
  if (!await client.getTransaction({ hash }).catch(() => null)) await client.sendRawTransaction({ serializedTransaction: raw });
  const receipt = await client.waitForTransactionReceipt({ hash, pollingInterval: 650, timeout: 90000 });
  assert.equal(receipt.status, "success", step + " " + hash);
  console.log(step, hash);
  return receipt;
}

async function run() {
  const prepared = await prepareDeployment(client, organizer.address, setup);
  const deployment = await submit("deploy", organizer, { data: prepared.data });
  const event = address(deployment.contractAddress);
  const target = { address: event, abi: seatRelistAbi };
  const version = Number(await client.readContract({ ...target, functionName: "productVersion" }));
  assert.ok(version >= 6, "Build and export the late-refund contract first");
  const input = parseTransaction(journal.deploy).data;
  assert.ok(input.startsWith(seatRelistBytecode), "Resume with the same contract build");
  const call = (functionName, args) => ({ to: event, data: encodeFunctionData({ abi: seatRelistAbi, functionName, args }) });
  const tokenCall = (functionName, args) => ({ to: TUSD8, data: encodeFunctionData({ abi: erc20Abi, functionName, args }) });
  const faceValue = 10000n;
  const rows = categories.slice(0, 2).flatMap(({ capacity }, tier) =>
    Array.from({ length: capacity }, () => ({ holder: seller.address, tierId: BigInt(tier + 1) })));
  const deposit = BigInt(rows.length) * faceValue;
  assert.ok(deposit <= 400000n);
  if (!journal.inventory) {
    const balance = await client.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [organizer.address] });
    if (balance < deposit) await submit("tokens", donor, tokenCall("transfer", [organizer.address, deposit - balance]));
    await submit("approve", organizer, tokenCall("approve", [event, deposit]));
  }
  await submit("inventory", organizer, call("importTickets", [rows]));
  await submit("sellerGas", organizer, { to: seller.address, value: parseEther("0.011") });
  await submit("operatorGas", organizer, { to: operator, value: parseEther("0.015") });
  const sampleBuyer = accountFrom("SEATRELIST_JUDGE_BUYER_KEY").address;
  await submit("sampleBuyerTokens", donor, tokenCall("transfer", [sampleBuyer, faceValue]));
  for (let index = categories[0].capacity; index < rows.length; index++) {
    await submit("list-" + (index + 1), seller, call("listForResale", [BigInt(index + 1)]));
  }
  const secretPath = dir + "/returns.json";
  if (!await load(secretPath)) {
    const firstNonce = await client.getTransactionCount({ address: seller.address, blockTag: "pending" });
    const listings = [];
    for (let index = 0; index < categories[0].capacity; index++) {
      const request = call("listForResale", [BigInt(index + 1)]);
      const estimate = await client.estimateGas({ account: seller.address, ...request });
      listings.push(await seller.signTransaction({ ...request, chainId, type: "legacy",
        nonce: firstNonce + index, gasPrice: 2_000_000_000n, gas: estimate * 13n / 10n }));
    }
    assert.ok(listings.reduce((n, raw) => n + fees(raw), 0n) <= await client.getBalance({ address: seller.address }));
    await save(secretPath, { event, seller: seller.address, tier: "1", firstNonce, listings }, true);
  }
  const [saleClose, resaleClose] = await Promise.all(["saleClose", "resaleClose"].map(functionName => client.readContract({ ...target, functionName })));
  const manifestPath = fork ? dir + "/manifest.json" : "deployments/aevum.json";
  const manifest = await load(manifestPath, []);
  if (!manifest.some(e => e.address === event)) {
    manifest.push({ name, address: event, chainId, token: TUSD8, deployBlock: Number(deployment.blockNumber),
      deployTx: deployment.transactionHash, categories: categories.map(c => c.name), version, onchainWaitlist: true,
      details: setup.details, demoListing: { title: name, category: "Workshop" },
      constructorData: slice(input, size(seatRelistBytecode)), compiler: "0.8.28", evm: "shanghai",
      optimizerRuns: 200, viaIR: true, creationBytecodeHash: keccak256(seatRelistBytecode) });
    await save(manifestPath, manifest);
  }
  console.log(JSON.stringify({ event, version, saleClose: Number(saleClose), resaleClose: Number(resaleClose),
    seller: seller.address, operator, deposit: String(deposit), inventory: keccak256(journal.inventory) }));
}
await run().catch(error => { console.error(error.shortMessage ?? error.message.split("\n")[0]); process.exitCode = 1; });
