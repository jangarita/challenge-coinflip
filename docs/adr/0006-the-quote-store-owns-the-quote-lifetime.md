# The Quote store owns the Quote's lifetime

The client asks the server for a Quote, and a core module owns everything that happens to the
Quote after that: the debounce on the Bet, the one live Quote per Bet, the countdown, the
refresh before the Quote dies, and the Push that moves its multiplier. It measures a Quote's
lifetime from the moment it asked for it, never from the server's `expiresAt`, because a phone
with a wrong clock would expire every Quote at once or never.

**Considered Options**

- One state object and no store per concern, as ADR 0003 said: the client owns the Quote timers
  and the map, next to the Session. One file to read, and a file that grows a timer for every
  concern.
- The store owns them, as it is now: the client sends the requests and merges one snapshot of
  the store into the one state object.

**Consequences**

- The store takes a clock, so its tests drive the time by hand and never wait for it.
- The state is still one snapshot, as ADR 0003 says: the views read it whole and get one
  event. The store is a module inside the core, like the transport, not a second state store.
- The Quote in hand is marked stale while its replacement is on its way, because the server
  drops the old id as soon as it answers the new request. The Flip waits those seconds
  instead of failing with `QUOTE_EXPIRED`.
