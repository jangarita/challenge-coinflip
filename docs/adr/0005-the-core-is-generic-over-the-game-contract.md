# The core is generic over the game's contract

The client core does not know what a coin flip is. It knows the frames of the house protocol,
and it is parameterized by what a game declares: the side the player picks, and the round the
server decides. The coin flip declares its contract in its own folder, and the core works with
it without ever looking inside a round.

**Considered Options**

- The round types in the core, written against the coin flip. The simplest thing that works
  today, and the debt a reviewer would find: the second game would either not fit, or would
  make the core a lie.
- A generic core, parameterized by the contract. A type parameter in the transport, in the
  client and in the state, plus one file per game.
- A protocol package shared with the server. The server is the mock we were given and it is not
  ours to change, so the package would have exactly one consumer.

**Consequences**

- The state is generic: `ClientState<C>` carries a round of type `C['Round']`. The views that
  do not care about the round, the balance and the status, depend on the connection type alone.
- The core still needs the round's id, because it is the core that acknowledges the round, so
  the contract declares a round as an object with an `id` and nothing else the core may not
  read.
- The core's tests carry their own minimal contract, so they do not depend on a game.
- A second game with a different round shape declares its contract and reuses the core as it
  is.
- The core still assumes the house protocol, not any protocol: a game that speaks a different
  wire format would need a different transport.
