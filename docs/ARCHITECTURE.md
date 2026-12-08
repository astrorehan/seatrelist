# SeatRelist architecture

Organizers sell tickets through SeatRelist event contracts. After a category sells out, holders can list tickets for eligible buyers on that category's waitlist. A resale settles the original category price and transfers admission in one transaction. The gate verifies a permit from the current holder and records one check-in.

## Components and sources of truth

| Component | Responsibility |
| --- | --- |
| Solidity event contract | One deployment per event. Stores categories, price and capacity, treasury, sale and admission windows, current holders, listings, offers, gate roles, and check-ins. V5 introduced escrow and locked ERC-721 tickets. The V5 FIFO build and V6 enforce allocation order on chain. V6 keeps escrow through check-in and supports sponsored refunds and standby revocation. [Contract source](../contracts/src/SeatRelist.sol) |
| TypeScript service | Registers deployments, manages Sign-In with Ethereum sessions, stores legacy queues and standby metadata in SQLite, indexes confirmed logs, and exposes status, reports, and organizer operations. [Integration API](API.md) |
| Reservation worker | Allocates the next eligible wallet, simulates the reservation against live state, and journals signed transactions for recovery. The operator role can reserve offers. Attendees authorize their own payments. [Worker source](../service/src/worker.ts) |
| Relayer | Optional service that pays gas for signed resale and primary purchases, and for V6 refund claims and signed standby revocations. The relayer uses a separate funded signer from the queue operator. [Sponsored actions API](API.md#sponsored-refunds-and-standby-revocation) |
| Ticket desk and CLI | The browser app handles checkout, queue status, QR admission, and event operations. The CLI deploys events, runs the timed fixture, inspects receipts, exports reconciliation, and supports operator recovery. [Run instructions](../README.md#operate-or-integrate) |

The contract is authoritative for payments, ownership, and admission. The V5 FIFO build and V6 assign entry IDs on chain in execution order and enforce FIFO among eligible entries. Versions 1–4 and the original V5 build use SQLite for waitlist membership and order. An organizer can open a waitlist to the public or control it through invitations. An opaque attendee ID supplied during import can prevent enrollment under another wallet using the same ID. Keep the association between IDs and personal information in the organizer's own system. [Pilot operations](PILOT.md)

Replacement issuance relies on the organizer to verify the original purchase and void the original ticket with its issuer. The contract cannot enforce either step outside SeatRelist. [Migration runbook](PILOT.md#replace-tickets-sold-elsewhere)

## Ticket lifecycle

```mermaid
stateDiagram-v2
    state "Held" as Held
    state "Listed" as Listed
    state "Reserved" as Reserved
    state "Checked in" as Used
    state "Refunded" as Refunded
    [*] --> Held : Primary purchase or import
    Held --> Listed : Holder lists ticket
    Listed --> Reserved : Operator reserves for a buyer
    Reserved --> Listed : Offer expires
    Listed --> Held : Holder withdraws listing
    Reserved --> Held : Payment settles and holder changes
    Held --> Used : Gate submits a valid permit
    Listed --> Used : Gate submits a valid permit after resale closes
    Held --> Refunded : Face value returned to current holder after cancellation
    Listed --> Refunded : Face value returned to current holder after cancellation
    Reserved --> Refunded : Face value returned to current holder after cancellation
```

The organizer configures the ERC-20 token, treasury, initial operator and gates, categories, and windows at deployment. Category IDs are assigned in order starting at 1. Prices, capacities, and maximum offer duration are positive. Timestamps are block time in Unix seconds. The ordering is `saleClose <= resaleClose <= checkInOpen < checkInClose`. Primary sales end at `saleClose` and resale operations end at `resaleClose`. Check-in includes `checkInOpen` and excludes `checkInClose`.

| Operation | Rules |
| --- | --- |
| `buyPrimary(tierId, purchaseId)` | A buyer other than the treasury pays the exact category price from allowance. Versions 1–4 pay the treasury directly. Versions 5 and 6 hold the payment in escrow. The contract enforces available capacity and records the purchase ID per wallet for lookup and duplicate prevention. One successful transaction issues the ticket and records `PrimaryPurchased`. |
| `buyPrimaryWithAuthorization` | From V5, any relayer can submit an EIP-3009 authorization to pay the contract and issue a ticket to the signer. The nonce from `primaryAuthorization` binds the chain, event, category, buyer, purchase ID, and price. Both primary purchase paths share the same purchase ID record. The authorization expires no later than primary sale close. |
| `listForResale(ticketId)` | The holder of an unused ticket can list after its category sells out and before resale closes. The holder keeps admission while the ticket is listed. Each listing receives a new ID. |
| `reserveOffer(ticketId, listingId, lastOfferId, buyer, expiresAt)` | Service-managed queues let the operator supply the buyer and offer expiry within the event bounds. The listing and last offer IDs prevent stale transactions. Each ticket and each buyer per category can have at most one active offer. |
| `reserveNextOffer` and `reserveNextStandbyOffer` | The V5 FIFO build and V6 take the expected entry ID and a transaction deadline. The contract independently selects the eligible buyer and rejects a different entry ID. The offer lasts for the configured duration or until resale closes, whichever comes first. |
| `withdrawListing(ticketId, listingId)` | The holder can withdraw a matching listing while resale is open and no offer is active. An offer expires at its deadline by block time. The next reservation can proceed without a separate expiry transaction. |
| `acceptOffer(ticketId, offerId)` | The reserved buyer pays the original category price directly to the recorded holder from allowance. The contract clears the listing and offer, increments the ownership version, and emits `TicketResold`. A failed token transfer reverts the handoff. |
| `acceptOfferWithAuthorization` | In version 2, the contract accepts an EIP-3009 authorization whose nonce binds chain ID, event, ticket, listing, offer, buyer, seller, and amount. It receives the exact payment as payee and forwards it to the seller in the same transaction. The authorization cannot outlive the offer. [EIP-3009](https://eips.ethereum.org/EIPS/eip-3009) |
| `reserveStandbyOffer` | From version 3, service-managed queues can attach a waiting buyer's EIP-3009 authorization to the reservation. On-chain queues use `reserveNextStandbyOffer` for the same settlement. A failed payment rolls back the entire reservation. |
| `checkIn(ticketId, version, holder, gateEpoch, deadline, signature)` | An enabled gate submits the holder's permit during the admission window. The contract checks holder, version, gate epoch, deadline, and prior use before marking the ticket checked in. |
| `cancelEvent()` | In V6, the organizer can cancel before `checkInClose` while there have been zero successful on-chain check-ins. After the first admission, use a separate organizer remedy for an interrupted event. Versions 2–5 close cancellation at `checkInOpen`. Versions 2–4 pull outstanding face value from the treasury at cancellation. Versions 5 and 6 already hold it and `EventCancelled` records the outstanding reserve. [Cancellation runbook](PILOT.md#cancellation-and-reconciliation) |
| `claimRefund(ticketId)` | After cancellation, versions 2–5 require the current holder to submit. V6 lets anyone submit and fixes the recipient to the current holder recorded by the contract. The contract pays face value once. A failed token transfer rolls back the claim, so it can be retried. |
| `importTickets(rows)` | Starting with version 4, only the organizer can issue a batch of up to 50 replacement tickets before primary sales close. Issuance is atomic and consumes category capacity. From V5 the organizer deposits the total face value as part of issuing the batch. `TicketImported` initializes ticket ownership and category in the index, and the ticket enters the usual resale and check-in flows. |
| `releaseProceeds()` | Anyone can trigger release on an uncancelled event starting at `checkInOpen` in V5 and `checkInClose` in V6. The deadline is fixed at deployment and V6 keeps it even after the first admission. The treasury receives the import backing and primary proceeds minus the immutable service fee. The fee rounds down and applies only to paid primary proceeds, at a maximum of 100 basis points. `EscrowReleased` records the primary amount, import backing and fee. Unsolicited token transfers stay in the event contract. |

Versions 5 and 6 store the event and category names at deployment. ERC-721 metadata is a base64 JSON data URI with the event, category, ticket number, and admission status. ERC-5192 marks each token as locked. The contract emits ERC-721 `Transfer` on issuance, resale handoff, and refund. A refund burns the token and leaves the ticket record available through `getTicket`. ERC-4906 events signal metadata changes at check-in and cancellation.

The contract uses `SafeERC20` and reentrancy guards for payments. Amounts are integers in token base units. On Aevum, **2 tUSD8** is **2,000,000** base units. The receipt reader matches transfers from the configured token to the contract's business events. It accounts separately for primary sales, seller resale payouts, legacy cancellation funding, and refunds. A sponsored resale has two payment transfers in one receipt. [Recorded transactions](DEMO.md)

### Gate permits

The API reads the EIP-712 name and version from each event contract. On Aevum, contract versions 1–2 use `SeatRelay` and versions 3 onward use `SeatRelist`, all with EIP-712 version `1`. The domain includes the chain ID and event contract address. The holder signs `ticketId`, `ownershipVersion`, `holder`, `gate`, `gateEpoch`, and `deadline`. The gate address comes from the transaction sender and the deadline must be after block time and at or before `checkInClose`. Resale increments the ownership version. Organizer changes to gate access advance its epoch, invalidating prior permits. Versions 5 and 6 accept EOA signatures and ERC-1271 validation by the current holder's smart account. Wait for confirmed check-in before admission. [EIP-712](https://eips.ethereum.org/EIPS/eip-712) · [Door operations](PILOT.md#at-the-door)

## Queue allocation and recovery

1. The attendee proves wallet control with Sign-In with Ethereum. On-chain enrollment additionally requires a scoped `WaitlistUpdate` wallet signature for a sponsored join or leave, or a direct transaction from the buyer. After expiry the buyer can rejoin at the end while resale remains open. [Queue endpoints](API.md#wallet-sessions-and-waitlist)
2. For service-managed queues, the worker selects candidates from the SQLite projection. For on-chain queues, it reads `nextWaitlistBuyer(ticketId)` and submits the returned entry ID. If the oldest eligible buyer owns the listing, the contract requires an available listing from another seller to serve that buyer first. If no such listing is available, the next eligible buyer can receive this listing. The holder keeps their position. Invitations affect eligibility and preserve the entry ID when restored.
3. The worker matches the event's on-chain operator to a configured signer, checks live contract state, and simulates before signing. It journals the intent, nonce, hash, and signed payload before broadcast. A reservation or sponsored join or leave occupies that signer's nonce sequence until reconciliation. The same event also waits for its journaled job if the organizer rotates its operator mid-flight. Other events with their own signers can continue. [Operator configuration](PILOT.md#independent-queue-operators)
4. After confirmation, the projection derives the offer from the log. At expiry it can offer the same listing to the next eligible wallet. A reservation that fails without a confirmed offer leaves the attendee eligible in their original order. The app displays the indexed block and can read live contract state at checkout.

To verify on-chain ordering, read `nextWaitlistBuyer(ticketId)` before allocation, or follow `WaitlistJoined`, `WaitlistLeft`, invitation and access changes, and `WaitlistOfferAllocated` in canonical log order. The allocation log identifies the entry ID, buyer, ticket and offer. A successful standby purchase records the same allocation event as a manual offer. The receipt API and organizer exports expose these records. [Contract source](../contracts/src/SeatRelist.sol) · [Receipt API](API.md#public-endpoints)

The service indexes from the deployment block over HTTPS in pages of at most 1,000 blocks. It stores events and checkpoint hashes atomically. A reorganization rewinds to a matching checkpoint and rebuilds on-chain enrollment from canonical logs. Legacy queue enrollment stays in SQLite. After ambiguous broadcasts, the worker checks the journal and receipt and can resend the same signed transaction. An operator can recover an expired queue transaction with a same-nonce replacement. [Indexer source](../service/src/indexer.ts) · [Worker recovery](PILOT.md#worker-recovery)

### Waitlist audit

Service-managed waitlists use this audit. Node and the Durable Object generate a dedicated EIP-712 signing key and persist it in their existing SQLite database. The key signs enrollment receipts and journal checkpoints. It holds no funds or contract role, and the receipt has no payment or admission authority. The application commits each enrollment before issuing its signature. The receipt commits to its sequence position and the journal hash at enrollment. Retries and restarts use the same signing key and enrollment record. Retain the database and publish the audit signer's address through a trusted channel so readers can pin it.

Each category has a hash-chained journal of enrollments, withdrawals, invitation changes, decisions, and confirmed allocations. The worker rechecks the selected entry and every earlier entry when it journals the signed transaction, then commits the decision and transaction together before broadcasting. The indexer appends an allocation observation in the same transaction as the confirmed chain logs. Standby fills reference their matching reservation. Rewinds append a marker and remove affected observations from the active view. Re-mined transactions can restore an observation while the original record and decision remain available.

Auditors compare the signed checkpoint and any saved receipts with the journal, replay FIFO at the decision's confirmed block, and reconcile every category allocation with canonical `OfferReserved` and `StandbyFilled` logs from their RPC. A transaction signed directly by the operator without a journaled decision will fail audit after the rollout boundary. Pre-rollout allocations can be checked for chain coverage. The SQLite migration keeps their original queue rows and identifies the limit of the available FIFO evidence.

The service signer attests to off-chain enrollment, withdrawals, and organizer invitation decisions. Wallet addresses in the journal are public. Attendee references, wallet sessions, standby authorizations, and signed transaction bytes stay private. A compromised host with the audit key could fabricate off-chain events or present different views to readers. Saved receipts and checkpoints expose conflicts when checked against a later checkpoint. On earlier deployments, the audit detects bypasses of service-managed queues after confirmation. It cannot prevent them or prove that a censored join request ever reached the service. [Audit API and verifier](API.md#waitlist-receipts-and-allocation-audit)

### One-ticket standby authorization

The same FIFO selection runs for every buyer. On version 3 and later, the selected buyer's optional signature authorizes the token to pay the event contract exactly one category price by the signed deadline. The nonce commits to the chain, event, category, buyer, price, order reference and the buyer's ticket acquisition counter. On-chain FIFO builds also bind it to the enrollment ID. A purchase or import advances the counter. The buyer can revoke the exact nonce using a direct transaction, or share a V6 `StandbyRevocation` signature with a sponsor. The V6 signature binds the chain, contract, buyer, category, order reference, nonce and deadline. An expired signature or a replay against a revoked or stale nonce reverts. Revocation preserves enrollment. A fill already mined before revocation remains a purchase. [Revocation API](API.md#sponsored-refunds-and-standby-revocation)

For on-chain waitlists, the nonce also commits to the entry ID, so a new join requires a fresh payment permission. The contract consumes the entry when it allocates an offer. If standby settlement reverts, the entry keeps its place and the worker can reserve a manual offer for the same buyer.

The worker simulates the combined call and rechecks the stored signature, queue membership and invitation when it journals the transaction. Turning standby off before that write prevents submission of the old signature. After a successful fill, `OfferReserved`, both token transfers, `TicketResold` and `StandbyFilled` share a receipt. Confirmed logs drive queue status, ticket ownership, push and reporting after a restart or index rewind.

## Agent Checkout

The SeatRelist Agent Registry is a separate, permissionless ERC-721 contract. Token holders choose the name and endpoint at registration and control the operator wallet. Transfer clears that wallet. The **Verified agent** badge attests that the registry authorized the key that signed the request at the recorded block. The request scopes one category, one ticket, a maximum price and a deadline. It can also scope a buyer and a waitlist entry. [Registry source](../contracts/src/AgentRegistry.sol) · [Operator signing format](API.md#agent-checkout)

The desk authenticates the agent's EIP-712 signature before sharing a review link and checks the operator again before arming an order. It saves the signed request, the registry block number and hash, the buyer and the allocated entry ID with the standby order. The agent request and the payment use separate signatures. The buyer's EIP-3009 signature covers the exact payment and the SeatRelist nonce, which already commits to `orderRef`. The buyer can use the ordinary standby stop and revoke actions.

```text
requestId = keccak256(abi.encode(hashTypedData(request), agentSignature))
salt = keccak256(abi.encode(requestId, buyer, registryBlockHash))
orderRef = keccak256(abi.encode(chainId, registry, agentId, event, tierId, entryId, salt))
```

On V5 FIFO and V6, the order uses the contract's waitlist entry ID. A receipt verifier matches the preimage to `StandbyFilled`, checks the matching buyer and entry in `WaitlistOfferAllocated`, checks both tUSD8 transfers, then reads the registered operator at the recorded canonical block and verifies the agent's signature. On service-managed queues, the hash commits to the service entry ID. The historical read preserves verifiability after an operator change and requires RPC access to state at the recorded block.

The queue database keeps the preimage after settlement so the desk and CLI can export it. Anyone with that proof and chain access can repeat the verification. The queue worker pays gas and calls the existing standby fill. The event contract enforces FIFO on V5 FIFO and V6, verifies the buyer's payment and moves the ticket only with settlement.

## Build and verification

The contract targets Solidity 0.8.28 and Shanghai. Foundry runs the contract tests with OpenZeppelin and forge-std. The service uses Node.js, pnpm, viem, and SQLite. The original deployments and version 2 rehearsal receipts use Aevum Testnet, chain ID `44005`, with tQDAY for gas and the official six-decimal tUSD8 token. Published manifests and receipt evidence are in `deployments/`. Use separate manifests for local and new testnet runs. [Foundry configuration](../foundry.toml) · [Aevum deployments](../deployments/aevum.json) · [Version 2 proof](../deployments/product-testnet.json)

| Area | Acceptance checks |
| --- | --- |
| Primary sale | Capacity and windows hold under concurrent purchases. The contract sets the price, rejects insufficient allowance or balance, and prevents duplicate tickets for the same purchase ID. |
| Listing and resale | Stale listings and offers, wrong buyers, active-offer withdrawal, and exact expiry boundaries are rejected. Repeated resales preserve the category price. A failed transfer preserves ownership and offer state. |
| Gate and cancellation | Ownership version, gate, event, role epoch, deadline and one-use checks hold under competing calls. V6 preserves escrow until check-in closes and allows cancellation only before the first admission. Sponsors can trigger a one-time face-value refund to the holder without native gas. |
| Isolation and recovery | Events and categories maintain independent state. Verify queue order after duplicate joins, worker restart, ambiguous broadcasts, and orphaned logs. Exercise manual recovery with the original signer. |
| Settlement evidence | Match successful on-chain event amounts and recipients to tUSD8 transfers. Exercise the official token on a fork and replay a full checkout and door flow on a clean local fixture. |

The project includes Solidity unit, fuzz, and invariant tests, an official-token fork suite, TypeScript and Anvil integration tests, and a browser rehearsal. Use the README for commands and the pilot guide for venue and operator validation. [Local verification](../README.md#reproduce-and-test-locally) · [Pilot acceptance](PILOT.md#pilot-acceptance)
