# 10: Integration against the real server

**What to build:** One test run against the real mock server with a fixed seed proves the whole
loop, including the interruption the brief cares about: a Socket that drops in the middle of a
Round and comes back with the Open round.

**Blocked by:** 07 — Reconnect and play back the Open round

**Status:** resolved

- [x] The test connects, quotes, places a Round, acknowledges it and checks the final Balance.
- [x] The test drops the Socket mid-Round, reconnects with the Session and checks that the Open round comes back with its Result and its Applied multiplier.
- [x] The test runs in the recursive workspace test command with a fixed seed and a fixed fixture.
- [x] The test is deterministic: the same seed produces the same Round on every run.
- [x] The test uses the same client code as the browser, with no test-only branch in the client.

## Comments

The test drives the server this repository ships: `src/main.ts` as a child process, on a free
port, with a fixture of its own and a fixed seed. The client is the client the browser runs —
the same `GameClient`, the same transport, the same WebSocket — and only two things are
different: the presenter, which the canvas cannot provide in Node, and the Socket, which the
test has to be able to close.

The Socket is the test's, and that was the one real decision of the ticket. The server's own
drop timer starts again on every connection, so it cannot be aimed at a Round, and the fixture
keeps it ten minutes out. A Reply is written the moment the server handles the Round, so the
only way to lose one is a Reply that is late: the fixture's latency fault makes every Reply
half a second late, and the test closes the Socket as soon as the server's log says it received
the Round. The server cancels the Reply it never wrote, the client comes back on the same Session,
and the welcome carries the Open round with the Result and the Applied multiplier the server
had decided. The log is also the proof: the second Round's Reply shows up once, marked as a
Replay, and the client ignores it because its req id belongs to the dead connection.

The seed decides the Results, so the expectations are written down: the first Round is tails,
the second is heads, both at 1.95, both paying 19.50, and the Balance ends at 1019.00. What is
left out: the browser, and the server's own drop timer — the DOM, the canvas and the audio are
not tested, and the timer that drops the Socket cannot be aimed at a Round, so the browser check
of the ticket before this one is what covered it.
