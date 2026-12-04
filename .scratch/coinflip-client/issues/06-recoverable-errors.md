# 06: Recoverable errors and timeouts

**What to build:** Every refusal and every silence from the server has its own recoverable state.
The game says what happened, never shows a Result it did not receive, and never retries on the
player's behalf.

**Blocked by:** 04 — Flip, land and settle

**Status:** resolved

- [x] An internal error leaves the Flip enabled with the same Quote, says the flip could not be completed, and does not retry automatically. Verified in the browser against a server that fails every flip: the coin comes back, the Balance is untouched, the Quote is still the one the player was looking at, the Flip is enabled again and the note says the flip could not be completed.
- [x] An expired Quote recalls the coin, re-quotes automatically and lets the player press Flip again. The fresh Quote is asked for without the player doing anything, and the Flip waits for it.
- [x] A round already open is treated as a Round to present: it is requested and played back, not reported as a failure. Verified in the browser: the note says the round is being played back, the client asks for the open Round and plays it back.
- [x] An insufficient Balance and an invalid Bet are reported with their own message and fix the Bet selector. The Bet is lowered to what the Balance covers, the field shows it, and a Bet the player chose while the refusal was on its way is left alone.
- [x] When no Reply arrives within 5 s the coin is recalled and the game shows a recoverable state, with no Result shown. Verified in the browser against a server that answers every reply seven seconds late: the coin comes back, no Result card appears and the Balance does not move. The connection stays where it is: closing the Socket on a timeout is ticket 07.
- [x] The round machine returns to Idle after an error, without touching the connection state.
- [x] Unit tests: one message per error code, no automatic retry, and the recall on timeout.

## Comments

The codes and their messages live in one place, `core/notice.ts`: the house names five ways to
say no, and the client answers each with its own message and its own way out. The round machine
reports the code and nothing else, and the client applies the way out, because the client is the
one that owns the Quote, the Bet and the Balance. A second game gets the same messages and the
same rules without writing them again.

The messages say what happened, never what the client is about to do. An earlier version said
"The bet was lowered" before the client knew what the Balance was, so a server that did not
answer the Balance left the player reading a message about a Bet that had not moved. The Notice
now carries the correction separately, and the Bet selector shows it.

A refusal and a silence are different things. An error reply is a refusal with a code; a request
that gets no answer at all is a silence, and the client invents the one code it needs for it. The
silence recalls the coin, shows a Notice and leaves the Round machine at Idle, and it does not
touch the connection: the socket is still open, and closing it and reconnecting with the Session
is ticket 07. The glossary puts a timeout in Recovering, and that rule now has an owner: ticket 07
closes the Socket on a timeout as well, and the connection machine goes to Recovering with it.
Until then a timeout leaves the connection where it is, so the player can keep playing on a
socket that is slow but alive.

A Round that is already open is a Round to present, not a failure. The machine asks for it with
`get_open_round` and plays it back, and the Notice about it is shown in the reading tone and not
the alarm tone, because nothing went wrong: the player pressed Flip and the server still had a
Round from before. The played-back Round is presented with no Quoted multiplier, since this
client never quoted it and showing the multiplier the player was looking at next to another
Round's Applied multiplier would be a lie.

A failed Ack is not a Notice. The Round was played back and the Result was shown; settling it is
the server's business, and the reconnect finds the open Round again. The machine goes back to
Idle and says nothing, because there is nothing the player can do about it.

The Balance on screen can be stale, and a refusal of `INSUFFICIENT_BALANCE` is exactly the news
that it is. So the client asks the server for the Balance with `get_balance` and lowers the Bet to
what the server reports. That is a read, not a retry: the Round is not placed again, and the
player still presses Flip.

The correction belongs to the Bet the refusal was about, not to the Bet on screen. The player can
change the Bet while a Round is in flight, and a refusal that arrives afterwards is about the Bet
they pressed Flip with. The client leaves the new Bet alone.

The Quote store had a bug that this ticket exposed. `discard(bet)` stopped the refresh timer of
the Bet the player was looking at and asked for a Quote of the Bet that had been left behind, so
a player who changed the Bet while a Round was in flight ended up with no Quote for the Bet they
were looking at. The store now only touches the Bet the player is looking at.

The Bet selector follows the Bet the client holds, and it does not fight the player: a field the
player has focused keeps what they type, because what they type is what the client holds. After
a refusal the field follows the client even with the focus on it, because the number the player
typed is not one the house takes.

The Notice is cleared when the player tries again and when the Round settles, so it never talks
about a Round that is over.

The state snapshot grew a fourth group, `notice`, and ADR 0003 now says four groups. The decision
it records is the one snapshot the views read, and that did not change.

