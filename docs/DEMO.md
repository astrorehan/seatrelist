# SeatRelist demo on QDay Aevum Testnet

## Try Aevum Open House

On 2 December, SeatRelist Concierge filled entry #1 in block **4,655,398**. One transaction allocated the seat, paid the seller **0.01 tUSD8** and transferred ticket #1. The buyer signed the queued payment and closed the desk. Its native balance was zero before and after settlement. Select **Verify** on the receipt to inspect the signed agent request. [Public receipt](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Transaction](https://explorer-test.qday.info/tx/0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284) · [Machine-readable evidence](../deployments/judge-purchase.json)

Open the Standby category with a wallet holding 0.01 test tUSD8. Join the on-chain waitlist, select **Allow auto-buy for one ticket**, and close the desk after it confirms. The demo seller supplies 12 prepaid return listings. The worker publishes the next signed seller listing when someone is waiting with an active order and no seat is available. The standard contract and queue worker then allocate the ticket in FIFO order. The attendee sees the seller payment and ticket in **My tickets**. The desk displays the number of prepaid listings remaining. Attendees can continue to return their own tickets after the initial inventory sells. [Standby desk](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets)

Choose **Returned seats** for a manual offer from six tickets listed at launch, or **General** for gas-sponsored primary checkout. Primary sales run through 21 December and resale through 22 December at 23:59 WIB. The event has its own funded queue operator. The hosted demonstration seller can broadcast only the twelve pre-signed listings for this event. Its key stays with the deployer. [Manual offers](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=2#tickets) · [General admission](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=3#tickets)

## Agent Checkout

**Your AI agent buys. You authorize. Anyone can verify.** Agent #1, SeatRelist Concierge, is registered on Aevum Testnet. Its owner and operator are `0xf9e4E2561DDb689da07D897Fa1fed9b73f078E9c`. [Registry deployment](https://explorer-test.qday.info/tx/0xc70a7bddb03068b92b93c6f44e1a7d916cbd4049b2f9f8800587ecad2c9bce45) · [Registration receipt](https://explorer-test.qday.info/tx/0xf5cd65efbad3aa735f92ad6a2522e73973379d1c015a06f6829a2098f3cee4d3) · [Agent token](https://explorer-test.qday.info/token/0xAc4634407B3B5176BA02b0867cBBD3FEa482CD37/instance/1) · [Deployment proof](../deployments/agent-registry.json)

On Aevum chain 44005, **Agent Checkout Rehearsal** sold its only General ticket for **0.10 tUSD8**. The holder listed ticket #1, the buyer signed the sponsored on-chain waitlist join and the one-ticket authorization bound to SeatRelist Concierge, and the hosted queue worker completed the purchase. The seller received 0.10 tUSD8 and the buyer’s tQDAY balance stayed unchanged. The two purchases totaled 0.20 tUSD8 with a 0% service fee. [Source-verified event](https://explorer-test.qday.info/address/0xe0930c0895C0877e364Eb78D1F76091Ef59102f8?tab=contract) · [Seller listing](https://explorer-test.qday.info/tx/0xe078ba15399f59799aa644cd345816eda9548bfcab0e884951aad95b16175547) · [Waitlist join](https://explorer-test.qday.info/tx/0x84b7f0a2ce29f4826dd5ed9a65d5874e369a4272506c28477f5283b1417715ad) · [Purchase transaction](https://explorer-test.qday.info/tx/0xd23b94b6fab305716b53f2876486219ef3506d9351f4c8c2d9854c8f66d5e044) · [Proof JSON](../deployments/agent-checkout-testnet.json)

Open the hosted receipt and select **Verify** beside **Verified agent** to inspect the order reference, registry and signed request without connecting a wallet. [Hosted receipt](https://www.seatrelist.xyz/app?receipt=0xd23b94b6fab305716b53f2876486219ef3506d9351f4c8c2d9854c8f66d5e044&receipt-event=0xe0930c0895C0877e364Eb78D1F76091Ef59102f8#receipts)

Run `forge build` and `pnpm test:browser` for the complete V5 purchase on Anvil. The agent signs an MCP request, the buyer reviews and authorizes one ticket, and a seller lists a seat. The worker fills the order while the buyer is offline and pays the seller 1 tUSD8. **My tickets** and the purchase receipt show **Verified agent**. Set `SEATRELIST_BROWSER_PROOF` to a file in an existing directory to save the listing and fill receipts. [Browser rehearsal](../service/test/browser.mjs) · [Third-party integration](API.md#agent-checkout)

## Self-serve ticket return replay

Open **Find events → Start ticket return replay** in the public ticket desk. Join as buyer 1 and buyer 2, return the only General ticket as its seller, advance past the first offer’s expiry, accept the second offer, and verify the new holder at the gate. **Start over** resets the journey. The replay needs no wallet and uses a browser-controlled clock. It works even when the live event registry is unavailable. [Open the replay](https://www.seatrelist.xyz/app#replay)

The joins and time controls are replayed in your browser. The evidence links point to the original Aevum purchase, listing, two reservations, seller payout, and check-in. That event used a service-managed waitlist. Its receipts show the order of reservations. Version 5 adds on-chain evidence for queue membership and allocation on new events. **Browse live testnet events** returns to the separate event directory, including Lantern Sessions. [Saved evidence](../deployments/proof.json) · [Version 5 verification](ARCHITECTURE.md#queue-allocation-and-recovery)

## Standby checkout on Aevum

The public version 3 showcase settled ticket **1** for **2 tUSD8** after the buyer closed the ticket desk and the seller listed the seat. The Cloudflare queue operator paid gas, the seller received the full price, and the returning buyer opened **My tickets** on the public Vercel app. Open **Receipts → Automatic standby purchase** to inspect the payment without a wallet. [Receipt in the app](https://www.seatrelist.xyz/app?demo=standby#receipts) · [Explorer transaction](https://explorer-test.qday.info/tx/0xbc31d0d4b5442b9534a5842261a2d7f4b9f184a9050ac52fc6e694e02410ad63) · [Recorded receipt](../deployments/standby-testnet.json)

Microsoft Edge also received **Standby purchased your ticket** through Windows Push Notification Services with all SeatRelist tabs closed. The public notification check registers a temporary browser subscription, verifies wallet sign-in, reads the native notification and detaches the subscription. [Closed-tab check](../service/test/public-push.mjs)

## Version 5 escrow on Aevum

On 1 December 2026, `pnpm cli escrow-demo` deployed three source-verified events using the V5 build with on-chain FIFO and official tUSD8. The release and refund rehearsals used `SEATRELIST_ESCROW_DEMO_PRICE=0.5`. The release rehearsal charges 1% on primary proceeds. Builders Night and the refund rehearsal have a 0% fee. The organizer, treasury, buyers, gate and relayer used separate test wallets. [Machine-readable proof](../deployments/escrow-testnet.json) · [Deployed source](https://github.com/astrorehan/seatrelist/tree/233fb0cc76219d9124c84baeb186ff628282c4ab/contracts/src)

| Step | Aevum result |
| --- | --- |
| Gas-free primary purchase | The buyer signed one 0.50 tUSD8 authorization. The relayer sent the transaction and paid gas, the buyer's tQDAY balance did not change, and the payment went to the event contract. [Receipt](https://explorer-test.qday.info/tx/0xcdb8beab9c923d61803b062107d79735c7bf69b585eb336caded64b5133eb514) |
| Ticket token | Ticket #1 is an ERC-721 token owned by the buyer. It reports ERC-721 and ERC-5192 support, is locked, and `transferFrom` reverts with `TicketLocked`. Its metadata is on chain. [Token on the explorer](https://explorer-test.qday.info/token/0xEA138dB6Bb65663Eba279797512e36F99a17AA68/instance/1) |
| Wallet-paid purchase and import deposit | A second buyer paid from their own wallet. The organizer imported a replacement ticket and deposited its 0.50 tUSD8 face value. The contract then held 1.50 tUSD8. [Purchase](https://explorer-test.qday.info/tx/0x1056aa1381398ff9a5b4aeddac3bd29f88d1d300a8a610968847fa9c3bbb2724) · [Import](https://explorer-test.qday.info/tx/0xa1211e0ca2b96e65ad8eec946dc8d41f9cfdbb9ed087fc3f7cf0fa469a14efdb) |
| Early release refused | Before check-in opened, `releaseProceeds` reverted with `ReleaseTooEarly`. |
| Check-in and release | The gate admitted the gas-free buyer. A wallet with no role then released 1.50 tUSD8. The treasury received 1.49 and the fee recipient received 0.01, which is 1% of the 1.00 tUSD8 in ticket sales. The import deposit carried no fee. [Check-in](https://explorer-test.qday.info/tx/0xf434ba0ccba51a874e4365d04688f348caf7c9b1546dfd64605b3cd504c3d190) · [Release](https://explorer-test.qday.info/tx/0xdb5c7e50fbcda0ea4ad8c8bb00d971732cf3f0595180df2f5425a1856ddad05d) |
| Refund from escrow | On a second event, a holder bought a ticket and the organizer cancelled. The treasury had approved nothing and moved no funds. The holder claimed 0.50 tUSD8 from the contract. [Cancellation](https://explorer-test.qday.info/tx/0xca5284fd3f85b01c8d5bcf92f6e7e2a37cf5d332808efe2b3b7c0c041697957f) · [Refund](https://explorer-test.qday.info/tx/0x130aa87f0fd24af8dc05d434cd7fa1a0bb79a7ba188db33cc3cf22598ef7cc46) |

**Builders Night** stays on sale until 12 December 2026. General admission costs 1 tUSD8 with a 0% service fee. With tUSD8 and no tQDAY, open it on the hosted desk and select **Buy ticket · no gas needed**. [Open Builders Night](https://www.seatrelist.xyz/app?event=0xD7E99268dBE27b116a851b6149814D4121E0007b&tier=1#tickets) · [Contract](https://explorer-test.qday.info/address/0xD7E99268dBE27b116a851b6149814D4121E0007b?tab=contract)

## Two-minute screencast

The 2:39 screen recording follows a real MCP client, the SeatRelist desk, and a local Anvil signing wallet. The buyer leaves checkout before the seller lists the seat. The film then opens the separate public Aevum receipt. Captions carry the narration. [Watch the screencast](../service/public/assets/standby-checkout.mp4)

| Time | Builder voiceover cue |
| --- | --- |
| 0:00–0:22 | “A ticket comes back on sale while the next fan is offline. They want one General ticket and have a two-token budget. How can they buy it without giving an agent unrestricted access to their wallet?” |
| 0:22–0:50 | “The agent reads the category price from the contract and joins the waitlist for the signed-in buyer. It prepares a request. The review link takes the buyer to the same event, category, price limit and deadline.” |
| 0:50–1:09 | “This test wallet shows exactly 2 tUSD8 for one ticket. I sign once. I can revoke this permission before it is used.” |
| 1:09–1:46 | “I’m leaving the desk. A holder now lists the seat. The worker pays gas. Here is the local receipt showing the seller’s payout and the new holder.” |
| 1:46–2:15 | “This is a separate purchase recorded on QDay Aevum Testnet. At block 4,420,007, the seller received 2 tUSD8 and ticket number one moved to the buyer in the same transaction.” |
| 2:15–2:39 | “An earlier manual offer expired without a charge. And if I reduce the agent’s budget by a single base unit, the tool rejects the request before a wallet signature.” |

## Standby checkout on Anvil

The local event is **Night Garden Sessions**, a fictional rehearsal fixture.

Run `pnpm test:browser` after the Foundry build and Playwright Chromium setup. The final local scenario creates a version 5 event. The first holder buys the only General seat with gas-free checkout: they sign one tUSD8 authorization and the relayer pays gas. An MCP client prepares a General ticket request for **1 tUSD8** and hands it to the buyer to sign the on-chain join and standby payment permission. The attendee revokes an initial authorization, enables a new one with zero native gas, and takes their browser offline. The existing holder then lists the only seat. The worker pays the seller, the queue reports the purchase hash, and the attendee finds ticket **1** in **My tickets** after reconnecting. [Browser rehearsal](../service/test/browser.mjs)

Run `pnpm test` to see the worker give an unfunded buyer a manual offer and recover a later standby settlement after a restart. Run `forge test --fork-url aevum --match-test testOfficialTokenStandbyWithoutAllowance` to exercise a standby payment against the official tUSD8 contract on a local fork.

## Version 2 browser rehearsal

On 28 November 2026, the browser suite used dedicated test wallets with the official tUSD8 token on chain **44005**. It registered two events through Organizer, interrupted a primary purchase after broadcast, advanced the waitlist after expiry, settled resale through a separate relayer, and submitted a QR permit after restoring network access. It exercised cancellation and refund on a second event. [Browser suite](../service/test/browser.mjs) · [Machine-readable receipts](../deployments/product-testnet.json)

| Step | Aevum result |
| --- | --- |
| Recovered primary purchase | The wallet resumed the same purchase after reload and issued one ticket. [Receipt](https://explorer-test.qday.info/tx/0x44271d780125f5eaf6cc052d6a3014cd387da451c7acbca5c04ab5a6323ab073) |
| Automatic reassignment | The worker reserved the listing for the next wallet **3 s** after expiry, measured using block timestamps. [First offer](https://explorer-test.qday.info/tx/0x1de3f43b6f3a57172f69bb6870e4fcd90e1fdb208fc77378aa8dcdb8e470e35b) · [Second offer](https://explorer-test.qday.info/tx/0x26e6f9c05318d171cc5f0a1c1bb497652085d7b0aa65c302bd126d7e579fd719) |
| Sponsored payout | The relayer paid gas. Two tUSD8 transfers in the same receipt settled **1 tUSD8** from the new holder to the seller, and ownership moved once. [Resale receipt](https://explorer-test.qday.info/tx/0x8f0dc9005e94d6642a67157ff4beaad1c7a24f23d2b990df6636697b2c0e9473) |
| Door recovery | The old holder's permit was rejected. A gate read a QR image during a simulated outage. After reconnection two gates attempted entry, and one check-in confirmed. The browser measured **3.47 s** from submission to confirmed entry in that rehearsal. [Check-in receipt](https://explorer-test.qday.info/tx/0xf75e53bce0617787a74c6466ea89496e5fdb994ad50c247844f8316497c021f9) |
| Funded cancellation | The treasury funded a **1 tUSD8** refund on the second event, then the current holder claimed it through My tickets. [Cancellation funding](https://explorer-test.qday.info/tx/0xe6bb1df5edc4d96a3990f31dcb1cfcf285ed8cd7e135dc7dad4804562852ec76) · [Refund receipt](https://explorer-test.qday.info/tx/0xfa3a53ff5c7180bbb683947810257000c3cdea9369264d3c9e7664c84ca54b25) |

The active **SeatRelist Product Showcase** uses the same version 2 contract and keeps its sale window open longer. The browser suite provisions shorter event windows for a full rehearsal. [Showcase contract](https://explorer-test.qday.info/address/0x807827A9e6F9fFd52184862397c18B1190d35873?tab=contract) · [Rehearsal instructions](../README.md#reproduce-and-test-locally)

## Original contract rehearsal

SeatRelist completed a primary purchase, two waitlist reservations, a direct resale, and one check-in in ticket category **General**. The run used the official six-decimal tUSD8 token on chain **44005**. The raw data includes the public roles, exact base-unit transfers and matched receipt events. [Machine-readable proof](../deployments/proof.json) · [Official tUSD8 token](https://explorer-test.qday.info/token/0x456569838f1d43009A91ebA4263147Afd7233483)

## Deployments

| Event | Evidence |
| --- | --- |
| SeatRelist Aevum Demo | Completed General ticket run. General costs 2 tUSD8 and has one seat. Supporter costs 3 tUSD8 and has two seats. [Verified contract](https://explorer-test.qday.info/address/0x8f21B4E677Ed0d48d086750117e21930964bca04?tab=contract) |
| SeatRelist Showcase | Separate event state and the same two categories. The organizer exercised the backup gate's revocation and re-enablement and its role epoch moved from 1 to 3. [Verified contract](https://explorer-test.qday.info/address/0x8580b0f4E89319aC0B3C1AE2f4eDF57E6ee99042?tab=contract) · [Revoke](https://explorer-test.qday.info/tx/0xbad7c1f98c2a2c8215192c85b381fc0caeeeb0953e37d002dacd9c0fd43b01da) · [Re-enable](https://explorer-test.qday.info/tx/0x703624f3fa5c6316e036f92fc9112809c9567d788d7c6c4b2b372b524cc69c0d) |

The manifest records the deployment block, transaction hash and encoded constructor parameters. The deployed source was compiled from commit `b6ac9511c173ed72ffbee424d8ff5f2ebe949019` with Solidity 0.8.28, Shanghai and 200 optimizer runs. [Exact manifest](../deployments/aevum.json)

## Recorded flow

| Step | Evidence |
| --- | --- |
| Initial sale | A pays the organizer 2 tUSD8 and receives ticket **1**. [Primary purchase](https://explorer-test.qday.info/tx/0xf0898d27cc0b3e3f77d0643398b79b554fdaa089f6dc9a6f95c483a2a6ee0993) |
| Seller opts in | A lists the ticket and still holds it. [Listing](https://explorer-test.qday.info/tx/0x530034de44f6ada4b693407e0b0a975b277bda55b342e7778bd70db544e2320b) |
| First reservation | The worker offers the ticket to B. The worker restarts from its SQLite journal. The offer expires, B's attempt returns `OfferUnavailable` in simulation, and B's tUSD8 balance is unchanged. [Offer 1](https://explorer-test.qday.info/tx/0xf3efe3a26349f6ceba702ef2040e2d1c60bc9e930f02f0c6e098a1922dffc12e) |
| Next in line | The worker reserves the same listing for C without a new signature from A. [Offer 2](https://explorer-test.qday.info/tx/0x224c3bafae696867686046508f85b34aa70f1e5531d426eef5eb102fdd3ab391) |
| Resale | `Transfer` sends 2,000,000 tUSD8 base units from C to A. `TicketResold` in the same receipt records C and holder version 2. A repeated checkout returns `OfferUnavailable` in simulation. [Atomic resale](https://explorer-test.qday.info/tx/0x71e1eca6dec42012390f59a22382b0e0e369377f340d54d23ea6279e596c390d) |
| Entry | A's old signature returns `InvalidCheckInPermit` in simulation. C's signature succeeds. A second check-in returns `AlreadyCheckedIn` in simulation. [Check-in receipt](https://explorer-test.qday.info/tx/0x717188d6e12afb861bf6ea33f792356787f1d34f89ee13230cad5411b292db0f) |

For the two ticket payments, the total moves are A **−2 + 2**, B **0**, C **−2**, and the organizer treasury **+2** tUSD8. The contract holds zero from this flow. Faucet funding and tQDAY gas appear in their own transactions. Offers are recorded on chain with an expiry timestamp. Rejection cases were run as simulations, so the proof records their return reasons.

## Replay

Use the Docker command in the README and choose **View standby receipt** in the recorded demo section. Select **View ticket #1** to verify the standby ticket’s holder. To review the original rehearsal, choose **Original purchase**, **Resale to the next buyer**, or **Gate check-in** under **Receipts**. The CLI reads the same public chain through `report` and exports CSV. The Showcase fixture gives a live surface for a funded testnet wallet. To rerun the entire timed scenario on a clean Aevum deployment, inject dedicated testnet role keys and use `pnpm cli demo data/new-proof.json` with a separate manifest. [Run instructions](../README.md#try-the-demo) · [Integration API](API.md)

## Other discovery examples

Find events opens registered SeatRelist ticket desks. Harbor Cup, Lantern Jazz Night and Night Garden Sessions use fictional inventory and test tokens.

## Rebuild the walkthrough video

The walkthrough video can be rebuilt from the saved receipts with `powershell -File scripts/render-demo.ps1` on Windows with FFmpeg and an English system voice. The video draws the decoded receipt evidence and narrates the observed flow. [Video generator](../scripts/render-demo.ps1)
