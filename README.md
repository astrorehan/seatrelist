# SeatRelist

SeatRelist lets a sold-out event offer a ticket to its waitlist at the original price. On QDay Aevum Testnet, a single resale transaction pays the current holder in tUSD8 and makes the buyer the new holder. The gate admits that holder once.

The prototype targets Web3 event organizers who already accept wallet payments. Organizers control event configuration and waitlist admission. The contract enforces one buyer per active offer, the original ticket price, and the holder who can authorize check-in.

## Try the demo

Open the [hosted SeatRelist demo](https://aevum-ticketing.vercel.app/) or run it locally with Docker.

The original Aevum demo has two reservations, an expired first offer, one resale for **2 tUSD8**, and one check-in. The version 2 browser rehearsal covers sponsored resale, door recovery, and a separate cancellation and refund. **SeatRelist Product Showcase** is an open version 2 event for primary sales and resale. [Demo and receipts](docs/DEMO.md) · [Deployment manifest](deployments/aevum.json)

```sh
docker build -t seatrelist:demo .
docker run --rm -p 127.0.0.1:8787:8787 seatrelist:demo
```

Open `http://127.0.0.1:8787` and choose **Open app**. Select **SeatRelist Aevum Demo** and choose **Read ticket** under **Gate** to load ticket **1**. The **Receipts** view has links to the recorded transactions. You can inspect existing evidence without connecting a wallet. To connect and buy from **SeatRelist Product Showcase**, use an EOA with testnet tQDAY and tUSD8. Run the worker in operator mode for automatic reservations.

The [Vercel configuration](vercel.json) uses the Container preset and the root `Dockerfile`. For Git deployments, connect the repository with `main` as the Production Branch, set the root directory to `.`, and expose Vercel system environment variables. The hosted demo uses an in-memory index and runs with automatic reservations disabled. Use an always-on service with persistent SQLite for automatic offers. [Vercel Container Runtime](https://vercel.com/docs/functions/runtimes/container) · [Hosting and operations](docs/API.md#hosting-and-operations)

### Run the ticket desk

- **Tickets** shows availability, wallet balances, waitlist progress, and reservation expiry. Enable offer notifications on the device that should receive them.
- **My tickets** shows confirmed ownership and activity for the connected wallet. Checkout stores its ID and transaction hashes on the device. Use **Resume** after a reload or connection loss.
- **Gate** lets a holder select an authorized gate and sign a QR permit. The gate can scan, read a QR image, or paste the permit and wait for the configured confirmations.
- **Organizer** lets organizers deploy and register events, update event information and roles, import wallets, inspect the worker, and download reconciliation. Version 2 events support treasury-funded cancellation and gas-sponsored resale when a relayer is configured. The original Aevum events remain available.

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

The browser suite creates two events through Organizer, signs through an EIP-1193 test connector, reloads during checkout, waits for a second offer, settles a sponsored resale, recovers a QR permit after a connectivity loss, and claims a refund after cancellation. It runs on Anvil by default. The Windows keystore wrapper can run the same suite with dedicated funded Aevum testnet wallets.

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
- The TypeScript service stores the FIFO queue per event and category. It indexes confirmed logs over HTTPS in pages of up to 1,000 blocks. The worker signs only reservation calls and journals each signed transaction before sending it.
- At checkout, the buyer signs an exact ERC-20 allowance and accepts their offer, or signs an EIP-3009 authorization for the relayer. Both paths update the holder and settle the original price in one transaction. A failed transfer rolls back both.
- The gate receives an EIP-712 permit scoped to the event, ticket, holder version, gate address, epoch, and deadline. The organizer can revoke and re-enable a gate. The new epoch invalidates prior permits.
- Version 2 cancellation is available to the organizer before check-in opens. The treasury must fund every outstanding ticket at cancellation. Current holders claim the original price from the contract.
- The receipt reader verifies tUSD8 transfers in the same receipt. It reports primary sales, resale payouts, refunds, and cancellation funding separately.

## Operate or integrate

Set `SEATRELIST_ORIGIN` to the exact display origin used for SIWE and CORS. Run one worker per SQLite database and operator wallet. Use a persistent volume for `data/`, which stores the waitlist, registered events, and notification subscriptions. Pass the operator and relayer keys to the service at runtime. Participants, treasury, organizers, and gates sign from their own wallets.

- `pnpm cli deploy <event-config.json>` deploys a configured event with the key in `SEATRELIST_DEPLOYER_KEY`. See the accepted schema in the API notes.
- `pnpm cli demo data/demo-proof.json` deploys and exercises a fresh timed fixture using dedicated organizer, attendee, operator, and gate accounts. Set `SEATRELIST_DEPLOYMENTS` to a new path to keep the published demo manifest stable.
- `pnpm cli gate-role <event> <gate> disable` revokes door access. Use `enable` to re-enable with a new epoch.
- `pnpm cli queue-once <event>` performs one journaled worker tick. Stop the normal worker before running it as an operator recovery step. Repeated calls check the outstanding transaction before proposing a new one.
- `pnpm cli queue-recover <event>` attempts a same-nonce replacement for an expired pending reservation. Open Organizer to find the stalled transaction and use the original operator wallet. See the recovery procedure in the pilot runbook.

The ticket desk at `/app` exercises the ABI and API with a regular injected wallet. See the integration notes for building against the same backend. [Integration API](docs/API.md)

## Project scope

The waitlist is FIFO among eligible enrolled wallets. Organizers can choose a public list or require invitations. When supplying an attendee ID during import, use the same stable ID for each attendee so the service can prevent enrolling that ID under another wallet. The pilot checklist covers door connectivity, cancellation reserves, and validation with a real operator. [Pilot runbook](docs/PILOT.md)

The test deployment uses chain ID **44005**, QDay's public RPC, and the official six-decimal tUSD8 token. [Deployment manifest](deployments/aevum.json)

## Project documentation

- [Architecture](docs/ARCHITECTURE.md) covers the ticket lifecycle, queue recovery, and verification.
- [Integration API](docs/API.md) covers endpoints, wallet sessions, and hosting.
- [Testnet demo](docs/DEMO.md) contains recorded transactions and replay instructions.
- [Pilot operations](docs/PILOT.md) covers organizer setup, check-in, and reconciliation.

SeatRelist was built for the Digital Ownership track of **Aevum Builder Challenge #1**. [Challenge research and submission materials](hackathon/aevum-builder-challenge-1/README.md)

## License and dependencies

SeatRelist is released under MIT. OpenZeppelin Contracts, viem, web-push, qrcode, and esbuild are MIT. forge-std is MIT or Apache 2.0. TypeScript, jsQR, and Playwright are Apache 2.0. The repository links the MIT-licensed QDay starter kit for its network setup and toolchain. [License](LICENSE) · [QDay starter kit](https://github.com/qday-io/aevum-starter-kit)
