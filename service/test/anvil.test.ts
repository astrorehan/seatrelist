import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { concatHex, createTestClient, decodeFunctionData, encodeFunctionData, hashMessage, http, parseTransaction, type Abi, type Hex, type LocalAccount } from "viem";
import { generatePrivateKey, mnemonicToAccount } from "viem/accounts";
import { agentOrderReference, agentRegistryAbi, agentRequestTypedData, type AgentRequest } from "../src/agent-checkout.js";
import type { AgentProofSource } from "../src/agent-verification.js";
import { address, contract, legacyReservationAbi, publicClient, type ChainClient, type Deployment } from "../src/chain.js";
import { seatRelistAbi } from "../src/generated/seatRelist.js";
import { Projection } from "../src/projection.js";
import { verifiedEvent } from "../src/organizer.js";
import { auditRecordHash, emptyAuditHead, enrollmentReceipt, queueAuditSigner } from "../src/queue-audit.js";
import { verifyQueueAudit } from "../src/queue-verify.js";
import { Relay, tokenAuthorization } from "../src/relay.js";
import { buildReport, inspectReceipt, reportCsv } from "../src/report.js";
import { api } from "../src/api.js";
import { syncEvent } from "../src/indexer.js";
import { walletTickets } from "../src/tickets.js";
import { Store } from "../src/store.js";
import { waitUntil } from "../src/demo.js";
import { approveUSD8, checkIn, deployEvent, prepareDeployment, signCheckIn, write, type EventSetup } from "../src/transactions.js";
import { Worker } from "../src/worker.js";

const reservations = [...seatRelistAbi, ...legacyReservationAbi] as const;

for (const onchain of [true, false]) {
  const queue = onchain ? "on-chain FIFO" : "service-managed FIFO";
  test(`Anvil recovers reservations, resells once and reconciles payments with ${queue}`, { timeout: 55_000 },
    (t) => runAnvil(t, onchain));
}

async function armAgentStandby(
  client: ChainClient, store: Store, worker: Worker, event: Deployment,
  owner: LocalAccount, agent: LocalAccount, buyer: LocalAccount, validBefore: bigint,
) {
  const artifact = JSON.parse(await readFile("out/AgentRegistry.sol/AgentRegistry.json", "utf8"));
  const registry = address((await write(client, owner, { data: artifact.bytecode.object })).contractAddress);
  await write(client, owner, { to: registry, data: encodeFunctionData({
    abi: agentRegistryAbi, functionName: "register", args: ["SeatRelist Concierge", "https://example.org/mcp", agent.address],
  }) });
  const origin = new URL("http://127.0.0.1");
  const server = api(client, store, [event], origin, { worker, agentRegistry: registry });
  await once(server.listen(0, "127.0.0.1"), "listening");
  origin.port = String((server.address() as AddressInfo).port);
  const mcp = new McpClient({ name: "agent-checkout-test", version: "1" });
  try {
    async function request(path: string, body: object, method = "POST", token?: string) {
      const response = await fetch(new URL(path, origin), {
        method, headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      assert.ok(response.ok, JSON.stringify(result));
      return result;
    }
    const challenge = await request("/auth/nonce", { address: buyer.address });
    const login = await request("/auth/verify", {
      nonce: challenge.nonce, signature: await buyer.signMessage({ message: challenge.message }),
    });
    await mcp.connect(new StreamableHTTPClientTransport(new URL("/mcp", origin), {
      requestInit: { headers: { Authorization: "Bearer " + login.token } },
    }));
    const entry = new Projection(store, event).entry("1", buyer.address)!;
    const terms: AgentRequest = {
      chainId: event.chainId, registry, agentId: "1", event: event.address, tierId: "1", buyer: buyer.address,
      entryId: entry.onchainId!, maxAmount: "2000000", validBefore: Number(validBefore), salt: hashMessage("agent test request"),
    };
    const typed = agentRequestTypedData(terms);
    const args = {
      eventAddress: event.address, tierId: 1, entryId: terms.entryId, agentId: terms.agentId,
      maxPrice: "2", validBefore: terms.validBefore, agentSalt: terms.salt,
    };
    const prepare = (args: Record<string, unknown>) => mcp.callTool({ name: "prepare_standby_authorization", arguments: args });
    const agentSignature = await agent.signTypedData(typed);
    for (const attempt of [
      { ...args, agentSignature: await owner.signTypedData(typed) },
      { ...args, agentSignature, maxPrice: "3" },
      { ...args, agentSignature, agentId: "2" },
    ]) {
      const spoofed = await prepare(attempt);
      assert.equal(spoofed.isError, true);
      assert.match(JSON.stringify(spoofed.content), /registered operator/);
    }
    const result = await prepare({ ...args, agentSignature });
    assert.equal(result.isError, undefined, JSON.stringify(result));
    const draft = result.structuredContent as { state: string; agentRequest: Hex; orderRef: Hex } | undefined;
    assert.ok(draft);
    assert.equal(draft.state, "awaiting_signature");
    assert.equal(store.standbyOrder(entry.id), undefined);
    // A prompt-injected agent may raise maxPrice to 5 tUSD8. The draft still asks the buyer for the contract price, once,
    // payable only to the event contract.
    const injected = await prepare({ eventAddress: event.address, tierId: 1, entryId: entry.id, maxPrice: "5", validBefore: terms.validBefore });
    assert.equal(injected.isError, undefined, JSON.stringify(injected));
    const { typedData } = injected.structuredContent as { typedData: { primaryType: string; message: { value: string | number; to: string } } };
    assert.equal(typedData.primaryType, "ReceiveWithAuthorization");
    assert.equal(BigInt(typedData.message.value), 2_000_000n);
    assert.equal(address(typedData.message.to), event.address);
    assert.equal(store.standbyOrder(entry.id), undefined);
    const path = `/events/${event.address}/tiers/1/queue/me/standby`;
    const review = { entryId: entry.id, validBefore: terms.validBefore, agentRequest: draft.agentRequest };
    const authorization = await request(path, review, "POST", login.token);
    assert.equal(authorization.orderRef, draft.orderRef);
    assert.equal(authorization.orderRef, agentOrderReference(authorization.agentProof));
    const signature = await buyer.signTypedData({
      ...authorization,
      message: { ...authorization.message, value: BigInt(authorization.message.value),
        validAfter: BigInt(authorization.message.validAfter), validBefore },
    });
    const armed = await request(path, { ...review, orderRef: draft.orderRef, signature }, "PUT", login.token);
    assert.equal(armed.standby.active, true);
    assert.equal(armed.standby.signature, undefined);
    return { registry, operator: agent.address, orderRef: authorization.orderRef as Hex };
  } finally {
    await mcp.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function runAnvil(t: TestContext, onchain: boolean) {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const bound = socket.address();
  assert(bound && typeof bound !== "string");
  await new Promise<void>((resolve) => socket.close(() => resolve()));

  const path = await mkdtemp(join(tmpdir(), "seatrelist-local-test-"));
  const anvil = spawn("anvil", [
    "--port", String(bound.port), "--hardfork", "shanghai", "--gas-price", "1000000000",
    "--block-base-fee-per-gas", "1", "--silent",
  ], {
    windowsHide: true, stdio: "ignore",
  });
  let spawnError: Error | undefined;
  anvil.on("error", (error) => { spawnError = error; });
  const oldRpc = process.env.SEATRELIST_RPC;
  process.env.SEATRELIST_RPC = `http://127.0.0.1:${bound.port}`;
  let store: Store | undefined;
  try {
    const client = publicClient(31337);
    for (let attempt = 0; ; attempt++) {
      if (spawnError) throw spawnError;
      const response = await fetch(process.env.SEATRELIST_RPC, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: '{"jsonrpc":"2.0","method":"eth_chainId","id":1,"params":[]}', signal: AbortSignal.timeout(500),
      }).catch(() => null);
      if (response?.ok) break;
      if (attempt > 30) throw new Error("Anvil did not start");
      await delay(100);
    }
    const control = createTestClient({ chain: client.chain, transport: http(), mode: "anvil" });
    const mnemonic = "test test test test test test test test test test test junk";
    const [admin, seller, first, buyer, operator, gate, sponsor] = Array.from({ length: 7 }, (_, addressIndex) =>
      mnemonicToAccount(mnemonic, { addressIndex }),
    );
    const mock = JSON.parse(await readFile("out/MockUSD8.sol/MockUSD8.json", "utf8")) as {
      abi: Abi; bytecode: { object: Hex };
    };
    const tokenReceipt = await write(client, admin, { data: mock.bytecode.object });
    const token = address(tokenReceipt.contractAddress);
    for (const wallet of [seller, buyer]) {
      await write(client, admin, { to: token, data: encodeFunctionData({ abi: mock.abi, functionName: "mint", args: [wallet.address, 2_000_000n] }) });
    }
    async function deploy(setup: EventSetup): Promise<{ deployment: Deployment }> {
      if (onchain) return deployEvent(client, admin, setup);
      // The original V5 build uses the same constructor but the service-managed queue.
      const bytecode = (await readFile("service/test/fixtures/seatrelist-v5-legacy.hex", "utf8")).trim() as Hex;
      const { constructorData } = await prepareDeployment(client, admin.address, setup);
      const receipt = await write(client, admin, { data: concatHex([bytecode, constructorData]) });
      return { deployment: {
        name: setup.name, address: address(receipt.contractAddress), chainId: client.chain.id, token,
        deployBlock: Number(receipt.blockNumber), deployTx: receipt.transactionHash, version: 5,
        categories: setup.categories.map(({ name }) => name),
      } };
    }

    const { deployment } = await deploy({
      name: "Local demo", token, treasury: admin.address, operator: operator.address, gates: [gate.address],
      categories: [{ name: "General", price: "2", capacity: 1 }, { name: "Supporter", price: "3", capacity: 2 }],
      saleSeconds: 30, resaleSeconds: 100, checkInSeconds: 300, maxOfferSeconds: 15,
    });
    const registered = await verifiedEvent(client, admin.address, token, deployment.deployTx, deployment.name,
      deployment.categories, deployment.details);
    assert.deepEqual(registered, { ...deployment, details: undefined });
    const target = contract(deployment);
    const dbPath = join(path, "queue.sqlite");
    store = new Store(dbPath);
    const options = { confirmations: 1, offerSeconds: 15, gasPriceCap: 1_000_000_000_000n };
    const recorded: Hex[] = [];
    const networkFault: typeof client = {
      ...client,
      async sendRawTransaction(request) {
        const hash = await client.sendRawTransaction(request);
        recorded.push(hash);
        throw new Error("Simulated connection loss after sending");
      },
    };
    let worker = new Worker(networkFault, store, [deployment], options, operator);
    if (onchain) {
      for (const wallet of [first, buyer]) {
        await write(client, wallet, { to: deployment.address, data: encodeFunctionData({
          abi: seatRelistAbi, functionName: "updateWaitlist", args: [1n, true, 0n],
        }) });
      }
    } else {
      await worker.tick();
      store.enqueue(deployment.address, "1", first.address, deployment.deployBlock);
      store.enqueue(deployment.address, "1", buyer.address, deployment.deployBlock);
    }
    await approveUSD8(client, seller, deployment, 2_000_000n);
    const purchaseId = hashMessage("purchase");
    await write(client, seller, {
      to: deployment.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, purchaseId] }),
    });
    const importBacking = 6_000_000n;
    await write(client, admin, { to: token, data: encodeFunctionData({
      abi: mock.abi, functionName: "mint", args: [admin.address, importBacking],
    }) });
    await approveUSD8(client, admin, deployment, importBacking);
    const server = api(client, store, [deployment], new URL("http://127.0.0.1"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const endpoint = server.address();
      assert(endpoint && typeof endpoint !== "string");
      const prepare = (wallet: string, csv: string) => fetch(
        `http://127.0.0.1:${endpoint.port}/events/${deployment.address}/prepare`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "import-tickets", wallet, csv }),
        },
      );
      const csv = `wallet,category\r\n${seller.address},Supporter\r\n${first.address},#2`;
      assert.equal((await prepare(seller.address, csv)).status, 403);
      const invalid = await prepare(admin.address, `wallet,category\n${seller.address},Unknown`);
      assert.equal(invalid.status, 400);
      assert.match((await invalid.json()).error, /Line 2/);
      const prepared = await prepare(admin.address, csv);
      assert.equal(prepared.status, 200);
      const { requests } = await prepared.json();
      await write(client, admin, requests[0]);
      const duplicate = await prepare(admin.address, `${first.address},supporter\n${seller.address},#2`);
      assert.equal(duplicate.status, 409);
      assert.equal((await duplicate.json()).code, "ImportAlreadyIssued");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await syncEvent(client, store, deployment, 1);
    const [importedTicket] = walletTickets(store, deployment, address(first.address)).tickets;
    assert.equal(importedTicket.tierId, "2");
    await write(client, first, {
      to: deployment.address,
      data: encodeFunctionData({ abi: seatRelistAbi, functionName: "listForResale", args: [BigInt(importedTicket.ticketId)] }),
    });
    await syncEvent(client, store, deployment, 1);
    if (onchain) {
      await write(client, buyer, { to: deployment.address, data: encodeFunctionData({
        abi: seatRelistAbi, functionName: "updateWaitlist", args: [2n, true, 0n],
      }) });
      const [supporterId, supporterBuyer] = await client.readContract({
        ...target, functionName: "nextWaitlistBuyer", args: [BigInt(importedTicket.ticketId)],
      });
      assert.equal(supporterBuyer, buyer.address);
      await write(client, buyer, { to: deployment.address, data: encodeFunctionData({
        abi: seatRelistAbi, functionName: "updateWaitlist", args: [2n, false, supporterId],
      }) });
    } else {
      store.enqueue(deployment.address, "2", buyer.address, deployment.deployBlock);
      assert.equal(new Projection(store, deployment).eligible()[0]?.listing.ticketId, importedTicket.ticketId);
      const supporterEntry = store.currentEntries(deployment.address).find(({ tier }) => tier === "2");
      assert(supporterEntry);
      store.withdraw(supporterEntry.id);
    }
    const outdated = await signCheckIn(client, deployment, seller, gate.address, 1n);
    await write(client, seller, {
      to: deployment.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "listForResale", args: [1n] }),
    });
    assert.equal(await worker.tick(deployment.address), "submitted");
    assert.equal(store.nextJob()?.hash, recorded[0]);
    await control.mine({ blocks: 1 });
    store.close();
    store = new Store(dbPath);
    worker = new Worker(client, store, [deployment], options, operator);
    await waitUntil(async () => (await worker.tick()) === "success" ? true : undefined, "first receipt", 8_000);
    assert.equal(store.nextJob(), undefined);
    const firstOffer = new Projection(store, deployment).status("1", first.address).offer;
    assert.equal(firstOffer?.offerId, "1");

    await control.setNextBlockTimestamp({ timestamp: BigInt(firstOffer!.expiresAt) });
    await control.mine({ blocks: 1 });
    assert.equal(await worker.tick(), "submitted");
    await control.mine({ blocks: 1 });
    await waitUntil(async () => (await worker.tick()) === "success" ? true : undefined, "second receipt", 8_000);
    const next = new Projection(store, deployment);
    assert.equal(next.status("1", first.address).state, "expired");
    assert.equal(next.status("1", buyer.address).offer?.offerId, "2");

    await approveUSD8(client, buyer, deployment, 2_000_000n);
    await write(client, buyer, {
      to: deployment.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "acceptOffer", args: [1n, 2n] }),
    });
    const opens = await client.readContract({ ...target, functionName: "checkInOpen" });
    await control.setNextBlockTimestamp({ timestamp: opens });
    await control.mine({ blocks: 1 });
    await assert.rejects(checkIn(client, deployment, gate, outdated), /InvalidCheckInPermit/);
    const permit = await signCheckIn(client, deployment, buyer, gate.address, 1n);
    await checkIn(client, deployment, gate, permit);
    await assert.rejects(checkIn(client, deployment, gate, permit), /AlreadyCheckedIn/);
    await worker.tick();
    const report = await buildReport(client, store, deployment);
    assert.equal(report.importedTickets, 2);
    assert.match(reportCsv(report), /import,/);
    const imported = walletTickets(store, deployment, address(seller.address));
    assert.equal(imported.tickets[0].tierId, "2");
    assert.equal(imported.history.find(({ kind }) => kind === "import")?.amount, undefined);
    assert.equal(report.primaryUSD8, "2");
    assert.equal(report.payments[0].to, deployment.address);
    assert.equal(report.resaleUSD8, "2");
    assert.equal(report.payments[1].to, seller.address);
    assert.equal(report.evidence.flatMap((entry) => entry.offers).length, 2);
    if (onchain) {
      const allocations = report.evidence.flatMap((entry) => entry.waitlist).filter(({ kind }) => kind === "allocated");
      assert.deepEqual(allocations.map(({ entryId, buyer }) => [entryId, buyer]), [[1n, first.address], [2n, buyer.address]]);
      assert.match(reportCsv(report), /waitlist-allocated,/);
    }
    assert.equal(report.evidence.flatMap((entry) => entry.checkIns).length, 1);

    // V6 keeps escrow through check-in. Any wallet can release it net of the fixed fee at the deadline.
    process.env.SEATRELIST_SERVICE_FEE_BPS = "100";
    process.env.SEATRELIST_SERVICE_FEE_RECIPIENT = gate.address;
    const { deployment: escrowEvent } = await deployEvent(client, admin, {
      name: "Escrow release", token, treasury: admin.address, operator: operator.address, gates: [],
      categories: [{ name: "General", price: "2", capacity: 1 }],
      saleSeconds: 30, resaleSeconds: 60, checkInSeconds: 120, maxOfferSeconds: 15,
    });
    assert.equal(await client.readContract({ ...contract(escrowEvent), functionName: "serviceFeeBps" }), 100);
    const verifyEscrowEvent = () => verifiedEvent(client, admin.address, token, escrowEvent.deployTx, escrowEvent.name,
      escrowEvent.categories, undefined);
    await verifyEscrowEvent();
    process.env.SEATRELIST_SERVICE_FEE_BPS = "50";
    await assert.rejects(verifyEscrowEvent(), /service fee/i);
    delete process.env.SEATRELIST_SERVICE_FEE_BPS;
    delete process.env.SEATRELIST_SERVICE_FEE_RECIPIENT;
    await write(client, admin, { to: token, data: encodeFunctionData({
      abi: mock.abi, functionName: "mint", args: [first.address, 2_000_000n],
    }) });
    const relay = new Relay(client, store, sponsor, options.gasPriceCap, options.confirmations);
    const escrowPurchaseId = hashMessage("escrow-purchase");
    const terms = await relay.authorizePrimary(escrowEvent, first.address, 1n, escrowPurchaseId);
    const escrowSignature = await first.signTypedData({ ...terms, domain: { ...terms.domain, chainId: 31337n } });
    const nativeBefore = await client.getBalance({ address: first.address });
    const sponsored = await relay.submitPrimary(escrowEvent, first.address, 1n, escrowPurchaseId,
      terms.message.validAfter, terms.message.validBefore, escrowSignature);
    const receipt = await client.waitForTransactionReceipt({ hash: sponsored });
    assert.equal(receipt.status, "success");
    assert.equal(address(receipt.from), sponsor.address);
    assert.equal(await client.getBalance({ address: first.address }), nativeBefore);
    const balance = (wallet: `0x${string}`) => client.readContract({
      address: token, abi: mock.abi, functionName: "balanceOf", args: [wallet],
    }) as Promise<bigint>;
    const treasuryBefore = await balance(admin.address);
    const escrowServer = api(client, store, [escrowEvent], new URL("http://127.0.0.1"));
    await once(escrowServer.listen(0, "127.0.0.1"), "listening");
    try {
      const endpoint = escrowServer.address();
      assert(endpoint && typeof endpoint !== "string");
      const release = () => fetch(`http://127.0.0.1:${endpoint.port}/events/${escrowEvent.address}/prepare`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "release-proceeds", wallet: buyer.address }),
      });
      const early = await release();
      assert.equal(early.status, 409);
      assert.match((await early.json()).error, /check-in closes/);
      const fund = await fetch(`http://127.0.0.1:${endpoint.port}/events/${escrowEvent.address}/prepare`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "fund-cancellation", wallet: admin.address }),
      });
      assert.equal(fund.status, 409);
      await control.setNextBlockTimestamp({ timestamp: await client.readContract({ ...contract(escrowEvent), functionName: "checkInOpen" }) });
      await control.mine({ blocks: 1 });
      assert.equal((await release()).status, 409);
      await control.setNextBlockTimestamp({ timestamp: await client.readContract({ ...contract(escrowEvent), functionName: "checkInClose" }) });
      await control.mine({ blocks: 1 });
      const prepared = await release();
      assert.equal(prepared.status, 200);
      const { requests } = await prepared.json();
      assert.deepEqual(requests.map(({ label }: { label: string }) => label), ["Release proceeds"]);
      await write(client, buyer, requests[0]);
    } finally {
      await new Promise<void>((resolve) => escrowServer.close(() => resolve()));
    }
    assert.equal(await balance(admin.address) - treasuryBefore, 1_980_000n);
    await syncEvent(client, store, escrowEvent, 1);
    const escrowReport = await buildReport(client, store, escrowEvent);
    assert.equal(escrowReport.primaryUSD8, "2");
    assert.equal(escrowReport.payments[0].to, escrowEvent.address);
    assert.equal(escrowReport.releasedUSD8, "1.98");
    assert.equal(escrowReport.serviceFeeUSD8, "0.02");
    assert.match(reportCsv(escrowReport), /service-fee,/);
    assert.equal(await balance(escrowEvent.address), 0n);

    if (onchain) {
      const { deployment: refundEvent } = await deployEvent(client, admin, {
        name: "Escrow refund", token, treasury: admin.address, operator: operator.address, gates: [],
        categories: [{ name: "General", price: "2", capacity: 1 }],
        saleSeconds: 30, resaleSeconds: 60, checkInSeconds: 120, maxOfferSeconds: 15,
      });
      const sellerBefore = await balance(seller.address);
      await approveUSD8(client, seller, refundEvent, 2_000_000n);
      await write(client, seller, { to: refundEvent.address, data: encodeFunctionData({
        abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, hashMessage("refund-purchase")],
      }) });
      await write(client, admin, { to: refundEvent.address,
        data: encodeFunctionData({ abi: seatRelistAbi, functionName: "cancelEvent" }) });
      await write(client, seller, { to: refundEvent.address,
        data: encodeFunctionData({ abi: seatRelistAbi, functionName: "claimRefund", args: [1n] }) });
      await syncEvent(client, store, refundEvent, 1);
      const refundReport = await buildReport(client, store, refundEvent);
      assert.equal(refundReport.refundUSD8, "2");
      assert.equal(refundReport.fundedUSD8, "0");
      assert.equal(refundReport.payments.find(({ kind }) => kind === "refund")?.from, refundEvent.address);
      assert.equal(await balance(seller.address), sellerBefore);
    }

    if (!onchain) await t.test("the independent verifier rejects hash tampering and a newly signed false skip", async () => {
      assert.ok(store);
      const page = store.auditPage(deployment.address, "1", 0, 100)!;
      const signer = queueAuditSigner(store.queueAuditKey(generatePrivateKey));
      const scope = { chainId: deployment.chainId, event: deployment.address, tierId: "1" };
      const checkpointFields = { ...page.head, ...scope, deployBlock: deployment.deployBlock, deployTx: deployment.deployTx };
      const checkpoint = await signer.checkpoint(checkpointFields);
      const firstEntry = next.entry("1", first.address)!;
      const receipt = await signer.receipt(enrollmentReceipt(scope, store.auditEnrollment(deployment.address, "1", firstEntry.id)!));
      const expected = { ...scope, signer: receipt.signer, confirmations: 1, receipts: [receipt] };
      const verified = await verifyQueueAudit(client, checkpoint, page.records, expected);
      assert.ok(verified.ok, JSON.stringify(verified));
      assert.equal(verified.auditedAllocations, 2);
      assert.equal(verified.receipts, 1);

      const altered = structuredClone(page.records);
      for (const { data } of altered) {
        if (data.kind === "decision" && data.skipped.length) data.skipped.length = 0;
      }
      const invalidHash = await verifyQueueAudit(client, checkpoint, altered, expected);
      assert.ok(!invalidHash.ok && /Invalid hash/.test(invalidHash.reason), JSON.stringify(invalidHash));
      let head = emptyAuditHead;
      for (const record of altered) {
        record.previousHash = head.hash;
        record.hash = auditRecordHash(scope.event, scope.tierId, record);
        head = record;
      }
      const resigned = await signer.checkpoint({ ...checkpointFields, index: head.index, hash: head.hash });
      const invalidSkip = await verifyQueueAudit(client, resigned, altered, expected);
      assert.ok(!invalidSkip.ok && /FIFO or skip evidence/.test(invalidSkip.reason), JSON.stringify(invalidSkip));
      const inconsistent = await verifyQueueAudit(client, resigned, altered, { ...expected, checkpoints: [checkpoint] });
      assert.ok(!inconsistent.ok && /Saved checkpoint/.test(inconsistent.reason), JSON.stringify(inconsistent));

      const truncated = page.records.slice(0, -1);
      const last = truncated.at(-1)!;
      const missingAllocation = await signer.checkpoint({ ...checkpointFields, index: last.index, hash: last.hash });
      const missing = await verifyQueueAudit(client, missingAllocation, truncated, expected);
      assert.ok(!missing.ok && /reservation is missing/.test(missing.reason), JSON.stringify(missing));
    });

    const { deployment: recovery } = await deploy({
      name: "Operator recovery", token, treasury: admin.address, operator: operator.address, gates: [],
      categories: [{ name: "General", price: "2", capacity: 1 }],
      saleSeconds: 45, resaleSeconds: 100, checkInSeconds: 120, maxOfferSeconds: 20,
    });
    const unavailable = { ...client, async sendRawTransaction() { throw new Error("Offline before sending"); } };
    const recoveringWorker = new Worker(unavailable, store, [recovery], options, operator);
    if (onchain) {
      await write(client, buyer, { to: recovery.address, data: encodeFunctionData({
        abi: seatRelistAbi, functionName: "updateWaitlist", args: [1n, true, 0n],
      }) });
    }
    await recoveringWorker.tick();
    if (!onchain) store.enqueue(recovery.address, "1", buyer.address, recovery.deployBlock);
    const entry = new Projection(store, recovery).entry("1", buyer.address)!;
    await approveUSD8(client, seller, recovery, 2_000_000n);
    await write(client, seller, { to: recovery.address, data: encodeFunctionData({
      abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, hashMessage("recovery-purchase")],
    }) });
    const validBefore = await client.readContract({ ...contract(recovery), functionName: "resaleClose" });
    const identified = onchain
      ? await armAgentStandby(client, store, recoveringWorker, recovery, admin, sponsor, buyer, validBefore)
      : undefined;
    const orderRef = identified?.orderRef ?? store.standbyReference(entry.id);
    const [orderNonce, amount] = await client.readContract({
      ...contract(recovery), functionName: "standbyAuthorization", args: [1n, buyer.address, orderRef],
    });
    if (!identified) {
      const authorization = await tokenAuthorization(client, recovery, buyer.address, amount, orderNonce, 0n, validBefore);
      const signature = await buyer.signTypedData({ ...authorization, domain: { ...authorization.domain, chainId: 31337n } });
      assert.ok(store.armStandby(entry.id, { orderRef, nonce: orderNonce, validBefore: String(validBefore), signature }));
    }
    await write(client, seller, { to: recovery.address, data: encodeFunctionData({
      abi: seatRelistAbi, functionName: "listForResale", args: [1n],
    }) });
    assert.equal(await recoveringWorker.tick(), "submitted");
    const job = store.nextJob(recovery.address);
    assert.ok(job);
    const transaction = parseTransaction(job.raw);
    assert.ok(transaction.data);
    const reserve = decodeFunctionData({ abi: reservations, data: transaction.data });
    // The buyer spent their tUSD8 at the first event. They still receive the regular FIFO offer.
    assert.ok(reserve.functionName === "reserveNextOffer" || reserve.functionName === "reserveOffer");
    assert.equal(reserve.functionName, onchain ? "reserveNextOffer" : "reserveOffer");
    const restoredWorker = new Worker(client, store, [recovery], options, operator);
    await assert.rejects(restoredWorker.releaseExpired(recovery), /original transaction deadline/);
    await control.setNextBlockTimestamp({ timestamp: reserve.args[4] });
    await control.mine({ blocks: 1 });
    const replacement = await restoredWorker.releaseExpired(recovery);
    assert.equal(replacement.state, "replacement-broadcast");
    await client.waitForTransactionReceipt({ hash: replacement.hash });
    assert.equal(await restoredWorker.tick(), "nonce-used");
    assert.equal(store.nextJob(recovery.address), undefined);
    assert.equal(new Projection(store, recovery).status("1", buyer.address).state, "waiting");
    await write(client, admin, { to: token, data: encodeFunctionData({
      abi: mock.abi, functionName: "mint", args: [buyer.address, amount],
    }) });
    assert.equal(await recoveringWorker.tick(), "submitted");
    const pendingStandby = store.nextJob(recovery.address)!;
    assert.equal(store.stopStandby(entry.id, orderRef), false);
    assert.equal(decodeFunctionData({ abi: reservations, data: parseTransaction(pendingStandby.raw).data! }).functionName,
      onchain ? "reserveNextStandbyOffer" : "reserveStandbyOffer");
    store.close();
    store = new Store(dbPath);
    const restarted = new Worker(client, store, [recovery], options, operator);
    const beforeStandby = await control.snapshot();
    assert.equal(await restarted.tick(), "rebroadcast");
    await waitUntil(async () => (await restarted.tick()) === "success" ? true : undefined, "standby receipt", 8_000);
    const purchase = new Projection(store, recovery).status("1", buyer.address).purchase;
    assert.deepEqual(purchase, { ticketId: "1", hash: pendingStandby.hash, standby: true });
    const proofs: AgentProofSource | undefined = identified && { registry: identified.registry, find: (ref) => store!.agentOrder(ref) };
    const standbyReport = await buildReport(client, store, recovery, proofs);
    assert.equal(standbyReport.standbyPurchases, 1);
    assert.equal(standbyReport.resaleUSD8, "2");
    assert.equal(standbyReport.payments[1].standbyOrder, orderRef);
    assert.equal(standbyReport.payments[1].to, seller.address);
    assert.equal(standbyReport.payments[1].sponsored, true);

    if (identified && proofs) await t.test("agent receipt survives operator rotation and rejects altered proof", async () => {
      assert.equal(standbyReport.agentPurchases, 1);
      const agent = standbyReport.payments[1].agent!;
      assert.equal(agent.name, "SeatRelist Concierge");
      assert.equal(agent.operator, identified.operator);
      assert.equal(agent.buyer, buyer.address);
      assert.equal(agent.preimage.entryId, entry.onchainId);
      assert.match(reportCsv(standbyReport), /,1,SeatRelist Concierge,0x[\da-f]+,0x[\da-f]+/i);
      await write(client, admin, { to: identified.registry, data: encodeFunctionData({
        abi: agentRegistryAbi, functionName: "setOperator", args: [1n, admin.address],
      }) });
      const historical = await inspectReceipt(client, recovery, pendingStandby.hash, proofs);
      assert.equal(historical.payments[0].agent?.operator, identified.operator);
      const forged = await inspectReceipt(client, recovery, pendingStandby.hash, {
        ...proofs, find: () => ({ ...agent.proof, request: { ...agent.proof.request, maxAmount: "3000000" } }),
      });
      assert.equal(forged.payments[0].standbyOrder, orderRef);
      assert.equal(forged.payments[0].agent, undefined);
    });

    if (!onchain) await t.test("the CLI verifies a re-mined standby fill and rejects a confirmed allocation outside the journal", async () => {
      assert.ok(store);
      const original = store.auditPage(recovery.address, "1", 0, 100)!;
      const oldBlock = original.head.asOf;
      await control.revert({ id: beforeStandby });
      await control.setNextBlockTimestamp({ timestamp: BigInt(oldBlock.time) + 1n });
      await control.mine({ blocks: 1 });
      await waitUntil(async () => (await restarted.tick()) === "success" ? true : undefined, "re-mined standby receipt", 8_000);
      const current = store.auditPage(recovery.address, "1", 0, 100)!;
      assert.deepEqual(current.records.slice(0, original.records.length), original.records);
      assert.deepEqual(current.records.slice(original.records.length).map(({ data }) => data.kind), ["rewind", "allocation"]);
      const newAllocation = current.records.at(-1)?.data;
      const oldAllocation = original.records.at(-1)?.data;
      assert.equal(oldAllocation?.kind, "allocation");
      assert.equal(newAllocation?.kind, "allocation");
      assert.equal(newAllocation.transactionHash, oldAllocation.transactionHash);
      assert.notEqual(newAllocation.blockHash, oldAllocation.blockHash);
      assert.equal(newAllocation.decisionIndex, oldAllocation.decisionIndex);

      const origin = new URL("http://127.0.0.1");
      const server = api(client, store, [recovery], origin, { confirmations: 1 });
      await once(server.listen(0, "127.0.0.1"), "listening");
      try {
        const endpoint = server.address();
        assert(endpoint && typeof endpoint !== "string");
        origin.port = String(endpoint.port);
        const signer = queueAuditSigner(store.queueAuditKey(generatePrivateKey));
        const scope = { chainId: recovery.chainId, event: recovery.address, tierId: "1" };
        const receipt = await signer.receipt(enrollmentReceipt(scope, store.auditEnrollment(recovery.address, "1", entry.id)!));
        const receiptFile = join(path, "queue-receipt.json");
        const checkpointFile = join(path, "queue-checkpoint.json");
        const checkpoint = await signer.checkpoint({ ...original.head, ...scope, deployBlock: recovery.deployBlock, deployTx: recovery.deployTx });
        await writeFile(receiptFile, JSON.stringify({ receipt }));
        await writeFile(checkpointFile, JSON.stringify({ checkpoint }));
        const runCli = () => promisify(execFile)(process.execPath,
          ["dist/service/src/cli.js", "queue-verify", origin.origin, recovery.address, "1", receipt.signer, receiptFile, checkpointFile],
          { env: { ...process.env, SEATRELIST_CHAIN_ID: "31337", SEATRELIST_CONFIRMATIONS: "1" }, windowsHide: true });
        const { stdout } = await runCli();
        const verified = JSON.parse(stdout);
        assert.equal(verified.ok, true, stdout);
        assert.equal(verified.auditedAllocations, 1);
        assert.equal(verified.standbyFills, 1);
        assert.equal(verified.checkpoints, 1);

        await write(client, buyer, { to: recovery.address,
          data: encodeFunctionData({ abi: seatRelistAbi, functionName: "listForResale", args: [1n] }) });
        const now = (await client.getBlock()).timestamp;
        await write(client, operator, { to: recovery.address, data: encodeFunctionData({ abi: legacyReservationAbi,
          functionName: "reserveOffer", args: [1n, 2n, 1n, first.address, now + 15n] }) });
        await syncEvent(client, store, recovery, 1);
        await assert.rejects(runCli(), (error: unknown) => {
          assert.ok(error instanceof Error && "code" in error && "stdout" in error);
          assert.equal(error.code, 1);
          const result = JSON.parse(String(error.stdout));
          assert.equal(result.ok, false);
          assert.match(result.reason, /no journaled queue decision/);
          return true;
        });
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  } finally {
    store?.close();
    if (oldRpc === undefined) delete process.env.SEATRELIST_RPC; else process.env.SEATRELIST_RPC = oldRpc;
    if (anvil.pid && anvil.exitCode === null) {
      const closed = once(anvil, "exit");
      anvil.kill();
      await closed;
    }
    for (const name of ["queue.sqlite", "queue.sqlite-wal", "queue.sqlite-shm", "queue-receipt.json", "queue-checkpoint.json"]) {
      await rm(join(path, name), { force: true });
    }
    await rmdir(path);
  }
}
