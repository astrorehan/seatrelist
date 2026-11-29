# SeatRelist submission plan

SeatRelist lets a sold-out Web3 event offer a ticket to its waitlist at the original price. The selected buyer's tUSD8 payment reaches the previous holder in the same transaction that transfers the admission right. The queue advances after expiry and the gate admits the current holder once.

Submit a reproducible tUSD8 flow in **Digital Ownership** with verified Aevum contracts, an automatic waitlist, signed check-in, settlement reconciliation, runnable Docker or a hosted demo, and a short video. The original working target was **10 December 2026 WIB**, before the official **11 December at 15:00 WIB** deadline. The plan assumed one builder. [Challenge schedule](RESEARCH.md#schedule-and-contacts) · [DoraHacks](https://dorahacks.io/hackathon/qday/detail)

## Four-minute demonstration

| Time | What to show |
| --- | --- |
| **0:00–0:45** | Start with the organizer's problem when a sold-out attendee can no longer attend. General holds one seat at 2 tUSD8. A has paid the treasury, received the ticket, and listed it. Show Supporter and the second event to illustrate isolation. |
| **0:45–1:30** | Let B's offer expire. Show the worker reserving the ticket for C and B's unchanged balance. Simulate B's checkout with the expired offer ID and show the rejection. |
| **1:30–2:30** | C accepts. Open the receipt with the 2 tUSD8 `Transfer` from C to A and `TicketResold`. Show the new holder and version. Simulate a repeated checkout and show the rejection. |
| **2:30–3:30** | In the admission window, simulate the rejection of A's old permit and show the receipt for C's check-in. Have a separate fixture already in the admission window available if the live sale and gate windows cannot fit the session. |
| **3:30–4:00** | Reconcile the original demo in tUSD8. A is −2 + 2, B is 0, C is −2, and the treasury is +2. Show one confirmed check-in for C and account for tQDAY gas separately. |

Have a completed run with public receipts and a fresh live fixture with timing based on block timestamps. Rehearse with a clean browser or Docker instance. Put replay instructions, contract addresses, and deployment source references in the project docs. The version 2 browser rehearsal adds sponsored resale, recovery at the door, and cancellation and refund evidence. [Demo proof and replay](../../docs/DEMO.md) · [Project run instructions](../../README.md#try-the-demo)

## Judging evidence

| Criterion | Points | SeatRelist evidence and preparation |
| --- | ---: | --- |
| Innovation and originality | 20 | In the version 3 local rehearsal, take the first buyer offline before a seat is listed. One prior signature lets the worker reserve the seat, pay the seller at face value, and transfer admission in one receipt. The buyer pays zero native gas. [Standby rehearsal](../../docs/DEMO.md#standby-checkout-on-anvil) · [Idea evaluation](IDEA-EVALUATION.md) |
| Usefulness and market potential | 15 | Initial users are Web3 event organizers with paid tickets and a waitlist. Pilot evidence remains to be collected. Ask an operator about their last resale, the seller payout time, replacement of access, and manual work. [Pilot acceptance](../../docs/PILOT.md#pilot-acceptance) |
| Technical quality and integration | 15 | Official tUSD8 fork tests, two originally verified deployments, capacity and settlement invariants, restart and ambiguous submission recovery, independent event state, and reports matched to receipts. [Architecture](../../docs/ARCHITECTURE.md) · [Recorded evidence](../../docs/DEMO.md) |
| Security, trust, and control | 15 | The contract enforces price and payment destination. Show exact allowance or offer-bound authorization, separate reservation and gate roles, gate epoch rotation, short-lived signatures, and rejection of reused checkout and check-in. [Ticket lifecycle](../../docs/ARCHITECTURE.md#ticket-lifecycle) |
| UX and presentation | 15 | Show category price and availability, who is paid and when the ticket changes hands, offer expiry, pending hash, result, and gate feedback. |
| Demo | 10 | Aevum Testnet receipts and CLI or Docker replay cover payment, expiry, reassignment, and old-holder rejection. Prepare a short video and live fixture. [Demo guide](../../docs/DEMO.md) |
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
- [ ] Provide a working public demo or runnable Docker image and prepare a short video that judges can access. Confirm the actual video field or requirements in DoraHacks.
- [ ] Include chain ID, contract addresses, source verification links, and hashes for primary purchase, both reservations, resale, and check-in. Include the simulated rejection and block-time expiry evidence.
- [ ] Run unit, invariant, fork, and end-to-end tests on the release candidate. Reconcile the tUSD8 report with explorer receipts and identify each wallet's role.
- [ ] Save the submission confirmation before the deadline. [Submission research](RESEARCH.md#registration-and-submission) · [DoraHacks](https://dorahacks.io/hackathon/qday/detail)
