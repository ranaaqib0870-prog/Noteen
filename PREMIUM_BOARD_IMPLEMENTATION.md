# Premium Little Chess — implementation notes

## Agreed product rules
- Price: PKR 10 per premium board.
- One purchased board covers four naturally completed Little Chess matches.
- The four-match allowance is shared by the host and the opponent.
- The host owns and purchases the board.
- Abandoned/forfeited matches do not consume a credit.
- After the fourth completed match, the board expires.
- Premium rooms add private text chat and peer-to-peer voice calling; the existing board layout, pieces, colors, dimensions, and rules stay unchanged.

## Safe-mode boundaries
- Work is isolated on `premium-board-voice-chat`.
- The SQL migration in this branch has **not** been applied to the live Supabase project.
- No production rows, auth users, wallets, room records, or live game settings were changed.
- No new Supabase project/branch or paid service was created.
- Do not merge this branch or apply the migration until the migration has been reviewed and tested against a disposable database snapshot.

## Database foundation in this branch
`supabase/migrations/20261218120000_premium_little_chess_foundation.sql` adds:
- Payment requests with JazzCash/Easypaisa method and unique transaction references.
- Admin-only payment approval; approved requests mint one board.
- A four-match board counter and unique room usage ledger.
- A waiting-room attachment RPC, limited to the board owner.
- A server-side match-consumption RPC that rechecks the finished room, final move, winner, and terminal board before counting.
- Participant-only chat and voice-signalling tables with RLS.

Admin approval is restricted to the Google-authenticated email `rana.aqib.0870@gmail.com`. Never put wallet PINs, OTPs, passwords, or secret keys in the app or database.

## Wired in the feature branch
1. The owner authorized display of JazzCash and Easypaisa IBANs only inside the Premium Board payment section. The actual IBAN values are intentionally NOT committed to this public GitHub repository.
2. The Premium Board panel is wired to read the secure payment-destination table, submit transaction references, and let the configured admin approve/reject requests.
3. Premium-room creation is wired through the existing Little Chess room RPC plus the board-attachment RPC; the panel shows the shared four-match balance.
4. A participant-only text chat panel is wired to the premium chat table using lightweight polling.
5. Voice controls use WebRTC offer/answer/ICE signalling and the browser microphone. They use a free STUN server only; some mobile networks may block calls without a TURN relay. No paid relay service is configured, and universal call connectivity is not promised.
6. The UI reads enabled payment destinations from `premium_payment_destinations` and submits references through the server RPC. Payment remains unavailable until the migration is safely validated/applied and the owner-configured destination rows are entered in Supabase. Populate the two rows manually in the Supabase SQL editor after migration; never put the IBAN values in source code.
7. The migration has not been run against a disposable test database, so it is not production-ready.

## Not yet enabled / rollout checklist
- Validate the migration against a disposable database, not the live project.
- Test payment-reference duplication, non-admin approval denial, approval idempotency, ownership checks, one-active-room-per-board, and four-match expiration.
- Test that exits/forfeits do not consume a match and repeated finish callbacks cannot double-count.
- Test that a nonparticipant cannot read or write chat/signalling.
- Only after those checks, request explicit approval before applying the migration to production.
