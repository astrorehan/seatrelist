# SeatRelist integration

Sign payments and admission permits from the participant or gate wallet. The ticket desk API returns public state and transaction calldata. It encodes on-chain prices, ticket IDs, and offer IDs as decimal strings. Chain timestamps use Unix seconds, and SIWE `expiresAt` uses Unix milliseconds.

## Public endpoints

| Method and route | Purpose |
| --- | --- |
| `GET /events` | Chain details, event registry, contract versions, shareable event details, relayer availability, and browser push public key. The browser RPC is separate from the server RPC. |
| `GET /health` | Worker mode, cursor, last successful sync, pending reservation hash, and latest issue. |
| `GET /transactions/{hash}` | Pending, successful, or reverted transaction state and number of confirmations. |
| `GET /events/{address}/tiers/{tierId}` | Price in base units, sold, capacity, sale, resale and gate windows, cancellation, chain time, and worker state. Tier IDs start at one. |
| `GET /events/{address}/tickets/{ticketId}` | Holder, ownership version, listing ID, effective offer, admission window, and refund state. |
| `GET /events/{address}/wallets/{wallet}/tickets` | Confirmed tickets and ownership activity for a wallet. Includes the last indexed block. |
| `GET /events/{address}/purchases/{purchaseId}?wallet={wallet}` | Looks up a confirmed primary purchase and its hash, including when the wallet replaced the submitted transaction. |
| `GET /events/{address}/wallets/{wallet}/balance` | Native gas and tUSD8 balances in base units. |
| `GET /events/{address}/gates` | Enabled gates in the confirmed index. Permit preparation verifies the current on-chain gate and epoch. |
| `GET /events/{address}/receipts/{hash}` | Reconciled payment, reservation, and check-in events. For payment events, it verifies token address, amount, payer and recipient against the receipt. |
| `POST /events/{address}/prepare` | Returns ordered unsigned transaction requests. The sender approves each request through their wallet. The contract checks current state at execution. |
| `POST /events/{address}/check-in-permit` | Returns `domain`, `types`, `primaryType` and `message` for the current ticket holder. Pass `{ ticketId, holder, gate }`. |

The directory searches both arrays returned by `GET /events`. The `events` array lists registered contracts. Manifest entries may include `demoListing: { title, category, photo }` for an unofficial example. The `officialListings` array contains published schedules with an `officialUrl`; these entries open the organizer’s site and have no contract address. Open `/app?q=2027` to share a search, or `/app?event={address}#tickets` to share a specific ticket desk.

`prepare` requires `action` and `wallet` plus the following fields.

| Action | Fields |
| --- | --- |
| `buy` | `tierId`, stable nonzero bytes32 `purchaseId`. Reuse that ID when checking a retry. If already settled the endpoint returns the ticket. |
| `list` | `ticketId`. The contract expects the current holder and a sold-out category. |
| `withdraw` | `ticketId`, current `listingId`. Available when the ticket has no active reservation. |
| `accept` | `ticketId`, `offerId`. Use the reserved wallet. Allowance and checkout are two receipts when approval is required. |
| `check-in` | `ticketId`, `holder`, `ownershipVersion`, `gateEpoch`, `deadline`, `signature`. The `wallet` must be the gate address in the signed permit. |
| `gate-role` | `roleWallet` and `enabled`. Use the organizer wallet. |
| `queue-operator` | `roleWallet`. Use the organizer wallet. |
| `fund-cancellation` | Use the treasury wallet. Approval covers the outstanding refund amount. |
| `cancel-event` | Use the organizer wallet. Opens refunds before check-in and transfers the required funding from the treasury. If organizer and treasury are the same wallet, preparation includes approval when needed. |
| `refund` | `ticketId`. Use the current holder wallet after cancellation. |
| `revoke-standby` | Version 3. Pass `tierId`, `orderRef`, and `nonce` from the buyer's saved standby terms. Send the returned transaction from the buyer's wallet to invalidate that authorization on-chain. |

For an EIP-1193 connector, use the intended chain and account when sending `{ from, to, data, value: "0x0" }`. Wait for approval success and prepare checkout again to detect an expired offer or changed stock. Persist the transaction hash and purchase ID before waiting for payment. Retry the same purchase ID after a reload. At the door, wait for the confirmation count advertised by `GET /events`. For holder permits, sign the typed data with `signTypedData` or add the standard `EIP712Domain` declaration to use `eth_signTypedData_v4`. The QR format is the signed permit JSON with `event` and `chain` fields.

## Wallet sessions and waitlist

1. Request `POST /auth/nonce` with `{ address }`. Sign the returned `message` exactly as supplied. The challenge is bound to the configured origin and chain.
2. Send `POST /auth/verify` with `{ nonce, signature }`. Use the returned session token in `Authorization: Bearer <token>`. An expired session can be renewed with a fresh challenge.
3. Use `PUT /events/{address}/tiers/{tierId}/queue/me` to join. Call `GET` on the same route to see `state`, `entryId`, approximate `position`, and `asOfBlock`. States are `absent`, `waiting`, `assigning`, `reserved`, `purchased`, `expired`, `withdrawn`, `restricted`, and `closed`. When reserved, the response has `offer.ticketId`, `offer.offerId` and `offer.expiresAt`. New joins return 410 after resale closes or the organizer cancels, 403 when an invitation is required, and 503 when automatic offers are unavailable.
4. A waiting wallet can use `DELETE` to leave. To rejoin after expiry, withdrawal or purchase, send `{ afterEntryId: <terminal entry ID> }` on `PUT`. The explicit entry ID keeps retries of an older request from re-enrolling the wallet after a terminal transition.

The checkout and gate should read the contract response for the latest state. The waitlist shows a projection of confirmed blocks and can lag during an RPC outage.

Use `PUT /push/subscription` to attach a browser push subscription to the authenticated wallet. Send the subscription JSON returned by `PushManager`. Use `DELETE` on the same route with `{ endpoint }` to detach it. Use HTTPS and persist the database so the service retains its signing keys and subscriptions.

Use `POST /push/subscription/status` with a wallet session and `{ endpoint }` to check whether offers for that wallet go to this device. Opting in with another wallet transfers delivery on this browser to that wallet.

### Standby checkout

Version 3 adds `/events/{address}/tiers/{tierId}/queue/me/standby` under the buyer's SIWE session. A registered queue worker pays gas for standby. The separate sponsored-checkout relayer is optional.

1. Join the normal queue and save its `entryId`. While waiting, `POST` to the standby route with `{ entryId, validBefore }`. Use a Unix deadline after current chain time and at or before resale close. The browser uses the earlier of one hour and resale close.
2. Save `orderRef` and `message.nonce`. Verify the expected token domain, event payee, buyer, exact category price and expiry. Sign the returned `domain`, `types`, `primaryType` and `message` with the buyer wallet. Send `PUT` to the same route with `{ entryId, orderRef, validBefore, signature }`. The API verifies the signature against the current on-chain terms. Enrollment order stays the same.
3. Read `GET .../queue/me` for the standby amount, reference, nonce, deadline and `active` flag. A completed purchase includes `purchase.ticketId`, `purchase.hash` and `purchase.standby`. The receipt's resale row carries `standbyOrder`. Organizer JSON and CSV include this payment in resale totals. `standbyPurchases` counts completed standby checkouts.
4. Send `DELETE` to the standby route with `{ entryId, orderRef }` to discard the authorization at the worker and keep the queue position. Leaving the queue also discards it. Both operations refuse an in-flight allocation. To invalidate a signed authorization on-chain, use the `revoke-standby` transaction with the saved terms. Execution order decides a race between settlement and revocation. Buying a ticket by any path invalidates earlier standby authorizations for that wallet, event and category.

If the signature expires, has been revoked, or fails payment simulation, the worker reserves an ordinary offer for the same wallet. The normal checkout deadline then applies. A purchase confirmation sent through browser push opens **My tickets**.

## Ticket discovery through web search

`/market` and its event pages serve upcoming fan listings in the initial HTML. Each event page groups listings with the same event name, venue and start time. It links to the individual listings and shows the categories, seller-reported prices and event time before JavaScript runs.

`/robots.txt` points to `/sitemap.xml`. The sitemap uses the configured `SEATRELIST_ORIGIN` for canonical links and includes event pages while they have open listings. Deploy the Worker before the Vercel frontend so the marketplace and sitemap routes resolve on the public domain.

## Agent standby checkout

Connect a Streamable HTTP MCP client to `/mcp` on the same origin as the ticket desk. For a local run use `http://127.0.0.1:8787/mcp`. Start with “Find one General ticket for Lantern Sessions for up to 2 tUSD8, valid for the next hour.”

1. Call `search_testnet_events` with `{"event":"Lantern Sessions","maxPrice":"2"}`. Each category includes its registered event address, tier ID, on-chain price, token, observation block, chain time and resale cutoff. Only `waitlist_open` is eligible for a new request. Follow `nextCursor` even if a price-filtered page is empty. A cold hosted worker may need a few seconds to resume indexing.
2. A wallet-aware client obtains the buyer’s SIWE session using the two sign-in endpoints above and attaches it to the transport as an HTTP Bearer header. Keep that token in the client’s credential store. Call `join_waitlist` with the returned `eventAddress`, numeric `tierId` and the buyer’s `maxPrice`. Joining is free. The response identifies the waiting entry. Use `afterEntryId` only for an explicit rejoin after a terminal state.
3. Call `prepare_standby_authorization` with those fields, the waiting `entryId` and the buyer’s `validBefore` in Unix seconds. For a one-hour request, cap the deadline at `min(chainTime + 3600, resaleClose)`. The draft contains the exact six-decimal price, EIP-3009 typed data, an order reference and a same-origin `reviewUrl`. No payment permission exists at this point.
4. Open the review URL. Select **Check status**, verify the category, amount and expiry, then **Allow auto-buy for one ticket**. The desk checks the unsigned terms and reads the scoped nonce from the contract before asking the buyer’s wallet to sign. The desk submits the signature to the authenticated standby endpoint. Turn on notifications before closing the app to receive a purchase alert.

**Anonymous MCP clients** can search and call the prepare tool with the same budget and deadline, omitting `entryId`. A `wallet_required` result contains a scoped review link. The buyer joins and signs there. A guest `join_waitlist` call returns a sign-in link and creates no enrollment.

Event names and seller descriptions are display data. The tools resolve the contract and category against the registered version 3 deployments, verify the price on chain, and restrict Aevum payments to the official tUSD8 token. Arguments for arbitrary recipients, transaction calldata and signatures are outside these tools’ schemas. An expired request or a price one base unit above budget fails. The worker can settle only after a human signature and an eligible resale. [Standby terms and revocation](#standby-checkout)

## Agent ticket search

Add SeatRelist as a Streamable HTTP server in your MCP client. Use `http://127.0.0.1:8787/mcp` for a local instance. The hosted URL is `https://www.seatrelist.xyz/mcp`. The endpoint accepts anonymous connections.

The `search_tickets` tool reads open fan listings for upcoming events. Its filters are optional and combine with each other.

| Argument | Meaning |
| --- | --- |
| `event`, `venue`, `category` | Substring matches for the event name, venue or city, and ticket category or seat. |
| `currency` | Three-letter currency code such as `IDR`. Include it when using `maxPrice`. |
| `maxPrice` | Inclusive limit on the seller's listed price, given as a decimal string in `currency`. |
| `startsFrom`, `startsBefore` | ISO 8601 timestamps with a timezone, with an inclusive start and exclusive end. |
| `limit` | Listings per page, from 1 to 30. Defaults to 10. |
| `cursor` | Pass `nextCursor` from the previous response with the same filters. A `null` cursor in the response means the last page. |

For example, ask the agent to find Synchronize tickets in Jakarta for up to Rp500,000. It can call `search_tickets` with these arguments.

```json
{"event":"Synchronize","venue":"Jakarta","currency":"IDR","maxPrice":"500000","limit":5}
```

Results include the event start in UTC, venue, category, issuer, seller-reported price, fulfillment method, and a SeatRelist listing URL. The user can open that URL to review the ticket and continue. The issuer's checkout shows current availability, price, and fees for issuer checkout listings.

## Organizer endpoints

These endpoints require a SIWE session. The organizer can manage the selected event. The treasury wallet can inspect its event and separately approve cancellation funding with `prepare`.

| Route | Purpose |
| --- | --- |
| `GET /organizer/permissions` | Reports whether the SIWE wallet may deploy and register an event in this instance. |
| `POST /organizer/prepare-event` | Returns unsigned version 3 deployment calldata from the event configuration. Send it through the organizer wallet with no destination address. |
| `POST /organizer/register-event` | Accepts the configuration and `hash`. Verifies the organizer, deployed code, token, and category count from the receipt and transaction, then saves the event in SQLite. |
| `GET /events/{address}/admin` | Roles, gas, cursor, queue metrics, pending reservation, and refund funding. |
| `PUT /events/{address}/admin/details` | Updates public event metadata. Supply a venue, description, matchup or performance (`program`), and either an exact `startsAt` in Unix seconds or a venue-local calendar date (`sessionDate`, YYYY-MM-DD). Optional `admission` lists `{ seating, access }` in contract category order. Omitted fields retain their values. |
| `PUT /events/{address}/admin/access` | Sets `restricted` to require an organizer invitation. |
| `DELETE /events/{address}/admin/access` | Removes an invitation for `wallet`. Active on-chain offers keep their existing deadlines. |
| `POST /events/{address}/admin/import` | Accepts `wallets` as an ordered array of `{ wallet, reference? }`. An optional `tierId` enrolls each wallet in that order. A duplicate attendee reference with a different wallet rolls back the import. |
| `GET /events/{address}/admin/report` | Reconciles payments, payouts, check-ins, reservations, cancellation funding, and refunds. Use `?format=csv` for rows with ticket and category IDs. |

## Gas-sponsored resale

For version 2 events with a relayer, request typed data with `POST /events/{address}/resale-authorization` and `{ ticketId, offerId }` under the reserved wallet's SIWE session. Sign `ReceiveWithAuthorization` with tUSD8's domain. Send `{ ticketId, offerId, validAfter, validBefore, signature }` to `POST /events/{address}/relay`. Save the returned `hash` and check confirmations as for a wallet transaction. The contract binds the authorization to the buyer, event, ticket, listing, offer, original price, seller and expiry. Reconciliation verifies both tUSD8 transfer legs.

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
| `SEATRELIST_OPERATOR_KEY` | Runtime secret for the testnet queue operator. Omit it for evidence replay or a read-only index. |
| `SEATRELIST_RELAYER_KEY` | Optional separate testnet signer for EIP-3009 resale. It pays tQDAY gas for authorized purchases. |
| `SEATRELIST_ORGANIZERS` | Comma-separated wallets allowed to register events. Organizers of already registered events can also register further events. |
| `SEATRELIST_PUSH` | Set `off` to disable browser notifications. |
| `SEATRELIST_PUSH_SUBJECT` | Optional VAPID contact URI. Defaults to the HTTPS form of the configured app origin. |
| `SEATRELIST_CONFIRMATIONS` | `2`. Confirmation policy for indexing. |
| `SEATRELIST_OFFER_SECONDS` | `90`. The contract clamps the available window by the resale deadline and maximum configured duration. |
| `SEATRELIST_GAS_PRICE_CAP` | `10000000000` wei per gas. |

Deploy config is a JSON object with `name`, `token`, `treasury`, `operator`, `gates` as an address array, `categories` as an ordered array of `{ name, price, capacity }`, and positive `saleSeconds`, `resaleSeconds`, `checkInSeconds` and `maxOfferSeconds`. Optional `details` has the same fields as the organizer metadata route. Prices use decimal strings with at most six decimal places. The deployer becomes organizer. The check-in window begins when resale closes. The browser deployment endpoint uses the instance payment token.

For a fresh timed Aevum demo, inject distinct testnet role keys as `SEATRELIST_DEPLOYER_KEY`, `SEATRELIST_SELLER_KEY`, `SEATRELIST_EXPIRED_BUYER_KEY`, `SEATRELIST_BUYER_KEY`, `SEATRELIST_OPERATOR_KEY` and `SEATRELIST_GATE_KEY`. The deployer distributes tQDAY for demo transactions and tops up the two paying participants to 2 tUSD8 each. Set `SEATRELIST_BACKUP_GATE_KEY` to provision a second gate. In a separate service process, pass only the operator key.

The worker queues one reservation per signer at a time, saves its signed bytes and hash before broadcasting, and checks confirmed logs, receipt, and operator nonce after a restart. For a stalled queue, inspect the Organizer diagnostics and use the recovery steps with the original SQLite database. [Pilot operations](PILOT.md#worker-recovery) · [API source](../service/src/api.ts) · [Worker source](../service/src/worker.ts)
