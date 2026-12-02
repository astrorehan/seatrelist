import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { encodeFunctionData, zeroAddress } from "viem";
import { contract, json, sameAddress, walletClient } from "../../dist/service/src/chain.js";
import { seatRelistAbi } from "../../dist/service/src/generated/seatRelist.js";
import { Store } from "../../dist/service/src/store.js";
import { approveUSD8, deployEvent, write } from "../../dist/service/src/transactions.js";
import {
  deployMockUSD8, localAccount, startLocalAnvil, startLocalDesk,
} from "../../dist/service/test/local-anvil.js";
import { RevertedTransaction, waitForTransaction } from "../public/checkout.js";

const count = Number(process.argv[2] ?? 24);
if (!Number.isSafeInteger(count) || count < 2 || count > 48 || count % 2 !== 0) {
  throw new Error("Choose an even attendee count from 2 to 48");
}
const confirmations = 2;
const blockSeconds = 1;

function drawQr(value) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
  const margin = 4;
  const scale = 8;
  const width = (modules.size + 2 * margin) * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (!modules.get(row, column)) continue;
      const x = (column + margin) * scale;
      const y = (row + margin) * scale;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const index = ((y + dy) * width + x + dx) * 4;
          pixels.fill(0, index, index + 3);
        }
      }
    }
  }
  return { pixels, width };
}

const rounded = (value) => Number(value.toFixed(2));

function percentiles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (fraction) => rounded(sorted[Math.ceil(sorted.length * fraction) - 1]);
  return { p50: rank(0.50), p95: rank(0.95) };
}

function measure(samples) {
  return Object.fromEntries(Object.keys(samples[0]).map(
    (stage) => [stage, percentiles(samples.map((sample) => sample[stage]))],
  ));
}

const { client, control, close } = await startLocalAnvil();
const store = new Store(":memory:", client.chain.id);
let desk;
try {
  const admin = localAccount(0);
  const operator = localAccount(1);
  const gates = [localAccount(2), localAccount(3)].map((account) => ({
    account, wallet: walletClient(client.chain.id, account),
  }));
  const attendees = Array.from({ length: count + 1 }, (_, index) => ({
    holder: localAccount(10 + index), ticketId: String(index + 1),
  }));
  const { token, mint } = await deployMockUSD8(client, admin);
  const amount = BigInt(attendees.length) * 1_000_000n;
  await mint(admin.address, amount);
  const { deployment: event } = await deployEvent(client, admin, {
    name: "Local two-gate measurement", token, treasury: admin.address, operator: operator.address,
    gates: gates.map(({ account }) => account.address), categories: [{ name: "General", price: "1", capacity: attendees.length }],
    saleSeconds: 60, resaleSeconds: 120, checkInSeconds: 600, maxOfferSeconds: 30,
  }, { serviceFeeRecipient: zeroAddress, serviceFeeBps: 0 });
  await approveUSD8(client, admin, event, amount);
  await write(client, admin, { to: event.address, data: encodeFunctionData({
    abi: seatRelistAbi, functionName: "importTickets",
    args: [attendees.map(({ holder }) => ({ tierId: 1n, holder: holder.address }))],
  }) });
  const checkInOpen = await client.readContract({ ...contract(event), functionName: "checkInOpen" });
  await control.setNextBlockTimestamp({ timestamp: checkInOpen });
  await control.mine({ blocks: 1 });
  desk = await startLocalDesk(client, store, [event], { confirmations });
  const { request } = desk;
  const path = `/events/${event.address}`;

  async function makeQr({ holder, ticketId }, gate) {
    const start = performance.now();
    const typed = await request(`${path}/check-in-permit`, "POST", { holder: holder.address, ticketId, gate: gate.account.address });
    const prepared = performance.now();
    const signature = await holder.signTypedData({ ...typed, message: {
      ...typed.message, ticketId: BigInt(typed.message.ticketId), ownershipVersion: BigInt(typed.message.ownershipVersion),
      gateEpoch: BigInt(typed.message.gateEpoch), deadline: BigInt(typed.message.deadline),
    } });
    const signed = performance.now();
    const frame = drawQr(json({ event: event.address, chain: event.chainId, ...typed.message, signature }));
    const rendered = performance.now();
    return { frame, stages: {
      preparePermitMs: prepared - start, holderSigningMs: signed - prepared, renderQrMs: rendered - signed,
    } };
  }

  async function signSubmission({ frame }, gate) {
    const start = performance.now();
    const decoded = jsQR(frame.pixels, frame.width, frame.width);
    assert.ok(decoded, "The gate must decode the attendee QR");
    const permit = JSON.parse(decoded.data);
    assert.equal(permit.chain, event.chainId);
    assert.ok(sameAddress(permit.event, event.address) && sameAddress(permit.gate, gate.account.address));
    assert.ok(Number(permit.deadline) * 1000 > Date.now());
    const read = performance.now();
    const { requests } = await request(`${path}/prepare`, "POST", { action: "check-in", wallet: gate.account.address, ...permit });
    assert.equal(requests.length, 1);
    const { to, data } = requests[0];
    const prepared = performance.now();
    const transaction = await gate.wallet.prepareTransactionRequest({ type: "legacy", to, data, value: 0n });
    const raw = await gate.account.signTransaction(transaction);
    return { raw, permit, start, read, prepared };
  }

  async function verifyAdmission(hash, permit) {
    await waitForTransaction(request, hash, confirmations, () => {});
    const confirmed = performance.now();
    const { checkIns } = await request(`${path}/receipts/${hash}`);
    assert.equal(checkIns.length, 1);
    const [checkIn] = checkIns;
    assert.equal(checkIn.ticketId, permit.ticketId);
    assert.equal(checkIn.version, permit.ownershipVersion);
    assert.ok(sameAddress(checkIn.gate, permit.gate) && sameAddress(checkIn.holder, permit.holder));
    return confirmed;
  }

  const perGate = gates.map(() => []);
  const holderStages = [];
  for (const [index, attendee] of attendees.slice(0, count).entries()) {
    const gate = index % gates.length;
    const fixture = await makeQr(attendee, gates[gate]);
    perGate[gate].push(fixture);
    holderStages.push(fixture.stages);
  }

  await control.setIntervalMining({ interval: blockSeconds });
  const start = performance.now();
  const gateStages = await Promise.all(gates.map(async (gate, index) => {
    const timings = [];
    for (const fixture of perGate[index]) {
      const { raw, permit, start, read, prepared } = await signSubmission(fixture, gate);
      const hash = await client.sendRawTransaction({ serializedTransaction: raw });
      const submitted = performance.now();
      const confirmed = await verifyAdmission(hash, permit);
      const verified = performance.now();
      timings.push({
        readQrMs: read - start, prepareGateTransactionMs: prepared - read, signAndSubmitMs: submitted - prepared,
        confirmationsMs: confirmed - submitted, verifyReceiptMs: verified - confirmed, scanToAdmissionMs: verified - start,
      });
    }
    return timings;
  }));
  const elapsedMs = performance.now() - start;

  // Both gates simulate and sign the same attendee's permit before either transaction can be mined.
  await control.setIntervalMining({ interval: 0 });
  await control.setAutomine(false);
  const race = await Promise.all(gates.map(async (gate) => signSubmission(await makeQr(attendees[count], gate), gate)));
  const hashes = await Promise.all(race.map(({ raw }) => client.sendRawTransaction({ serializedTransaction: raw })));
  await control.mine({ blocks: confirmations });
  const outcomes = await Promise.allSettled(hashes.map((hash, index) => verifyAdmission(hash, race[index].permit)));
  assert.equal(outcomes.filter(({ status }) => status === "fulfilled").length, 1);
  const rejected = outcomes.filter(({ status }) => status === "rejected");
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof RevertedTransaction);
  const onchain = await client.getContractEvents({
    ...contract(event), eventName: "TicketCheckedIn", fromBlock: BigInt(event.deployBlock),
  });
  const unique = new Set(onchain.map(({ args }) => args.ticketId));
  const duplicateAcceptances = onchain.length - unique.size;
  assert.equal(unique.size, attendees.length);
  assert.equal(duplicateAcceptances, 0);

  console.log(JSON.stringify({
    chainId: client.chain.id, contractVersion: event.version, confirmations, blockSeconds, gates: gates.length,
    timedAttempts: count, timedAccepted: gateStages.flat().length,
    raceAttempts: race.length, raceAccepted: outcomes.length - rejected.length, raceReverted: rejected.length,
    totalOnchainAccepted: onchain.length, duplicateAcceptances,
    elapsedMs: rounded(elapsedMs), acceptedPerMinute: rounded(count * 60_000 / elapsedMs),
    stagesMs: { ...measure(holderStages), ...measure(gateStages.flat()) },
    perGate: gateStages.map((samples, index) => ({
      gate: index + 1, accepted: samples.length, scanToAdmissionMs: percentiles(samples.map(({ scanToAdmissionMs }) => scanToAdmissionMs)),
    })),
  }, null, 2));
} finally {
  await desk?.close();
  store.close();
  await close();
}
