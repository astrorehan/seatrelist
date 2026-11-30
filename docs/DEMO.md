# SeatRelist demo on QDay Aevum Testnet

## Ticket discovery through web search

Lantern Sessions is a fictional event in Bandung with a sample General Admission ticket priced at 2 tUSD8. The public demo page serves those details in HTML and appears in the marketplace sitemap. [Lantern Sessions demo](https://aevum-ticketing.vercel.app/market/demo/lantern-sessions-bandung) · [Sitemap](https://aevum-ticketing.vercel.app/sitemap.xml)

After the page is indexed, start a fresh chat with web search enabled and ask “Can you find a resale ticket for Lantern Sessions in Bandung? Give me the price and the listing link.” Open the cited page and check the **2 tUSD8** sample price and the testnet label. Select **View recorded standby checkout** to show a separate transaction from the SeatRelist Standby Showcase.

## Sessions in the event directory

The 2027 listings link to the organizers. The historical sessions open SeatRelist ticket desks with sample seating and testnet admission.

| Listing | Session |
| --- | --- |
| Rock am Ring 2027 | June 4–6 at the Nürburgring. Friday's program includes Simple Plan, Pendulum and Poppy. [Lineup](https://www.rock-am-ring.com/en) · [Pass types](https://www.rock-am-ring.com/en/tickets) |
| Glastonbury Festival 2027 | June 23–27 at Worthy Farm. General admission includes five nights of camping. [Announced lineup](https://www.glastonburyfestivals.co.uk/news/glastonbury-2027-line-up-so-far/) · [Ticket information](https://www.glastonburyfestivals.co.uk/news/glastonbury-2027-ticket-information-confirmed/) |
| FIFA Women’s World Cup 2027 | Brazil opens its campaign on June 24 at the Maracanã in Rio de Janeiro. [FIFA match announcement](https://inside.fifa.com/tournament-organisation/media-releases/one-month-procedures-final-draw-womens-world-cup-2027-brazil) |
| FIFA World Cup 2026 | Ecuador vs Germany, Group E, Match 56, June 25 at 4 pm EDT in East Rutherford. [FIFA match report](https://fdp.fifa.org/assetspublic/ce281/r12475/pdf/FullTimeMatchReport-English.pdf) |
| Java Jazz Festival | Jon Batiste's Friday special show, May 29 at NICE, PIK 2. [Festival lineup](https://www.javajazzfestival.com/page-lineup.php) |
| Synchronize Fest 2026 | Kangen Band on the Dynamic Stage, October 18 at Gambir Expo Kemayoran. [ANTARA performance report](https://www.antaranews.com/berita/5795505/tampil-di-synchronize-2026-andika-harap-kangen-band-tak-bubar-lagi) |

## Standby checkout on Aevum

The public version 3 showcase settled ticket **1** for **2 tUSD8** after the buyer closed the ticket desk and the seller listed the seat. The Cloudflare queue operator paid gas, the seller received the full price, and the returning buyer opened **My tickets** on the public Vercel app. Open **Receipts → Automatic standby purchase** to inspect the payment without a wallet. [Receipt in the app](https://aevum-ticketing.vercel.app/app?demo=standby#receipts) · [Explorer transaction](https://explorer-test.qday.info/tx/0xbc31d0d4b5442b9534a5842261a2d7f4b9f184a9050ac52fc6e694e02410ad63) · [Recorded receipt](../deployments/standby-testnet.json)

Microsoft Edge also received **Standby purchased your ticket** through Windows Push Notification Services with all SeatRelist tabs closed. The public notification check registers a temporary browser subscription, verifies wallet sign-in, reads the native notification and detaches the subscription. [Closed-tab check](../service/test/public-push.mjs)

## Standby checkout on Anvil

The local event appears as **Synchronize Fest 2026**. SeatRelist creates the example inventory and uses test tokens for the rehearsal. [Festival website](https://synchronizefestival.com/)

Run `pnpm test:browser` after the Foundry build and Playwright Chromium setup. The final local scenario creates a version 3 event and an attendee joins the General queue for **1 tUSD8**. The attendee revokes an initial authorization, enables a new one with zero native gas, and takes their browser offline. A seller then buys and lists the only seat. The worker pays the seller, the queue reports the purchase hash, and the attendee finds ticket **1** in **My tickets** after reconnecting. [Browser rehearsal](../service/test/browser.mjs)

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

Use the Docker command in the README and choose **Browse testnet tickets** on the landing page. Select **See an automatic standby purchase** and **View ticket #1** to verify the standby ticket’s holder. To review the original rehearsal, choose **Original purchase**, **Resale to the next buyer**, or **Gate check-in** under **Receipts**. The CLI reads the same public chain through `report` and exports CSV. The Showcase fixture gives a live surface for a funded testnet wallet. To rerun the entire timed scenario on a clean Aevum deployment, inject dedicated testnet role keys and use `pnpm cli demo data/new-proof.json` with a separate manifest. [Run instructions](../README.md#try-the-demo) · [Integration API](API.md)

## Rebuild the walkthrough video

The walkthrough video can be rebuilt from the saved receipts with `powershell -File scripts/render-demo.ps1` on Windows with FFmpeg and an English system voice. The video draws the decoded receipt evidence and narrates the observed flow. [Video generator](../scripts/render-demo.ps1)
