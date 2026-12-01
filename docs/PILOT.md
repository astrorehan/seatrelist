# SeatRelist pilot operations

Choose one organizer that already takes stablecoin payments and has a waitlist. Rehearse with test tokens using a test event with the same gate staffing and expected arrival pattern. The organizer owns the association between attendee IDs and wallets.

## Organizer interviews

Interview two or three Indonesian Web3 meetup or conference organizers who recently ran paid registration. Ask about their last event before showing the demo.

- “Terakhir ada peserta batal hadir saat tiket habis, siapa yang mencari pengganti, membayar penjual, dan memperbarui daftar di pintu? Berapa kali itu terjadi?”
- “Alat registrasi apa yang dipakai sekarang? Di langkah mana staf perlu memasukkan data dua kali, dan berapa menit biasanya habis?”
- After the receipt walkthrough, ask “Untuk acara berikutnya, berapa anggaran per acara yang bisa disetujui untuk alur ini, dalam rupiah? Siapa yang menyetujui, dan integrasi apa yang wajib tersedia?”
- Ask for a specific next step such as a dry run with one category. Record a refusal, zero budget or a dependency as stated.

For each conversation record the date, organizer role, event size, an attributable quote with permission, the quoted price per event, integration needed, and any pilot commitment. Keep the interviewee’s words separate from the builder’s interpretation. No organizer interviews or paid commitments are documented yet.

## Configure the event

1. Use Organizer with the organizer wallet. Set the treasury, queue operator, gate wallets, category prices, and capacities. Check the sale, resale, and gate windows in the new event. Change venue details in Organizer.
2. Give the queue operator and gate wallets enough gas. Fund a separate relayer if the event offers sponsored resale. Run the service with one operator and persistent SQLite. Back up the SQLite database using its backup API or stop the service before copying it with its WAL. The manifest alone cannot restore the order of the waitlist.
3. If the event is invitation-only, turn on that setting and import wallets in their intended order. To assign unique attendee IDs, import `wallet,reference` with opaque IDs from the organizer's system. Existing reservations stay valid through their normal deadline. Leave the category field on **Invite only** if participants should enter the queue themselves.
4. Serve the app over HTTPS for venue devices. Open it on both gate devices ahead of time. Ask an opted-in attendee to verify that their browser receives a real offer notification while the page is closed. Opening the app and checking the waitlist remains available if the device declines notifications.

## Replace tickets sold elsewhere

1. Configure a version 5 event with capacity for the tickets already sold and any remaining inventory. Set each category's resale and cancellation refund amount to the agreed face value. Collect and verify a wallet for every ticket holder.
2. Void the original tickets with their issuer before issuing replacements. SeatRelist cannot verify external purchases or invalidate tickets issued by Loket, Ticketmaster, or another system. Switch gate staff to the SeatRelist ticket list to avoid duplicate admission.
3. Before primary sales close, use **Organizer → Replace previously sold tickets**. Paste one `wallet,category` row per ticket in batches of up to 50. Use the category name or its one-based number, such as `#1`. Repeat a wallet on multiple rows if it holds multiple tickets. Each batch deposits the total face value of its rows from the organizer wallet into escrow, so the desk asks for a tUSD8 approval first when the allowance is short. Confirm each batch and reconcile the import receipts before sending the next one. The organizer form rejects a previously issued batch even if its rows are reordered.
4. Tell holders to open **My tickets** with the wallet they provided. Replacements follow the standard resale and check-in rules and carry the same escrowed refund as tickets bought through SeatRelist. The deposit returns to the treasury with the other proceeds when check-in opens. On a version 4 event the import moves no payment, and the treasury must keep enough tUSD8 to fund cancellation refunds at category face value.

## At the door

- Match the selected event and gate wallet. Ask the current holder to select that gate and sign a short-lived QR. Use **Read QR image** or paste the permit if the camera is unavailable.
- Admit when the app reports a confirmed check-in. Record the time from scan to confirmation. If a permit is rejected, refresh ticket state and ask the current holder for a new one. Escalate repeated failures to the organizer.
- During an outage, save the scanned permit and pause entry. Switch to the backup hotspot or an enabled second gate. The backup gate needs its own permit from the holder. Resume verification as soon as the connection returns. Request a fresh QR if the saved one expired. Have two staff compare the queue and confirmed receipts before resuming admission at both doors.
- Revoke a lost gate wallet in Organizer. An address that is re-enabled has a new epoch and requires fresh permits.

## Worker recovery

1. Check the Organizer screen for the indexed block, last issue, pending hash, nonce, and operator gas. Compare the pending hash with the explorer and check that the configured signer matches the event.
2. If the normal service is unavailable, stop it and run `pnpm cli queue-once <event>` with the same database and operator wallet. The worker reconciles any outstanding journal entry before signing a new reservation.
3. If the pending reservation remains stuck past its signed expiry, use `pnpm cli queue-recover <event>` with the original signer. The command attempts an equal-nonce transaction to that signer. Confirm the replacement on chain before relying on a new allocation. Restart the service and check the queue again. A transaction that already mined is reconciled by the worker.

## Cancellation and reconciliation

Before check-in opens, the organizer can sign **Cancel event**. Cancellation freezes sales and check-in. A version 5 event already holds the face value of every ticket in escrow, so no other wallet signs. On versions 2–4, the treasury must cover the full outstanding ticket amount. If treasury and organizer are separate wallets, the treasury approves funding in Organizer first, and cancellation moves the refund reserve to the event contract. Current holders claim their ticket price from **My tickets**. A seller already paid at resale has transferred the refund right to the buyer. Agree with the organizer on the communication and claim process before inviting participants.

If the event goes ahead, select **Release proceeds** in Organizer once check-in opens. The contract accepts the release from any wallet, so `pnpm cli release-proceeds <event>` works with any funded key in `SEATRELIST_DEPLOYER_KEY`. The treasury receives primary sales and import deposits minus the service fee fixed at deployment.

Export the CSV after the last check-in or refund. Reconcile primary payments, resale payouts to sellers, escrow releases, the service fee, cancellation funding and refunds separately. Version 5 primary payments go to the event contract and reach the treasury in the release row. Record the chain, block, and time used for the export.

## Pilot acceptance

Track a sold-out listing, one expired offer, the next offer, and a confirmed resale. Record the time from expiry to reassignment, purchase to confirmed payout and ownership change, and QR scan to confirmed entry. Include a rejected old-owner permit and connectivity loss at one gate. Record interventions and any duplicate or unresolved admissions. Compare these with the organizer's last manual resale. Ask the organizer what amount they would pay per event and what integration they need to adopt it. Confirm the venue and organizer's agreement before scheduling a paid event.
