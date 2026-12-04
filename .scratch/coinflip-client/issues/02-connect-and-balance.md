# 02: Connect and see the Balance

**What to build:** Opening the page connects to the game. The client opens one Socket per Session,
sends `hello` as its first frame, and paints the Balance that `welcome` carries. A reload resumes
the same Session. The loading screen shows real milestones and lifts before `welcome`, so First
interactive never waits for a Reply the fixture may delay by two seconds.

**Blocked by:** 01 — Toolchain for the client

**Status:** ready-for-agent

- [ ] On load the client opens the Socket, sends `hello` as its first frame and renders the Balance from `welcome`.
- [ ] The Session id is kept per tab and sent on reconnect, so a reload resumes the same Session and `welcome` reports it as resumed.
- [ ] The loading screen shows the milestones document, script, engine ready, Socket open and welcome, and lifts once the engine is ready and the Socket is open.
- [ ] The Balance on screen is always the last value the server sent, with no local arithmetic anywhere in the client.
- [ ] The client pings every 5 s and treats two unanswered pings as a dead connection.
- [ ] Unit test: the handshake sends `hello` first, parses `welcome`, and ignores a duplicated `welcome`.
