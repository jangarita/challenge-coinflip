# The client reconnects, the transport is only the wire

The transport owns the Socket and nothing else: it opens it, closes it, gives every request a
req id, matches the replies, drops the ones it cannot match, and pings because the server never
pings first. It does not decide when to reconnect. The client does, because the client holds the
Session, the policy and the state that has to survive the interruption.

**Considered Options**

- The transport reconnects on its own, with its own backoff. One component that owns the whole
  life of the connection, and a transport that carries policy it was not built for.
- The client reconnects, as it is now: it decides the backoff, it sends the `sessionId` again
  and it repeats the handshake.

**Consequences**

- The transport stays a wire. It knows nothing about sessions or games, and it is thrown away
  with the Socket it carried: the client builds a new one for every attempt, so the ping state
  and the req id prefix start over with it.
- The client has to be able to open a second transport, and it has to know which one is the
  current one: a Socket the client abandoned says nothing about the one that replaced it.
- A request is never resent. Recovery always goes through `welcome`, which is the only thing
  the server guarantees after a drop.
- The wait between attempts grows with every attempt and is jittered, so a server that comes
  back does not get every player of a dropped network at the same instant.
- The closes that end the game are read by the client, because only the client knows whether
  the Socket that closed is the current one. `4001` and `4004` are configuration errors,
  `4009` and the `session_replaced` notice end the Session, and every other close is a drop to
  recover from.
