import {
  BaseError, ContractFunctionRevertedError, encodeFunctionData, erc20Abi, formatUnits, hashMessage, keccak256, parseEther, parseUnits, zeroAddress,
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
 * Records gas-free primary checkout, the locked ticket token, an import deposit, a refused early
 * release, a refund from escrow on a cancelled event, and a release that pays the treasury net of the service fee.
 * It also deploys an open showcase event for the hosted desk.
 */
export async function runEscrowDemo(
  client: ChainClient, token: Address, wallets: EscrowDemoWallets, gasPriceCap: bigint, ticketPrice = "1",
) {
  check(/^\d{1,6}(?:\.\d{1,6})?$/.test(ticketPrice), "Use a price with up to six decimal places for the escrow demo");
  const price = parseUnits(ticketPrice, 6);
  const fee = 2n * price * BigInt(SERVICE_FEE_BPS) / 10_000n;
  check(fee > 0n, "The escrow demo price must produce a service fee");
  const { organizer, treasury, seller, buyer, gate, relayer } = wallets;
  const roles = [organizer.address, treasury, seller.address, buyer.address, wallets.operator, gate.address, relayer.address];
  check(new Set(roles.map((role) => role.toLowerCase())).size === roles.length, "Use distinct wallets for each role");
  const steps: { step: string; hash: Hash; explorer: string; detail: string }[] = [];
  const record = (step: string, hash: Hash, detail: string) => {
    steps.push({ step, hash, explorer: explorerTx(hash), detail });
    console.log(`${step}: ${explorerTx(hash)}`);
  };
  const balance = (wallet: Address) => client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [wallet] });

  const [organizerHeld, buyerHeld, sellerHeld] = await Promise.all([balance(organizer.address), balance(buyer.address), balance(seller.address)]);
  const buyerFunding = buyerHeld < price ? price - buyerHeld : 0n;
  const sellerFunding = sellerHeld < 2n * price ? 2n * price - sellerHeld : 0n;
  const required = price + buyerFunding + sellerFunding;
  check(organizerHeld >= required, `The deployer needs ${formatUnits(required, 6)} tUSD8 at this demo price`);

  for (const wallet of [seller.address, gate.address, relayer.address]) {
    const native = await client.getBalance({ address: wallet });
    if (native < parseEther("0.005")) await write(client, organizer, { to: wallet, value: parseEther("0.005") - native });
  }
  if (buyerFunding) await transferUSD8(client, organizer, token, buyer.address, buyerFunding);
  if (sellerFunding) await transferUSD8(client, organizer, token, seller.address, sellerFunding);

  const base = { token, treasury, operator: wallets.operator, gates: [gate.address], maxOfferSeconds: 60 };
  const deploy = async (setup: Omit<EventSetup, keyof typeof base> & { maxOfferSeconds?: number }, serviceFeeBps = 0) => {
    const serviceFeeRecipient = serviceFeeBps ? organizer.address : zeroAddress;
    const result = await deployEvent(client, organizer, { ...base, ...setup }, { serviceFeeBps, serviceFeeRecipient });
    record(`Deploy ${setup.name}`, result.deployment.deployTx, `Version ${result.deployment.version} event at ${result.deployment.address}`);
    return result;
  };
  const escrowRun = await deploy({
    name: "SeatRelist Escrow Release", categories: [{ name: "General", price: ticketPrice, capacity: 3 }],
    saleSeconds: 300, resaleSeconds: 360, checkInSeconds: 180,
    details: {
      venue: "Aevum Testnet", program: "Escrow release rehearsal",
      description: "Ticket #1 was bought with gas-free checkout. The contract held every payment until check-in closed, then paid the treasury after a 1% service fee.",
      startsAt: null, sessionDate: "", admission: [],
    },
  }, SERVICE_FEE_BPS);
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
  record("Gas-free primary purchase", gasFree, `The buyer signed one ${ticketPrice} tUSD8 authorization. The relayer paid the network fee, and the payment went to the event contract.`);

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

  await approveUSD8(client, seller, escrow, price);
  const walletPaid = await write(client, seller, {
    to: escrow.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, hashMessage(`${escrow.address}:wallet`)] }),
  });
  record("Wallet-paid primary purchase", walletPaid.transactionHash, `The seller approved and paid ${ticketPrice} tUSD8 to the event contract and paid their own gas.`);

  await approveUSD8(client, organizer, escrow, price);
  const imported = await write(client, organizer, {
    to: escrow.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "importTickets", args: [[{ holder: seller.address, tierId: 1n }]] }),
  });
  record("Import with deposit", imported.transactionHash, `The organizer issued a replacement ticket and deposited its ${ticketPrice} tUSD8 face value into escrow.`);

  const held = await client.readContract({ ...target, functionName: "refundableAmount" });
  check(held === 3n * price && await balance(escrow.address) === 3n * price, "Escrow should hold the face value of all three tickets");
  const earlyRelease = await revertName(() => client.simulateContract({ ...target, account: seller.address, functionName: "releaseProceeds" }));

  // A second event shows a cancellation refunded from escrow with no treasury approval.
  const refundRun = await deploy({
    name: "SeatRelist Escrow Refund", categories: [{ name: "General", price: ticketPrice, capacity: 2 }],
    saleSeconds: 300, resaleSeconds: 360, checkInSeconds: 86_400,
    details: {
      venue: "Aevum Testnet", program: "Cancelled event · refund from escrow",
      description: "The organizer cancelled before check-in. The holder's refund came from the payment the contract already held.",
      startsAt: null, sessionDate: "", admission: [],
    },
  });
  const refundEvent = refundRun.deployment;
  await approveUSD8(client, seller, refundEvent, price);
  const refundPurchase = await write(client, seller, {
    to: refundEvent.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "buyPrimary", args: [1n, hashMessage(`${refundEvent.address}:wallet`)] }),
  });
  record("Purchase before cancellation", refundPurchase.transactionHash, `${ticketPrice} tUSD8 held in escrow.`);
  const treasuryAllowance = await client.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [treasury, refundEvent.address] });
  const cancel = await write(client, organizer, { to: refundEvent.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "cancelEvent" }) });
  record("Cancel event", cancel.transactionHash, `The organizer cancelled. The treasury allowance was ${formatUnits(treasuryAllowance, 6)} tUSD8 and no funds moved.`);
  const refund = await write(client, seller, { to: refundEvent.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "claimRefund", args: [1n] }) });
  record("Refund from escrow", refund.transactionHash, `The holder claimed ${ticketPrice} tUSD8 from the event contract.`);
  const [refundPayment] = (await inspectReceipt(client, refundEvent, refund.transactionHash)).payments;
  check(refundPayment?.kind === "refund" && sameAddress(refundPayment.from, refundEvent.address) &&
    sameAddress(refundPayment.to, seller.address) && BigInt(refundPayment.amount) === price, "Refund did not pay the holder from escrow");

  const showcaseRun = await deploy({
    name: "SeatRelist Escrow Showcase",
    categories: [{ name: "General", price: "1", capacity: 20 }, { name: "Supporter", price: "2", capacity: 5 }],
    saleSeconds: 11 * 86_400, resaleSeconds: 12 * 86_400, checkInSeconds: 2 * 86_400, maxOfferSeconds: 600,
    details: {
      venue: "Builders Hall · Aevum Testnet", program: "Gas-free checkout with escrowed refunds",
      description: "Buy with tUSD8 and no tQDAY. SeatRelist pays the network fee, your ticket appears in your wallet as a locked token, and the contract holds the payment until check-in closes.",
      startsAt: null, sessionDate: "2026-12-14",
      admission: [{ seating: "General admission · standing", access: "One testnet gate check-in." },
        { seating: "Supporter area · open seating", access: "One testnet gate check-in in the Supporter area." }],
    },
  });

  const [checkInOpen, checkInClose] = await Promise.all([
    client.readContract({ ...target, functionName: "checkInOpen" }),
    client.readContract({ ...target, functionName: "checkInClose" }),
  ]);
  await until(client, checkInOpen);
  const permit = await signCheckIn(client, escrow, buyer, gate.address, 1n);
  const admitted = await checkIn(client, escrow, gate, permit);
  record("Check-in", admitted.transactionHash, "The gate submitted the gas-free buyer's signed permit.");
  await until(client, checkInClose);
  const treasuryBefore = await balance(treasury);
  const feeBefore = await balance(organizer.address);
  const release = await write(client, seller, { to: escrow.address, data: encodeFunctionData({ abi: seatRelistAbi, functionName: "releaseProceeds" }) });
  const released = (await inspectReceipt(client, escrow, release.transactionHash)).releases[0];
  const treasuryAmount = held - fee;
  check(released && released.treasuryAmount === treasuryAmount && released.fee === fee, "Unexpected release split");
  check(await balance(treasury) - treasuryBefore === treasuryAmount && await balance(organizer.address) - feeBefore === fee, "Release transfers mismatch");
  record("Escrow release", release.transactionHash, `A wallet with no role released ${formatUnits(held, 6)} tUSD8. The treasury received ${formatUnits(treasuryAmount, 6)} tUSD8 and the service fee was ${formatUnits(fee, 6)} tUSD8.`);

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
      rehearsalTicketPrice: formatUnits(price, 6),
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
        refund: refundPayment.tUSD8,
        release: { treasury: formatUnits(released.treasuryAmount, 6), serviceFee: formatUnits(released.fee, 6),
          primary: formatUnits(released.primaryAmount, 6), importBacking: formatUnits(released.importBacking, 6) },
      },
    },
  };
}
