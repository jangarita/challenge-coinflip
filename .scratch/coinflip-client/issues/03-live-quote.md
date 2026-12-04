# 03: Quote live

**What to build:** Changing the Bet asks the server for a Quote and the HUD shows the Quoted
multiplier and the potential win live. The Flip stays disabled until a live Quote exists for the
current Bet, so the player never places a Round without having seen the multiplier.

**Blocked by:** 02 — Connect and see the Balance

**Status:** ready-for-agent

- [ ] Changing the Bet requests a Quote after a short debounce, and the HUD shows the Quoted multiplier and the potential win.
- [ ] The potential win is computed in integer cents from the Bet and the Quoted multiplier, and matches the server's arithmetic.
- [ ] A `quote_changed` Push updates the number in place for the live Quote, with no notice.
- [ ] The client keeps one live Quote per Bet, and refreshes it before its 30 s lifetime ends, counting down with elapsed time instead of the local clock.
- [ ] The Flip is enabled only when a live Quote exists for the current Bet and the Bet does not exceed the last known Balance.
- [ ] The Bet selector accepts only the integers the server accepts, and the "max" chip uses the smaller of the last known Balance and the server's maximum.
- [ ] Unit tests: the debounce, one Quote per Bet, the refresh before expiry, and the update on `quote_changed`.
