# 07: Reconnect and play back the Open round

**What to build:** A dropped Socket or a reload mid-flip does not lose the Round. The game
reconnects with its Session, replays the Open round that `welcome` carries with the Applied
multiplier, and shows a Banner while it recovers. The shell stays usable while it reconnects.

**Blocked by:** 04 — Flip, land and settle

**Status:** ready-for-agent

- [ ] On a socket close or a dead connection the game shows a reconnecting Banner, keeps the shell interactive except for the Flip, and reconnects with the Session id, exponential backoff and jitter.
- [ ] A request that times out closes the Socket and reconnects as well, so a timeout ends in the connection machine's Recovering state, the way the glossary and the decision log say. Ticket 06 answers the timeout with a Notice and leaves the connection alone until this ticket.
- [ ] A `welcome` with an Open round plays that Round back with a normal flight and its Applied multiplier, and the Balance is set from `welcome`.
- [ ] A `welcome` without an Open round returns to Idle with the server's Balance.
- [ ] Replies whose req id predates the current connection are dropped, and a Round that arrives through `welcome` and through a replayed Reply is played back once.
- [ ] No request is ever resent; recovery always goes through `welcome`.
- [ ] A fresh Quote is requested after every reconnect, and a quote id from before the drop is never reused.
- [ ] A session replaced notice and close 4009 end the game only when they arrive on the client's current Socket; closes 4001 and 4004 show a configuration error instead of a retry loop.
- [ ] A Round already played back in this page load that comes back in `welcome` is acknowledged without playing it again.
- [ ] Unit tests: reconnect with an Open round, dropped pre-reconnect replies, one play-back per Round id, and the terminal closes.
