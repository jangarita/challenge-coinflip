# 04: Flip, land and settle

**What to build:** The Flip places a Round. The coin launches immediately and lands on the Result
the server decided, from any starting state. A win counts the Payout up and a loss says so
plainly. The Balance follows the server, and the Ack closes the Round. The result card shows the
Applied multiplier next to the Quoted one when they differ.

**Blocked by:** 03 — Quote live

**Status:** ready-for-agent

- [ ] The Flip sends `place_round` with the Bet, the Pick and the live quote id, and the coin launches without waiting for the Reply.
- [ ] The coin lands on the Result from the server, and the landing face is derived from the Round before the animation starts, so either side is reachable from any starting angle.
- [ ] A slow Reply holds the coin in a suspense spin, and the coin lands about 0.4 s after the Result arrives.
- [ ] A win counts the Payout up; a loss presents the loss with no count-up.
- [ ] The Balance falls by the Bet when the Round is placed and rises by the Payout when the Ack returns, always at server values and never animated between them.
- [ ] The Ack is sent when the presentation ends, exactly once per Round.
- [ ] The result card shows the Applied multiplier next to the Quoted multiplier when they differ.
- [ ] Unit tests: the round machine walks Idle, Requesting, Presenting, Acknowledging and Settled, the Ack is sent once, and the flip plan lands on the Result for every starting angle and both Results.
