# The client state is one nested snapshot

The client keeps one immutable state object with five groups: `connection`, `round`, `quote`,
`history` and `notice`. The views read it and nothing else. There is no store per concern, no
event per field and no framework, because the state is small enough to read in one screen and
the tests assert on it whole.

The core modules behind it may report their own events: the transport reports the wire and the
quote store reports the Quote (ADR 0006). The client merges them into the one snapshot, and the
views still read that whole.

**Considered Options**

- One flat object with a field per value. The simplest to read at first, and the first thing
  that breaks when the round and the quote arrive together.
- Three emitters, one per concern, so a view subscribes only to what it shows. More precise and
  more plumbing.
- A small state library, with reducers and actions.

**Consequences**

- The connection and the round are separate concerns in one object, not two machines with two
  lifecycles. The decision to keep them apart is in the code, in two groups.
- A view takes the whole snapshot and picks the fields it needs. A view that only shows the
  Balance does not need to know that a quote exists.
- The `history` group holds the settled rounds, and it is the one group the client fills
  without the server asking: the server keeps no history, so the client keeps the last ten
  itself.
- The loading milestones are not in the core: they belong to the app, and a second game would
  have its own. The core only reports whether the socket is open and whether the Session is
  ready.
