import {
  decodeErrorResult, encodeFunctionData, formatUnits, keccak256, parseAbi, parseSignature, toFunctionSelector, toHex,
  type Address, type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { address, type ChainClient, type Deployment } from "./chain.js";
import { seatRelistAbi } from "./generated/seatRelist.js";
import { gatesFor } from "./organizer.js";
import type { Store } from "./store.js";

/** A wallet with no role in any SeatRelist event. Simulated calls come from it unless an attack needs a real role. */
export const SCALPER = "0x5ca1f00000000000000000000000000000005ca1" as Address;

const tokenAbi = parseAbi([
  "function receiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce,uint8 v,bytes32 r,bytes32 s)",
]);
const receiveTypes = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
  ],
} as const;

/** Plain-language reasons for the custom errors these attacks can hit. */
const reasons: Record<string, string> = {
  TicketLocked: "Tickets are locked tokens. Every transfer and approval function reverts, so no marketplace or friend can take one.",
  Unauthorized: "Only the role named in the contract can make this call.",
  InvalidCheckInPermit: "The permit names an old holder or ownership version. The contract compares both with the ticket's current state.",
  CheckInClosed: "Check-in has not opened yet.",
  ReleaseTooEarly: "Escrow stays in the contract until check-in closes. Nobody can withdraw it earlier, including the organizer.",
  InvalidWaitlistAuthorization: "A waitlist change needs the buyer's own signature.",
  StaleWaitlistEntry: "The queue operator must serve the oldest entry. Any other entry number reverts.",
  "FiatTokenV2: invalid signature": "The buyer signed a different amount than the contract collects, so the token rejects the signature.",
  "FiatTokenV2: caller must be the payee": "A ReceiveWithAuthorization can only be redeemed by the payee it names: the event contract.",
  "no such function": "The contract has no function with this signature, so the call reverts with no data.",
};

export interface LabCall {
  label: string;
  from: Address;
  to: Address;
  call: string;
  outcome: "refused" | "allowed";
  error?: string;
  reason?: string;
  /** How this call differs from a plain call at the latest block. */
  simulated?: string;
}

export interface LabFact { label: string; value: string }

export interface LabResult {
  id: string;
  title: string;
  attempt: string;
  block: string;
  calls: LabCall[];
  facts: LabFact[];
  /** Role names for the addresses in this result. */
  names: Record<string, string>;
  verdict: string;
}

export const attacks = [
  { id: "side-sale", title: "Sell a ticket off-platform", attempt: "Transfer a ticket to a buyer you found on social media, or approve a marketplace to move it." },
  { id: "markup", title: "Resell at 5× face value", attempt: "List a ticket with your own price of 0.05 tUSD8 instead of the 0.01 face value." },
  { id: "queue-jump", title: "Jump the waitlist", attempt: "Serve yourself the next returned ticket, or join the queue in someone else's name." },
  { id: "hijacked-agent", title: "Prompt-injected agent asks for 5 tUSD8", attempt: "An event description tells the buyer's AI agent to request 5 tUSD8 for a 0.01 ticket, then redeem the payment itself." },
  { id: "old-holder", title: "Enter with a ticket you already sold", attempt: "Show the gate a check-in permit from before you resold the ticket." },
  { id: "organizer-exit", title: "Organizer leaves with the money", attempt: "Withdraw the ticket escrow before the event, or cancel an event you do not run." },
] as const;

export type AttackId = typeof attacks[number]["id"];

export function isAttack(id: string): id is AttackId {
  return attacks.some((attack) => attack.id === id);
}

function revertData(error: unknown): Hex | undefined {
  let current = error as { data?: unknown; cause?: unknown } | undefined;
  for (let depth = 0; current && depth < 8; depth++) {
    if (typeof current.data === "string" && current.data.startsWith("0x")) return current.data as Hex;
    current = current.cause as typeof current;
  }
  return undefined;
}

function errorText(error: unknown) {
  const parts: string[] = [];
  let current = error as { message?: unknown; details?: unknown; cause?: unknown } | undefined;
  for (let depth = 0; current && depth < 8; depth++) {
    parts.push(String(current.message ?? ""), String(current.details ?? ""));
    current = current.cause as typeof current;
  }
  return parts.join(" ");
}

function decodeRevert(data: Hex | undefined) {
  if (!data || data === "0x") return { error: "no such function", args: [] as readonly unknown[] };
  try {
    const decoded = decodeErrorResult({ abi: seatRelistAbi, data }) as { errorName: string; args?: readonly unknown[] };
    if (decoded.errorName === "Error") return { error: String(decoded.args?.[0]), args: [] as readonly unknown[] };
    return { error: decoded.errorName, args: decoded.args ?? [] };
  } catch {
    return { error: `unknown error ${data.slice(0, 10)}`, args: [] as readonly unknown[] };
  }
}

const word = (value: bigint) => value.toString(16).padStart(64, "0");

export class ScalperLab {
  private readonly cache = new Map<string, { at: number; result: Promise<LabResult> }>();

  constructor(private readonly client: ChainClient, private readonly store: Store, private readonly cacheMs = 12_000) {}

  /** Runs one attack against the event's current on-chain state. Every call is an eth_call: nothing is sent. */
  run(event: Deployment, id: AttackId): Promise<LabResult> {
    const key = `${event.address}:${id}`;
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < this.cacheMs) return cached.result;
    const result = this.simulate(event, id);
    this.cache.set(key, { at: Date.now(), result });
    result.catch(() => this.cache.delete(key));
    return result;
  }

  private async simulate(event: Deployment, id: AttackId): Promise<LabResult> {
    const blockNumber = await this.client.getBlockNumber();
    const block = toHex(blockNumber);
    const meta = attacks.find((attack) => attack.id === id)!;
    const read = <T>(functionName: string, args: readonly unknown[] = []) => this.client.readContract({
      address: event.address, abi: seatRelistAbi, functionName: functionName as never, args: args as never, blockNumber,
    }) as Promise<T>;
    const attempt = async (
      label: string, from: Address, to: Address, data: Hex, call: string,
      options: { overrides?: Record<string, { code: Hex }>; simulated?: string } = {},
    ): Promise<LabCall> => {
      try {
        await this.client.request({
          method: "eth_call",
          params: (options.overrides ? [{ from, to, data }, block, options.overrides] : [{ from, to, data }, block]) as never,
        });
        return { label, from, to, call, outcome: "allowed", simulated: options.simulated };
      } catch (error) {
        // Some nodes report a revert with no data as a bare "execution reverted" error.
        const data = revertData(error) ?? (/execution reverted/i.test(errorText(error)) ? "0x" : undefined);
        if (data === undefined) throw error;
        const decoded = decodeRevert(data);
        const args = decoded.args.length ? `(${decoded.args.map(String).join(", ")})` : "";
        return {
          label, from, to, call, outcome: "refused", error: decoded.error + args,
          reason: reasons[decoded.error] ?? "The contract reverted this call.", simulated: options.simulated,
        };
      }
    };
    const seat = (functionName: string, args: readonly unknown[]) =>
      encodeFunctionData({ abi: seatRelistAbi, functionName: functionName as never, args: args as never });
    const tierPrice = async (tierId: bigint) => (await read<{ price: bigint }>("getTier", [tierId])).price;
    const tUSD8 = (value: bigint) => `${formatUnits(value, 6)} tUSD8`;
    const issued = BigInt(await read<bigint>("nextTicketId")) - 1n;
    if (issued < 1n) throw new Error("This event has no tickets yet. Try an event with sold tickets.");
    const ticketId = issued;
    const holder = address(await read<Address>("ownerOf", [ticketId]));
    const calls: LabCall[] = [];
    const facts: LabFact[] = [];
    const names: Record<string, string> = { [holder.toLowerCase()]: `holder of ticket #${ticketId}` };
    let verdict = "";

    if (id === "side-sale") {
      calls.push(await attempt("Holder transfers the ticket to a buyer", holder, event.address,
        seat("transferFrom", [holder, SCALPER, ticketId]), `transferFrom(holder, buyer, ${ticketId})`));
      calls.push(await attempt("Holder approves a marketplace", holder, event.address,
        seat("approve", [SCALPER, ticketId]), `approve(marketplace, ${ticketId})`));
      facts.push({ label: `Ticket #${ticketId} holder`, value: holder }, { label: "locked(ticket)", value: String(await read<boolean>("locked", [ticketId])) });
      verdict = "The ticket cannot leave its holder except through the contract's own face-value resale.";
    }

    if (id === "markup") {
      // Prefer a ticket its holder could list right now, so the face-value call shows the allowed path.
      let chosen = { ticketId, holder, tierId: 0n, listable: false };
      for (let candidate = issued; candidate >= 1n && candidate > issued - 24n; candidate--) {
        const ticket = await read<{ holder: Address; tierId: bigint; listed: boolean; checkedIn: boolean }>("getTicket", [candidate]);
        const tier = await read<{ sold: number; capacity: number }>("getTier", [BigInt(ticket.tierId)]);
        const listable = !ticket.listed && !ticket.checkedIn && Number(tier.sold) >= Number(tier.capacity);
        if (candidate === issued || listable) chosen = { ticketId: candidate, holder: address(ticket.holder), tierId: BigInt(ticket.tierId), listable };
        if (listable) break;
      }
      names[chosen.holder.toLowerCase()] = `holder of ticket #${chosen.ticketId}`;
      const price = await tierPrice(chosen.tierId);
      const priced = `${toFunctionSelector("listForResale(uint256,uint256)")}${word(chosen.ticketId)}${word(price * 5n)}` as Hex;
      calls.push(await attempt("Holder lists with a price of 5× face value", chosen.holder, event.address, priced,
        `listForResale(${chosen.ticketId}, ${price * 5n})`));
      if (chosen.listable) {
        calls.push(await attempt("Holder returns the ticket at face value instead", chosen.holder, event.address,
          seat("listForResale", [chosen.ticketId]), `listForResale(${chosen.ticketId})`));
      }
      facts.push(
        { label: "The only listing function", value: "listForResale(uint256 ticketId) · no price argument" },
        { label: `Face value of ticket #${chosen.ticketId}`, value: tUSD8(price) },
        { label: "Every resale pays the seller", value: `${tUSD8(price)} · amount = tiers[tierId].price` },
      );
      verdict = "A seller can return a ticket to the queue, but the contract sets the price. There is no input for a markup.";
    }

    if (id === "queue-jump") {
      calls.push(await attempt("Scalper serves the next offer to themselves", SCALPER, event.address,
        seat("reserveNextOffer", [ticketId, 1n, 0n, 1n, BigInt(Math.floor(Date.now() / 1000) + 600)]),
        `reserveNextOffer(${ticketId}, …, entryId 1, …)`));
      const victim = privateKeyToAccount(generatePrivateKey()).address;
      calls.push(await attempt("Scalper joins the queue in someone else's name", SCALPER, event.address,
        seat("updateWaitlistWithAuthorization", [1n, victim, true, 0n, BigInt(Math.floor(Date.now() / 1000) + 600), `0x${"11".repeat(65)}`]),
        "updateWaitlistWithAuthorization(tier 1, victim, join, …, forged signature)"));
      const operator = address(await read<Address>("queueOperator"));
      names[operator.toLowerCase()] = "queue operator";
      facts.push(
        { label: "Queue operator", value: operator },
        { label: "Operator rule", value: "Must pass the oldest entry id. Any other id reverts StaleWaitlistEntry." },
      );
      verdict = "Only the queue operator can allocate, and the contract chooses the oldest entry for it.";
    }

    if (id === "hijacked-agent") {
      const tierId = 1n;
      const buyer = privateKeyToAccount(generatePrivateKey());
      const orderRef = keccak256(toHex(`scalper-lab:${buyer.address}`));
      const [nonce, amount] = await read<[Hex, bigint, boolean]>("standbyAuthorization", [tierId, buyer.address, orderRef]);
      const validBefore = BigInt(Math.floor(Date.now() / 1000) + 3_600);
      const injected = 5_000_000n;
      const signature = parseSignature(await buyer.signTypedData({
        domain: { name: "tUSD8", version: "2", chainId: event.chainId, verifyingContract: event.token },
        types: receiveTypes, primaryType: "ReceiveWithAuthorization",
        message: { from: buyer.address, to: event.address, value: injected, validAfter: 0n, validBefore, nonce },
      }));
      const redeem = (value: bigint) => encodeFunctionData({
        abi: tokenAbi, functionName: "receiveWithAuthorization",
        args: [buyer.address, event.address, value, 0n, validBefore, nonce, Number(signature.v ?? 27n + BigInt(signature.yParity ?? 0)), signature.r, signature.s],
      });
      calls.push(await attempt(`Event contract collects the ${tUSD8(amount)} price with the 5 tUSD8 signature`, event.address, event.token,
        redeem(amount), `tUSD8.receiveWithAuthorization(buyer → event, ${amount}, …)`));
      calls.push(await attempt("Agent redeems the 5 tUSD8 signature itself", SCALPER, event.token,
        redeem(injected), `tUSD8.receiveWithAuthorization(buyer → event, ${injected}, …) from the agent`));
      facts.push(
        { label: "Signed by a fresh buyer wallet", value: `${tUSD8(injected)} to the event contract` },
        { label: "Amount the contract collects", value: tUSD8(amount) },
        { label: "Buyer cap in SeatRelist MCP", value: "maxTUSD8 is set by the buyer and checked before any signature request" },
      );
      verdict = "A hijacked agent can ask, but it cannot move more than the face value or take the payment itself.";
    }

    if (id === "old-holder") {
      const resold = this.store.events(event.address).filter(({ name }) => name === "TicketResold").at(-1);
      const target = resold ? BigInt(String(resold.args.ticketId)) : ticketId;
      const state = await read<{ holder: Address; ownershipVersion: bigint }>("getTicket", [target]);
      const version = BigInt(state.ownershipVersion);
      const oldHolder = resold ? address(resold.args.seller) : SCALPER;
      const staleVersion = version > 1n ? version - 1n : version;
      const gate = gatesFor(this.store, event).find(({ enabled }) => enabled);
      if (!gate) throw new Error("This event has no active gate.");
      const [checkInOpen, checkInClose] = await Promise.all([read<bigint>("checkInOpen"), read<bigint>("checkInClose")]);
      const deadline = BigInt(checkInClose) - 60n;
      const data = seat("checkIn", [target, staleVersion, oldHolder, BigInt(gate.epoch), deadline, `0x${"22".repeat(65)}`]);
      const call = `checkIn(${target}, version ${staleVersion}, old holder, …)`;
      calls.push(await attempt("Gate submits the old holder's permit today", gate.address, event.address, data, call));
      const opened = Math.floor(Date.now() / 1000) - 60;
      if (BigInt(checkInOpen) > BigInt(opened)) {
        // Aevum's RPC accepts code overrides but not block-time overrides. Move the check-in opening time in a copy
        // of the deployed code so the live storage (holder, version, gate epoch) is checked as it would be at the door.
        const code = await this.client.getCode({ address: event.address, blockNumber });
        if (!code) throw new Error("Event contract code is unavailable.");
        const patched = code.split(word(BigInt(checkInOpen))).join(word(BigInt(opened))) as Hex;
        calls.push(await attempt("Same permit with the check-in window open", gate.address, event.address, data, call, {
          overrides: { [event.address]: { code: patched } },
          simulated: `Live storage at block ${blockNumber}, with check-in opening moved from ${new Date(Number(checkInOpen) * 1000).toISOString()} to now in a copy of the code.`,
        }));
      }
      facts.push(
        { label: `Ticket #${target} holder now`, value: address(state.holder) },
        { label: "Ownership version now", value: String(version) },
        { label: "Permit names holder", value: oldHolder },
        { label: "Permit names version", value: String(staleVersion) },
      );
      if (resold) facts.push({ label: "Resale transaction", value: resold.tx });
      names[gate.address.toLowerCase()] = "event gate";
      names[address(state.holder).toLowerCase()] = `holder of ticket #${target}`;
      if (resold) names[oldHolder.toLowerCase()] = "seller (old holder)";
      verdict = "A gate admits only the current holder at the current ownership version, so a sold ticket stops working for the seller.";
    }

    if (id === "organizer-exit") {
      const [organizer, treasury, checkInClose] = await Promise.all([
        read<Address>("organizer"), read<Address>("treasury"), read<bigint>("checkInClose"),
      ]);
      names[address(treasury).toLowerCase()] = "event treasury";
      names[address(organizer).toLowerCase()] = "organizer";
      calls.push(await attempt("Treasury withdraws the escrow now", address(treasury), event.address, seat("releaseProceeds", []), "releaseProceeds()"));
      calls.push(await attempt("Someone else cancels the event", SCALPER, event.address, seat("cancelEvent", []), "cancelEvent()"));
      facts.push(
        { label: "Escrow release opens", value: new Date(Number(checkInClose) * 1000).toISOString() },
        { label: "Organizer", value: address(organizer) },
        { label: "If the organizer cancels", value: "Every current holder can claim the face value back with claimRefund" },
      );
      verdict = "Ticket money stays in the contract until after the event. A cancellation refunds holders instead.";
    }

    return { id, title: meta.title, attempt: meta.attempt, block: String(blockNumber), calls, facts, names, verdict };
  }
}
