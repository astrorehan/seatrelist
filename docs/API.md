# SeatRelist integration

Sign payments and admission permits from the participant or gate wallet. The ticket desk API returns public state and transaction calldata. It encodes on-chain prices, ticket IDs, and offer IDs as decimal strings. Chain timestamps use Unix seconds, and SIWE `expiresAt` uses Unix milliseconds.

## Public endpoints

| Method and route | Purpose |
| --- | --- |
| `GET /events` | Chain details, event registry, contract versions, waitlist mode, event details, relayer availability, browser push public key, and configured queue addresses in `workerAddresses`. `workerAddress` is the default suggestion for event creation. |
| `GET /health` | Worker mode and per-event readiness, cursor, last successful sync, most recently observed queue operator, configured worker address, latest issue, and pending queue transaction. |
| `GET /transactions/{hash}` | Pending, successful, or reverted transaction state and number of confirmations. |
| `GET /events/{address}/tiers/{tierId}` | Price in base units, sold, capacity, sale, resale and gate windows, cancellation, chain time, and worker state. Tier IDs start at one. |
| `GET /events/{address}/tickets/{ticketId}` | Holder, ownership version, listing ID, effective offer, admission window, and refund state. |
| `GET /events/{address}/wallets/{wallet}/tickets` | Confirmed tickets and ownership activity for a wallet. Includes the last indexed block. |
| `GET /events/{address}/purchases/{purchaseId}?wallet={wallet}` | Looks up a confirmed primary purchase and its hash, including when the wallet replaced the submitted transaction. |
| `GET /events/{address}/wallets/{wallet}/balance` | Native gas and tUSD8 balances in base units. |
| `GET /events/{address}/gates` | Enabled gates in the confirmed index. Permit preparation verifies the current on-chain gate and epoch. |
| `GET /events/{address}/receipts/{hash}` | Reconciled payments, reservations and check-ins. `waitlist` contains on-chain joins, leaves and allocations. `standbyRevocations` records the category, buyer and authorization nonce. Payment evidence verifies the token, amount, payer and recipient. `feePayer` identifies the transaction sender. |
| `POST /events/{address}/prepare` | Returns ordered unsigned transaction requests. The sender approves each request through their wallet. The contract checks current state at execution. |
| `POST /events/{address}/check-in-permit` | Returns `domain`, `types`, `primaryType` and `message` for the current ticket holder. Pass `{ ticketId, holder, gate }`. |

Find events searches the `events` array returned by `GET /events`. Each entry points to a registered SeatRelist contract. Manifest entries may include `demoListing: { title, category }` for a sample event. Open `/app?q=2027` to share a search, or `/app?event={address}#tickets` to share a specific ticket desk.

`prepare` requires `action` and `wallet` plus the following fields.

| Action | Fields |
| --- | --- |
| `buy` | `tierId`, stable nonzero bytes32 `purchaseId`. Reuse that ID when checking a retry. If already settled the endpoint returns the ticket. Versions 5 and 6 hold the payment in escrow. For checkout without gas, see [Gas-free primary checkout](#gas-free-primary-checkout). |
| `list` | `ticketId`. The contract expects the current holder and a sold-out category. |
| `withdraw` | `ticketId`, current `listingId`. Available when the ticket has no active reservation. |
| `accept` | `ticketId`, `offerId`. Use the reserved wallet. Allowance and checkout are two receipts when approval is required. |
| `check-in` | `ticketId`, `holder`, `ownershipVersion`, `gateEpoch`, `deadline`, `signature`. The `wallet` must be the gate address in the signed permit. |
| `gate-role` | `roleWallet` and `enabled`. Use the organizer wallet. |
| `queue-operator` | `roleWallet`. Use the organizer wallet. |
| `fund-cancellation` | Versions 2–4. Use the treasury wallet. Approval covers the outstanding refund amount. Versions 5 and 6 already hold escrow and return 409. |
| `cancel-event` | Use the organizer wallet. Versions 2–5 allow cancellation before `checkInOpen`. Version 6 allows it before `checkInClose` while nobody has checked in. Versions 2–4 draw from the treasury, and preparation includes approval when organizer and treasury are the same wallet. Versions 5 and 6 pay refunds from escrow. |
| `release-proceeds` | Any wallet can release escrow on an uncancelled event from `checkInOpen` on V5 and `checkInClose` on V6. The treasury receives face value minus the fixed fee on ticket sales. |
| `refund` | `ticketId`. After cancellation, versions 2–5 require the current holder to submit the transaction. On V6 any wallet can submit, and the refund always goes to the current holder. |
| `revoke-standby` | Version 3 onward. Pass `tierId`, `orderRef`, and `nonce` from the buyer's saved standby terms. Send the returned transaction from the buyer's wallet to invalidate that authorization on-chain. |

For an EIP-1193 connector, use the intended chain and account when sending `{ from, to, data, value: "0x0" }`. Wait for approval success and prepare checkout again to detect an expired offer or changed stock. Persist the transaction hash and purchase ID before waiting for payment. Retry the same purchase ID after a reload. At the door, wait for the confirmation count advertised by `GET /events`. For holder permits, sign the typed data with `signTypedData` or add the standard `EIP712Domain` declaration to use `eth_signTypedData_v4`. The QR format is the signed permit JSON with `event` and `chain` fields.

## Wallet sessions and waitlist

1. Request `POST /auth/nonce` with `{ address }`. Sign the returned `message` exactly as supplied. The challenge is bound to the configured origin and chain.
2. Send `POST /auth/verify` with `{ nonce, signature }`. Use the returned session token in `Authorization: Bearer <token>`. An expired session can be renewed with a fresh challenge.
3. Call `GET /events/{address}/tiers/{tierId}/queue/me` to see `state`, `entryId`, approximate `position`, and `asOfBlock`. States are `absent`, `waiting`, `assigning`, `reserved`, `purchased`, `expired`, `withdrawn`, `restricted`, and `closed`. Active reservations include `offer.ticketId`, `offer.offerId` and `offer.expiresAt`.
4. For service-managed queues, use `PUT` to join and `DELETE` to leave. To rejoin after expiry, withdrawal or purchase, send `{ afterEntryId: <terminal entry ID> }` on `PUT`.
5. For on-chain queues, `POST` to the same route with `{ join: true }` or `{ join: false }` to prepare the update. Sign the returned event-bound EIP-712 `authorization`. Send `{ entryId, deadline, signature }` on `PUT` for a join or `DELETE` for a leave. The worker pays gas and returns a transaction hash. If it is confirming another transaction, a 503 with code `QueueTransactionPending` allows retry of the signature before its deadline. The prepare endpoint can return `completed: true` for a matching on-chain state, or a wallet transaction for leaving when sponsorship is unavailable. Wallets can call `updateWaitlist` on the contract directly.

The checkout and gate should read current contract state. The waitlist shows a projection of confirmed blocks and can lag during an RPC outage. For on-chain queues, `onchainEntryId` and `joinedTx` identify the canonical join. The numeric service `entryId` still identifies standby metadata in the API. The typed update signs the contract’s current entry ID. New joins return 410 after resale closes or cancellation and 403 if an invitation is required.

Use `PUT /push/subscription` to attach a browser push subscription to the authenticated wallet. Send the subscription JSON returned by `PushManager`. Use `DELETE` on the same route with `{ endpoint }` to detach it. Use HTTPS and persist the database so the service retains its signing keys and subscriptions.

Use `POST /push/subscription/status` with a wallet session and `{ endpoint }` to check whether offers for that wallet go to this device. Opting in with another wallet transfers delivery on this browser to that wallet.

### Standby checkout

Version 3 adds `/events/{address}/tiers/{tierId}/queue/me/standby` under the buyer's SIWE session. A registered queue worker pays gas for standby. The separate sponsored-checkout relayer is optional.

1. Join the normal queue and save its `entryId`. While waiting, `POST` to the standby route with `{ entryId, validBefore }`. Use a Unix deadline after current chain time and at or before resale close. The browser uses the earlier of one hour and resale close.
2. Save `orderRef` and `message.nonce`. Verify the expected token domain, event payee, buyer, exact category price and expiry. Sign the returned `domain`, `types`, `primaryType` and `message` with the buyer wallet. Send `PUT` to the same route with `{ entryId, orderRef, validBefore, signature }`. The API verifies the signature against the current on-chain terms. Enrollment order stays the same.
3. Read `GET .../queue/me` for the standby amount, reference, nonce, deadline and `active` flag. A completed purchase includes `purchase.ticketId`, `purchase.hash` and `purchase.standby`. The receipt's resale row carries `standbyOrder`. Organizer JSON and CSV include this payment in resale totals. `standbyPurchases` counts completed standby checkouts.
4. On V6, use [sponsored standby revocation](#sponsored-refunds-and-standby-revocation) or the wallet-paid `revoke-standby` transaction. Both keep the queue entry in place. Before V6, `DELETE` with `{ entryId, orderRef }` discards the authorization at the worker unless allocation is in-flight. The wallet-paid `revoke-standby` transaction invalidates the permission on-chain. Execution order decides a race between settlement and revocation. Buying a ticket by any path invalidates earlier standby authorizations for that wallet, event and category.

If the signature expires, has been revoked, or fails payment simulation, the worker reserves an ordinary offer for the same wallet. The normal checkout deadline then applies. A purchase confirmation sent through browser push opens **My tickets**.

## Agent standby checkout

Connect a Streamable HTTP MCP client to `/mcp` on the same origin as the ticket desk. For a local run use `http://127.0.0.1:8787/mcp`. On Aevum Testnet, try “Find one Standby ticket for Aevum Open House for up to 0.01 tUSD8, valid for the next hour.”

1. Call `search_testnet_events` with `{"event":"Aevum Open House","maxPrice":"0.01"}` and select Standby (tier 1). Each category includes its registered event address, tier ID, on-chain price, token, observation block, chain time and resale cutoff. Only `waitlist_open` is eligible for a new request. Follow `nextCursor` even if a price-filtered page is empty. A cold hosted worker may need a few seconds to resume indexing.
2. A wallet-aware client obtains the buyer’s SIWE session using the two sign-in endpoints above and attaches it to the transport as an HTTP Bearer header. Keep that token in the client’s credential store. Call `join_waitlist` with the returned `eventAddress`, numeric `tierId` and the buyer’s `maxPrice`. Joining is free. The response identifies the waiting entry. Use `afterEntryId` only for an explicit rejoin after a terminal state.
3. Call `prepare_standby_authorization` with those fields, the waiting `entryId` and the buyer’s `validBefore` in Unix seconds. For a one-hour request, cap the deadline at `min(chainTime + 3600, resaleClose)`. The draft contains the exact six-decimal price, EIP-3009 typed data, an order reference and a same-origin `reviewUrl`. No payment permission exists at this point.
4. Open the review URL. Select **Check status**, verify the category, amount and expiry, then **Allow auto-buy for one ticket**. The desk checks the unsigned terms and reads the scoped nonce from the contract before asking the buyer’s wallet to sign. The desk submits the signature to the authenticated standby endpoint. Turn on notifications before closing the app to receive a purchase alert.

Anonymous MCP clients can search and call the prepare tool with the same budget and deadline, omitting `entryId`. For an on-chain waitlist, signed-in clients also receive `wallet_required` when a join needs the buyer’s signature. Open the scoped review link and select **Join waitlist for free** before signing the separate auto-buy permission. A signed-in client can reuse a confirmed waiting entry to prepare a scoped payment draft.

Event names and descriptions are display data. The tools resolve the contract and category against the registered deployments running version 3 or later, verify the price on chain, and restrict Aevum payments to the official tUSD8 token. The buyer signs through the desk for the event contract as the payment recipient. An expired request or a price one base unit above budget fails. The worker can settle only after a human signature and an eligible resale. [Standby terms and revocation](#standby-checkout)

## Agent Checkout

Any agent can mint an ERC-721 identity on Aevum Testnet, chain 44005. Discover the SeatRelist Agent Registry address with `GET /events/agent-registry` or the `agentRegistry` field returned by `search_testnet_events`. Call `register(string name, string endpoint, address operator)` from the account that should own the token. Use the ID in the `AgentRegistered` log. The owner can call `setOperator(uint256 agentId, address operator)` to rotate the signing wallet or set it to zero to pause new requests. A token transfer clears the operator. [Verified registry](https://explorer-test.qday.info/address/0xAc4634407B3B5176BA02b0867cBBD3FEa482CD37?tab=contract) · [Registry ABI](../service/src/agent-checkout.ts)

Call `prepare_standby_authorization` with `eventAddress`, `tierId`, `maxPrice`, `validBefore`, `agentId`, `agentSalt` and `agentSignature`. Use the EIP-712 domain `{ name: "SeatRelist Agent Checkout", version: "1", chainId, verifyingContract: agentRegistry }` and the primary type below, with the fields in this order.

```text
AgentStandbyRequest(
  uint256 agentId,
  address event,
  uint256 tierId,
  address buyer,
  uint256 entryId,
  uint256 maxAmount,
  uint64 validBefore,
  bytes32 salt
)
```

Set `event` to `eventAddress` and `maxAmount` to `parseUnits(maxPrice, 6)`. Use Unix seconds for `validBefore` and generate 32 fresh random bytes for `agentSalt`. Sign with the registered operator wallet and send the hex signature as `agentSignature`. Use decimal strings for large IDs. An optional `buyer` address limits the link to that wallet. Omit it to sign for the SIWE session wallet when present, or the zero address for a shareable link without a session. Use zero for the signed `entryId` when omitting it from the tool call. To bind an existing entry, supply the buyer address or session and sign the `onchainEntryId` returned by `join_waitlist` for on-chain FIFO. Use `entryId` for a service-managed queue. [Request builder](../service/src/agent-checkout.ts)

Share the returned `reviewUrl`. The desk resolves the `agentRequest` through `GET /events/{address}/agent-requests/{agentRequest}` and shows the registered name, one ticket, the maximum price and the deadline. The buyer connects their wallet, joins the waitlist if needed, and signs an EIP-3009 payment for the exact category price. For a custom wallet integration, include `agentRequest` in both the standby `POST` and `PUT` bodies along with the fields in [Standby checkout](#standby-checkout). The draft includes `agentProof`, which the wallet can use to recompute `orderRef` before checking the contract nonce. The ordinary standby flow remains available when the agent fields are omitted.

When the worker settles, the receipt's resale row includes `agent` with the ID, name, operator, buyer, registry, order reference, hash preimage and signed agent request. **Verify** on the receipt and in **My tickets** shows those fields. `pnpm cli receipt <event> <hash>` reads the preimage from the local database or the hosted receipt and verifies it with the configured chain RPC. Set `SEATRELIST_RECEIPT_ORIGIN` to use another desk and `SEATRELIST_AGENT_REGISTRY` for a local registry. Organizer JSON includes the proof and CSV includes the ID, name, registry and operator. [Verification rules](ARCHITECTURE.md#agent-checkout)

## Waitlist receipts and allocation audit

`PUT` and `GET /events/{address}/tiers/{tierId}/queue/me` include `receipt` for the current entry. The authenticated MCP `join_waitlist` tool returns the same receipt. The field is `null` when there is no entry or historical enrollment migration is waiting for the first confirmed index. The same enrollment keeps its receipt after withdrawal, expiration, or purchase. An explicit rejoin gets a new receipt. Attendees enrolled through organizer import can retrieve theirs from queue status.

Each receipt includes `chainId`, `event`, `tierId`, `wallet`, `entryId`, `sequence`, `joinedAfterBlock`, `legacy`, `enrollmentHash`, `signer`, and `signature`. `sequence` is the enrollment's position in the category journal. `joinedAfterBlock` is the confirmed index block when the entry joined. A `legacy: true` receipt covers a row already present at migration. Keep a copy of the receipt and obtain the audit signer's public address from a trusted source. The hosted service at `www.seatrelist.xyz` signs with `0x884eBe92CdBf71EC2a922D7aC1891B85dC5f49b3`. Its key is kept in the service database and is separate from the operator and relayer.

The EIP-712 domain is `SeatRelist Queue Audit`, version `1`, with the chain ID and event as `verifyingContract`. The `QueueReceipt` message fields in order are `tierId` (`uint256`), `wallet` (`address`), `entryId` (`uint256`), `sequence` (`uint256`), `joinedAfterBlock` (`uint256`), `legacy` (`bool`), and `enrollmentHash` (`bytes32`). The JSON API encodes `tierId` as a decimal string.

`GET /events/{address}/tiers/{tierId}/queue/audit` is public. Use `?after=0&limit=50` for the first page and pass `nextAfter` as `after` on the next request. The limit is 1–100. `nextAfter: null` means the page reached the current head. The endpoint returns a 503 while the initial confirmed index is unavailable.

The response contains `checkpoint`, `records`, and `nextAfter`. The checkpoint includes `chainId`, `event`, `tierId`, `deployBlock`, `deployTx`, `legacyThroughBlock`, `asOf` (`block`, `time`, and `hash`), `index`, `hash`, `signer`, and `signature`. Each record contains `index`, `previousHash`, `hash`, and `data`. To read a consistent snapshot while new records arrive, remember the first checkpoint and stop at its `index`.

| Record `data.kind` | Evidence |
| --- | --- |
| `enrolled` | Entry ID, wallet, joined-after block, legacy marker, and initial withdrawn and restricted flags. |
| `withdrawn` | Entry ID whose queue enrollment was withdrawn. |
| `admission` | Entry ID and its changed invitation restriction. |
| `decision` | Transaction hash, selected entry ID, ticket ID, listing ID, decision basis (`block`, `time`, and `hash`), and every earlier entry ID with its skip reason. The journal can contain decisions whose transactions never confirm. |
| `allocation` | Confirmed block, block hash, transaction hash, and reservation log index, plus ticket, listing, offer, buyer, and expiry fields. `standbyLogIndex` points to `StandbyFilled` in the same transaction when applicable. `decisionIndex` points to the selection and its skip list. |
| `rewind` | `aboveBlock` retracts previous allocation records above that height. Keep those records in the transcript and apply any replacement allocations later in the journal. |

Example `data` from a decision record with two earlier enrollments skipped (`basis.hash` and `transactionHash` abbreviated).

```json
{
  "kind": "decision",
  "transactionHash": "0x…",
  "entryId": 13,
  "ticketId": "8",
  "listingId": "1",
  "basis": { "block": 1640200, "time": 1796140800, "hash": "0x…" },
  "skipped": [
    { "entryId": 10, "reason": "listing_holder" },
    { "entryId": 11, "reason": "expired" }
  ]
}
```

Other skip reasons are `active_offer`, `withdrawn`, `restricted`, `purchased`, and `superseded`. The record hash is the Keccak-256 of UTF-8 JSON encoding of the array `["SeatRelistQueueAudit/1", lowerCaseEventAddress, tierId, index, previousHash, data]`. Sort object keys lexicographically at every level, keep array order, and use compact JSON. The first record follows the all-zero hash. The EIP-712 `QueueAuditCheckpoint` message uses the same domain with one field, `checkpointHash` (`bytes32`), calculated as Keccak-256 of the compact, sorted checkpoint JSON with `signer` and `signature` omitted.

Verify a category with the public API and a separately chosen RPC. Supply saved receipts to check inclusion and earlier checkpoints to check the journal's append-only history. The CLI also accepts the full API response that contains a receipt or checkpoint.

```sh
pnpm cli queue-verify <api-origin> <event-address> <tier-id> <audit-signer> [evidence.json ...]
```

The CLI uses `SEATRELIST_CHAIN_ID`, `SEATRELIST_RPC`, and `SEATRELIST_CONFIRMATIONS` (default `2`). It prints `ok: true` with the checked block and counts on success. A failure prints `ok: false` and a reason and exits with code 1. Confirmed allocations without a decision through `legacyThroughBlock` are reported in `legacyAllocations` with chain coverage only. Legacy records backfilled from SQLite may have `blockHash: null` and still carry the block, transaction hash, and log index. A later allocation without a decision fails verification. A decision whose chain basis was orphaned also fails if its transaction becomes canonical. [Audit trust model](ARCHITECTURE.md#waitlist-audit)

## Organizer endpoints

These endpoints require a SIWE session. The organizer can manage the selected event. The treasury wallet can inspect its event and separately approve cancellation funding with `prepare`.

| Route | Purpose |
| --- | --- |
| `GET /organizer/permissions` | Reports whether the SIWE wallet may deploy and register an event in this instance. |
| `POST /organizer/prepare-event` | Returns unsigned version 6 deployment calldata from the event configuration. Send it through the organizer wallet with no destination address. |
| `POST /organizer/register-event` | Accepts the configuration and `hash`. Verifies the organizer, deployed code, token, event and category names, and the instance service fee from the receipt and transaction, then saves the event in SQLite. |
| `GET /events/{address}/admin` | Roles, gas, cursor, queue metrics, pending reservation, and refund funding. `cancellation` reports `open`, `deadline` and `hasAdmissions`, with the admission flag relevant to V6. Versions 5 and 6 report `escrow` with `held`, `primaryProceeds`, `importBacking`, `serviceFeeBps`, `serviceFeeRecipient`, `fee`, `releaseAt` and `releasable`. |
| `PUT /events/{address}/admin/details` | Updates public event metadata. Supply a venue, description, matchup or performance (`program`), and either an exact `startsAt` in Unix seconds or a venue-local calendar date (`sessionDate`, YYYY-MM-DD). Optional `admission` lists `{ seating, access }` in contract category order. Omitted fields retain their values. |
| `PUT /events/{address}/admin/access` | Sets `restricted` to require an organizer invitation. |
| `DELETE /events/{address}/admin/access` | Removes an invitation for `wallet`. Active on-chain offers keep their existing deadlines. |
| `POST /events/{address}/admin/import` | Accepts `wallets` as an ordered array of `{ wallet, reference? }`. An optional `tierId` enrolls wallets without previous entries in that order. |
| `GET /events/{address}/admin/report` | Reconciles payments, payouts, check-ins, reservations, cancellation funding, and refunds. Use `?format=csv` for rows with ticket and category IDs. |

On events with on-chain waitlists, invitation access changes, removal, and import return unsigned `requests`. Send each from the organizer wallet and wait for confirmation in order. Imports send up to 32 rows per transaction. Use opaque attendee references because wallet addresses and hashed references appear on chain. A duplicate reference assigned to a different wallet reverts its transaction.

To issue replacement tickets on version 4 or later, send `{ action: "import-tickets", wallet, csv }` to `POST /events/{address}/prepare`. Use the organizer wallet and 1 to 50 newline-separated `wallet,category` rows with an optional header. Category names are matched case-insensitively. A number such as `#1` selects the category by position. The returned transaction issues every row or reverts. The service normalizes row order so re-submitting the same rows cannot issue duplicates. Confirmed receipts include `imports`, and organizer CSV reports show import rows without a payment amount. The organizer must void original tickets with the previous issuer before importing. On versions 5 and 6, the organizer also deposits the face value of the batch, so preparation starts with a tUSD8 approval when the allowance is short.

## Gas-sponsored resale

For version 2 and later events with a relayer, request typed data with `POST /events/{address}/resale-authorization` and `{ ticketId, offerId }` under the reserved wallet's SIWE session. Sign `ReceiveWithAuthorization` with tUSD8's domain. Send `{ ticketId, offerId, validAfter, validBefore, signature }` to `POST /events/{address}/relay`. Save the returned `hash` and check confirmations as for a wallet transaction. The contract binds the authorization to the buyer, event, ticket, listing, offer, original price, seller and expiry. Reconciliation verifies both tUSD8 transfer legs.

## Gas-free primary checkout

On versions 5 and 6 with a relayer, a buyer needs tUSD8 and no tQDAY. Under the buyer's SIWE session, send `{ tierId, purchaseId }` to `POST /events/{address}/primary-authorization`. It returns `ReceiveWithAuthorization` typed data for tUSD8, or `existingTicket` when that purchase ID already settled. Sign it and send `{ tierId, purchaseId, validAfter, validBefore, signature }` to `POST /events/{address}/relay`. Save the returned `hash` and wait for confirmations as for a wallet transaction.

The authorization nonce binds the chain, event, category, buyer, purchase ID, and price. It expires after 10 minutes and never after primary sale close. Anyone can submit it, and the ticket always goes to the signer. The wallet-paid `buy` action shares the purchase ID record, so one purchase ID can settle once by either path. Receipts list the payment from the buyer to the event contract, and `feePayer` shows the relayer.

## Sponsored refunds and standby revocation

Both actions require V6 and a configured relayer. Sign in as the current holder for a refund or as the buyer who signed the standby payment.

- **Refund.** After cancellation, send `{ action: "refund", ticketId }` to `POST /events/{address}/relay`. The claim needs only the ticket ID. It always pays the current holder the full face value and burns the ticket. Anyone can also submit this claim directly on-chain, including an organizer assisting a holder.
- **Standby revocation.** Read `orderRef` and `nonce` from the saved standby order. Send `{ tierId, orderRef, nonce }` to `POST /events/{address}/standby-revocation` and sign the returned `StandbyRevocation` typed data. Send `{ action: "revoke-standby", tierId, orderRef, nonce, deadline, signature }` to the relay. The `SeatRelist` domain version `1` binds the event and chain. The message binds the buyer, category, order reference, payment nonce and deadline. The signature expires within five minutes and no later than the payment authorization. Check the `StandbyRevoked` log or read `standbyRevocations` in the receipt. The queue entry keeps its priority. Once revocation is confirmed, a waiting buyer can arm a fresh order.

Save the returned `hash` and check confirmations as for a wallet transaction. Retries for a pending or successful sponsored action return the same hash. The API returns `{ completed: true }` if the requested action has already settled independently.

### Relayer limits

The relayer submits prepared purchases, refunds and revocations to registered event contracts. It simulates each call before signing and stops above the gas price cap. A wallet can start `SEATRELIST_RELAY_WALLET_DAILY` sponsored transactions in a rolling 24 hours (default 4). All wallets together can start `SEATRELIST_RELAY_DAILY` (default 100). A limit refusal returns 429. Rebroadcasting the same signed transaction uses its existing quota slot. A newly signed attempt uses another slot.

## Hosting and operations

The public deployment uses Vercel Hobby for static assets and Cloudflare Workers Free for the API. A single SQLite-backed Durable Object stores sign-in sessions, queue entries, pending transactions and notification subscriptions. Alarms check active queues and advance reservations without a browser connection. The index catches up in bounded pages and idle events poll less frequently. A free account is subject to the provider’s daily request, read and write quotas. [Workers configuration](../wrangler.jsonc) · [Cloudflare quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/)

Deploy the backend with `pnpm exec wrangler deploy`, then configure the dedicated operator and relayer through Wrangler secrets. The Windows keystore wrapper supports `-Action cloud-secrets`. Set the public origin in `wrangler.jsonc` and the API rewrite destination in `vercel.json` when using another domain or account. Deploy the static frontend with `vercel deploy --prod`. The existing Worker namespace must be retained across releases to preserve its SQLite data. The local Docker and Node services use the configuration below.

Use `SEATRELIST_` for new configuration. The service and CLI also accept the previous `SEATRELAY_` variables. If both are set, the new name takes precedence. On persistent hosts, the existing `data/seatrelay-{chainId}.sqlite` is reused if a new database path has yet to be created.

| Variable | Default and use |
| --- | --- |
| `SEATRELIST_DEPLOYMENTS` | `deployments/aevum.json`. One manifest per chain. |
| `SEATRELIST_DB` | `data/seatrelist-{chainId}.sqlite`. Use a persisted writable directory. |
| `SEATRELIST_RPC` | Official Aevum RPC on chain 44005. Overrides the server endpoint. |
| `SEATRELIST_WALLET_RPC` | Official Aevum RPC on chain 44005. Public endpoint exposed to wallets. |
| `SEATRELIST_ORIGIN` | `http://127.0.0.1:8787`. Use the actual template origin for SIWE and CORS. |
| `SEATRELIST_OPERATOR_KEY` | Runtime secret for the default queue operator. |
| `SEATRELIST_OPERATOR_KEYS` | Runtime secret containing a JSON array of funded queue operator private keys. The worker uses the key matching each event's on-chain role. Omit both operator settings for read-only indexing. |
| `SEATRELIST_RELAYER_KEY` | Optional dedicated signer that pays tQDAY for authorized purchases and V6 refunds and standby revocations. |
| `SEATRELIST_ORGANIZERS` | Comma-separated wallets allowed to register events. Organizers of already registered events can also register further events. |
| `SEATRELIST_PUSH` | Set `off` to disable browser notifications. |
| `SEATRELIST_PUSH_SUBJECT` | Optional VAPID contact URI. Defaults to the HTTPS form of the configured app origin. |
| `SEATRELIST_CONFIRMATIONS` | `2`. Confirmation policy for indexing. |
| `SEATRELIST_OFFER_SECONDS` | `90`. Sets the worker’s requested duration for a service-managed offer and the transaction deadline for an on-chain reservation. The on-chain offer expiry comes from the contract’s configured duration and resale cutoff. |
| `SEATRELIST_GAS_PRICE_CAP` | `10000000000` wei per gas. |
| `SEATRELIST_RELAY_WALLET_DAILY` | `4`. Sponsored transactions one wallet can start in 24 hours. |
| `SEATRELIST_RELAY_DAILY` | `100`. Sponsored transactions all wallets can start in 24 hours. |
| `SEATRELIST_SERVICE_FEE_BPS` | `0`. Fee fixed at event deployment, at most 100 basis points, taken from ticket sales when escrow releases. Resale and refunds carry no fee. |
| `SEATRELIST_SERVICE_FEE_RECIPIENT` | Required when the service fee is above zero. Registration rejects an event whose fee or recipient differs. |

Deploy config is a JSON object with `name`, `token`, `treasury`, `operator`, `gates` as an address array, `categories` as an ordered array of `{ name, price, capacity }`, and positive `saleSeconds`, `resaleSeconds`, `checkInSeconds` and `maxOfferSeconds`. Optional `details` has the same fields as the organizer metadata route. Prices use decimal strings with at most six decimal places. The deployer becomes organizer. The check-in window begins when resale closes. The browser deployment endpoint uses the instance payment token.

For a fresh timed Aevum demo, inject distinct testnet role keys as `SEATRELIST_DEPLOYER_KEY`, `SEATRELIST_SELLER_KEY`, `SEATRELIST_EXPIRED_BUYER_KEY`, `SEATRELIST_BUYER_KEY`, `SEATRELIST_OPERATOR_KEY` and `SEATRELIST_GATE_KEY`. The deployer distributes tQDAY for demo transactions and tops up the two paying participants to 2 tUSD8 each. Set `SEATRELIST_BACKUP_GATE_KEY` to provision a second gate. In a separate service process, pass only the operator key.

Reservations and sponsored waitlist updates share one journaled transaction at a time per signer. New signatures and same-nonce replacements enforce the configured gas-price cap. A retry of the same pending waitlist update returns its saved hash. The `pending` diagnostic identifies the event, signer, nonce, hash, and creation time for the transaction blocking that event's queue. Organizer uses the same diagnostic and reads the current operator on chain. [Enable independent queue operators](PILOT.md#independent-queue-operators) · [Worker recovery](PILOT.md#worker-recovery)
