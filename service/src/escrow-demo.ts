import {
  BaseError, ContractFunctionRevertedError, encodeFunctionData, erc20Abi, formatUnits, hashMessage, keccak256, parseEther,
  type Address, type Hash, type LocalAccount,
} from "viem";
import { contract, sameAddress, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi, seatRelistBytecode } from "./generated/seatRelist.js";
import { Relay } from "./relay.js";
import { inspectReceipt } from "./report.js";
import { Store } from "./store.js";
import { approveUSD8, checkIn, deployEvent, explorerTx, signCheckIn, transferUSD8, write, type EventSetup } from "./transactions.js";

export interface EscrowDemoWallets {
  organizer: LocalAccount;
  treasury: Address;
  seller: LocalAccount;
  buyer: LocalAccount;
  operator: Address;
  gate: LocalAccount;
  relayer: LocalAccount;
}

const PRICE = 1_000_000n;
const SERVICE_FEE_BPS = 100;
const ERC721 = "0x80ac58cd";
const ERC5192 = "0xb45a3c0e";

// Returns the custom error a call reverts with, so the proof records what the contract refused and why.
async function revertName(call: () => Promise<unknown>) {
  try {
    await call();
  } catch (error) {
    if (error instanceof BaseError) {
      const revert = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
      if (revert instanceof ContractFunctionRevertedError) return revert.data?.errorName ?? revert.reason ?? "reverted";
    }
    throw error;
  }
  throw new Error("Expected the contract to refuse this call");
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function until(client: ChainClient, timestamp: bigint) {
  for (;;) {
    const block = await client.getBlock({ blockTag: "latest" });
    if (block.timestamp >= timestamp) return block;
    const wait = Math.min(30_000, Math.max(2_000, Number(timestamp - block.timestamp) * 1_000));
    console.log(`Waiting ${Math.ceil(wait / 1000)} s for chain time ${timestamp}`);
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

/**
 * Records version 5 on Aevum: gas-free primary checkout, the locked ticket token, an import deposit, a refused early
 * release, a refund from escrow on a cancelled event, and a release that pays the treasury net of the service fee.
 * It also deploys an open showcase event for the hosted desk.
 */
export async function runEscrowDemo(client: ChainClient, token: Address, wallets: EscrowDemoWallets, gasPriceCap: bigint) {
  const { organizer, treasury, seller, buyer, gate, relayer } = wallets;
  const roles = [organizer.address, treasury, seller.address, buyer.address, wallets.operator, gate.address, relayer.address];
  check(new Set(roles.map((role) => role.toLowerCase())).size === roles.length, "Use distinct wallets for each role");
  const steps: { step: string; hash: Hash; explorer: string; detail: string }[] = [];
  const record = (step: string, hash: Hash, detail: string) => {
    steps.push({ step, hash, explorer: explorerTx(hash), detail });
    console.log(`${step}: ${explorerTx(hash)}`);
  };
  const balance = (wallet: Address) => client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [wallet] });

  for (const wallet of [seller.address, buyer.address, gate.address]) {
    const native = await client.getBalance({ address: wallet });
    if (native < parseEther("0.005")) await write(client, organizer, { to: wallet, value: parseEther("0.005") - native });
  }
  for (const [wallet, needed] of [[buyer.address, PRICE], [seller.address, 2n * PRICE]] as const) {
    const held = await balance(wallet);
    if (held < needed) await transferUSD8(client, organizer, token, wallet, needed - held);
  }

  process.env.SEATRELIST_SERVICE_FEE_BPS = String(SERVICE_FEE_BPS);
  process.env.SEATRELIST_SERVICE_FEE_RECIPIENT = organizer.address;
  const base = { token, treasury, operator: wallets.operator, gates: [gate.address], maxOfferSeconds: 60 };
  const deploy = async (setup: Omit<EventSetup, keyof typeof base | "maxOfferSeconds"> & { maxOfferSeconds?: number }) => {
    const result = await deployEvent(client, organizer, { ...base, ...setup });
    record(`Deploy ${setup.name}`, result.deployment.deployTx, `Version 5 event at ${result.deployment.address}`);
    return result;
  };
  const escrowRun = await deploy({
    name: "SeatRelist Escrow Release", categories: [{ name: "General", price: "1", capacity: 3 }],
    saleSeconds: 300, resaleSeconds: 360, checkInSeconds: 3 * 86_400,
    details: {
      venue: "Aevum Testnet", program: "Escrow release rehearsal",
      description: "Ticket #1 was bought with gas-free checkout. The contract held every payment until check-in opened, then paid the treasury net of a 1% service fee.",
      startsAt: null, sessionDate: "", admission: [],
    },
  });
  const escrow = escrowRun.deployment;
  const target = contract(escrow);

  // Gas-free primary checkout: the buyer signs one tUSD8 authorization and the relayer submits it.
  const relay = new Relay(client, new Store(":memory:", client.chain.id), relayer, gasPriceCap, 2);
  const purchaseId = hashMessage(`${escrow.address}:gas-free`);
  const typedData = await relay.authorizePrimary(escrow, buyer.address, 1n, purchaseId);
  const signature = await buyer.signTypedData({ ...typedData, domain: { ...typedData.domain, chainId: BigInt(typedData.domain.chainId) } });
  const nativeBefore = await client.getBalance({ address: buyer.address });
  const gasFree = await relay.submitPrimary(escrow, buyer.address, 1n, purchaseId,
    typedData.message.validAfter, typedData.message.validBefore, signature);
  const gasFreeReceipt = await client.waitForTransactionReceipt({ hash: gasFree, timeout: 120_000, pollingInterval: 1_000 });
  check(gasFreeReceipt.status === "success", "Gas-free purchase reverted");
  check(sameAddress(gasFreeReceipt.from, relayer.address), "The relayer did not send the gas-free purchase");
  check(await client.getBalance({ address: buyer.address }) === nativeBefore, "The buyer paid gas");
  record("Gas-free primary purchase", gasFree, "The buyer signed one 1 tUSD8 authorization. The relayer paid the network fee, and the payment went to the event contract.");

  const owner = await client.readContract({ ...target, functionName: "ownerOf", args: [1n] });
  check(sameAddress(owner, buyer.address), "Ticket token owner mismatch");
  const [isLocked, erc721, erc5192, uri] = await Promise.all([
    client.readContract({ ...target, functionName: "locked", args: [1n] }),
    client.readContract({ ...target, functionName: "supportsInterface", args: [ERC721] }),
    client.readContract({ ...target, functionName: "supportsInterface", args: [ERC5192] }),
    client.readContract({ ...target, functionName: "tokenURI", args: [1n] }),
  ]);
  check(isLocked && erc721 && erc5192, "Ticket token interfaces are missing");
  const metadata = JSON.parse(Buffer.from(uri.split(",")[1], "base64").toString("utf8")) as unknown;
  const transferRefusal = await revertName(() => client.readContract({
    ...target, functionName: "transferFrom", args: [buyer.address, seller.address, 1n],
  }));

  await approveUSD8(client, seller, escrow, PRICE);
  const walletPaid = await write(client, seller, {
    to: escrow.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, hashMessage(`${escrow.address}:wallet`)] }),
  });
  record("Wallet-paid primary purchase", walletPaid.transactionHash, "The seller approved and paid 1 tUSD8 to the event contract and paid their own gas.");

  await approveUSD8(client, organizer, escrow, PRICE);
  const imported = await write(client, organizer, {
    to: escrow.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "importTickets", args: [[{ holder: seller.address, tierId: 1n }]] }),
  });
  record("Import with deposit", imported.transactionHash, "The organizer issued a replacement ticket and deposited its 1 tUSD8 face value into escrow.");

  const held = await client.readContract({ ...target, functionName: "refundableAmount" });
  check(held === 3n * PRICE && await balance(escrow.address) === 3n * PRICE, "Escrow should hold 3 tUSD8");
  const earlyRelease = await revertName(() => client.simulateContract({ ...target, account: seller.address, functionName: "releaseProceeds" }));

  // A second event shows a cancellation refunded from escrow with no treasury approval.
  const refundRun = await deploy({
    name: "SeatRelist Escrow Refund", categories: [{ name: "General", price: "1", capacity: 2 }],
    saleSeconds: 300, resaleSeconds: 360, checkInSeconds: 86_400,
    details: {
      venue: "Aevum Testnet", program: "Cancelled event · refund from escrow",
      description: "The organizer cancelled before check-in. The holder's refund came from the payment the contract already held.",
      startsAt: null, sessionDate: "", admission: [],
    },
  });
  const refundEvent = refundRun.deployment;
  await approveUSD8(client, seller, refundEvent, PRICE);
  const refundPurchase = await write(client, seller, {
    to: refundEvent.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, hashMessage(`${refundEvent.address}:wallet`)] }),
  });
  record("Purchase before cancellation", refundPurchase.transactionHash, "1 tUSD8 held in escrow.");
  const treasuryAllowance = await client.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [treasury, refundEvent.address] });
  const cancel = await write(client, organizer, { to: refundEvent.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "cancelEvent" }) });
  record("Cancel event", cancel.transactionHash, `The organizer cancelled. The treasury allowance was ${formatUnits(treasuryAllowance, 6)} tUSD8 and no funds moved.`);
  const refund = await write(client, seller, { to: refundEvent.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "claimRefund", args: [1n] }) });
  record("Refund from escrow", refund.transactionHash, "The holder claimed 1 tUSD8 from the event contract.");
  const refundReceipt = await inspectReceipt(client, refundEvent, refund.transactionHash);
  check(refundReceipt.payments[0]?.kind === "refund" && sameAddress(refundReceipt.payments[0].from, refundEvent.address), "Refund did not come from escrow");

  const showcaseRun = await deploy({
    name: "SeatRelist Escrow Showcase",
    categories: [{ name: "General", price: "1", capacity: 20 }, { name: "Supporter", price: "2", capacity: 5 }],
    saleSeconds: 11 * 86_400, resaleSeconds: 12 * 86_400, checkInSeconds: 2 * 86_400, maxOfferSeconds: 600,
    details: {
      venue: "Builders Hall · Aevum Testnet", program: "Gas-free checkout with escrowed refunds",
      description: "Buy with tUSD8 and no tQDAY. SeatRelist pays the network fee, your ticket appears in your wallet as a locked token, and the contract holds the payment until check-in opens.",
      startsAt: null, sessionDate: "2026-12-14",
      admission: [{ seating: "General admission · standing", access: "One testnet gate check-in." },
        { seating: "Supporter area · open seating", access: "One testnet gate check-in in the Supporter area." }],
    },
  });

  // Once check-in opens, the gas-free ticket checks in and any wallet can release escrow.
  const checkInOpen = await client.readContract({ ...target, functionName: "checkInOpen" });
  await until(client, checkInOpen);
  const permit = await signCheckIn(client, escrow, buyer, gate.address, 1n);
  const admitted = await checkIn(client, escrow, gate, permit);
  record("Check-in", admitted.transactionHash, "The gate submitted the gas-free buyer's signed permit.");
  const treasuryBefore = await balance(treasury);
  const feeBefore = await balance(organizer.address);
  const release = await write(client, seller, { to: escrow.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "releaseProceeds" }) });
  const released = (await inspectReceipt(client, escrow, release.transactionHash)).releases[0];
  check(released && released.treasuryAmount === 2_980_000n && released.fee === 20_000n, "Unexpected release split");
  check(await balance(treasury) - treasuryBefore === 2_980_000n && await balance(organizer.address) - feeBefore === 20_000n, "Release transfers mismatch");
  record("Escrow release", release.transactionHash, "A wallet with no role released 3 tUSD8: 2.98 to the treasury and a 0.02 service fee (1% of 2 tUSD8 in ticket sales).");

  return {
    deployments: [
      { ...escrowRun, demoListing: { title: "Escrow Release Rehearsal", category: "Workshop" } },
      { ...refundRun, demoListing: { title: "Escrow Refund Rehearsal", category: "Workshop" } },
      { ...showcaseRun, demoListing: { title: "Builders Night", category: "Meetup" } },
    ] as { deployment: Deployment; constructorData: Hash; demoListing: { title: string; category: string } }[],
    proof: {
      chainId: client.chain.id,
      token,
      creationBytecodeHash: keccak256(seatRelistBytecode),
      serviceFee: { bps: SERVICE_FEE_BPS, recipient: organizer.address },
      roles: { organizer: organizer.address, treasury, operator: wallets.operator, gate: gate.address, relayer: relayer.address,
        gasFreeBuyer: buyer.address, walletBuyer: seller.address },
      events: { escrow: escrow.address, refund: refundEvent.address, showcase: showcaseRun.deployment.address },
      steps,
      checks: {
        gasFreeSender: gasFreeReceipt.from, buyerNativeUnchanged: true,
        ticketToken: { owner, locked: isLocked, erc721, erc5192, metadata, transferFrom: transferRefusal },
        escrowBeforeCheckIn: formatUnits(held, 6),
        earlyRelease,
        cancellationTreasuryAllowance: formatUnits(treasuryAllowance, 6),
        release: { treasury: formatUnits(released.treasuryAmount, 6), serviceFee: formatUnits(released.fee, 6),
          primary: formatUnits(released.primaryAmount, 6), importBacking: formatUnits(released.importBacking, 6) },
      },
    },
  };
}
