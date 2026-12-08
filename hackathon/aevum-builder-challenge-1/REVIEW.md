# Pre-submission rubric review

Reviewed on **1 December 2026 WIB** against the 100-point rubric in [RESEARCH.md](RESEARCH.md#tracks-prizes-and-judging), the hosted app at `www.seatrelist.xyz`, the contract at commit `8351bfb`, and ERC-721 escrow ticketing expectations in the Digital Ownership track. Organizer interviews and the screencast are out of scope here. Each finding lists the evidence, the fix and its workstream. Update **Status** when a fix lands.

Baseline at review time: 17 Foundry tests and 8 TypeScript tests pass. All seven Aevum event contracts are source-verified on the explorer.

## Where points are at risk

| Criterion | Points | Main risk | Findings |
| --- | ---: | --- | --- |
| Security, trust and control | 15 | Ticket revenue goes straight to the treasury. A refund after cancellation depends on the treasury still holding and approving the funds. FIFO order depends on trusting the operator. | C1, S1, S2 |
| Innovation and originality | 20 | For the Digital Ownership track, a ticket is a private ledger entry that no wallet or explorer shows as an asset. | C2, C5 |
| Technical quality and integration | 15 | Primary checkout is the only buyer step that still needs tQDAY and an approval. Smart-account holders cannot sign a gate permit. | C3, C4, S3 |
| UX and presentation | 15 | Find events cards share one black placeholder and omit price, availability and category. The ticket desk hides price and stock per category. | U1–U8 |
| Usefulness and market potential | 15 | The contract has no revenue line, so the business model is only described. | C5 |
| Documentation | 10 | The README opens with dense prose. Contract addresses, the permission model and rubric evidence are spread across several files. | DOC1 |
| Demo | 10 | New contract capabilities need recorded Aevum receipts before they count. | D1 |

### Digital Ownership baseline

For the Digital Ownership track, judges expect tickets to appear as standard ERC-721 assets with on-chain metadata, primary proceeds held in escrow until admission rather than sent straight to a treasury, gas-free primary checkout via EIP-3009, and an explicit on-chain revenue mechanism. SeatRelist already led on fair resale to the waitlist, atomic seller payout, standby checkout for agents, operator recovery and documentation, while trailing on refund custody, visible ERC-721 ownership and gas-free primary checkout — gaps addressed in V5 and V6 below.

## Contract

| ID | Finding | Fix | Workstream | Status |
| --- | --- | --- | --- | --- |
| C1 | `buyPrimary` pays the treasury directly. `cancelEvent` pulls the refund reserve from the treasury through an allowance, so refunds depend on the organizer keeping and approving the funds. | Hold primary proceeds, and the face value backing imported tickets, in the event contract while cancellation is possible. Release them to the treasury afterwards. Refunds no longer depend on the treasury. | Contract V5 | Implemented in V5 |
| C2 | Tickets live in private mappings with no ERC-165 or ERC-721 surface. Wallets and the explorer show nothing. | Expose tickets as ERC-721 tokens that are locked under ERC-5192 and move only through face-value resale. Emit `Transfer` on issue, resale and refund, and serve metadata on chain. | Contract V5 | Implemented in V5 |
| C3 | Primary checkout needs tQDAY for gas and an ERC-20 approval. Resale and standby already settle through EIP-3009. | Add a primary purchase that settles with one EIP-3009 authorization bound to the event, category, buyer, purchase ID and price, submitted by the relayer. | Contract V5 | Implemented in V5 |
| C4 | `checkIn` recovers an ECDSA signer only. Aevum runs an ERC-4337 EntryPoint, so a smart-account holder cannot produce a valid permit. | Validate permits with ERC-1271 as well as ECDSA. | Contract V5 | Implemented in V5 |
| C5 | No fee or revenue is enforced on chain. | Add an immutable, capped service fee taken only from released primary proceeds. Resale stays fee-free and refunds stay whole. | Contract V5 | Implemented in V5 |
| C6 | `revokeStandby` returns silently when the nonce is stale or already revoked, so the buyer gets no on-chain signal. | Report the outcome explicitly and cover it in tests. | Contract V5 | Implemented in V5 |

## Service and integration

| ID | Finding | Fix | Workstream | Status |
| --- | --- | --- | --- | --- |
| S1 | The README lists operator reordering as a limitation. Attendees have no evidence of their position, and nobody can audit allocation order. | Sign a queue receipt for each enrollment and publish an append-only allocation log that anyone can check against the receipts and confirmed offers. | Queue audit | Current V5 enforces FIFO on chain and records each allocated entry. Service-managed deployments issue signed receipts and publish the allocation journal. [Audit API and verifier](../../docs/API.md#waitlist-receipts-and-allocation-audit) |
| S2 | The relayer has a single-flight lock and a gas price cap but no per-wallet or daily limits. Gas-free primary checkout widens its exposure. | Add per-wallet and global limits, an explicit function allowlist and simulation before signing. | V5 integration | Implemented. 4 per wallet and 100 overall in 24 hours by default, both configurable. A retry returns the first transaction. [Relayer limits](../../docs/API.md#relayer-limits) |
| S3 | The service, CLI, MCP tools, receipt reader and reports need to understand version 5 without breaking versions 1–4. | Version-gated prepare actions, relay, receipts, reconciliation, CLI deployment and tests. | V5 integration | Implemented. New events deploy as version 5 with the configured fee. Gas-free primary checkout, escrow release in the API, desk and CLI, release and fee rows in reports, and V5 fields in MCP quotes. Anvil and browser tests cover each path. |
| S4 | Verifiers must pin the audit signer from a source other than the receipts it signs. The hosted service generates that key on first start, and no document names it yet. | After the next deploy, publish the production audit signer address in the README and the demo guide. | Queue audit | Done. The hosted signer `0x884eBe92CdBf71EC2a922D7aC1891B85dC5f49b3` is named in the README and the API notes. |
| S5 | Attribute an agent-initiated standby payment to the on-chain identity the buyer authorized. | Agent Checkout registry, signed MCP requests, verified desk receipts and reports. | Agent Checkout | Done on Aevum. The hosted worker filled a 0.10 tUSD8 V5 order bound to SeatRelist Concierge. [Hosted receipt](https://www.seatrelist.xyz/app?receipt=0xd23b94b6fab305716b53f2876486219ef3506d9351f4c8c2d9854c8f66d5e044&receipt-event=0xe0930c0895C0877e364Eb78D1F76091Ef59102f8#receipts) · [Purchase transaction](https://explorer-test.qday.info/tx/0xd23b94b6fab305716b53f2876486219ef3506d9351f4c8c2d9854c8f66d5e044) · [Proof JSON](../../deployments/agent-checkout-testnet.json) |

## Demo and documentation

| ID | Finding | Fix | Workstream | Status |
| --- | --- | --- | --- | --- |
| D1 | Version 5 has no Aevum evidence yet. | Deploy and verify a version 5 event, then record a gas-free primary purchase, the ticket token on the explorer, a blocked early withdrawal and a refund from escrow. Requires the funded testnet keystores and the maintainer's approval. | Testnet evidence | Done. The verified deployments use the current V5 contract with on-chain FIFO. Builders Night has a 0% service fee. [Builders Night](https://explorer-test.qday.info/address/0xD7E99268dBE27b116a851b6149814D4121E0007b?tab=contract) · [Release rehearsal](https://explorer-test.qday.info/address/0xEA138dB6Bb65663Eba279797512e36F99a17AA68?tab=contract) · [Refund rehearsal](https://explorer-test.qday.info/address/0x9e1d6E75F3D5973bE159760d14Ce61987A3c42f1?tab=contract) · [Gas-free checkout](https://explorer-test.qday.info/tx/0xcdb8beab9c923d61803b062107d79735c7bf69b585eb336caded64b5133eb514) · [Escrow release](https://explorer-test.qday.info/tx/0xdb5c7e50fbcda0ea4ad8c8bb00d971732cf3f0595180df2f5425a1856ddad05d) · [Escrow refund](https://explorer-test.qday.info/tx/0x130aa87f0fd24af8dc05d434cd7fa1a0bb79a7ba188db33cc3cf22598ef7cc46) · [Version 5 receipts](../../docs/DEMO.md#version-5-escrow-on-aevum) |
| DOC1 | Judges have to assemble the story from the README, `docs/` and this folder. | Put a judge path, a deployed-contract table, a roles and permissions matrix, the trust model and rubric evidence at the top of the README. | Documentation | Done. [For judges](../../README.md#for-judges) |

## Ticket desk UX

| ID | Finding | Fix | Workstream | Status |
| --- | --- | --- | --- | --- |
| U1 | Every Find events card shows the same black placeholder. Cards omit price, availability and category, and the link sits between the title and details. | Distinct event art, price, availability and category on each card with the action last. | Ticket desk UX | Done |
| U2 | Find events has search but no availability or category filter. | Filter chips that keep the shareable URL. | Ticket desk UX | Done |
| U3 | The category picker shows seating only. Price and stock appear after selecting each category. | Show price and availability on each category option. | Ticket desk UX | Done |
| U4 | For a sold-out category the summary card has no primary action. The waitlist button sits further down, especially on phones. | Put the waitlist action in the summary card. | Ticket desk UX | Done |
| U5 | The event cover's back link and **Copy event link** read as plain text. | Styled back link and copy button with feedback. | Ticket desk UX | Done |
| U6 | The Organizer view is empty until an organizer signs in. | Show what the organizer tools cover before sign-in. | Ticket desk UX | Done |
| U7 | An event with an exact start time shows seconds and a long zone name. | Short time format. | Ticket desk UX | Done |
| U8 | Version 5 capabilities need clear desk states: gas-free checkout, the ticket token, escrow status and queue receipts. | Desk states after the integration lands. Queue receipts are done: the waitlist shows the signed place in line, saves the receipt for `queue-verify` and links the public allocation log. | Ticket desk UX | Done. **Buy ticket · no gas needed** with wallet-paid checkout as the fallback, an explorer link to each ticket token, escrow status and **Release proceeds** in Organizer, and on-chain waitlist entry IDs with join transaction links. Earlier events continue to show signed queue receipts. |
| U9 | Find events read every category separately. Over the slow Aevum RPC, cards waited 10 s or more for prices, and some never loaded. | One cached summary route per event that reads the event, its windows and every category in a single Multicall3 call. | Ticket desk UX | Done |
| U10 | An event idle for 10 minutes reports a degraded worker until its first tick. The standby showcase opened with "Waitlist temporarily unavailable". | The desk shows that automatic offers are starting for up to 20 s while it polls. Find events treats only a missing or mismatched operator as a paused waitlist. | Ticket desk UX | Done |
| U11 | Opening a view link such as `/app#organizer` jumped past the page title and event picker. | The desk opens view links at the top. | Ticket desk UX | Done |
