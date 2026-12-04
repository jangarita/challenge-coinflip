# 07: Reconnect and play back the Open round

**What to build:** A dropped Socket or a reload mid-flip does not lose the Round. The game
reconnects with its Session, replays the Open round that `welcome` carries with the Applied
multiplier, and shows a Banner while it recovers. The shell stays usable while it reconnects.

**Blocked by:** 04 — Flip, land and settle

**Status:** resolved

- [x] On a socket close or a dead connection the game shows a reconnecting Banner, keeps the shell interactive except for the Flip, and reconnects with the Session id, exponential backoff and jitter. Verified in the browser against a server that drops the socket every eight seconds: the Banner comes up, the Bet and the Pick still answer, the Flip waits, and the client comes back on the same Session.
- [x] A request that times out closes the Socket and reconnects as well, so a timeout ends in the connection machine's Recovering state, the way the glossary and the decision log say. Ticket 06 answers the timeout with a Notice and leaves the connection alone until this ticket. The Notice stays; the connection moves.
- [x] A `welcome` with an Open round plays that Round back with a normal flight and its Applied multiplier, and the Balance is set from `welcome`. Verified in the browser: the drop landed between the Flip and its Reply, the server never wrote that Reply, and the Round the `welcome` carried was played back with the Result the server had decided.
- [x] A `welcome` without an Open round returns to Idle with the server's Balance.
- [x] Replies whose req id predates the current connection are dropped, and a Round that arrives through `welcome` and through a replayed Reply is played back once.
- [x] No request is ever resent; recovery always goes through `welcome`.
- [x] A fresh Quote is requested after every reconnect, and a quote id from before the drop is never reused.
- [x] A session replaced notice and close 4009 end the game only when they arrive on the client's current Socket; closes 4001 and 4004 show a configuration error instead of a retry loop.
- [x] A Round already played back in this page load that comes back in `welcome` is acknowledged without playing it again.
- [x] Unit tests: reconnect with an Open round, dropped pre-reconnect replies, one play-back per Round id, and the terminal closes.

## Comments

The client is the connection machine now, and the transport is only the wire (ADR 0004). It opens
a Socket, says hello, and from there it owns the policy: when the Socket dies, it closes it,
shows the Banner, waits and tries again with the same Session id. The wait grows with every
attempt and is jittered, so a server that comes back does not get every player of a dropped network
at the same instant. `core/reconnect.ts` holds that policy and nothing else, and the tests drive
it with an injected randomness, so the numbers are deterministic.

The recovery goes through `welcome` alone. The server replays the replies it never managed to
write, but the buffer is small, it never covers a Push, and a client that trusts it is trusting a
partial picture. So a reply whose req id belongs to a dead connection is dropped, and everything
the client shows after a drop comes from the `welcome`: the Balance and the Open round.

The Round id is the idempotency key. The client keeps the ids of the Rounds it played back in this
page load, so a Round that comes back in a later `welcome` is acknowledged again instead of being
played back a second time. The same key answers the second question, because an Ack sent on a dead
Socket is void: the client forgets the Acks on their way when the connection goes, and the
recovery sends the Ack again.

The timeout now has the owner the glossary and the decision log gave it. A request that gets no
answer in five seconds closes the Socket and reconnects, so a silence ends in the same Recovering
state as a drop. The Notice stays, because the player still has to know why the coin came back.

The closes that end the game are read by the client, because only the client knows whether the
Socket that closed is the current one. `4001` and `4004` are configuration errors and stop the
game with a message instead of a retry loop; `4009` and the `session_replaced` notice end the
Session. Every other close is a drop to recover from. A Socket the client abandoned says nothing
about the current one, so a close on it is ignored.

The connection stays in Recovering until the `welcome` arrives, not only while it waits for the
next Socket. The player is not waiting for a first Socket, they are waiting for the game to come
back, and the two are told apart. The Banner is up for that whole window, and the status line
steps aside while it is: the shell stays usable, and only the Flip waits.

Two read-only review agents over the diff, one for the standards and one for the ticket, found
four things this ticket got wrong. The worst one was invisible in the happy path: the guard
that said "do not recover twice" also said "do not try again", so a Socket that died before the
`welcome` ended the retry loop and left the game recovering forever. The guard was about one
Socket, not about the state. The same rule reached only the requests the round machine sends,
so a Quote that timed out left the client connected and quote-less until the ping declared the
connection dead; every request goes through the same path now. The re-Ack went out while the
coin was still in the air, so the Payout was credited before the player had seen the Result: the
Ack waits for the playback, as the decision log says it does. And the `welcome` wiped the
Notice, so a refusal the player had not read yet disappeared a second later; the Notice now
survives the recovery.

The verification in the browser is in the server's own log. With a fixture that drops the Socket
every eight seconds, the server received the `place_round`, dropped the Socket before it wrote
the Reply, and on the next connection it sent the `welcome` with the Open round and replayed the
`round` Reply it never wrote. The client played the Round back from the `welcome`, dropped the
replayed Reply because its req id belongs to the dead connection, and acknowledged the Round
once the playback ended.
