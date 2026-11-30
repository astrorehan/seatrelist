# SeatRelist

SeatRelist is event ticketing with fair resale built in. Sell your tickets through SeatRelist and keep sold-out demand on your event's waitlist. When a fan can't attend, they can recover the original price if their ticket resells. The contract enforces the original ticket price on resale, pays the seller in tUSD8, and transfers the ticket to the buyer in the same transaction. At the gate, staff verify the current holder.

With standby checkout, a buyer can authorize one ticket at its exact face value before a deadline. When their turn arrives and a holder lists a ticket, the queue worker can complete the purchase while the buyer is offline.

**60-second replay** · [Inspect the 2 tUSD8 Aevum receipt](https://www.seatrelist.xyz/app?demo=standby#receipts). Check **Buyer paid**, **Seller received**, and **Ticket now held by** for ticket #1. [Verify block 4,420,007 in the explorer](https://explorer-test.qday.info/tx/0xbc31d0d4b5442b9534a5842261a2d7f4b9f184a9050ac52fc6e694e02410ad63).

[Watch the 2:39 captioned screencast](service/public/assets/standby-checkout.mp4) · [Open the standby desk](https://www.seatrelist.xyz/app?event=0xA5BD4905195F03fa060BADbE3daC6E5b5b85c4D9&tier=1#tickets)

**Try the agent flow** · “Find one General ticket for Lantern Sessions for up to 2 tUSD8, valid for the next hour.” The MCP server checks the contract price and prepares a wallet review. The buyer signs the payment permission and can opt into a purchase notification. [MCP setup and wallet handoff](docs/API.md#agent-standby-checkout)

The testnet demo targets Web3 event organizers who already accept wallet payments. Organizers control event configuration and waitlist admission. The contract enforces one buyer per active offer, the original ticket price, and the holder who can authorize check-in.

## Try the demo

Open the [hosted SeatRelist demo](https://www.seatrelist.xyz/) or run it locally with Docker. The [Vercel URL](https://aevum-ticketing.vercel.app/) also works while DNS activates.

The original Aevum demo has two reservations, an expired first offer, one resale for **2 tUSD8**, and one check-in. The version 2 browser rehearsal covers sponsored resale, door recovery, and a separate cancellation and refund. **SeatRelist Product Showcase** is an open version 2 event for primary sales and resale. [Demo and receipts](docs/DEMO.md) · [Deployment manifest](deployments/aevum.json)

```sh
docker build -t seatrelist:demo .
docker run --rm -p 127.0.0.1:8787:8787 seatrelist:demo
```

Open `http://127.0.0.1:8787` and choose **See the 2 tUSD8 receipt**. **Join the Lantern Sessions waitlist** opens the version 3 showcase. A new standby purchase needs a sold-out category with an open resale window, an available worker and a holder who lists a ticket. The recorded receipt remains available after the window closes.

The public ticket desk serves static files from Vercel. API requests go to a Cloudflare Worker backed by a SQLite Durable Object. Its alarms process offers and authorized purchases after attendees close the app. Open **Lantern Sessions** to try version 3 with test tokens. The Docker build runs the same ticket service with local SQLite. [Standby ticket desk](https://www.seatrelist.xyz/app?event=0xA5BD4905195F03fa060BADbE3daC6E5b5b85c4D9#tickets) · [Hosting and operations](docs/API.md#hosting-and-operations)

### Run the ticket desk

- **Find events** lists events with SeatRelist checkout and waitlists. Search by event name, date, artist, team, or venue. The hosted demo uses sample inventory and test tokens.
- **Tickets** shows availability, wallet balances, waitlist progress, and reservation expiry. Enable offer notifications on the device that should receive them.
- On a sold-out version 3 or later category with a running worker, join the waitlist and select **Allow auto-buy for one ticket**. The desk shows the amount and deadline before signing. If the authorization expires or the balance falls short, the worker offers the seat to that buyer for manual checkout.
- **My tickets** shows confirmed ownership and activity for the connected wallet. Checkout stores its ID and transaction hashes on the device. Use **Resume** after a reload or connection loss.
- **Gate** lets a holder select an authorized gate and sign a QR permit. The gate can scan, read a QR image, or paste the permit and wait for the configured confirmations.
- **Organizer** lets organizers deploy and register events, update event information and roles, import wallets, inspect the worker, and download reconciliation. Version 2 events support treasury-funded cancellation and gas-sponsored resale when a relayer is configured. The original Aevum events remain available.

### Move an existing event to SeatRelist

For tickets already sold through Loket, Ticketmaster, or another issuer, create a version 4 event with matching categories, face values, and enough capacity. Collect and verify each holder's wallet and void the original tickets with the issuer. While primary sales are open, paste up to 50 `wallet,category` rows at a time into **Organizer → Replace previously sold tickets**, then confirm the transaction. Holders find their replacements in **My tickets** and use the usual waitlist resale and check-in flows. SeatRelist takes no payment for the import. Each replacement consumes one seat and adds its category face value to the treasury's cancellation liability. [Migration runbook](docs/PILOT.md#replace-tickets-sold-elsewhere)

For active Aevum operations, inject a funded testnet queue signer as `SEATRELIST_OPERATOR_KEY`, configure that address on the event, and use a persistent SQLite volume. The optional `SEATRELIST_RELAYER_KEY` belongs to a separate funded testnet signer. The Windows wrapper can load both signers from the encrypted testnet keystores.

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

The browser suite signs through an EIP-1193 test connector, reloads during checkout, waits for a second offer, settles a sponsored resale, recovers a QR permit after a connectivity loss, and claims a refund after cancellation. On Anvil it also takes a standby buyer offline with zero native gas, lists a seat, and verifies the buyer's ticket and seller's payment in the same receipt. The Windows keystore wrapper can run the live rehearsal with dedicated funded Aevum testnet wallets. [Standby rehearsal](docs/DEMO.md#standby-checkout-on-anvil)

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
    Worker -->|Offer to selected wallet| Event[SeatRelist event contract]
    Attendee -->|Approve and accept| Event
    Event -->|Exact tUSD8 amount| Seller[Seller wallet]
    Event -->|Update holder| Event
    Gate[Gate wallet] -->|Submit holder's signed permit| Event
    Event -->|Confirmed event logs| Worker
```

- One Solidity deployment per event. Ticket inventory, treasury, sale and gate windows, prices, current holder, and one-use admission live on chain. The app uses an internal ticket ID ledger.
- The TypeScript service stores the FIFO queue per event and category. It indexes confirmed logs over HTTPS in pages of up to 1,000 blocks. The worker journals each signed reservation before sending it. From version 3 it can include a buyer's scoped payment authorization with the reservation.
- At checkout, the buyer signs an exact ERC-20 allowance and accepts their offer, or signs an EIP-3009 authorization for the relayer. Both paths update the holder and settle the original price in one transaction. A failed transfer rolls back both.
- The gate receives an EIP-712 permit scoped to the event, ticket, holder version, gate address, epoch, and deadline. The organizer can revoke and re-enable a gate. The new epoch invalidates prior permits.
- Version 2 cancellation is available to the organizer before check-in opens. The treasury must fund every outstanding ticket at cancellation. Current holders claim the original price from the contract.
- The receipt reader verifies tUSD8 transfers in the same receipt. It reports primary sales, resale payouts, refunds, and cancellation funding separately.

## Operate or integrate

Connect an agent using Streamable HTTP at `/mcp`. Use `search_testnet_events`, `join_waitlist`, and `prepare_standby_authorization` for standby checkout. [Agent integration](docs/API.md#agent-standby-checkout)

Set `SEATRELIST_ORIGIN` to the exact display origin used for SIWE and CORS. Run one worker per SQLite database and operator wallet. Use a persistent volume for `data/`, which stores the waitlist, registered events, and notification subscriptions. Pass the operator and relayer keys to the service at runtime. Participants, treasury, organizers, and gates sign from their own wallets.

- `pnpm cli deploy <event-config.json>` deploys a configured event with the key in `SEATRELIST_DEPLOYER_KEY`. See the accepted schema in the API notes.
- `pnpm cli demo data/demo-proof.json` deploys and exercises a fresh timed fixture using dedicated organizer, attendee, operator, and gate accounts. Set `SEATRELIST_DEPLOYMENTS` to a new path to keep the published demo manifest stable.
- `pnpm cli gate-role <event> <gate> disable` revokes door access. Use `enable` to re-enable with a new epoch.
- `pnpm cli queue-once <event>` performs one journaled worker tick. Stop the normal worker before running it as an operator recovery step. Repeated calls check the outstanding transaction before proposing a new one.
- `pnpm cli queue-recover <event>` attempts a same-nonce replacement for an expired pending reservation. Open Organizer to find the stalled transaction and use the original operator wallet. See the recovery procedure in the pilot runbook.

The ticket desk at `/app` exercises the ABI and API with a regular injected wallet. See the integration notes for building against the same backend. [Integration API](docs/API.md)

## Limitations and roadmap

| Current limit | Next step toward a pilot |
| --- | --- |
| The contract cannot void or verify tickets issued elsewhere. The organizer must void the originals with their issuer before replacement and use SeatRelist for admission. | Reconcile the original issuer's void list against the SeatRelist import receipts. [Migration runbook](docs/PILOT.md#replace-tickets-sold-elsewhere) |
| SQLite and the operator determine FIFO among eligible wallets. The contract checks the selected buyer and price, but an operator can reorder entries. | Give attendees signed queue acknowledgments and publish a sequence an organizer can independently audit. |
| One active operator signs reservations. An outage delays new offers. | Rehearse restoring the journal and rotating the operator with one signer active at a time. Measure recovery time at a pilot event. |
| A public waitlist allows one person to enroll multiple wallets. | Pilot the existing invitation list with organizer-issued attendee IDs and measure duplicate enrollment. |
| Buyers use an EIP-3009–capable token and a signing wallet. The demo uses the official six-decimal tUSD8 on chain 44005. | Keep the one-ticket authorization for the pilot. Assess smart-account support only if organizer onboarding requires it. |
| Recorded settlements establish technical feasibility. Organizer demand, integration cost and willingness to pay are still unmeasured. | Interview two or three local Web3 event organizers, price a small pilot, and rehearse refunds and door operations before accepting real funds. [Pilot guide](docs/PILOT.md) |

## Project documentation

- [Architecture](docs/ARCHITECTURE.md) covers the ticket lifecycle, queue recovery, and verification.
- [Integration API](docs/API.md) covers endpoints, wallet sessions, and hosting.
- [Testnet demo](docs/DEMO.md) contains recorded transactions and replay instructions.
- [Pilot operations](docs/PILOT.md) covers organizer setup, check-in, and reconciliation.

SeatRelist was built for the Digital Ownership track of **Aevum Builder Challenge #1**. [Challenge research and submission materials](hackathon/aevum-builder-challenge-1/README.md)

## License and dependencies

SeatRelist is released under MIT. OpenZeppelin Contracts, viem, web-push, qrcode, and esbuild are MIT. forge-std is MIT or Apache 2.0. TypeScript, jsQR, and Playwright are Apache 2.0. The repository links the MIT-licensed QDay starter kit for its network setup and toolchain. [License](LICENSE) · [QDay starter kit](https://github.com/qday-io/aevum-starter-kit)
