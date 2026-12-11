# Judging SeatRelist

<a id="2-check-the-claims-no-wallet-needed"></a>

## 1. Check the claims, no wallet needed

[Verify a recorded resale · Aevum Testnet V6 · no wallet needed](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Aevum explorer](https://explorer-test.qday.info/tx/0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284) · [Saved agent proof](https://raw.githubusercontent.com/astrorehan/seatrelist/36a50c31250f97b020b7fb6dc1bb1221ad2f26dd/deployments/judge-purchase.json)

See who got the seat and who got paid. In Aevum Testnet block 4,655,398, entry #1 received ticket #1 and the seller received 0.01 test tUSD8. Select **Verify** to inspect the agent’s signed request. Use the saved request and public Aevum data to verify the agent signer, the fan’s separate payment permission, and the settlement.

If the receipt page is unavailable, open the Aevum transaction to see the seller payment and ticket transfer. For a guided example of a manual return and check-in, open the recorded V1 replay. [Replay a ticket return · recorded V1](https://www.seatrelist.xyz/app#replay)

The V6 resale evidence comes from Aevum Open House on QDay Aevum Testnet (chain 44005). The event contract is source-verified and pays in the official six-decimal tUSD8. [V6 contract](https://explorer-test.qday.info/address/0x22feee1148EBC4eC9727060649adF1711d04ECC3?tab=contract) · [Official tUSD8](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483)

| Claim | What you should see | Proof |
| --- | --- | --- |
| **Price and payee** | **Organizer-funded demo ticket.** In the recorded V6 resale, the buyer paid 0.01 test tUSD8 and the seller received 0.01. The organizer funded this demo ticket in the import batch. The seller covered the listing’s network fee, and the queue operator covered settlement gas. SeatRelist takes no resale fee. | [Import receipt](https://explorer-test.qday.info/tx/0xc3c0abd16b339c27ab3077e526820ad7eee1dad0eab8317a1f3bcbd56b9006ab) · [Resale #2](https://explorer-test.qday.info/tx/0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7) · [Seller listing](https://explorer-test.qday.info/tx/0x396fff571530172bb6b3b0d39bbb06629fcebca55c0e37e52d96d7412765ad78) · [Withdrawal rules](contracts/src/SeatRelist.sol#L668) |
| **Sponsored settlement** | The buyer paid zero gas in this standby fill. In block 4,692,384, the queue operator `0x2393…bf69` sent the purchase. Ticket #2 went to `0x3176…dc17`, which held 0 tQDAY before and after the fill and had a nonce of 0 at that block. | [Hosted receipt #2](https://www.seatrelist.xyz/app?receipt=0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Buyer on the explorer](https://explorer-test.qday.info/address/0x3176D28e6e62c17a76ebd997001AAf661fF1dc17) |
| **Queue eligibility and order** | The contract allocates each listing to the earliest confirmed entry eligible for it. The recorded V6 join and settlement link entry #2 to ticket #2. The contract test checks ordering with two eligible buyers waiting. The organizer can require invitations for new queue entries and resale offers. A buyer with an active offer keeps its deadline. | [Join #2](https://explorer-test.qday.info/tx/0x7a6feeddfa5656f7863d551e1f23559a8e6c4d5649ac9d27fc78852f19b28307) · [Fill #2](https://explorer-test.qday.info/tx/0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7) · [Priority test](contracts/test/SeatRelist.t.sol#L741) · [Invitation test](contracts/test/SeatRelist.t.sol#L772) |
| **Scoped payment and revocation** | The buyer signs an EIP-3009 `ReceiveWithAuthorization` for one ticket in one category, payable to the event contract. Turn off auto-buy and keep your place. Once the revocation confirms, the old permission can’t pay. When your entry is next and eligible, you can still get an offer with time to buy manually. | [Revocation preserves entry and position](service/test/event-recovery.test.ts#L118) · [Contract rejects skipping an eligible entry](contracts/test/SeatRelist.t.sol#L741) · [Standby checkout terms](docs/API.md#standby-checkout) |
| **Agent Checkout** | SeatRelist Concierge (Agent #1) signed the request. The buyer’s payment authorization is bound to the agent request and waitlist entry. Expand Verify to see the signed request and the registry block used to confirm the signing key. Match `orderRef` to the saved proof and the fill. | [Check this allocation](#check-this-allocation) · [Agent #1 token](https://explorer-test.qday.info/token/0xAc4634407B3B5176BA02b0867cBBD3FEa482CD37/instance/1) |
| **Escrow and refunds** | Standby funds stay in the buyer’s wallet until their resale settles. On Aevum Testnet, V6 holds primary payments and import backing in escrow. If the organizer cancels on chain before the first admission and before check-in closes, any wallet can submit a claim that pays face value to the current holder. At block 5,360,487, the V6 escrow held 0.19 test tUSD8, including 0.18 in import backing and 0.01 in primary payments. For a change of date, check the organizer’s instructions for admission and refunds. | [V6 primary payment to escrow](https://explorer-test.qday.info/tx/0x95721c9675498b9ac45e12b7f962d292246c5b71e120c7f15e086d587c0a8db5) · [V5 confirmed refund from escrow](https://explorer-test.qday.info/tx/0x130aa87f0fd24af8dc05d434cd7fa1a0bb79a7ba188db33cc3cf22598ef7cc46) · [Escrow snapshot block](https://explorer-test.qday.info/block/5360487) |
| **Holder rights and locked transfers** | V6 locks direct wallet transfers. In this recorded resale, the seller received 0.01 test tUSD8 and the buyer became the holder of the same ticket ID. The current holder can sign for entry during check-in and receives the face-value refund if a confirmed cancellation is followed by a claim. In the receipt, **Ticket now held by** (labeled **Ticket moved** in the updated desk) identifies the buyer of ticket #1. | [V6 resale receipt](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Old-pass rejection test](contracts/test/SeatRelist.t.sol#L864) |
| **Organizer control** | V6 records the holder and confirmed waitlist entries on Aevum. The organizer can replace the queue operator and authorize a different gate on the same event contract. | [Read contract](https://explorer-test.qday.info/address/0x22feee1148EBC4eC9727060649adF1711d04ECC3?tab=read_contract) · [Roles and permissions](README.md#roles-and-permissions) |
| **Gate check-in** | V6 confirms one check-in using a valid pass from the current ticket holder. Venue staff apply the event’s ID and entry rules before they confirm check-in. | [V6 gate permits](docs/ARCHITECTURE.md#gate-permits) · [Recorded V2 check-in](https://explorer-test.qday.info/tx/0xf75e53bce0617787a74c6466ea89496e5fdb994ad50c247844f8316497c021f9) |

### Follow one ticket from purchase to check-in

In this Aevum V2 rehearsal, the first buyer resumed their original purchase after reloading. They paid 1 test tUSD8 to the treasury and later got the same amount from the replacement buyer, who then checked in with ticket #1. [Primary purchase](https://explorer-test.qday.info/tx/0x44271d780125f5eaf6cc052d6a3014cd387da451c7acbca5c04ab5a6323ab073) · [Resale payout](https://explorer-test.qday.info/tx/0x8f0dc9005e94d6642a67157ff4beaad1c7a24f23d2b990df6636697b2c0e9473) · [Gate check-in](https://explorer-test.qday.info/tx/0xf75e53bce0617787a74c6466ea89496e5fdb994ad50c247844f8316497c021f9) · [Recorded Aevum V2 rehearsal](https://github.com/astrorehan/seatrelist/blob/15d587ff367f7afc8c1ae0650d0427eb5b226df5/docs/DEMO.md#version-2-browser-rehearsal)

### Check this allocation

The V6 queue was public in this run. Match the buyer, category and entry in `WaitlistJoined` to `WaitlistOfferAllocated` in the settlement. [Confirmed join #1 · block 4,655,374](https://explorer-test.qday.info/tx/0x0538894a3f7bbec4538658dc52e647798897adef7fccd96ff6f2c8a882c410e8) · [V6 settlement](https://explorer-test.qday.info/tx/0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284) · [Saved agent proof](https://raw.githubusercontent.com/astrorehan/seatrelist/36a50c31250f97b020b7fb6dc1bb1221ad2f26dd/deployments/judge-purchase.json)

| Step | What to verify for ticket #1 |
| --- | --- |
| Agent request | **Verify** shows the signing key registered for SeatRelist Concierge at block 4,655,365. The request scoped the buyer and category to a maximum of 0.01 test tUSD8 and expired on 2 December at 11:13:25 WIB. |
| Buyer permission | The signed tUSD8 payment authorizes exactly 0.01 test tUSD8. Its nonce is bound to `orderRef` and confirmed entry #1. The token records that nonce as used in the fill. |
| Entry selection | At block 4,655,397, `nextWaitlistBuyer(1)` returned entry #1 as the next eligible entry. The fill records that entry and the same `orderRef`. |
| Settlement | Block 4,655,398 shows the payout to the seller and transfer of ticket #1 to the buyer as holder version 2. The queue operator paid the network fee. |

The other source-verified events, with what each one demonstrates, are listed in the [deployed contracts table](README.md#deployed-contracts).

<a id="1-watch-the-run-60-seconds"></a>

## 2. Watch the run (60 seconds)

The run was recorded live on QDay Aevum Testnet on 2 December 2026. A fresh wallet with 0.1 tUSD8 and 0 tQDAY joins the queue and signs one permission. Eight seconds after a demo seller lists a returned seat, the queue operator buys it for the wallet. The film ends on an agent purchase checked with **Verify**. [60-second video on X](https://x.com/astrorehan_/status/2128424740704723297)

The 2:17 film shows the permission prompt field by field, the wallet before and after, the agent receipt with **Verify**, and the explorer view of one transaction with three transfers. [YouTube · 2:17](https://youtu.be/TejEPo9zRxM)

The 2:39 screencast shows a local MCP rehearsal and the recorded Lantern Sessions purchase for 2 test tUSD8. [Local walkthrough and recorded Aevum V3 settlement](https://www.seatrelist.xyz/assets/standby-checkout.mp4)

## 3. Try it live

<a id="no-wallet-about-30-seconds"></a>

### General primary trial (about 30 seconds)

SeatRelist creates a testnet wallet in this browser and requests 0.01 test tUSD8. Select **Buy ticket · no gas needed**, then approve sign-in and payment. [Optional live primary trial · test tokens provided · sale closes 21 Dec, 23:59 WIB](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=3&trial=1#tickets)

The **Demo wallet** card shows the address, gas balance and checkout steps. The prompts are **Sign in** and **Pay with tUSD8** for exactly 0.01, payable to the event contract. After confirmation, the ticket is in the demo wallet and the card still shows **0 transactions sent**. The sponsor paid the gas.

Return to this browser profile to open your demo ticket again. **Forget this demo wallet** removes its signing key from this browser, so you can no longer sign for the ticket in that profile. Visitors on the same network address share the faucet limit. The default is three grants for fresh wallets per public IP address in 24 hours. If the faucet quota is exhausted, open the recorded resale. [Verify a face-value resale](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts)

New to crypto words? Tap any dotted word for a one-line explanation, or open the **?** guide in the header.

### Try to scalp (no wallet)

Open [Try to scalp](https://www.seatrelist.xyz/app#lab) and select **Run all six attacks**. Each one runs as `eth_call` against the live contract at the latest block:

| Attack | Refused with |
| --- | --- |
| Sell the ticket off-platform, or approve a marketplace | `TicketLocked` |
| List at 5× face value | No such function: `listForResale` has no price input. The face-value call is shown as allowed. |
| Serve yourself the next offer, or join in someone else's name | `Unauthorized`, `InvalidWaitlistAuthorization` |
| A prompt-injected agent asks for 5 tUSD8, then redeems the payment itself | `FiatTokenV2: invalid signature`, `FiatTokenV2: caller must be the payee` |
| Enter with a ticket you already sold | `CheckInClosed` today, then `InvalidCheckInPermit` with the check-in window opened in a code override |
| Withdraw the escrow early, or cancel someone else's event | `ReleaseTooEarly`, `Unauthorized` |

### Your own wallet: Standby auto-buy (about two minutes)

Bring a wallet on QDay Aevum Testnet with 0.01 test tUSD8. Sign in, join the waitlist, and then allow one auto-buy. The queue operator pays the network fee. Use chain 44005 and RPC `https://rpc-test.qday.info`. [Try live Standby · funded testnet wallet](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets) · [QDay faucet](https://faucet.qday.info/en)

1. Connect the wallet and select **Sign in** when prompted. At Aevum Open House, the Standby category shows **Sold out** and a face value of 0.01 test tUSD8.
2. Select **Join the waitlist for free** and sign. The queue operator submits the join and pays gas. After confirmation, select **Open join transaction** to see its on-chain record. The desk shows an estimated position.
3. Select **Allow auto-buy for one ticket**. Read the selected category and the expiry on screen. At Open House, `Value 10000` is 0.01 test tUSD8, `To` is the event contract, and `ValidBefore` encodes the deadline. The regular desk uses up to one hour, capped by resale close. Sign the payment authorization and keep the 0.01 test tUSD8 available until it settles or expires.
4. You can close the desk after you authorize payment. If a demo return is available when your entry is eligible, the worker can settle for you while the permission is active. In one recorded run, checkout completed eight seconds after listing. An active manual offer ahead of your entry can delay your turn.
5. Once your purchase confirms, open **My tickets** to see the ticket and the receipt showing the seller received your 0.01 test tUSD8 in the same transaction. Your tQDAY balance is unchanged for this sponsored fill. [My tickets](https://www.seatrelist.xyz/app#my-tickets)

**Notify me about offers.** Enable browser alerts on this device. For a manual offer, open **Check status** and pay by the deadline shown. After a Standby purchase, open **My tickets** for your receipt.

The demo started with 12 prepaid returns. The desk shows how many remain. Choose Returned seats for a manual offer when inventory is available. Resale closes on 22 December 2026 at 23:59 WIB. [Returned seats](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=2#tickets)

The queue worker sleeps when nobody is using it. The health endpoint then shows the event as `idle`. Open that event's page and the worker wakes within a few seconds. [Worker health](https://www.seatrelist.xyz/health)

### List or withdraw a ticket

In **My tickets**, choose **List for resale**. You receive the category price if the ticket sells. You can withdraw it while resale is open and no buyer has a reserved offer. If you still hold the ticket when resale closes and the event goes ahead, you can use it at check-in. [Withdrawal rules](contracts/src/SeatRelist.sol#L668) · [Active-offer test](contracts/test/SeatRelist.t.sol#L68) · [Withdrawal after expiry test](contracts/test/SeatRelist.t.sol#L637)

## 4. Connect an agent (optional)

The MCP server is at `https://www.seatrelist.xyz/mcp` (Streamable HTTP). It provides `search_testnet_events`, `join_waitlist` and `prepare_standby_authorization`. The agent prepares the request, the buyer reviews and signs it in their own wallet, and a registered agent's signature appears on the receipt. [Agent integration](docs/API.md#agent-checkout)

## 5. Run it on your machine

Docker serves the same ticket desk locally, including the wallet-free replay:

```sh
docker build -t seatrelist:demo .
docker run --rm -p 127.0.0.1:8787:8787 seatrelist:demo
# open http://127.0.0.1:8787/app
```

The full test suite needs Foundry and Node.js 22.16 or newer with pnpm. It covers contract and tUSD8 fork tests, an Anvil integration run with lost responses and restarts, and a browser suite that drives the real desk. One browser test takes a standby buyer offline with zero gas and checks the seller's payment and the buyer's ticket in the same receipt. [Reproduce and test locally](README.md#reproduce-and-test-locally)

## Where to read more

- [README](README.md): deployed contracts, roles and permissions, trust model, and rubric evidence
- [Docs site](https://docs.seatrelist.xyz/): flows, contract architecture, REST and MCP API, testnet evidence
- [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Demo and receipts](docs/DEMO.md) · [Pilot operations](docs/PILOT.md)
