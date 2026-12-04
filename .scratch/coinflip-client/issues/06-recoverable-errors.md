# 06: Recoverable errors and timeouts

**What to build:** Every refusal and every silence from the server has its own recoverable state.
The game says what happened, never shows a Result it did not receive, and never retries on the
player's behalf.

**Blocked by:** 04 — Flip, land and settle

**Status:** ready-for-agent

- [ ] An internal error leaves the Flip enabled with the same Quote, says the flip could not be completed, and does not retry automatically.
- [ ] An expired Quote recalls the coin, re-quotes automatically and lets the player press Flip again.
- [ ] A round already open is treated as a Round to present: it is requested and played back, not reported as a failure.
- [ ] An insufficient Balance and an invalid Bet are reported with their own message and fix the Bet selector.
- [ ] When no Reply arrives within 5 s the coin is recalled and the game shows a recoverable state, with no Result shown.
- [ ] The round machine returns to Idle after an error, without touching the connection state.
- [ ] Unit tests: one message per error code, no automatic retry, and the recall on timeout.
