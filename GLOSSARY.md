# Coin-flip game

The language shared by the mock game server and the game clients built against it. The server decides every result, multiplier and balance; a client only plays back what it receives.

## Players and sessions

**Player**:
The person playing a **Game**, identified by the `userId` in the socket URL.
_Avoid_: user, account, customer

**Game**:
One game type a **Player** connects to, addressed by `gameId` in the socket URL. This repo has one: coin flip.
_Avoid_: title, product

**Session**:
The server's record of one **Player** in one **Game**, identified by `sessionId` and created by the first `welcome`. It outlives the sockets that carry it.
_Avoid_: connection, login

**Socket**:
One WebSocket between a client and a **Game** for one **Player**. A **Session** can survive many sockets; a socket cannot outlive its session.
_Avoid_: connection, session (when you mean the socket)

**Reply**:
A server frame that answers one request and echoes its `reqId`.
_Avoid_: response, answer

**Push**:
A server frame sent without a request, so it carries no `reqId`.
_Avoid_: event, notification, broadcast

## Money

**Balance**:
The **Player**'s amount as last reported by the server; a client never derives it. The **Bet** leaves it when a **Round** is placed and the **Payout** enters it on the **Ack**.
_Avoid_: credits, wallet, funds

**Bet**:
The amount a **Player** risks on one **Round**.
_Avoid_: stake, wager

**Quote**:
The server's offer for one **Bet**: a multiplier it is willing to apply, with an expiry, kept one per **Bet** until a **Round** spends it. A client displays it and never recomputes it. The **Payout** it would pay is the **Bet** times its multiplier, and a client shows that number as the potential payout.
_Avoid_: odds, price

**Quoted multiplier**:
The multiplier inside a **Quote**.
_Avoid_: odds, rate

**Applied multiplier**:
The multiplier the server actually used to settle a **Round**. It can differ from the **Quoted multiplier** the client held when it placed the round.
_Avoid_: final odds

**Payout**:
The gross amount the server returns for a winning **Round**: the **Bet** times the **Applied multiplier**, and zero on a loss. It includes the **Bet**.
_Avoid_: winnings, prize, profit

**Net win**:
A **Payout** minus its **Bet**: what the **Balance** grows by on a win.
_Avoid_: profit, gain, winnings

**Tier**:
A range of **Bet** sizes that the server prices with one multiplier. The server can move the tiers while a **Player** idles.
_Avoid_: level, bracket, band

## The round

**Flip**:
The **Player**'s action that places a **Round**.
_Avoid_: spin, throw

**Round**:
One coin flip the server has decided: **Bet**, **Pick**, **Result**, **Applied multiplier**, **Payout** and state.
_Avoid_: spin, hand, game

**Pick**:
The side the **Player** chose for a **Round**, heads or tails.
_Avoid_: choice, selection, guess

**Result**:
The side the server decided for a **Round**, heads or tails.
_Avoid_: outcome, side, winner

**Open round**:
A **Round** the server has decided and the client has not yet acknowledged. At most one exists per **Session**, and it stays until the **Ack** or the session expires.
_Avoid_: pending round, unfinished round, in-flight round

**Ack**:
The client's confirmation that it has presented a **Round**. The server credits the **Payout** on it, closes the **Open round** and returns the **Balance**.
_Avoid_: confirm, settle, close

**Streak**:
An optional offer the server may attach to a **Round**, with its own multiplier.
_Avoid_: bonus, combo

**History**:
The last ten **Settled** rounds the client keeps, newest first. The server keeps no history, so the **History** is empty after a reload.
_Avoid_: log, ledger, record

## Round lifecycle

The client walks a **Round** through these states, and enters each one only on data the server confirmed.

**Idle**:
No **Round** in flight; the client is ready to place one.

**Requesting**:
A **Flip** has been sent and the server has not answered yet.

**Presenting**:
The server has answered with a **Round** and the client is playing it back.

**Acknowledging**:
The playback is done and the **Ack** is in flight.

**Settled**:
The server has answered the **Ack** with the **Balance**; the client is ready for the next **Flip**.

**Recovering**:
The socket dropped, the page reloaded or a request timed out; the client is reconnecting and rebuilding from `welcome` without inventing anything. An error reply is not a recovery: the client stays connected and returns to **Idle**. A request that times out says so with a **Notice** first.
_Avoid_: reconnecting (when you mean the state), offline

**Notice**:
What the client tells the player when the server refuses a request or stays silent: one message per code, and the way out of it. A Notice never places a **Round** on the player's behalf.
_Avoid_: error, exception, retry

**Banner**:
What the client shows while it is **Recovering**: the game is coming back, and the shell is still usable while it does.
_Avoid_: notice (when you mean the connection), status

## Playback

**Turbo**:
A client setting that shortens the playback of a **Round**. It never changes the **Result**, the **Applied multiplier** or the **Payout**.
_Avoid_: fast mode, quick spin

**Skip**:
The **Player**'s action that ends the playback of the current **Round** early, with the same guarantees as **Turbo**.
_Avoid_: cancel, stop

**First interactive**:
The moment the **Player** can change the **Bet** and the **Pick**. It does not wait for `welcome` or for a **Quote**.
_Avoid_: loaded, ready

## Server behavior

**Fault**:
A misbehavior the mock server injects on purpose to test clients: delayed replies, internal errors, socket drops, duplicated frames and tier shifts.
_Avoid_: bug, failure, error

**Tier shift**:
A server change to the **Tier** multipliers, announced by a `quote_changed` **Push**. Live **Quotes** move with it: the server keeps their ids and recomputes the multiplier.
_Avoid_: repricing, drift

**Replay**:
After a reconnect, the server re-sends the replies it never managed to write to the dead socket, after `welcome`. **Pushes** are never replayed.
_Avoid_: resend, backfill
