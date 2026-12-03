# SeatRelist submission plan

SeatRelist lets a sold-out Web3 event offer a ticket to its waitlist at the original price. The selected buyer's tUSD8 payment reaches the previous holder in the same transaction that transfers the admission right. The queue advances after expiry and the gate admits the current holder once.

Submit a reproducible tUSD8 flow in **Digital Ownership** with verified Aevum contracts, an automatic waitlist, signed check-in, settlement reconciliation, runnable Docker or a hosted demo, and a short video. The original working target was **10 December 2026 WIB**, before the official **11 December at 15:00 WIB** deadline. The plan assumed one builder. [Challenge schedule](RESEARCH.md#schedule-and-contacts) · [DoraHacks](https://dorahacks.io/hackathon/qday/detail)

## DoraHacks build form

| Field | Value |
| --- | --- |
| Build name | SeatRelist |
| Short description | Face-value ticket resale for sold-out events, with waitlist auto-buy and tUSD8 settlement on Aevum. |
| Track | Digital Ownership |
| Tags | Crypto / Web3, Stablecoins |
| GitHub Repo | [astrorehan/seatrelist](https://github.com/astrorehan/seatrelist) |
| Website | [seatrelist.xyz](https://www.seatrelist.xyz/) |
| Video | [Demo film (2:17) on YouTube](https://youtu.be/TejEPo9zRxM) · [60-second version on X](https://x.com/astrorehan_/status/2128424740704723297) |
| Other | [Aevum payment transaction](https://explorer-test.qday.info/tx/0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284) |
| Logo | [SeatRelist PNG](../../service/public/assets/seatrelist.png) |
| Team Info | Use the names registered for the challenge. For a solo entry, use **Solo builder** if the form asks for a role. |

If **Video** rejects a direct MP4 URL, add the video link to the build description or attach it through **Other**.

### Build description

Copy it from the rendered page on GitHub, not from the raw Markdown, so bold text and links paste into the DoraHacks editor intact.

**SeatRelist is face-value resale for sold-out events.** When a fan can't make it, their ticket should go to the next person on the waitlist at the price they paid. Today that usually happens over DMs, screenshots and trust, and the next fan misses it if they're offline. SeatRelist does it on chain, in tUSD8, on Aevum.

**How it works**

1. **Join and authorize once.** A fan joins the waitlist with a free signature and allows auto-buy for one ticket: exactly the face value, payable only to the event contract, with an expiry. They can revoke it and keep their place in line.
2. **A seat comes back.** A holder lists an unused ticket. The event contract enforces the waitlist order on chain.
3. **Pay and transfer together.** The queue worker uses the fan's permission. One transaction pays the seller and moves the ticket, and the queue operator pays the gas. If the payment fails, nothing moves.
4. **Check in.** The holder shows a short-lived QR permit they signed. Resale invalidates the old holder's permit, and the contract admits each ticket once.

The fan can close the app after step 1 and find the ticket later in **My tickets**.

**Agent Checkout**

An AI agent can find the ticket and prepare the request through SeatRelist's MCP server, but it can't spend more than the buyer signed for. Agents have an on-chain identity, so the receipt names the agent that placed the order, and anyone can check it with **Verify** without a wallet.

**Proof on Aevum Testnet**

- **Live run, 2 December.** A fresh wallet with 0 tQDAY got ticket #2 eight seconds after it was listed. The seller received 0.01 tUSD8 in the same transaction, and the buyer has still never sent a transaction of its own. [Receipt](https://www.seatrelist.xyz/app?receipt=0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Explorer](https://explorer-test.qday.info/tx/0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7)
- **Agent purchase.** SeatRelist Concierge, agent #1 in the on-chain registry, bought ticket #1 for a buyer in block 4,655,398. [Receipt](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Explorer](https://explorer-test.qday.info/tx/0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284)
- Every event is its own source-verified contract and pays in the official tUSD8. [Deployed contracts](https://github.com/astrorehan/seatrelist#deployed-contracts)

**Try it**

- **Judge guide, about 3 minutes:** what to open, what should happen, and the transaction behind each claim. [JUDGE.md](https://github.com/astrorehan/seatrelist/blob/main/JUDGE.md)
- **Live waitlist:** a wallet with 0.01 test tUSD8, no tQDAY needed. [Aevum Open House](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets)
- **No wallet:** watch an offer expire and the next buyer get the seat. [Ticket return replay](https://www.seatrelist.xyz/app#replay)
- **Demo film (2:17):** [YouTube](https://youtu.be/TejEPo9zRxM) · **60-second version:** [on X](https://x.com/astrorehan_/status/2128424740704723297) · **Docs:** [docs.seatrelist.xyz](https://docs.seatrelist.xyz/)

**Against the judging criteria**

- **Innovation:** one signature lets a queue buy a returned ticket for a fan who is offline, and the receipt can name the AI agent that placed the order. Anyone can check it with **Verify**.
- **Usefulness:** built for Web3 event organizers who already take stablecoins. Organizers can move tickets sold elsewhere into SeatRelist, and refunds stay in escrow. It has not been piloted with a real organizer yet; the pilot plan is in the docs.
- **Technical quality:** one source-verified contract per event on the official tUSD8. Foundry and tUSD8 fork tests, an Anvil run with lost responses and restarts, and a browser suite that drives the real desk.
- **Security and control:** the contract fixes price and payee. The permission covers one ticket, one amount, one payee and one hour, and can be revoked. Roles are separate, and gate permits are short-lived and single-use. [Roles and trust model](https://github.com/astrorehan/seatrelist#roles-and-permissions)
- **UX:** before anything is signed, the desk shows the price, who gets paid, when the ticket moves and when the permission expires. Buyers need no gas token.
- **Demo:** live on Aevum with public receipts, a wallet-free replay, and a 2:17 film.
- **Documentation:** a 3-minute judge guide, a docs site, the API and MCP reference, architecture notes and a pilot runbook.

## Judge walkthrough

Start with the live V6 **Aevum Open House** waitlist. Each Standby ticket costs **0.01 test tUSD8**. Sign the on-chain queue entry and the one-ticket authorization, close the desk, then inspect the seller payment and ticket in **My tickets**. The test seller supplies prepaid inventory, and the event contract enforces the queue. The same event has a manual-offer category and primary tickets. Resale stays open through 22 December. [Try the live event](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets)

For a wallet-free replay, open the earlier standby receipt. In block **4,420,007**, one transaction paid the seller **2 tUSD8** and transferred ticket #1 to the buyer. The buyer had authorized one category, one ticket, its exact face value and an expiry. The queue operator paid gas. [Standby receipt](https://www.seatrelist.xyz/app?demo=standby#receipts) · [Explorer](https://explorer-test.qday.info/tx/0xbc31d0d4b5442b9534a5842261a2d7f4b9f184a9050ac52fc6e694e02410ad63)

The captioned screencast shows the MCP request and wallet approval on Anvil, an offline purchase, the separate public Aevum receipt, an expired offer and an over-budget rejection. [Watch the 2:39 screencast](../../service/public/assets/standby-checkout.mp4) · [Rehearsal and voiceover cues](../../docs/DEMO.md#two-minute-screencast)

## Judging evidence

| Criterion | Points | SeatRelist evidence and preparation |
| --- | ---: | --- |
| Innovation and originality | 20 | In the local rehearsal, a real MCP client searches, joins the waitlist and prepares a bounded authorization. The buyer signs in their wallet and goes offline before a seat is listed. One prior signature lets the worker reserve the seat, pay the seller at face value, and transfer admission in one receipt. The buyer pays zero native gas. [Standby rehearsal](../../docs/DEMO.md#standby-checkout-on-anvil) · [Idea evaluation](IDEA-EVALUATION.md) |
| Usefulness and market potential | 15 | Initial users are Web3 event organizers with paid tickets and a waitlist. Pilot evidence remains to be collected. Ask an operator about their last resale, the seller payout time, replacement of access, and manual work. [Pilot acceptance](../../docs/PILOT.md#pilot-acceptance) |
| Technical quality and integration | 15 | Official tUSD8 fork tests, two originally verified deployments, capacity and settlement invariants, restart and ambiguous submission recovery, independent event state, and reports matched to receipts. [Architecture](../../docs/ARCHITECTURE.md) · [Recorded evidence](../../docs/DEMO.md) |
| Security, trust, and control | 15 | The contract enforces price and payment destination. Show exact allowance or offer-bound authorization, separate reservation and gate roles, gate epoch rotation, short-lived signatures, and rejection of reused checkout and check-in. [Ticket lifecycle](../../docs/ARCHITECTURE.md#ticket-lifecycle) |
| UX and presentation | 15 | Show category price and availability, who is paid and when the ticket changes hands, offer expiry, pending hash, result, and gate feedback. |
| Demo | 10 | Aevum Testnet receipts and CLI or Docker replay cover payment, expiry, reassignment, and old-holder rejection. The captioned screencast pairs a fresh local agent run with the public standby receipt. [Demo guide](../../docs/DEMO.md) |
| Documentation | 10 | Deliver setup and replay commands, architecture and assumptions, ABI and API, deployment evidence, and pilot requirements. [Project documentation](../../README.md#project-documentation) |

The rubric mentions payment agents, scoped sessions, and smart accounts. Version 2 supports a payment signed after an offer arrives. Version 3 also lets a buyer authorize one future ticket for an exact category price and deadline, revoke the authorization, or keep a manual offer when automatic payment fails. [Official rubric research](RESEARCH.md#tracks-prizes-and-judging) · [Standby terms and revocation](../../docs/API.md#standby-checkout)

## Original build schedule

These were planned milestones as of **28 November 2026**, with payment authorization initially conditional on stable queue recovery, reconciliation, and replay. See the project guides for the implementation and recorded results. [Architecture](../../docs/ARCHITECTURE.md) · [Version 2 rehearsal](../../docs/DEMO.md#version-2-browser-rehearsal)

| Target (WIB) | Planned evidence |
| --- | --- |
| **28–29 November** | Prepare test wallets, faucet funds, starter kit configuration, license, and repository. Prove a small deployment and tUSD8 approval and transfer on chain 44005. Start operator validation. Use the official Discord faucet if web claims fail and prepare a local fixture in parallel. |
| **30 November–2 December** | Implement primary sale, listing, reservation, resale, and check-in. Pass unit, invariant, and fork tests. Deploy and verify source. Show a payment-plus-handoff receipt and check-in by the new holder. |
| **3–5 December** | Exercise signed join, FIFO, expiry, simulation, and recovery. Prove reassignment from B to C with a restart between steps. Keep the CLI available for operator recovery. |
| **6–7 December** | Show two categories, two events, gate rotation, and reconciliation. Stabilize ABI and API. Consider EIP-3009 once queue restart, reconciliation, clean replay, and core evidence pass. |
| **8–9 December** | Freeze a release candidate. Rehearse from a fresh checkout, verify Docker and repository access, record the video, and assemble the transaction evidence. |
| **10 December** | Check submission materials and public access. Select Digital Ownership in the matching event and save portal confirmation after submitting. |
| **11 December before 15:00** | Reserve time for link or portal fixes. Confirm both registration and the submission. |
| **15 December at 13:00, if selected** | Have one team member ready for the 3–5 minute live demo, with a fresh fixture, backup recording, and public receipts. |

## Submission checklist

- [ ] Confirm registration and member details in DoraHacks and associate the build with **Aevum Builder Challenge #1**.
- [ ] Review the repository contents and history for publication. Check that the public repository opens while signed out and link the exact deployed source where available.
- [ ] Include the license, attribution, README, architecture, demo instructions, and contract and API references.
- [ ] Provide a working public demo or runnable Docker image and prepare a short video that judges can access. Confirm the actual video field or requirements in DoraHacks.
- [ ] Include chain ID, contract addresses, source verification links, and hashes for primary purchase, both reservations, resale, and check-in. Include the simulated rejection and block-time expiry evidence.
- [ ] Run unit, invariant, fork, and end-to-end tests on the release candidate. Reconcile the tUSD8 report with explorer receipts and identify each wallet's role.
- [ ] Save the submission confirmation before the deadline. [Submission research](RESEARCH.md#registration-and-submission) · [DoraHacks](https://dorahacks.io/hackathon/qday/detail)
