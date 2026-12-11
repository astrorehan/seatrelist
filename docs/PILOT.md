# SeatRelist pilot operations

Rehearse one category on Aevum with test tokens and the organizer’s gate team. For a proposed paid pilot in Indonesia, use a manual rupiah offer. A payment provider confirms collection and payout, and one ticket issuer confirms who can enter.

Use a test event with the same gate staffing and expected arrival pattern. The organizer owns the association between attendee IDs and wallets.

## Organizer interviews

Interview two or three Indonesian meetup or conference organizers who recently ran paid registration. Ask about their last event before showing the demo.

- “Terakhir ada peserta batal hadir saat tiket habis, siapa yang mencari pengganti, membayar penjual, dan memperbarui daftar di pintu? Berapa kali itu terjadi?”
- “Alat registrasi apa yang dipakai sekarang? Di langkah mana staf perlu memasukkan data dua kali, dan berapa menit biasanya habis?”
- After the receipt walkthrough, ask “Untuk acara berikutnya, berapa anggaran per acara yang bisa disetujui untuk alur ini, dalam rupiah? Siapa yang menyetujui, dan integrasi apa yang wajib tersedia?”
- Ask finance for a ticketing invoice or settlement summary for a comparable category, with buyer details removed. Record what the organizer and buyers each paid, which charges the organizer can avoid for the pilot category, and which services and costs carry over. Calculate the organizer’s budget ceiling from avoidable charges and measured operating savings, less new collection, seller payout, and switching costs. Record when the organizer needs primary proceeds and who can approve the spend.
- Measure the time it takes staff to answer “Why did this fan get the ticket?” using their previous process and using a confirmed join, the allocation and payout, and the signed request if an agent was involved. Log staff minutes for routine transfers, eligibility disputes and follow-up. Use the measured difference in the budget comparison. [Check this allocation](../JUDGE.md#check-this-allocation)
- Compare that ceiling with the pilot’s measured delivery cost, including staffing, sponsorship, refund support, host replacement and any extra work for postponement. Test a fixed organizer fee for one category. Ask the budget owner to confirm price, scope, date and gate owner in writing. Record whether they would buy the same scope for a later event.
- Ask for a specific next step such as a dry run with one category. Record a refusal, zero budget or a dependency as stated.

> The pilot fee covers setup for one event date, one gate rehearsal and a reconciliation report. Before tickets go on sale, we’ll agree who handles attendee support, refunds and any new setup if the event date changes.

For the return baseline, match the organizer’s transfer requests with the issuer’s check-in export. Count eligible return requests, unique tickets resold, replacement holders who checked in, all check-ins among return requests, and staff minutes per request. Include original holders who still used their ticket in the total. Record gaps where transfer records cannot be matched to a check-in. Confirm when tickets go on sale, who decides the category rules, and which issuer and venue staff need to approve the dry run.

For each conversation record the date, organizer role, event size, an attributable quote with permission, the quoted price per event, integration needed, and any pilot commitment. Keep the interviewee’s words separate from the builder’s interpretation. No organizer interviews or paid commitments are documented yet.

## Configure the event

1. Use Organizer with the organizer wallet. Set the treasury, queue operator, gate wallets, category prices, and capacities. Check the sale, resale, and gate windows in the new event. Change venue details in Organizer.
2. Give the queue operator and gate wallets enough gas. Fund a separate relayer if the event offers sponsored payments. Run one service instance per chain with persistent SQLite. Back up the database using its backup API or stop the service before copying it with its WAL. The manifest alone cannot restore the order of the waitlist.
3. If the event is invitation-only, turn on that setting and import wallets in their intended order. To assign unique attendee IDs, import `wallet,reference` with opaque IDs from the organizer's system. Existing reservations stay valid through their normal deadline. Leave the category field on **Invite only** if participants should enter the queue themselves.
4. Serve the app over HTTPS for venue devices. Open it on both gate devices ahead of time. Ask an opted-in attendee to verify that their browser receives a real offer notification while the page is closed. Opening the app and checking the waitlist remains available if the device declines notifications.

### Independent queue operators

1. Fund a dedicated queue wallet for each event that needs to keep allocating independently. Use the queue wallets only for this instance. Keep the gate wallets and payment relayer separate.
2. Set `SEATRELIST_OPERATOR_KEYS` to a JSON array of 32-byte hex private keys, such as `["0x…","0x…"]` with the full keys supplied by your secret manager. Pass the variable to the local Node or Docker process. The existing `SEATRELIST_OPERATOR_KEY` optionally adds the default wallet shown in Organizer. Either setting works on its own. A wallet present in both settings shares one transaction lane.
3. On Cloudflare, use the existing Worker and `QUEUE` Durable Object namespace. Set the same array as an encrypted Worker secret with `pnpm exec wrangler secret put SEATRELIST_OPERATOR_KEYS`. Keep the original keys configured until their outstanding transactions have settled.
4. In Organizer, assign the matching public wallet to each event at deployment or change its **Queue operator** role. The worker reads this role on chain and selects that address from its configured wallets. After the next index tick, check the worker state and signer in Organizer or `GET /health`. Two events with independent signers may each have a pending transaction. Events sharing a signer wait for one another because they use the same nonce sequence.

## Replace tickets sold elsewhere

1. Configure a version 6 event with capacity for the tickets already sold and any remaining inventory. Set each category's resale and cancellation refund amount to the agreed face value. Collect and verify a wallet for every ticket holder.
2. Void the original tickets with their issuer before issuing replacements. SeatRelist cannot verify external purchases or invalidate tickets issued by Loket, Ticketmaster, or another system. Switch gate staff to the SeatRelist ticket list to avoid duplicate admission.
3. Before primary sales close, use **Organizer → Replace previously sold tickets**. Paste one `wallet,category` row per ticket in batches of up to 50. Use the category name or its one-based number, such as `#1`. Repeat a wallet on multiple rows if it holds multiple tickets. Each batch deposits the total face value of its rows from the organizer wallet into escrow, so the desk asks for a tUSD8 approval first when the allowance is short. Confirm each batch and reconcile the import receipts before sending the next one. The organizer form rejects a previously issued batch even if its rows are reordered.
4. Tell holders to open **My tickets** with the wallet they provided. Replacements follow the standard resale and check-in rules and carry the same escrowed refund as tickets bought through SeatRelist. The deposit returns to the treasury with the proceeds at check-in close on V6 and check-in opening on V5. On a version 4 event the import moves no payment, and the treasury must keep enough tUSD8 to fund cancellation refunds at category face value.

## At the door

- Match the selected event and gate wallet. Ask the current holder to select that gate and sign a short-lived QR. Use **Read QR image** or paste the permit if the camera is unavailable.
- Admit when the app reports a confirmed check-in. Record the time from scan to confirmation. If a permit is rejected, refresh ticket state and ask the current holder for a new one. Escalate repeated failures to the organizer.
- During an outage, save the scanned permit and pause entry. Switch to the backup hotspot or an enabled second gate. The backup gate needs its own permit from the holder. Resume verification as soon as the connection returns. Request a fresh QR if the saved one expired. Have two staff compare the queue and confirmed receipts before resuming admission at both doors.
- Revoke a lost gate wallet in Organizer. An address that is re-enabled has a new epoch and requires fresh permits.

## Worker recovery

1. Check Organizer or `GET /health` for the indexed block, last issue, and pending hash, event, nonce, and signer. Check the operator's gas in Organizer. When the pending event differs from the selected one, both events share a signer. Look up the pending hash on the chain before taking action.
2. On a local or Docker host, stop the normal worker and run `pnpm cli queue-once <pending-event>` with the same SQLite database and operator configuration. The worker reconciles the event's outstanding journal entry first. The hosted Durable Object alarm reconciles its own journal.
3. For a local journal, run `pnpm cli queue-recover <pending-event>` after the original queue transaction's signed deadline. Include the original signer in either operator setting, even if the event role changed. The command attempts a capped gas-price replacement at the same nonce. Confirm the replacement on chain, restart the worker, and check queue status. The next tick also reconciles an original transaction that mined before replacement.

## Cancellation and reconciliation

On V6, the organizer can sign **Cancel event** any time before the immutable check-in close while nobody has checked in. This includes a cancellation after doors open. The first confirmed admission makes the event ineligible for blanket cancellation. If an event is interrupted after admission, handle refunds with attendees outside the contract. Versions 2–5 close cancellation when doors open. Cancellation freezes sales and check-in.

Versions 5 and 6 use the face value already in escrow. On versions 2–4 the treasury must cover the outstanding amount. For separate organizer and treasury wallets, authorize funding from the treasury first, then submit cancellation from the organizer. Current holders claim face value in **My tickets**. On V6, use **Claim refund · no gas needed** when a relayer is available. Anyone with gas can also submit the V6 claim directly, which always pays the recorded holder. The buyer takes over the refund right when a resale completes.

If the event goes ahead, select **Release proceeds** in Organizer at the displayed release deadline. It is `checkInClose` for V6 and `checkInOpen` for V5. The contract accepts the release from any wallet, so `pnpm cli release-proceeds <event>` works with any funded key in `SEATRELIST_DEPLOYER_KEY`. The treasury receives primary sales and import deposits minus the service fee fixed at deployment.

Export the CSV after the last check-in or refund. Reconcile primary payments, resale payouts to sellers, escrow releases, the service fee, cancellation funding and refunds separately. On versions 5 and 6 primary payments go to escrow and reach the treasury in the release row. Record the chain, block and time used for the export.

## Pilot acceptance

Track a sold-out listing, one expired offer, the next offer, and a confirmed resale. Record the time from expiry to reassignment, purchase to confirmed payout and ownership change, and QR scan to confirmed entry. Include a rejected old-owner permit and connectivity loss at one gate. Record interventions and any duplicate or unresolved admissions. Compare these with the organizer's last manual resale. Set aside 30 minutes for the sponsor load drill, an hour for host replacement, and 30 minutes for the postponement drill.

1. **Queue and sponsor load.** Simulate the expected peak of sponsored joins, manual reservations and Standby fills, including concurrent events if the organizer expects them. Record p50 and p95 from join to confirmation and listing to fill, plus pending transactions, expiries, retries and help requests. Test what happens when a funded signer or the relayer reaches its limit. Budget operator gas for joins, offers and fills and relayer gas and quota for primary and manual checkout, revocations and refunds. Set a cap and a funding owner for each. [Queue recovery](ARCHITECTURE.md#queue-allocation-and-recovery) · [Relayer limits](API.md#relayer-limits)
2. **Two-gate capacity and recovery.** Rehearse a peak arrival wave on both venue devices, then repeat with one lane and the backup connection. Record verified check-ins per minute per lane, scan-to-confirmation time, arrival-to-admission time, and staff minutes for help. Hold entry during the outage, request a fresh pass when the permit expires or the gate changes, and reconcile both doors before resuming. Use the venue’s acceptable wait and the expected peak to decide staffing. [Door runbook](#at-the-door) · [Local two-gate throughput](#local-two-gate-throughput)
3. **Original and replacement holders.** Take one unsold listing through resale close and have the seller, who still holds the ticket, sign a fresh pass and check in. For one confirmed resale, match the replacement holder and ticket version to the organizer’s roster and apply the venue’s ID policy. Run a mismatched reservation through the ticketing lead and send check-in only after the record is resolved. Keep identity records in the organizer’s system. [Gate permits](ARCHITECTURE.md#gate-permits)
4. **Host replacement.** On a backup desk, use the deployment manifest and matching source revision to reconstruct confirmed holders, queue positions and active offers from the same V6 contract. Check outstanding submissions against the chain and recover the journal where available. Have the organizer appoint a funded replacement queue operator and enable a backup gate. Rehearse a fresh Standby authorization or a manual offer if the saved permission is unavailable. Reopen a holder’s ticket and time recovery through one confirmed offer and one confirmed check-in in their respective windows. [Worker recovery](#worker-recovery) · [Hosting and operations](API.md#hosting-and-operations)
5. **Postponement.** Rehearse a venue change within the contract’s gate hours, a new date outside them, and an interruption after the first confirmed admission. Editing the catalog updates public details. The V6 sale, resale and check-in windows are fixed at deployment. In the out-of-window case with no admissions and time left before check-in closes, record the organizer’s cancellation decision and rehearse holder messages before and after confirmation, a face-value claim, and issuing credentials for the new date. After the first admission or after check-in closes, rehearse the organizer’s refund or replacement policy and identify its funding source and support owner. [Cancellation and reconciliation](#cancellation-and-reconciliation)

Have the venue lead sign off on gate capacity, backup connectivity, and admission decisions. Have the ticketing lead sign off on issuance or voiding and the holder roster for reconciliation. Record staff time, gas sponsorship, refund funding and any cost of changing dates. Confirm the agreed price and required integrations with the organizer and confirm the venue’s agreement before scheduling a paid event.

### Local two-gate throughput

```sh
forge build
pnpm bench:gate 24
```

The command starts fresh, unforked Anvil and the SeatRelist HTTP API on loopback. It imports one ticket per attendee, prepares and signs gate-specific EIP-712 permits, and renders QR images in memory. Anvil mines a block every second during the timed gate run. Each gate handles one attendee at a time, and both gates run concurrently. Each waits for two confirmations and checks the matching ticket, holder, gate, and ownership version in the receipt before starting its next attendee. The confirmation poll uses the desk's 850 ms interval.

The monotonic clock starts the throughput window just before both gates begin decoding and ends it after the last receipt is verified. All holder QRs are ready at the start of that window. A separate race sends two gate-specific permits for one additional attendee. Both transactions simulate and sign before any block can include them. The runner checks that one confirms and the other reverts, and counts duplicate admissions from actual `TicketCheckedIn` logs.

Setup, camera capture and focus, network latency beyond loopback, wallet connection and user approval, attendee movement, staff prompts, and venue outages are excluded. QR encoding and decoding, software signing, HTTP and RPC calls, mining, confirmation polling, and receipt validation are measured. Per-stage p50 and p95 use nearest rank across the timed attendees.

In one run on Windows 11 with an Intel Core i7-13650HX, Node 24.11.1, Anvil 1.8.5, and SeatRelist V6, the two gates admitted **24 of 24 attendees in 24.44 seconds**, or **58.91 admissions per minute**. Each gate admitted 12 attendees. The extra two-gate race admitted its attendee once and reverted the second transaction. The chain recorded 25 admissions across both runs and zero duplicate admissions.

| Stage | Timing boundary | p50 (ms) | p95 (ms) |
| --- | --- | ---: | ---: |
| Prepare holder permit | Send `/check-in-permit` through receipt of parsed typed data. | 21.39 | 31.27 |
| Sign holder permit | Typed data available through completed software wallet signature. | 3.07 | 4.57 |
| Render QR | Holder signature available through completed in-memory QR raster. | 31.61 | 37.77 |
| Read QR | Start QR decoding through parsing and checking chain, event, gate, and expiry. | 24.10 | 108.12 |
| Prepare gate transaction | QR checks complete through unsigned `/prepare` response, including contract simulation. | 18.50 | 113.38 |
| Sign and submit | Unsigned calldata available through RPC returning the hash, including gas and nonce lookups and gate signing. | 8.35 | 27.94 |
| Confirm | RPC returns the hash through the first successful poll observing two confirmations. | 1,739.69 | 2,603.73 |
| Verify receipt | Confirmation observed through receipt evidence matched to the scanned permit. | 18.91 | 110.13 |
| Scan to verified admission | Start QR decoding through matched receipt evidence. | **1,976.25** | **2,770.44** |

Run the queue isolation checks separately with `pnpm build` followed by `node --test dist/service/test/operator-lanes.test.js`. The checks hold a reservation and then a sponsored join pending on Anvil and confirm that a different signer continues while events sharing the original signer wait.
