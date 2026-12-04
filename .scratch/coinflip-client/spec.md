# Coin-flip game client

Status: ready-for-agent

## Problem Statement

Draftea builds its own casino games. The backend decides every outcome; the game client only
plays it back, fast and well, in a phone browser. Real money will move through this client, on
devices and networks nobody controls. Today the repository has the deterministic mock server and
a text-mode test page, and no game client at all.

The player needs a coin-flip game that feels immediate on a phone, shows only what the server
decided, and survives the faults the mock server injects on purpose: replies delayed by two
seconds, an internal error on roughly one in fifteen flips, a socket that drops every few
minutes, duplicated frames, and multiplier tiers that move while the player idles. An
interruption in the middle of a flip must not lose the round, and must never invent a result.

The challenge also grades how the work was thought about: the reasoning, the boundary between
server and client, and whether the code could grow into a framework for ten more games weigh more
than the game itself.

## Solution

A browser client with a PixiJS canvas for the coin and a DOM HUD for everything else. It opens
one Socket per Session, sends only what the contract allows, and renders the Balance, the
multiplier and the Result exactly as the server reported them. The coin launches on Flip, steers
its landing to the server's Result, and is recalled when no Result arrives. Turbo and Skip shorten
the playback without changing it.

Recovery always goes through `welcome`: the client reconnects with its `sessionId`, reads the
Balance and the Open round from the reply, and replays that round with the Applied multiplier. No
request is ever resent, and no local Balance exists.

The delivery also includes the reasoning: a decision log, an architecture page with one diagram,
an AI log, a performance report with the first-load size, a known-gaps list, a README that starts
the game in under five commands, and a short recording from a real phone.

## User Stories

1. As a player on a phone, I want the game to become usable within 3 seconds on a throttled mobile connection, so that I can play without waiting.
2. As a player, I want a loading screen with a progress bar that reflects real progress, so that I know the game is starting.
3. As a player, I want to change my Bet and my Pick before the Session is ready, so that a slow server does not block me.
4. As a player, I want to see my Balance as the server reports it, so that I never see money the server does not know about.
5. As a player, I want the Flip button disabled until a live Quote exists for my Bet, so that I never place a Round without seeing the multiplier.
6. As a player, I want the Quoted multiplier and the potential win to update live as I change my Bet, so that I know what I can win before I commit.
7. As a player, I want quick chips, a stepper and an editable field for the Bet, so that I can bet fast on a phone.
8. As a player, I want a "max" chip that uses my last known Balance, so that I do not have to type.
9. As a player, I want the Bet restricted to what the server accepts, so that I do not hit avoidable rejections.
10. As a player, I want to pick heads or tails with one tap, so that my Pick is unambiguous.
11. As a player, I want the coin to launch the moment I press Flip, so that the game feels immediate even when the server is slow.
12. As a player, I want the coin to land on the Result the server decided, so that what I see is what happened.
13. As a player, I want the coin to be able to land on either side no matter where it was when the flip started, so that the animation never contradicts the Result.
14. As a player, I want the coin to keep spinning in the air while a slow Reply is pending, so that a two-second delay reads as suspense and not as a freeze.
15. As a player, I want the coin to be recalled when no Result arrives, so that I never see a landing for a Round that was not decided.
16. As a player, I want the Payout to count up on a win, so that the win is legible.
17. As a player, I want the Balance to drop by my Bet when the Round is placed and to rise by the Payout when the Round is acknowledged, so that the Balance always matches the server.
18. As a player, I want a loss presented clearly and without a Payout count-up, so that I know what happened.
19. As a player, I want to see the Applied multiplier when it differs from the Quoted multiplier I saw, so that I am not misled about my Payout.
20. As a player, I want the multiplier to update in place when the server pushes a Tier shift, so that I always see the server's current Quote.
21. As a player who plays fast, I want a Turbo toggle that shortens the playback, so that I can play many rounds quickly.
22. As a player, I want to tap the stage to Skip the playback in progress, so that I do not wait for an animation I have already understood.
23. As a player, I want Turbo and Skip to never change the Result, the Applied multiplier or the Payout, so that speed never changes what happened.
24. As a player with reduced motion enabled, I want the flight replaced by a short crossfade, so that the game respects my system setting.
25. As a player on a phone, I want flip, land and win sounds, so that the game has feedback I can feel.
26. As a player, I want sound to work after my first tap, so that the browser's autoplay rules do not silence the game.
27. As a player, I want a mute toggle that also turns off vibration and is remembered, so that I can play in public.
28. As a player on Android, I want a vibration on landing, so that the Result has weight.
29. As a player, I want the game to respect my phone's silent switch, so that it makes no noise when I asked for silence.
30. As a player, I want a portrait layout that fits a 390×844 screen with the controls reachable with one thumb, so that I can play one-handed.
31. As a player, I want a landscape layout and a desktop layout, so that the game is playable when I rotate the phone or open it on a laptop.
32. As a player, I want the coin to keep working after I switch tabs and come back, so that a backgrounded tab does not break the game.
33. As a player whose Socket drops mid-flip, I want the game to reconnect and finish playing back the Open round, so that I see the Result the server decided.
34. As a player who reloads the page mid-flip, I want the game to resume its Session and replay the Open round with the Applied multiplier, so that I do not lose the Round.
35. As a player, I want a reconnecting banner while the game recovers, so that I know the interruption is being handled.
36. As a player, I want to keep adjusting my Bet and my Pick while reconnecting, so that I am ready when the connection returns.
37. As a player, I want a recoverable state when the server returns an error, so that I can retry without reloading.
38. As a player, I want a clear state when the server does not answer in time, so that I am never left waiting forever.
39. As a player, I want the game to never show a Result it did not receive, so that I can trust what I see.
40. As a player, I want the game to re-quote by itself when a Quote expires, so that I can flip again with one tap.
41. As a player, I want a message when my Bet exceeds my Balance, so that I understand why I cannot flip.
42. As a player with two tabs open, I want the older tab to tell me the Session moved instead of fighting for it, so that the game does not ping-pong between tabs.
43. As a player, I want a history of my recent settled rounds, so that I can see what just happened.
44. As a player, I want the game to stop reconnecting when the server says my configuration is wrong, so that I get a real error instead of a retry loop.
45. As Draftea, I want a clear boundary between what the server decides and what the client shows, so that no outcome logic lives in the client.
46. As Draftea, I want the client structured so a second game can reuse the transport, the Session, the round lifecycle, the quotes, the audio and the loading, so that ten more games do not mean ten rewrites.
47. As Draftea, I want a decision log, an architecture page, an AI log, a performance report and a known-gaps list, so that I can evaluate the reasoning and not only the code.
48. As Draftea, I want a README that gets the game running in under five commands, so that I can try it without friction.
49. As Draftea, I want a short recording from a real phone, so that I can judge the feel on a phone-sized screen.
50. As Draftea, I want the commit history to show the work as it happened, so that the history is part of the story.
51. As a future maintainer, I want the money-critical logic covered by tests that drive the client through a fake Socket, so that I can change the transport without breaking the round lifecycle.
52. As a future maintainer, I want a test that proves the coin can land on either side from any starting angle, so that the animation cannot drift away from the Result.

## Implementation Decisions

**Shape**

- The client is its own workspace package. The mock server and its text-mode test page are not
  modified.
- PixiJS 8 renders the coin canvas and nothing else. The HUD is DOM and CSS with no UI
  framework. TypeScript in strict mode, Vite for dev and build with a WebSocket proxy to the mock
  server, Vitest for tests, ESLint and Prettier scoped to the client package.
- State and network are plain TypeScript: two orthogonal machines plus a small event emitter.
  The connection machine runs connecting, ready, recovering, terminal. The round machine runs
  Idle, Requesting, Presenting, Acknowledging, Settled. An error Reply does not move the
  connection machine; a timeout or a socket close does.
- Game-agnostic core (transport, Session, round lifecycle, quotes, audio, loading, HUD
  primitives) plus a coin-flip folder that implements a small round-presenter interface. No game
  registry, no plugins, no second game.

**Server boundary**

- The client keeps no Balance and no ledger. The Balance and the multiplier on screen are the
  last values the server sent, and any later server frame overwrites them.
- The only arithmetic the client performs is the potential win: Bet times Quoted multiplier, in
  integer cents, so it matches the server exactly.
- The landing face is derived from the Round's Result before any animation runs. The number of
  half turns is chosen from the coin's current angle, so either side is reachable from any
  starting state. Turbo and Skip change duration only.
- The Balance snaps to server frames: it falls by the Bet when the Round is placed and rises by
  the Payout when the Ack returns. It is never animated between two server values. The count-up
  is the Payout.
- When the Applied multiplier differs from the Quoted multiplier, the result card shows both.

**Correlation and idempotency**

- Every request carries a reqId that is unique per page load (random prefix plus counter),
  because the server does not dedupe by reqId and a reload restarts any counter.
- After a reconnect, replies whose reqId predates the current connection are dropped. The Round
  id is the idempotency key: a Round that arrives through `welcome` and through a replayed Reply
  is presented once.
- The Ack is sent when the presentation ends, or on Skip. A Round is never re-acked: an
  `openRound` of null in `welcome` means the Round is settled. No Ack is sent on pagehide, because
  it would break the replay the brief requires.
- A Round already presented in this page load that comes back in a `welcome` (a lost Ack) is
  re-acked without re-animating.

**Network and recovery**

- Request timeout is 5 s. Ping every 5 s; two unanswered pings declare the connection dead. The
  client closes the Socket and reconnects with exponential backoff and jitter.
- A request is never resent. Recovery always goes through `welcome`, which carries the Balance
  and the Open round.
- `session_replaced` and close 4009 are terminal only when they arrive on the client's current
  Socket, so a stale socket abandoned by the client itself does not end the game. Closes 4001 and
  4004 are terminal configuration states. Error frames without reqId count as connection errors.
- Reconnecting shows an inline banner. The shell stays interactive except for Flip.
- A `welcome` with an Open round moves the round machine to Presenting with a normal flight. A
  `welcome` without one sets the Balance and returns to Idle. The Open round is requested
  explicitly only on `ROUND_OPEN`, which is not a failure but a Round to present.

**Quotes and multiplier**

- A Quote is requested when the Bet changes (debounce about 150 ms) and refreshed proactively at
  about 25 s of its 30 s lifetime. The countdown uses elapsed time since the request and never
  compares the server's expiry timestamp with the local clock.
- The client keeps one live Quote per Bet, as the server does. A quoteId from before a drop is
  never reused, and a fresh Quote is requested after every reconnect.
- `QUOTE_EXPIRED` recalls the coin, re-quotes automatically, and the player presses Flip again.
  No Round is ever placed on the player's behalf.
- A `quote_changed` Push for the live Quote updates the number in place, without a notice.

**Presentation**

- Anticipation: the coin launches on Flip. If the Reply arrives before a minimum flight of about
  1.1 s the coin keeps flying; if it arrives later the coin holds in a suspense spin until the
  Result arrives and then lands in about 0.4 s; if the flight maximum of about 5 s (the request
  timeout) passes with no Reply, the coin is recalled.
- Turbo is a persisted toggle; a tap on the stage Skips the playback in progress. Reduced-motion
  preference replaces the flight with a short crossfade.
- The loading bar shows real milestones: document, script, engine ready, Socket open, `welcome`.
  The overlay lifts once the engine is ready and the Socket is open, so First interactive does
  not wait for `welcome`, which the fixture delays by two seconds on some replies.
- Audio is Web Audio with sounds synthesized at runtime, unlocked on the first gesture anywhere, and
  respects the system silent switch. One persisted toggle mutes audio and vibration. The Bet is
  persisted too.
- The Bet selector is a stepper, quick chips and an editable field, restricted to the integers
  the server accepts. "Max" is the smaller of the last known Balance and the server's maximum.
  Flip is enabled only when a live Quote exists for the current Bet and the Bet does not exceed
  the last known Balance; an insufficient-balance reply is still handled.
- Errors get one message per code and no automatic retry. An internal error leaves Flip enabled
  with the same Quote, because the server creates no Round, does not debit and does not spend the
  Quote.
- The history holds the last 10 settled rounds in memory (Pick, Result, Bet, Applied multiplier,
  Payout, creation time) and is cleared on reload, because the server has no history.
- UI strings are English. Amounts show two decimals and no currency symbol.

**Identity**

- The Socket URL is same-origin, with the Vite dev proxy in development. The `userId` comes from
  the query string with a default. The `sessionId` lives in session storage, so a reload resumes
  the Session and a new tab starts its own.

**Docs cadence**

- Decisions live twice: as an ADR when they are architectural, and in the decision log, which
  stays short and only carries what a reader needs. An ADR is written with the ticket that
  makes the decision.
- The decision log, the AI log, the README, the architecture page, the performance report and the
  known gaps are committed last, once they have been reviewed and trimmed down to what matters.

## Testing Decisions

- A good test here asserts external behavior only: what the client sends, what state it exposes
  and what it emits. No assertions on internal fields, and no dependence on wall-clock time:
  the clock is injected.
- One seam: the client core driven through a WebSocket factory. Unit tests use a scripted
  in-memory Socket that speaks the contract and can delay, duplicate, drop, error and replay
  frames; they assert on what the core sends and on the state it exposes. The same core runs
  against the real mock server with a fixed seed in one integration test that covers connect,
  quote, Round, drop mid-flip, reconnect, replay and Ack.
- A pure-function test for the flip plan: for any starting angle and either Result, the planned
  landing face equals the Result and the angle path is monotonic. It is the only automated check
  of a presentation requirement, because the canvas cannot be asserted in Node.
- Modules under test: transport, Session, quote store, round machine, reconnect and backoff, flip
  plan.
- Not tested: DOM, Pixi canvas, audio output, and feel or timing. Those are verified by hand and
  with the phone recording.
- Prior art: the server suites drive a manual clock and a seeded PRNG for determinism. The client
  tests do the same with an injected clock and a scripted Socket.
- The client suite lives in the client package. The root test script stays the server suite, and
  the recursive workspace command runs both.

## Out of Scope

- Streak: `Round.streak` is in the contract, the brief does not ask for it, and the mock server
  never sends it.
- A second sample game to demonstrate reuse. The seam is argued in the architecture page.
- Internationalisation. One language only.
- History that survives a reload.
- Tests of the DOM, the Pixi canvas or the audio output.
- A public URL. The demo is a recording from a real phone on the same network.
- Real-money hardening: authentication, transport security, device attestation, betting limits,
  and server-side settlement of rounds that are never acknowledged. These are documented, not
  built.
- Separate ADRs. The decision log is the single record.
- Anything the server decides: results, multipliers and balances.

## Further Notes

Server behaviour that shapes the design, read from the mock server's code and tests:

- The Bet is debited when the Round is placed, and the Payout is credited only on the Ack. The
  `round` reply carries no Balance; the `welcome` that carries an Open round already shows the
  debited Balance.
- A Quote lives 30 s, one per Bet, and a new Quote for the same Bet invalidates the previous one.
  The server stores no multiplier in the Quote: it recomputes it when the Round is placed, so a
  Tier shift between Quote and Flip changes the Applied multiplier.
- A `quote_changed` Push reuses the quoteId, reaches only sessions that hold a live Quote, and is
  never replayed. After a drop the multiplier on screen can be stale, which is why the client
  re-quotes after every reconnect.
- A Replay covers only the replies the server never managed to write, with a buffer of 50 and no
  dedupe by reqId. Pushes are never replayed. Correctness therefore rests on `welcome` alone.
- An internal error creates no Round, does not debit and does not spend the Quote. `ROUND_OPEN`
  wins whenever a Round is open. An insufficient-balance code exists although the brief lists
  only four. Acknowledging an already acknowledged Round returns an internal error.
- A Round that is never acknowledged is neither timed out nor settled by the server, and is lost
  with its Payout when the Session expires after 30 minutes.
- Session replacement happens when a socket connects, keyed by `userId` and before `hello`. The
  old socket receives `session_replaced` and then close 4009.
- The two-second latency applies to every Reply, including `welcome` and `pong`, and blocks the
  queue behind it.

Engine measurement behind the stack choice: PixiJS 8.23 builds to a main chunk of 88 KB gzip,
about 150 KB gzip in the worst case with the WebGL renderer. Phaser 4.2.1 builds to a single
354 KB gzip chunk, about 1.8 s of transfer at 1.6 Mbps, and was rejected.

The brief and the mock server disagree in four places: what a Replay covers, the debit that the
lifecycle diagram omits, fields and error codes the brief does not list, and the loss of a Round
that is never acknowledged. Each is recorded in the decision log and the known-gaps list.

Time box: the plan is estimated at 12.5 h against a 12 h limit. Cut rule: if recovery is not
closed by hour 8, the history is dropped next. The six deliverables are the game with a README
and a phone recording, the decision log, the architecture page, the AI log, the performance
report and the known-gaps list.

The commits tell the story in this order: the harness and the artifacts that guide the project,
then the structure of the client, then one commit per ticket, then the documents. The code is
never committed together with the documents, so a reader sees what the client does before
reading what we think about it.
