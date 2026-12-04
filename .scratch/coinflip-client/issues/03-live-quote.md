# 03: Quote live

**What to build:** Changing the Bet asks the server for a Quote and the HUD shows the Quoted
multiplier and the potential win live. The Flip stays disabled until a live Quote exists for the
current Bet, so the player never places a Round without having seen the multiplier.

**Blocked by:** 02 — Connect and see the Balance

**Status:** resolved

- [x] Changing the Bet requests a Quote after a short debounce, and the HUD shows the Quoted multiplier and the potential win. Verified in the browser: a chip or a typed Bet changes the multiplier and the potential win within a round trip.
- [x] The potential win is computed in integer cents from the Bet and the Quoted multiplier, and matches the server's arithmetic. The server pays `bet * round(multiplier * 100)` cents, and so does the client: a Bet of 25 at 1.90x shows 47.50, which is what the server would pay.
- [x] A `quote_changed` Push updates the number in place for the live Quote, with no notice. The push is matched by quote id, so a push for a Quote the client does not hold is ignored.
- [x] The client keeps one live Quote per Bet, and refreshes it before its 30 s lifetime ends, counting down with elapsed time instead of the local clock. The countdown is measured from the request, and the server's `expiresAt` is never read.
- [x] The Flip is enabled only when a live Quote exists for the current Bet and the Bet does not exceed the last known Balance.
- [x] The Bet selector accepts only the integers the server accepts, and the "max" chip uses the smaller of the last known Balance and the server's maximum. The field marks a Bet it refuses and clamps it on blur.
- [x] Unit tests: the debounce, one Quote per Bet, the refresh before expiry, and the update on `quote_changed`.

## Comments

The Quote in hand is marked stale while its replacement is on its way: the server drops the old
quote id as soon as it answers the new `get_quote`, so the Flip waits those seconds instead of
failing with `QUOTE_EXPIRED`. Recorded in `docs/adr/0006-the-quote-store-owns-the-quote-lifetime.md`.

The countdown measures the Quote in hand, from the request that produced it. When the refresh
lands, the client holds a new Quote with a new lifetime, so the bar starts again at the top:
that is the truth about the Quote the player would place with. A duplicated reply is ignored,
because the server sends five percent of its replies twice and a duplicate must not restart
the countdown.

The HUD says "potential payout" and not "potential win". The arithmetic is the one the ticket
asks for, the Bet times the Quoted multiplier, which is the gross Payout the server would pay.
The glossary reserves "win" for the net amount, what the Balance grows by, so naming the gross
amount "a win" would overstate what the player gains.

The Flip button only says whether the player may place a Round. Placing it is ticket 04, and
the Pick goes with it.

The Bet is not persisted yet. The spec asks for it next to the Turbo toggle, so it lands with
ticket 05.

The decision log has more than the fifteen entries the working rules allow, and the
deliverable pass in ticket 12 is where it gets trimmed.
