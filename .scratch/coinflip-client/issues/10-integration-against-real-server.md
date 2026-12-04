# 10: Integration against the real server

**What to build:** One test run against the real mock server with a fixed seed proves the whole
loop, including the interruption the brief cares about: a Socket that drops in the middle of a
Round and comes back with the Open round.

**Blocked by:** 07 — Reconnect and play back the Open round

**Status:** ready-for-agent

- [ ] The test connects, quotes, places a Round, acknowledges it and checks the final Balance.
- [ ] The test drops the Socket mid-Round, reconnects with the Session and checks that the Open round comes back with its Result and its Applied multiplier.
- [ ] The test runs in the recursive workspace test command with a fixed seed and a fixed fixture.
- [ ] The test is deterministic: the same seed produces the same Round on every run.
- [ ] The test uses the same client code as the browser, with no test-only branch in the client.
