# The client reconnects, the transport is only the wire

The transport owns the Socket and nothing else: it opens it, closes it, gives every request a
req id, matches the replies, drops the ones it cannot match, and pings because the server never
pings first. It does not decide when to reconnect. The client does, because the client holds
the Session, the policy and the state that has to survive the interruption.

**Considered Options**

- The transport reconnects on its own, with its own backoff. One component that owns the whole
  life of the connection, and a transport that carries policy it was not built for.
- The client reconnects, as it is now: it decides the backoff, it sends the `sessionId` again
  and it repeats the handshake.

**Consequences**

- The transport stays a wire. It can be opened, closed and opened again, and it knows nothing
  about sessions or games.
- The client has to be able to open a second transport, so the transport has to be openable
  more than once, and the ping state has to reset when it is.
- A request is never resent. Recovery always goes through `welcome`, which is the only thing
  the server guarantees after a drop.
