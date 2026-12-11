> **Judging SeatRelist?** See who got the seat and who got paid on Aevum Testnet V6. [Verify a face-value resale](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Judge guide](JUDGE.md)

<p align="center">
  <img src="service/public/assets/seatrelist.png" alt="SeatRelist logo" width="96">
</p>

<h1 align="center">SeatRelist</h1>

<p align="center"><strong>Refill sold-out seats at face value.</strong></p>

<p align="center">
Let fans list a ticket for your waitlist at its fixed category price. They keep the ticket until it sells. The seller gets paid as admission moves to the next eligible fan. With Standby auto-buy, the buyer approves one ticket in a category through the displayed deadline and can close the app.
</p>

<p align="center">
  <a href="https://explorer-test.qday.info/address/0x22feee1148EBC4eC9727060649adF1711d04ECC3?tab=contract"><img alt="QDay Aevum Testnet, chain 44005" src="https://img.shields.io/badge/Aevum_Testnet-chain_44005-1f6feb"></a>
  <a href="https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483"><img alt="Payments in tUSD8" src="https://img.shields.io/badge/payments-tUSD8-2ea043"></a>
  <a href="#deployed-contracts"><img alt="Contracts source verified" src="https://img.shields.io/badge/contracts-source_verified-2ea043"></a>
  <a href="docs/API.md#standby-checkout"><img alt="EIP-3009 standby checkout" src="https://img.shields.io/badge/checkout-EIP--3009-6e40c9"></a>
  <a href="docs/API.md#agent-checkout"><img alt="MCP agent checkout" src="https://img.shields.io/badge/agents-MCP-8957e5"></a>
  <a href="contracts/src"><img alt="Solidity 0.8.28" src="https://img.shields.io/badge/Solidity-0.8.28-363636"></a>
  <a href="#reproduce-and-test-locally"><img alt="Tests: Foundry, fork, Playwright" src="https://img.shields.io/badge/tests-Foundry_%C2%B7_fork_%C2%B7_Playwright-orange"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

## Live now

| | |
| --- | --- |
| **Recorded resale · Aevum Testnet V6** | [Verify a face-value resale](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) without a wallet. [Aevum explorer](https://explorer-test.qday.info/tx/0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284) · [Saved agent proof](https://raw.githubusercontent.com/astrorehan/seatrelist/36a50c31250f97b020b7fb6dc1bb1221ad2f26dd/deployments/judge-purchase.json) |
| **Guide for judges** | [JUDGE.md](JUDGE.md) |
| **Optional live primary trial · General** | SeatRelist creates a testnet wallet in this browser and requests 0.01 test tUSD8. Select **Buy ticket · no gas needed**, then approve sign-in and payment. Primary sale closes 21 Dec at 23:59 WIB. [Try a primary test ticket](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=3&trial=1#tickets) |
| **Try to scalp** (six attacks, no wallet) | [seatrelist.xyz/app#lab](https://www.seatrelist.xyz/app#lab): resell above face value, jump the queue, enter with a sold ticket, or let a prompt-injected agent ask for 5 tUSD8. Each attack runs as `eth_call` against the live contract and shows the check that refuses it. |
| **Demo film** (2:17, YouTube, with chapters) | [youtu.be/TejEPo9zRxM](https://youtu.be/TejEPo9zRxM) |
| **Demo video** (60 s, on X) | [x.com/astrorehan_/status/2128424740704723297](https://x.com/astrorehan_/status/2128424740704723297) |
| **Live Standby** | Bring an Aevum Testnet wallet with 0.01 test tUSD8. The queue operator pays the settlement gas. [Try live Standby · funded testnet wallet](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets) |
| **Live queue board** (for a projector) | The live waitlist, settlements as they land, and a QR code for the primary trial. [Queue board](https://www.seatrelist.xyz/board) |
| **Wallet-free replay** | [Replay a ticket return · recorded V1](https://www.seatrelist.xyz/app#replay) |
| **Landing page** | [seatrelist.xyz](https://www.seatrelist.xyz/) |
| **Docs** (flows, contract architecture, REST and MCP API, testnet evidence) | [docs.seatrelist.xyz](https://docs.seatrelist.xyz/) |
| **Worker health** (queue operator and sync per event) | [seatrelist.xyz/health](https://www.seatrelist.xyz/health) |
| **MCP server** for agents (Streamable HTTP) | `https://www.seatrelist.xyz/mcp` · [tools and signing](docs/API.md#agent-checkout) |
| **Live event contract** | [Aevum Open House V6 `0x22fe…ECC3`](https://explorer-test.qday.info/address/0x22feee1148EBC4eC9727060649adF1711d04ECC3?tab=contract) (source verified, resale open until 22 December 2026) |
| **Agent registry** | [`0xAc46…CD37`](https://explorer-test.qday.info/address/0xAc4634407B3B5176BA02b0867cBBD3FEa482CD37?tab=contract) (source verified) · [Agent #1, SeatRelist Concierge](https://explorer-test.qday.info/token/0xAc4634407B3B5176BA02b0867cBBD3FEa482CD37/instance/1) |
| **Payment token** | Official tUSD8 [`0x4565…3483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) (6 decimals) |
| **Recorded Standby fill #2** | In block 4,692,384 the seller received 0.01 tUSD8 and ticket #2 moved to a buyer that had yet to send a transaction. [Hosted receipt #2](https://www.seatrelist.xyz/app?receipt=0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Explorer](https://explorer-test.qday.info/tx/0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7) |
| **X** | [@astrorehan_](https://x.com/astrorehan_) |
| **Repository** | [github.com/astrorehan/seatrelist](https://github.com/astrorehan/seatrelist) |

Built for the Digital Ownership track of **Aevum Builder Challenge #1** by QDay.

## What it does

**Agent Checkout.** Your agent requests a ticket in one category. You approve the exact price and deadline. The receipt links both. When a holder lists a seat and your turn arrives, the queue worker can settle while you’re offline and your authorization is active. [Agent Checkout demo](docs/DEMO.md#agent-checkout)

**General primary trial.** Return to the same browser profile to reopen your demo ticket. After a sponsored checkout the demo wallet still shows **0 transactions sent**. The faucet defaults to three grants for fresh wallets per public IP address in 24 hours. If the faucet is at its limit or out of funds, open the V6 receipt. [Verify a face-value resale](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts)

**Try to scalp.** [Six attacks against the live contract](https://www.seatrelist.xyz/app#lab), each refused with the contract's own error: `TicketLocked`, no markup input, `Unauthorized`, `FiatTokenV2: invalid signature`, `InvalidCheckInPermit` and `ReleaseTooEarly`. [What a hijacked agent can and cannot do](https://docs.seatrelist.xyz/#doc-agent-safety)

**Try the live waitlist.** Select **Join the waitlist for free**, then **Allow auto-buy for one ticket** in Standby at Aevum Open House. The desk shows how many prepaid demo returns remain. If a return becomes available on your turn while your permission is active, the worker can settle it while the desk is closed. Open **My tickets** after confirmation to see the purchase. [Try live Standby · funded testnet wallet](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets)

**Watch the run.** The 60-second demo was recorded live on Aevum Testnet. A fresh wallet with 0 tQDAY joins the queue, signs one permission, and receives ticket #2 eight seconds after a seller lists it. [Demo video on X](https://x.com/astrorehan_/status/2128424740704723297) · [Full 2:17 film on YouTube](https://youtu.be/TejEPo9zRxM), which adds the wallet before and after, Verify and the explorer. The earlier 2:39 screencast shows a local MCP rehearsal and the recorded **Lantern Sessions (V3)** purchase for **2 tUSD8**. [Screencast](service/public/assets/standby-checkout.mp4) · [Lantern Sessions receipt](https://www.seatrelist.xyz/app?demo=standby#receipts)

**Connect your agent.** Register an identity and sign a standby request over MCP. The desk shows the agent's name, price limit and deadline before the buyer authorizes payment. [Register and sign a request](docs/API.md#agent-checkout)

The testnet demo targets Web3 event organizers who already accept wallet payments. Organizers control event configuration and waitlist admission. The contract enforces one buyer per active offer, the fixed category price, and the holder who can authorize check-in.

## For judges

The judge guide gives the expected result of each step. [JUDGE.md](JUDGE.md)

1. **Recorded V6 resale.** In block **4,655,398**, SeatRelist Concierge signed the request and the fan separately authorized payment. The seller received **0.01 test tUSD8**, ticket #1 moved to the buyer, and the queue operator paid the gas. Select **Verify** to inspect the request. [Hosted receipt](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Aevum explorer](https://explorer-test.qday.info/tx/0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284) · [Saved agent proof](https://raw.githubusercontent.com/astrorehan/seatrelist/36a50c31250f97b020b7fb6dc1bb1221ad2f26dd/deployments/judge-purchase.json)
2. **Purchase through check-in.** Follow V2 ticket #1 from primary payment through resale and confirmed admission. [Recorded Aevum V2 rehearsal](https://github.com/astrorehan/seatrelist/blob/15d587ff367f7afc8c1ae0650d0427eb5b226df5/docs/DEMO.md#version-2-browser-rehearsal)
3. **Recorded Lantern Sessions purchase.** One Aevum transaction paid the seller **2 test tUSD8** and moved ticket #1 to a buyer who was offline and held no tQDAY. [Standby receipt](https://www.seatrelist.xyz/app?demo=standby#receipts) · [Explorer](https://explorer-test.qday.info/tx/0xbc31d0d4b5442b9534a5842261a2d7f4b9f184a9050ac52fc6e694e02410ad63)
4. **Gas-sponsored primary checkout.** General at Aevum Open House costs 0.01 test tUSD8. The ticket appears in **My tickets** and the V6 event holds the payment in escrow until check-in closes. The General trial supplies a demo wallet and test tokens, subject to availability. [Open General admission](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=3#tickets) · [General primary trial](JUDGE.md#general-primary-trial-about-30-seconds)
5. **The marketplace.** Cards show the price, availability and category read from each contract. Open an event for stock per category, the waitlist and checkout. [Find events](https://www.seatrelist.xyz/app#discover)
6. **The contracts.** Each event is its own source-verified contract. Read prices, holders and payments on the explorer. [Deployed contracts](#deployed-contracts)
7. **The trust claims.** Each claim names the contract rule or check that enforces it. [Roles and permissions](#roles-and-permissions) · [Trust model](#trust-model)
8. **Reproduce.** Docker serves the same ticket desk locally. `forge test`, `pnpm test` and `pnpm test:browser` rerun every flow on Anvil. [Reproduce and test locally](#reproduce-and-test-locally)

All three Aevum Open House categories cost 0.01 test tUSD8. Standby has prepaid demo returns, Returned seats has manual waitlist offers, and General has sponsored primary checkout. [Aevum Open House trial steps](JUDGE.md#3-try-it-live) · [Manual offer category](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=2#tickets)

### Deployed contracts

QDay Aevum Testnet, chain **44005**. All events pay in the official six-decimal tUSD8 at [`0x4565…3483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483). Each contract is source-verified on the explorer. [Deployment manifest](deployments/aevum.json)

| Deployment | Version | Contract | What it shows |
| --- | ---: | --- | --- |
| Aevum Open House | 6 | [0x22fe…ECC3](https://explorer-test.qday.info/address/0x22feee1148EBC4eC9727060649adF1711d04ECC3?tab=contract) | Live FIFO standby and manual resale through 22 December, sponsored refunds and revocation, and escrow through the end of admission. |
| SeatRelist Agent Registry | 1 | [0xAc46…CD37](https://explorer-test.qday.info/address/0xAc4634407B3B5176BA02b0867cBBD3FEa482CD37?tab=contract) | ERC-721 agent identities and owner-controlled signing wallets. [Agent #1](https://explorer-test.qday.info/token/0xAc4634407B3B5176BA02b0867cBBD3FEa482CD37/instance/1) · [Registry manifest](deployments/agent-registry.json) |
| Agent Checkout Rehearsal | 5 | [0xe093…02f8](https://explorer-test.qday.info/address/0xe0930c0895C0877e364Eb78D1F76091Ef59102f8?tab=contract) | One 0.10 tUSD8 ticket, an on-chain waitlist join and a worker fill for SeatRelist Concierge. [Hosted receipt](https://www.seatrelist.xyz/app?receipt=0xd23b94b6fab305716b53f2876486219ef3506d9351f4c8c2d9854c8f66d5e044&receipt-event=0xe0930c0895C0877e364Eb78D1F76091Ef59102f8#receipts) · [Proof JSON](deployments/agent-checkout-testnet.json) |
| Builders Night | 5 | [0xD7E9…007b](https://explorer-test.qday.info/address/0xD7E99268dBE27b116a851b6149814D4121E0007b?tab=contract) | Open for gas-free checkout until 12 December 2026. On-chain FIFO, escrow and a 0% service fee. |
| Escrow Release Rehearsal | 5 | [0xEA13…AA68](https://explorer-test.qday.info/address/0xEA138dB6Bb65663Eba279797512e36F99a17AA68?tab=contract) | Gas-free purchase, import deposit, a refused early release, check-in, and release of 1.50 tUSD8. The treasury received 1.49 and the fee recipient received 0.01. [Release receipt](https://explorer-test.qday.info/tx/0xdb5c7e50fbcda0ea4ad8c8bb00d971732cf3f0595180df2f5425a1856ddad05d) |
| Escrow Refund Rehearsal | 5 | [0x9e1d…42f1](https://explorer-test.qday.info/address/0x9e1d6E75F3D5973bE159760d14Ce61987A3c42f1?tab=contract) | Cancellation with no treasury funding, followed by a 0.50 tUSD8 refund from escrow. [Refund receipt](https://explorer-test.qday.info/tx/0x130aa87f0fd24af8dc05d434cd7fa1a0bb79a7ba188db33cc3cf22598ef7cc46) |
| Lantern Sessions | 3 | [`0xA5BD…c4D9`](https://explorer-test.qday.info/address/0xA5BD4905195F03fa060BADbE3daC6E5b5b85c4D9?tab=contract) | Standby checkout: the queue operator filled a buyer's one-ticket authorization while the buyer was offline. |
| Kopi & Code Meetup | 4 | [`0xd9A4…4BFb`](https://explorer-test.qday.info/address/0xd9A47eA8A263Afeb3f4fFbD47Cd21049C7164BFb?tab=contract) | A Supporter ticket sold by another issuer, reissued on chain by import. |
| Night Garden Sessions | 2 | [`0x8078…5873`](https://explorer-test.qday.info/address/0x807827A9e6F9fFd52184862397c18B1190d35873?tab=contract) | Open primary sale and waitlist resale. |
| Lantern Jazz Night | 2 | [`0x6451…7045`](https://explorer-test.qday.info/address/0x645101C28F7a052aaA68286b02A86999C42f7045?tab=contract) | Recovered checkout, automatic reassignment after expiry, sponsored resale and QR check-in. |
| Cancelled workshop | 2 | [`0x12E2…a64F`](https://explorer-test.qday.info/address/0x12E290ae33e3feDFadFBf20Fa72A877Bf418a64F?tab=contract) | Cancellation and a refund claimed from My tickets. |
| SeatRelist Aevum Demo | 1 | [`0x8f21…ca04`](https://explorer-test.qday.info/address/0x8f21B4E677Ed0d48d086750117e21930964bca04?tab=contract) | First run: two reservations, an expired offer, resale and one check-in. |
| Harbor Cup | 1 | [`0x8580…9042`](https://explorer-test.qday.info/address/0x8580b0f4E89319aC0B3C1AE2f4eDF57E6ee99042?tab=contract) | Gate revocation and re-enablement with a new epoch. |

Organizer deploys version 6 for new events. V6 extends escrow to the end of the admission window and supports gas-sponsored refunds and standby revocation. It retains on-chain FIFO, locked ERC-721 tickets, gas-free primary checkout, ERC-1271 gate permits and capped service fees. The earlier version 5 deployments remain available for verification. [Version 5 receipts](docs/DEMO.md#version-5-escrow-on-aevum) and [contract rules](docs/ARCHITECTURE.md#ticket-lifecycle)

### Roles and permissions

| Role | Can | Cannot |
| --- | --- | --- |
| Organizer | Set the queue operator, enable or revoke gates, import replacement tickets before sales close, and cancel a V6 event before its first check-in and admission deadline. | Change prices, capacities, windows, the treasury or the fee after deployment. Move a ticket, release escrow early or block a refund. |
| Treasury | Receive the escrowed proceeds at the event's release deadline. | Withdraw escrow before the deadline or after cancellation. |
| Queue operator | Reserve a listed ticket for the next eligible buyer at face value or fill that buyer's standby authorization. | Skip eligible entries on an on-chain queue, shorten the offer window, change the price or the payee, or hold funds. |
| Relayer | Pay the gas for signed checkout and, on V6, refund claims and signed standby revocations. | Change the amount or recipient, or sponsor beyond the per-wallet and daily limits. |
| Gate | Submit the holder's signed permit during check-in. | Admit a ticket without the current holder's signature, reuse a permit, or use a permit signed before the organizer rotated its epoch. |
| Ticket holder | List at face value once the category sells out, sign a gate permit, and claim a refund after cancellation. | Transfer or sell outside the waitlist. The ERC-721 token is locked under ERC-5192. |
| Anyone | Release escrow at the configured deadline, submit a V6 refund to the ticket holder, and inspect on-chain waitlist allocations. | Redirect funds. Releases and refunds pay the recipients recorded by the contract. |
| Audit signer | Sign waitlist receipts and allocation checkpoints. | Move funds or tickets. |

### Trust model

- **Versions 5 and 6 escrow primary sales and the face value of imported tickets.** After a confirmed cancellation, current holders can claim face value from that balance. V6 holds escrow until `checkInClose` and allows the organizer to cancel before that deadline while nobody has checked in. V5 uses `checkInOpen` for both cutoffs.
- **The contract fixes every price and payee.** Resale pays the recorded holder the original category price in the transaction that moves the ticket. A failed payment reverts both.
- **Revenue is capped and visible.** The optional service fee is immutable, at most 1%, and comes only from primary sales when escrow releases. Resale and refunds carry no fee.
- **On-chain waitlists enforce FIFO.** V6 and the V5 FIFO build assign entry IDs in chain execution order and accept only the next eligible entry for a listing. `WaitlistOfferAllocated` records the entry, buyer, ticket and offer. The organizer manages invitations and the operator submits reservations. Service-managed deployments use signed EIP-712 enrollment receipts and an allocation log verifiable with `pnpm cli queue-verify`. The hosted audit signer is `0x884eBe92CdBf71EC2A922D7aC1891B85dC5f49b3`. [Allocation and recovery](docs/ARCHITECTURE.md#queue-allocation-and-recovery) · [Waitlist audit](docs/ARCHITECTURE.md#waitlist-audit)
- **Gas sponsorship is bounded.** The relayer simulates checkout, V6 refunds and V6 standby revocations before submitting them to registered contracts. It stops above the gas price cap. The default budgets are 4 transactions per wallet and 100 overall in 24 hours. [Relayer limits](docs/API.md#relayer-limits)
- **Keys are separate.** Organizer, treasury, queue operator, relayer, gates and the audit signer are distinct roles. An operator outage can delay offers. For service-managed queues, the signed journal exposes allocations that bypass ordering.

### Rubric evidence

| Criterion | Points | Where to look |
| --- | ---: | --- |
| Innovation and originality | 20 | Agent Checkout binds a registered agent's identity to a buyer's one-ticket standby authorization. The worker fills in FIFO order on V5 FIFO and V6 while the buyer is offline, and anyone can verify the agent from the receipt. [Agent Checkout](docs/DEMO.md#agent-checkout) · [V6 agent receipt](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Recorded Lantern Sessions receipt](https://www.seatrelist.xyz/app?demo=standby#receipts) |
| Usefulness and market potential | 15 | Organizers can move tickets sold elsewhere into SeatRelist, keep refunds escrowed, and charge a capped fee on primary sales. [Migration](#move-an-existing-event-to-seatrelist) · [Pilot guide](docs/PILOT.md) |
| Technical quality and integration | 15 | One verified contract per event on the official tUSD8. Foundry and tUSD8 fork tests, an Anvil integration test with lost responses and restarts, and a browser suite that drives the real ticket desk. [Architecture](docs/ARCHITECTURE.md) |
| Security, trust and control | 15 | [Roles and permissions](#roles-and-permissions) · [Trust model](#trust-model) |
| UX and presentation | 15 | Event cards show price, availability and category. Checkout states who gets paid, the fee and when the ticket changes hands. On versions 5 and 6, a buyer needs only tUSD8. [Find events](https://www.seatrelist.xyz/app#discover) |
| Demo | 10 | Aevum receipts for primary sale, offer expiry, resale, sponsored resale, standby checkout, check-in and refund. Versions 5 and 6 add gas-free checkout, refunds from escrow and escrow release with the fee; V6 extends escrow through check-in close and adds gas-sponsored refunds and standby revocations. Live events let judges try standby and primary checkout without tQDAY. [Demo and receipts](docs/DEMO.md) |
| Documentation | 10 | This section, then the integration API, architecture and pilot runbook. [Project documentation](#project-documentation) |

## Try the demo

Start with the recorded Aevum V6 resale. To explore the live desk, open the hosted demo or its Vercel mirror. You can also run it locally with Docker. [Verify a face-value resale](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Hosted SeatRelist demo](https://www.seatrelist.xyz/) · [Vercel mirror](https://aevum-ticketing.vercel.app/)

The original Aevum demo has two reservations, an expired first offer, one resale for **2 tUSD8**, and one check-in. The version 2 browser rehearsal covers sponsored resale, door recovery, and a separate cancellation and refund. **Night Garden Sessions** (`SeatRelist Product Showcase`) is an open version 2 event for primary sales and resale. [Demo and receipts](docs/DEMO.md) · [Deployment manifest](deployments/aevum.json)

```sh
docker build -t seatrelist:demo .
docker run --rm -p 127.0.0.1:8787:8787 seatrelist:demo
```

Open the ticket desk at `http://127.0.0.1:8787/app` and choose **Replay a ticket return**. Join as two buyers, let the first offer expire, pay the seller with buyer 2, and verify the new holder at the gate. The browser replays the completed Aevum run without a wallet and links its transaction evidence. [Public replay](https://www.seatrelist.xyz/app#replay) · [Rehearsal notes](docs/DEMO.md#self-serve-ticket-return-replay)

The public ticket desk serves static files from Vercel. API requests go to a Cloudflare Worker backed by a SQLite Durable Object. Its alarms process offers and authorized purchases after attendees close the app. Try Standby at **Aevum Open House (V6)** for **0.01 test tUSD8**. The Docker build runs the same ticket service with local SQLite. [Open live standby](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets) · [Hosting and operations](docs/API.md#hosting-and-operations)

### Run the ticket desk

- **Find events** lists events with SeatRelist checkout and waitlists. Search by event name, date, artist, team, or venue. The hosted demo uses sample inventory and test tokens.
- **Tickets** shows availability, wallet balances, waitlist progress, and reservation expiry. On version 5 and 6 events with a relayer, **Buy ticket · no gas needed** asks for one tUSD8 signature. Enable offer notifications on the device that should receive them.
- On a sold-out version 3 or later category with a running worker, join the waitlist and select **Allow auto-buy for one ticket**. The desk shows the amount and deadline before signing. If the authorization expires or the balance falls short, the worker offers the seat to that buyer for manual checkout.
- **My tickets** shows confirmed ownership and activity for the connected wallet. Checkout stores its ID and transaction hashes on the device. Use **Resume** after a reload or connection loss.
- **Plain-word help.** Dotted words such as *tUSD8*, *gas*, *waitlist* and *signature* open a short explanation on hover, focus or tap. The **?** button in the header opens a searchable guide with seven common questions and every term. It works on the landing page, the ticket desk and the docs.
- **Gate** lets a holder select an authorized gate and sign a QR permit. The gate can scan, read a QR image, or paste the permit and wait for the configured confirmations.
- **Organizer** lets organizers deploy and register events, update information and roles, import wallets, inspect the worker, and download reconciliation. It displays the escrow release deadline and whether cancellation is still available. Versions 5 and 6 fund refunds from escrow. Versions 2–4 use treasury-funded cancellation. [Cancellation runbook](docs/PILOT.md#cancellation-and-reconciliation)

### Move an existing event to SeatRelist

For tickets already sold through Loket, Ticketmaster, or another issuer, create a version 6 event with matching categories, face values and enough capacity. Collect and verify each holder's wallet and void the original tickets with the issuer. While primary sales are open, paste up to 50 `wallet,category` rows at a time into **Organizer → Replace previously sold tickets**, then confirm the transaction. Holders find their replacements in **My tickets** and use the usual waitlist resale and check-in flows. Each replacement consumes one seat. The organizer deposits its category face value into escrow with the import. The deposit returns to the treasury with the other proceeds when check-in closes. [Migration runbook](docs/PILOT.md#replace-tickets-sold-elsewhere)

For active Aevum operations, inject a funded testnet queue signer as `SEATRELIST_OPERATOR_KEY`, configure that address on the event, and use persistent SQLite. To run independent event queues in the same service, add the funded keys in `SEATRELIST_OPERATOR_KEYS` and assign their addresses in Organizer. The optional `SEATRELIST_RELAYER_KEY` belongs to a separate funded testnet signer. The Windows wrapper can load the default operator and relayer from encrypted testnet keystores. [Activate independent queue operators](docs/PILOT.md#independent-queue-operators)

```powershell
pnpm build
powershell -NoProfile -File scripts/with-aevum-wallets.ps1 -Action service
```

Use a trusted HTTPS origin for mobile wallets, camera access, and browser push in a hosted instance. Loopback works for local testing. [Hosting and recovery](docs/API.md#hosting-and-operations)

### Reproduce and test locally

Requirements are Git with submodules, Foundry, and Node.js 22.16 or newer with pnpm 12.4.1.

```sh
git submodule update --init --recursive
pnpm install --frozen-lockfile
forge build
pnpm contracts:export
forge test
forge test --fork-url aevum --match-contract AevumForkTest
pnpm test
pnpm exec playwright install chromium
pnpm test:browser
pnpm service
```

The TypeScript integration test starts Anvil with Shanghai rules, creates its own event and tUSD8 mock, rehearses the resale and check-in, and simulates a lost response after submitting a reservation. The fork suite exercises the official token. The application listens on loopback by default.

Run `pnpm bench:gate 24` after `forge build` to time 24 check-ins across two gates on local Anvil and verify a competing two-gate admission. [Timing definitions and measured results](docs/PILOT.md#local-two-gate-throughput)

The browser suite signs through an EIP-1193 test connector, reloads during checkout, waits for a second offer, settles a sponsored resale, recovers a QR permit after a connectivity loss, and claims a refund from escrow after cancellation. It also buys a version 6 ticket with gas-free checkout. On Anvil it also takes a standby buyer offline with zero native gas, lists a seat, and verifies the buyer's ticket and seller's payment in the same receipt. The Windows keystore wrapper can run the live rehearsal with dedicated funded Aevum testnet wallets. [Standby rehearsal](docs/DEMO.md#standby-checkout-on-anvil)

```powershell
powershell -NoProfile -File scripts/with-aevum-wallets.ps1 -Action product-test -ProofPath data/product-proof.json
```

Read and independently reconcile the public transactions with the CLI:

```sh
pnpm cli report 0x8f21B4E677Ed0d48d086750117e21930964bca04
node dist/service/src/cli.js report 0x8f21B4E677Ed0d48d086750117e21930964bca04 --csv
pnpm cli receipt 0x8f21B4E677Ed0d48d086750117e21930964bca04 0x71e1eca6dec42012390f59a22382b0e0e369377f340d54d23ea6279e596c390d
```

## How it works

```mermaid
flowchart LR
    Attendee[Attendee wallet] -->|SIWE| API[Waitlist API]
    API --> DB[(SQLite)]
    Worker[Reservation worker] --> DB
    Worker -->|Reserve for the next eligible entry| Event[SeatRelist event contract]
    Attendee -->|Sign waitlist entry and authorize checkout| Event
    Event -->|Exact tUSD8 amount| Seller[Seller wallet]
    Event -->|Update holder| Event
    Gate[Gate wallet] -->|Submit holder's signed permit| Event
    Event -->|Confirmed event logs| Worker
```

- One Solidity deployment per event. Ticket inventory, treasury, sale and gate windows, prices, current holder, and one-use admission live on chain. Versions 5 and 6 mint each ticket as a locked ERC-721 token (ERC-5192) with on-chain metadata; earlier deployments use an internal ticket ID ledger.
- Version 6 and the version 5 FIFO build enforce FIFO for eligible buyers on chain. The worker uses the contract’s next eligible entry and journals each signed transaction before broadcast. Earlier deployments use service-managed queues in SQLite. From version 3, a reservation can include the selected buyer’s scoped standby payment authorization. [Allocation and evidence](docs/ARCHITECTURE.md#queue-allocation-and-recovery)
- At checkout, the buyer signs an exact ERC-20 allowance and accepts their offer, or signs an EIP-3009 authorization for the relayer. Both paths update the holder and settle the original price in one transaction. A failed transfer rolls back both. Version 5 and 6 primary checkout accepts the same kind of authorization, so a buyer with tUSD8 and no tQDAY can buy.
- The gate receives an EIP-712 permit scoped to the event, ticket, holder version, gate address, epoch, and deadline. The organizer can revoke and re-enable a gate. The new epoch invalidates prior permits.
- On V6, the organizer can cancel until check-in closes while nobody has checked in. Any wallet can trigger a full refund to the recorded holder. At check-in close, any wallet can release the proceeds of an uncancelled event.
- The receipt reader verifies tUSD8 transfers in the same receipt. It reports primary sales, resale payouts, refunds, cancellation funding, escrow releases and the service fee separately.

## Operate or integrate

Connect an agent using Streamable HTTP at `/mcp`. Use `search_testnet_events`, `join_waitlist`, and `prepare_standby_authorization` for standby checkout. Registered agents can sign the request so the receipt identifies them. [Agent integration](docs/API.md#agent-checkout)

Set `SEATRELIST_ORIGIN` to the exact display origin used for SIWE and CORS. Run one worker per SQLite database and operator wallet. Use a persistent volume for `data/`, which stores the waitlist, registered events, and notification subscriptions. Pass the operator and relayer keys to the service at runtime. Participants, treasury, organizers, and gates sign from their own wallets.

- `pnpm cli deploy <event-config.json>` deploys a configured event with the key in `SEATRELIST_DEPLOYER_KEY`. See the accepted schema in the API notes.
- `pnpm cli demo data/demo-proof.json` deploys and exercises a fresh timed fixture using dedicated organizer, attendee, operator, and gate accounts. Set `SEATRELIST_DEPLOYMENTS` to a new path to keep the published demo manifest stable.
- `pnpm cli gate-role <event> <gate> disable` revokes door access. Use `enable` to re-enable with a new epoch.
- `pnpm cli queue-once <event>` performs one journaled worker tick. Stop the normal worker before running it as an operator recovery step. Repeated calls check the outstanding transaction before proposing a new one.
- `pnpm cli escrow-demo [proof.json]` records the version 5 run on a fresh set of events: gas-free checkout, an import deposit, a refused early release, check-in, escrow release with the fee, and a refund after cancellation. On Windows, run `scripts/with-aevum-wallets.ps1 -Action escrow-demo`.
- `pnpm cli release-proceeds <event>` releases escrow to the treasury once check-in closes on V6 or opens on V5. Any funded wallet can send it.
- `pnpm cli queue-recover <event>` attempts a same-nonce replacement for an expired pending reservation. Open Organizer to find the stalled transaction and use the original operator wallet. See the recovery procedure in the pilot runbook.

The ticket desk at `/app` exercises the ABI and API with a regular injected wallet. See the integration notes for building against the same backend. [Integration API](docs/API.md)

## Limitations and roadmap

| Current limit | Next step toward a pilot |
| --- | --- |
| The contract cannot void or verify tickets issued elsewhere. The organizer must void the originals with their issuer before replacement and use SeatRelist for admission. | Reconcile the original issuer's void list against the SeatRelist import receipts. [Migration runbook](docs/PILOT.md#replace-tickets-sold-elsewhere) |
| Service-managed deployments use signed receipts and a public allocation log. | Deploy V6 for events that require on-chain allocation. [Waitlist audit](docs/API.md#waitlist-receipts-and-allocation-audit) |
| One active operator signs reservations. An outage delays new offers. | Rehearse restoring the journal and rotating the operator with one signer active at a time. Measure recovery time at a pilot event. |
| A public waitlist allows one person to enroll multiple wallets. | Pilot the existing invitation list with organizer-issued attendee IDs and measure duplicate enrollment. |
| Buyers use an EIP-3009–capable token and a signing wallet. The demo uses the official six-decimal tUSD8 on chain 44005. Version 5 and 6 gate permits also accept ERC-1271 contract wallets. | Keep the one-ticket authorization for the pilot. Test payment signatures from smart accounts only if organizer onboarding requires it. |
| Recorded settlements establish technical feasibility. Organizer demand, integration cost and willingness to pay are still unmeasured. | Interview two or three local Web3 event organizers, price a small pilot, and rehearse refunds and door operations before accepting real funds. [Pilot guide](docs/PILOT.md) |

## Project documentation

- [Architecture](docs/ARCHITECTURE.md) covers the ticket lifecycle, queue recovery, and verification.
- [Integration API](docs/API.md) covers endpoints, wallet sessions, and hosting.
- [Testnet demo](docs/DEMO.md) contains recorded transactions and replay instructions.
- [Pilot operations](docs/PILOT.md) covers organizer setup, check-in, and reconciliation.

SeatRelist was built for the Digital Ownership track of **Aevum Builder Challenge #1**. [Challenge research and submission materials](hackathon/aevum-builder-challenge-1/README.md)

## License and dependencies

SeatRelist is released under **MIT**. Third-party dependencies and bundled assets:

- **MIT:** `@modelcontextprotocol/sdk`, `viem`, `zod`, `@openzeppelin/contracts`, `qrcode`, `esbuild`, `@types/node`, and `@types/web-push`.
- **MPL-2.0:** `web-push` (`4.0.0`).
- **MIT or Apache 2.0:** `forge-std` and `wrangler`.
- **Apache 2.0:** `typescript`, `jsqr`, and `playwright`.
- **SIL Open Font License 1.1:** bundled [Figtree](service/public/fonts/figtree-OFL.txt) and [Geist Mono](service/public/fonts/geist-mono-OFL.txt) web fonts.

Third-party wallet and AI client marks in `service/public/assets/` belong to their respective owners. The repository links the MIT-licensed QDay starter kit (PQA Labs) for its network setup and toolchain. [License](LICENSE) · [QDay starter kit](https://github.com/qday-io/aevum-starter-kit)
