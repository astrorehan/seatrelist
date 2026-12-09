# Judging SeatRelist

This page takes about three minutes. It shows what to open, the Aevum transactions behind each claim, what to do in the live app and what should happen, and how to run everything on your own machine.

SeatRelist is face-value resale for sold-out events. A fan joins the waitlist and signs one narrow payment permission. When a ticket comes back, the queue buys it for them. One transaction pays the seller and moves the ticket, and the buyer needs no gas token.

## 1. Watch the run (60 seconds)

[Demo video on X](https://x.com/astrorehan_/status/2128424740704723297). It was recorded live on QDay Aevum Testnet (chain 44005) on 2 December 2026. A fresh wallet with 0.1 tUSD8 and 0 tQDAY joins the queue and signs one permission. Eight seconds after a demo seller lists a returned seat, the queue operator buys it for the wallet. The film ends on an agent purchase checked with **Verify**.

For more detail, the [2:17 film on YouTube](https://youtu.be/TejEPo9zRxM) shows the same run with chapters: the permission prompt field by field, the wallet before and after, the agent receipt with **Verify**, and the explorer view of one transaction with three transfers.

## 2. Check the claims, no wallet needed

Everything below is on Aevum Testnet. The event contract is [Aevum Open House (V6)](https://explorer-test.qday.info/address/0x22feee1148EBC4eC9727060649adF1711d04ECC3?tab=contract), source-verified. It pays in the official six-decimal [tUSD8](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483).

| Claim | What you should see | Proof |
| --- | --- | --- |
| The seller is paid and the ticket moves in **one transaction**. | Block 4,692,384: the buyer paid 0.01 tUSD8, the seller received 0.01 tUSD8, and ticket #2 moved to the buyer. | [Hosted receipt](https://www.seatrelist.xyz/app?receipt=0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Explorer](https://explorer-test.qday.info/tx/0xff4e233fde495fd0aa5ab77af8f7d14166953ea4d4e8c57b0a8fa192d9af34f7) |
| The buyer **never pays gas**. | The queue operator `0x2393…bf69` sent the purchase. The buyer `0x3176…dc17` held 0 tQDAY before and after the purchase, and its nonce was 0 at that block: it had never sent a transaction of its own. Its first transaction came a week later, at block 5,281,070, when it forwarded faucet tQDAY to the SeatRelist demo faucet. | [Buyer on the explorer](https://explorer-test.qday.info/address/0x3176D28e6e62c17a76ebd997001AAf661fF1dc17) |
| The waitlist order is **enforced on chain**. | The operator put the buyer's signed join on chain as entry #2. The purchase receipt records the allocation of that entry to ticket #2. | [Join transaction](https://explorer-test.qday.info/tx/0x7a6feeddfa5656f7863d551e1f23559a8e6c4d5649ac9d27fc78852f19b28307) · [Seller listing](https://explorer-test.qday.info/tx/0x396fff571530172bb6b3b0d39bbb06629fcebca55c0e37e52d96d7412765ad78) |
| The permission is **narrow**. | An EIP-3009 `ReceiveWithAuthorization` on tUSD8 for exactly 0.01, payable only to the event contract, valid for one hour. The buyer can revoke it before use and keep their place in line. | [Standby checkout terms](docs/API.md#standby-checkout) · [Ticket lifecycle](docs/ARCHITECTURE.md#ticket-lifecycle) |
| An **AI agent** can place the order, and anyone can check which one. | Block 4,655,398: SeatRelist Concierge, agent #1 in the on-chain registry, requested the purchase of ticket #1. Select **Verify** on the receipt. The page checks the signed request against the registered operator without a wallet. | [Hosted receipt](https://www.seatrelist.xyz/app?receipt=0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284&receipt-event=0x22feee1148EBC4eC9727060649adF1711d04ECC3#receipts) · [Explorer](https://explorer-test.qday.info/tx/0xf90ef9afd0ec2dfb58b83c3c4b8bf6941d92d60f8d3d906ef0517b58350cc284) · [Agent #1 token](https://explorer-test.qday.info/token/0xAc4634407B3B5176BA02b0867cBBD3FEa482CD37/instance/1) · [Proof JSON](deployments/judge-purchase.json) |
| Price and payee are **fixed by the contract**. | Resale pays the recorded holder the category's original price. If the payment fails, the ticket does not move. Tickets are locked ERC-721 tokens (ERC-5192) and cannot be transferred outside the waitlist. | [Roles and permissions](README.md#roles-and-permissions) · [Trust model](README.md#trust-model) |

The other source-verified events, with what each one demonstrates, are listed in the [deployed contracts table](README.md#deployed-contracts).

## 3. Try it live

### No wallet (about 30 seconds)

Open [the demo-wallet trial](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=3&trial=1#tickets). The page creates a wallet in your browser, and the SeatRelist faucet sends it 0.01 test tUSD8 in a real Aevum transaction. The **Demo wallet** card above the checkout reads `0.01 tUSD8 · 0 transactions sent`. Open it for the address, the gas balance and the steps.

1. Select **Buy ticket · no gas needed**.
2. The page asks you to approve two signatures: **Sign in**, then **Pay with tUSD8** for exactly 0.01, payable to the event contract. Neither one is a transaction.
3. The card ticks the steps off. It ends with the ticket in the demo wallet, the tUSD8 spent, and **0 transactions sent**. The sponsor paid the gas.

The key stays in this browser only. **Forget this demo wallet** deletes it. The faucet funds only fresh wallets, three per visitor per day.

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

You need a browser wallet on QDay Aevum Testnet (chain 44005, RPC `https://rpc-test.qday.info`) holding **0.01 test tUSD8**. You do not need tQDAY. Test tokens come from the [QDay faucet](https://faucet.qday.info/en).

1. Open [Aevum Open House → Standby](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=1#tickets) and connect the wallet. The category shows **Sold out** and a face value of 0.01 tUSD8.
2. Select **Join the waitlist for free** and sign the message. That is a signature, not a transaction. The desk shows your position.
3. Select **Allow auto-buy for one ticket**. Read the wallet prompt: `Value 10000` is 0.01 tUSD8, `To` is the event contract, and `ValidBefore` is one hour away. Sign it.
4. Close the desk if you like. The demo seller releases a prepaid return when someone is waiting, and the queue worker buys it for you, usually within seconds.
5. Open [My tickets](https://www.seatrelist.xyz/app#my-tickets). You should see the ticket and a receipt showing your 0.01 tUSD8 paid to the seller in the same transaction. Your tQDAY balance is unchanged.

The demo seller has 12 prepaid returns, and the desk shows how many remain. If they run out, choose [Returned seats](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=2#tickets) for a manual offer, or [General](https://www.seatrelist.xyz/app?event=0x22feee1148EBC4eC9727060649adF1711d04ECC3&tier=3#tickets) for a primary ticket with sponsored gas. Resale stays open until 22 December 2026, 23:59 WIB.

**No wallet?** The [ticket return replay](https://www.seatrelist.xyz/app#replay) runs in your browser. Two buyers join, the first offer expires, the second buyer pays the seller, and the gate admits the new holder. Every step links to the original Aevum transaction.

The queue worker sleeps when nobody is using it. [/health](https://www.seatrelist.xyz/health) then shows the event as `idle`. Open that event's page and the worker wakes within a few seconds.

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
