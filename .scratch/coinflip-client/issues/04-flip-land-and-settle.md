# 04: Flip, land and settle

**What to build:** The Flip places a Round. The coin launches immediately and lands on the Result
the server decided, from any starting state. A win counts the Payout up and a loss says so
plainly. The Balance follows the server, and the Ack closes the Round. The result card shows the
Applied multiplier next to the Quoted one when they differ.

**Blocked by:** 03 — Quote live

**Status:** resolved

- [x] The Flip sends `place_round` with the Bet, the Pick and the live quote id, and the coin launches without waiting for the Reply. Verified in the browser: the coin leaves the stage on the press, the Balance falls by the Bet as soon as the server debits it, and the Round lands on the Result the server decided.
- [x] The coin lands on the Result from the server, and the landing face is derived from the Round before the animation starts, so either side is reachable from any starting angle. The plan picks the next pose of the Result ahead of the coin, and the unit test walks every starting angle and both Results.
- [x] A slow Reply holds the coin in a suspense spin, and the coin lands about 0.4 s after the Result arrives. Verified against a server that delays every Reply by two seconds: the coin keeps spinning in the air and lands 0.4 s after the Round arrives.
- [x] A win counts the Payout up; a loss presents the loss with no count-up.
- [x] The Balance falls by the Bet when the Round is placed and rises by the Payout when the Ack returns, always at server values and never animated between them. The client adds nothing to the Balance: the debit arrives as a `balance_changed` Push and the credit in the `acked` Reply.
- [x] The Ack is sent when the presentation ends, exactly once per Round. The Ack waits for the Payout count-up, and the Round machine refuses to place a second Round while one is in flight.
- [x] The result card shows the Applied multiplier next to the Quoted multiplier when they differ.
- [x] Unit tests: the round machine walks Idle, Requesting, Presenting, Acknowledging and Settled, the Ack is sent once, and the flip plan lands on the Result for every starting angle and both Results, on a path that never goes backwards.

## Comments

The round machine lives in the core and talks to the game through one small interface: launch the
coin, present the Round, recall the coin. The core decides *when* a Round happens and the game
decides *how it looks*, which is the seam ADR 0002 describes. The core needs the Round's id,
because it is the core that acknowledges the Round, so the game contract now declares it.

The coin rests on a pose: heads at zero, tails half a turn from it. The plan picks the next pose
of the Result ahead of the coin, so the landing is between half a turn and a full turn away and
the coin always comes to rest flat, showing the face the server decided. The alternative, keeping
the spin rate and stopping wherever it lands, would have put the coin at rest on a squashed
angle, and the face there would be a matter of arithmetic rather than of the Result.

The plan is derived from the angle the coin will have when the landing *starts*, not from the
angle it had when the Result arrived. A fast Reply leaves the coin spinning for the rest of the
shortest flight, and a plan made at the moment of the Reply would have pointed at a pose the
coin had already passed.

The Quote is spent with the Round: the server drops it, so the client asks for a fresh one and
the Flip waits for it. Without that, the second Flip of a session would always fail with
`QUOTE_EXPIRED`. The Quote is spent when the server *decides* the Round and not when the player
presses Flip, because a refusal spends nothing: an internal error leaves the player with the same
Quote they were looking at, which is what ticket 06 asks for.

The loading overlay used to come back every time the Socket dropped, which covered the whole
game with the loading screen. It now lifts once and stays lifted: a dropped Socket is a
reconnecting banner, not a loading screen. The banner itself is ticket 07.

A failed Round says nothing to the player yet: the coin comes back, the Balance is untouched and
the Flip is enabled again, but there is no message. One message per error code is ticket 06.

A request that times out recalls the coin and returns the round machine to Idle, and the
connection machine stays where it is: the socket is still open, and closing it and reconnecting
with the Session is ticket 07. The glossary puts a timeout in Recovering, and that lands with
the reconnect that goes with it.

The result card and the coin share the vertical space, and the card sits just under the coin. The
landscape and desktop layouts are ticket 09.
