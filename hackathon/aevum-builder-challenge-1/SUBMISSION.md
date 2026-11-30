# SeatRelist submission plan

When a fan can’t attend a sold-out event, SeatRelist pays them the original price in the same transaction that transfers admission to a waitlisted buyer. On QDay Aevum Testnet, ticket #1 changed hands for **2 tUSD8** in block **4,420,007**. Judges can inspect the payout and the new holder without connecting a wallet. [Open the standby receipt](https://www.seatrelist.xyz/app?demo=standby#receipts) · [Verify the transaction](https://explorer-test.qday.info/tx/0xbc31d0d4b5442b9534a5842261a2d7f4b9f184a9050ac52fc6e694e02410ad63)

The captioned walkthrough shows the wallet authorization and offline purchase on Anvil, then opens the separate Aevum receipt. [Watch the 2:39 video](https://www.seatrelist.xyz/assets/standby-checkout.mp4) · [Repository copy](../../service/public/assets/standby-checkout.mp4)

Submit a reproducible tUSD8 flow in **Digital Ownership** with verified Aevum contracts, an automatic waitlist, signed check-in, settlement reconciliation, runnable Docker or a hosted demo, and a short video. The original working target was **10 December 2026 WIB**, before the official **11 December at 15:00 WIB** deadline. The plan assumed one builder. [Challenge schedule](RESEARCH.md#schedule-and-contacts) · [DoraHacks](https://dorahacks.io/hackathon/qday/detail)

## Four-minute demonstration

| Time | What to show |
| --- | --- |
| **0:00–0:15** | Open the public standby receipt. “Imagine you can’t use your ticket. Here the seller received 2 tUSD8 in the same transaction that gave the buyer the right to enter.” |
| **0:15–0:35** | Point to **Seller received** and **Ticket now held by** for ticket #1. In the explorer, follow the 2 tUSD8 from buyer to contract to seller. The buyer in `TicketResold` is the same wallet that paid. |
| **0:35–1:00** | Jump to 0:50 in the recording. Show the buyer approving one General ticket for exactly 2 tUSD8 with a deadline, then leaving the desk. |
| **1:00–2:00** | Continue the Anvil recording through the listing and automatic purchase. When the video returns to Aevum, point out who submitted the transaction and paid gas. |
| **2:00–3:00** | Explain who gets the offer. The off-chain worker selects the first eligible buyer. If the worker or its RPC is unavailable, new offers wait. Show the two reservations from the original rehearsal and the first buyer’s unchanged balance after expiry. [Original rehearsal](../../docs/DEMO.md#recorded-flow) |
| **3:00–4:00** | Close at the gate using that original rehearsal. The old holder’s permit was rejected in simulation. The new holder’s check-in has a public receipt. [Gate check-in](https://explorer-test.qday.info/tx/0x717188d6e12afb861bf6ea33f792356787f1d34f89ee13230cad5411b292db0f) |

For a standalone viewing, play the full captioned video. The public receipts and Docker replay are available after the offer windows close. [Standby proof](../../docs/DEMO.md#standby-checkout-on-aevum) · [Local replay](../../README.md#try-the-demo)

## Judging evidence

| Criterion | Points | SeatRelist evidence and preparation |
| --- | ---: | --- |
| Innovation and originality | 20 | In the version 3 local rehearsal, take the first buyer offline before a seat is listed. One prior signature lets the worker reserve the seat, pay the seller at face value, and transfer admission in one receipt. The buyer pays zero native gas. [Standby rehearsal](../../docs/DEMO.md#standby-checkout-on-anvil) · [Idea evaluation](IDEA-EVALUATION.md) |
| Usefulness and market potential | 15 | Initial users are Web3 event organizers with paid tickets and a waitlist. Pilot evidence remains to be collected. Ask an operator about their last resale, the seller payout time, replacement of access, and manual work. [Pilot acceptance](../../docs/PILOT.md#pilot-acceptance) |
| Technical quality and integration | 15 | Official tUSD8 fork tests, two originally verified deployments, capacity and settlement invariants, restart and ambiguous submission recovery, independent event state, and reports matched to receipts. [Architecture](../../docs/ARCHITECTURE.md) · [Recorded evidence](../../docs/DEMO.md) |
| Security, trust, and control | 15 | The contract enforces price and payment destination. Show exact allowance or offer-bound authorization, separate reservation and gate roles, gate epoch rotation, short-lived signatures, and rejection of reused checkout and check-in. [Ticket lifecycle](../../docs/ARCHITECTURE.md#ticket-lifecycle) |
| UX and presentation | 15 | Show category price and availability, who is paid and when the ticket changes hands, offer expiry, pending hash, result, and gate feedback. |
| Demo | 10 | The captioned walkthrough shows standby checkout. Public Aevum receipts and CLI or Docker replay also cover expiry, reassignment, and admission. [Demo guide](../../docs/DEMO.md#standby-checkout-on-aevum) |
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
- [ ] Before submission, review the repository contents and history for publication, then make the project repository public. Check access while signed out and link the exact deployed source where available.
- [ ] Include the license, attribution, README, architecture, demo instructions, and contract and API references.
- [ ] Enter the public demo and video links in the matching DoraHacks fields. Confirm both open while signed out.
- [ ] Include chain ID, contract addresses, source verification links, and hashes for primary purchase, both reservations, resale, and check-in. Include the simulated rejection and block-time expiry evidence.
- [ ] Run unit, invariant, fork, and end-to-end tests on the release candidate. Reconcile the tUSD8 report with explorer receipts and identify each wallet's role.
- [ ] Save the submission confirmation before the deadline. [Submission research](RESEARCH.md#registration-and-submission) · [DoraHacks](https://dorahacks.io/hackathon/qday/detail)
