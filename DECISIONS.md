# Decision Log

Technical choices behind the coin-flip client, roughly in the order they were made. Architectural records with narrower scope live under [docs/adr/](docs/adr/).

## 1. Stack: TypeScript, PixiJS 8 for the coin, and plain DOM for the HUD

**Decision.** I built the client in strict TypeScript with Vite 8, using PixiJS 8.23 only for the coin stage and plain HTML/CSS for the HUD, tested with Vitest (see [ADR 0001](docs/adr/0001-pixijs-for-the-coin-and-the-dom-for-the-hud.md)).

**Options.** Pure CSS 3D transforms with no WebGL engine; Phaser 3/4 as an all-in-one game engine; PixiJS for canvas + React/Preact for the HUD.

**Why.** CSS 3D is smaller for a single coin, but the brief asks for code that can grow into ten games, and bolting on a WebGL renderer later forces a rewrite of the stage layer. Between engines, I measured two minimal Vite builds against the 3 s Slow 4G budget: Phaser 4.2.1 produced a 354 kB gzipped main chunk (~1.8 s of transfer alone at 1.6 Mbps), whereas PixiJS 8.23 came in at 88 kB gzipped (~152 kB total JS with WebGL). Skipping Phaser meant giving up built-in scenes, tweens, particles, and audio helpers, so I wrote small purpose-built modules for flight easing, Web Audio tones, and 10 win sparkles. Skipping React/Preact kept bundle size down and gave native mobile numeric inputs, focus rings, and CSS media queries, at the cost of manual DOM updates in `ui/`. On a low-end Android phone, the GPU workload is tiny: WebGL is forced (never fetching the 60.6 kB WebGPU chunk), there is one `1288×184` WebP sprite sheet (`35.3 kB`), shadow geometry is cached in `coin.ts` so idle frames don't rebuild vertices at 60 fps, and the DOM HUD doesn't reflow while the coin spins. The main cost on budget Android hardware is parsing and compiling ~646 kB of uncompressed JS once on cold load.

**Revisit.** For 20 games over two years with a team of five, manual DOM classes would get repetitive fast. I would add Preact with shared design tokens for HUDs/modals/paytables, extract `core/` and shared wire types into workspace packages, build a shared asset/audio/localization pipeline, and run Playwright smoke tests in CI.

## 2. Package boundary and the four-method `RoundPresenter` interface

**Decision.** The client lives in its own `game/` workspace package so the mock server files stay untouched. Inside `game/src/`, `core/` handles transport, sessions, quotes, and round state, `ui/` holds reusable HUD controls, and `games/coinflip/` implements a four-method `RoundPresenter` interface (`launch`, `present`, `recall`, `skip`; see [ADR 0002](docs/adr/0002-core-games-and-ui.md)).

**Options.** Putting everything in one folder; building a multi-game registry and plugin loader upfront; separating `core/` and `games/coinflip/` across a single presenter interface.

**Why.** Designing a plugin framework around one game mostly produces wrong guesses. A four-method presenter interface is enough to keep session and money rules completely free of coin-flip code while showing clearly what a second game needs to implement.

**Revisit.** Only building game #2 will prove whether four methods are enough; a game with mid-round player choices (like Mines or Blackjack) would need interactive step hooks on top of `present(round)`.

## 3. Keeping connection state and round state separate inside one snapshot

**Decision.** `GameClient` emits one immutable `ClientState` snapshot containing independent `connection` (`idle`, `connecting`, `ready`, `recovering`, `terminal`) and `round` (`idle`, `requesting`, `presenting`, `acknowledging`, `settled`) groups (see [ADR 0003](docs/adr/0003-one-nested-state-snapshot.md)).

**Options.** A flat object of booleans; merging connection and round into a single state machine; separate event emitters per view; XState.

**Why.** In the brief's diagram, both server errors and socket drops point to `Recovering`, but the player needs different behavior for each. When the server replies `INTERNAL` (1 in 15 flips), the socket is healthy: `connection.state` stays `ready` and the player can press Flip right away. When the socket drops or times out, `connection.state` moves to `recovering` while `round` tracks whether a round is waiting to be restored. One combined snapshot keeps those two concerns orthogonal and lets Node tests assert on the entire client state at once.

**Revisit.** If round flows grew beyond five phases, a small declarative transition table would be safer than handwritten methods.

## 4. Server boundary: `core/` owns the round lifecycle, presentation only reads `Round`

**Decision.** `core/round.ts` is the only module allowed to send `place_round`, `get_open_round`, and `ack_round`. It is generic over `Pick` and `Round` (requiring only `round.id`; see [ADR 0005](docs/adr/0005-the-core-is-generic-over-the-game-contract.md)). `CoinFlipPresenter` receives `round` read-only to animate the coin and result card, and `core/round.ts` sends `ack_round` only after `present()` or `skip()` resolves.

**Options.** Triggering `ack_round` as soon as the `round` frame arrives; firing a best-effort `ack_round` on `pagehide`; letting the presenter manage round state.

**Why.** That boundary is where "the server decided" ends and "the client shows" begins: `core/` advances state strictly on server replies without knowing what `'heads'` or `'tails'` mean, and presentation code reads `round.result` and `round.payout` without being able to compute outcomes or settle the round. Waiting until playback finishes to send `ack_round` guarantees that reloading mid-flip finds the round still open in `welcome.openRound` and replays it.

**Revisit.** If a player closes the tab mid-flip and never comes back, the round stays open on the server until the 30-minute session TTL expires; a real backend would pair client acks with a server-side auto-settlement policy.

## 5. Never calculating balance on the client

**Decision.** The client never adds or subtracts bets or payouts locally. `connection.balance` simply stores the latest number reported by `welcome`, `balance`, `acked`, or `balance_changed`. The only client-side math is `bet * quotedMultiplier` (rounded in integer cents) to preview potential payout before flipping.

**Options.** Subtracting `bet` optimistically on Flip and adding `payout` locally before `acked`.

**Why.** The mock server debits `bet` on `place_round` and credits `payout` on `ack_round`. Doing separate math in the browser creates drift if a push or reply drops, and blurs the rule that every balance shown comes from the server.

**Revisit.** If product wanted the top-bar balance itself to animate smoothly on a win, it would still animate strictly between the previous server balance and the new `acked.balance`.

## 6. Socket drops, mid-flip reloads, and telling slow replies from lost ones

**Decision.** Every request has a 5 s timeout, and the client sends `ping` every 5 s, treating 2 missed `pong`s (10 s) as a dead connection. On a drop, reload, or timeout, the client reconnects with `sessionId` from `sessionStorage` using exponential backoff with jitter (capped at 8 s; see [ADR 0004](docs/adr/0004-the-client-reconnects.md)). It never resends `place_round` or any other request; it rebuilds state solely from `welcome`. While recovering, a banner appears over the stage (`Reconnecting...`) and Flip is disabled, while bet and pick controls remain usable. Terminal close codes (`4001`, `4004`, `4009`) and `session_replaced` stop reconnection cleanly.

**Options.** Resending timed-out `place_round` frames with the same `reqId`; relying on the mock server's replay queue; using a shorter 2 s timeout.

**Why.** From the browser, a slow reply and a lost reply look identical until you pick a cutoff. Because the mock server injects a 2 s delay on 15% of frames (including `welcome` and `pong`), a 5 s timeout lets delayed replies succeed normally while catching genuinely dead sockets. Resending `place_round` is unsafe because the mock server does not deduplicate `reqId`s and could charge a second bet. Its replay buffer also caps at 50 unwritten replies and drops pushes, so the client refuses to trust pre-drop quotes, frames from old sockets, or unconfirmed in-flight requests. Instead, on `welcome`: if `openRound` is present and hasn't been shown in this tab load (tracked in an in-memory `Set` of `round.id`s), the client plays it back (including `round.multiplier`) and acknowledges it; if it was already shown before the `ack` dropped, it re-sends `ack_round` without replaying the spin; if `openRound` is `null` (or `welcome.resumed` is `false`), any spinning coin recalls to rest and no result is invented.

**Revisit.** Fixed 5 s / 10 s thresholds should be tuned against real mobile p95/p99 RTTs once production telemetry exists.

## 7. Quote lifecycle, clock skew, and re-quoting after reconnects

**Decision.** Bet edits debounce for 150 ms before sending `get_quote`. Quotes refresh 25 s after the request was sent (5 s before the server's 30 s expiry) using elapsed local time rather than parsing `expiresAt` (see [ADR 0006](docs/adr/0006-the-quote-store-owns-the-quote-lifetime.md)). During a scheduled 25 s refresh, the previous multiplier stays on screen marked `stale` (disabling Flip briefly without visual flicker). After a socket drop, however, `quotes.clear()` wipes cached quotes (`--` until the fresh `get_quote` resolves). If the server's applied `round.multiplier` differs from what was quoted, the result card shows both (`1.85x (quoted 1.90x)`).

**Options.** Comparing `expiresAt` against `Date.now()`; keeping pre-drop quotes across reconnects; waiting for `QUOTE_EXPIRED` errors instead of refreshing proactively.

**Why.** Phones with skewed system clocks will either treat every `expiresAt` timestamp as already expired or never refresh it; measuring elapsed ms from the request avoids wall-clock bugs. Wiping quotes on disconnect is necessary because the server does not replay missed `quote_changed` pushes on reconnect, so a pre-drop multiplier cannot be trusted.

**Revisit.** Having the server return a relative `ttlMs` field alongside `expiresAt` would remove the hardcoded 30 s / 25 s assumption on the client.

## 8. Coin timing, landing math, celebrations, Turbo, and Skip

**Decision.** Pressing Flip launches the coin immediately (`260 ms` rise into a gentle hover spin). Normal flips enforce a `1.1 s` minimum flight so fast local replies still carry weight; slow replies simply keep the coin spinning in suspense until `round` arrives (or `recall()` brings it down smoothly in `300 ms` on error/timeout). Once landing begins, `planFlip()` (`games/coinflip/flip.ts`) picks the next clean `heads` (`0`) or `tails` (`π`) angle ahead of the coin's pose and eases into it over `400 ms`, followed by a `40 ms` Android vibration and a low thud. Wins add 10 gold sparkles, a 3-note ascending chime, and a `600 ms` payout count-up. Turbo (`250 ms` flight, `200 ms` landing, instant payout) persists in `localStorage`; tapping the stage or pressing `Escape` skips the current round; `prefers-reduced-motion` swaps the spin for a `220 ms` crossfade.

**Options.** Waiting for `round` before starting the animation; spinning at a fixed velocity without steering the final angle; planning the landing angle at the moment the reply arrives rather than when landing starts.

**Why.** Launching on Flip hides normal network latency and turns the mock server's 2 s delay fault into natural anticipation. I tried unsteered constant spin first and rejected it because the coin stopped on edge-on frames; I also had to fix an early bug where planning the target angle on reply arrival (before minimum flight ended) caused jumps on fast responses. Neither Turbo nor Skip can ever alter the outcome: both read `round.result` from the server, and if the player taps Skip while `place_round` is still in flight, `RoundMachine` records `skipRequested` and snaps to `round.result` only after the server replies.

**Revisit.** All durations (`1.1 s`, `400 ms`, `600 ms`) were tuned on desktop and DevTools viewports; playtesting on physical phones may call for snappier defaults.

## 9. Asset and boot loading strategy

**Decision.** `LoadingOverlay` mounts as the very first DOM element when `main.ts` runs (`Starting`), then PixiJS WebGL and the 7-frame WebP coin sheet (`35.3 kB`) load in parallel (`Warming up`). Once they resolve, `GameClient` opens the WebSocket and lifts the overlay as soon as the socket opens, without waiting for `welcome` or the initial `get_quote`.

**Options.** Keeping the loading screen up until `welcome` and `get_quote` finish; using a 15-frame sprite sheet (`144.8 kB`); bundling audio files.

**Why.** Because the mock server injects a 2 s delay on 15% of `welcome` replies, gating the overlay on `welcome` would add 2 full seconds on roughly 1 in 7 loads. Cutting the coin sheet from 15 frames to 7 (sharing the edge-on frame across both halves of a rotation) saved `109.5 kB` without hurting spin readability.

**Revisit.** Two clear wins remain (see [PERFORMANCE.md](PERFORMANCE.md)): opening the WebSocket in parallel with `Stage.create()` instead of after it (~200 ms saved on Slow 4G), and putting an inline HTML/CSS bar in `index.html` so the screen isn't blank during the first ~2 s while JS downloads.

## 10. Synthesized Web Audio and Android haptics

**Decision.** All four sound cues (`launch`, `land`, `win`, `loss`) are synthesized at runtime with Web Audio oscillators (`0 kB` network cost) and unlocked on the first `pointerup` or `keydown`. A single persisted mute button controls both audio and `navigator.vibrate(40)` on landing.

**Options.** Shipping MP3/WebM sprites; adding a "Tap to Start" splash gate; separate sound and vibration toggles.

**Why.** Zero audio bytes helps the 3 s mobile budget, avoiding a splash gate removes friction, and routing through Web Audio without overriding `audioSession` respects the hardware silent switch on iOS. Unlocking on `keydown` as well as `pointerup` covers keyboard play.

**Revisit.** Oscillator tones are placeholders; a shipped game would load a small compressed audio sprite after first interactive.

## 11. Explicit recovery per error code, never auto-retrying bets

**Decision.** Every refusal maps to a specific recovery action and message (`core/notice.ts`): `INTERNAL` recalls the coin, keeps the live quote, and lets the player flip again; `QUOTE_EXPIRED` recalls the coin and fetches a fresh quote; `ROUND_OPEN` fetches `get_open_round` and plays it; `INVALID_BET` clamps the bet; `INSUFFICIENT_BALANCE` queries `get_balance` first and lowers the bet to what the server confirms. Failed `place_round` calls are never retried automatically.

**Options.** Showing a generic error toast; silently retrying `place_round` on `INTERNAL` or after refreshing `QUOTE_EXPIRED`.

**Why.** On the 1-in-15 `INTERNAL` failure, the player sees the coin return without landing and a clear notice explaining no bet was placed, which is honest and keeps them in control. Auto-retrying a 500 error in a real-money system risks double-betting if the backend processed the first request, and auto-retrying after `QUOTE_EXPIRED` would wager at a new multiplier the player hasn't confirmed.

**Revisit.** If the server accepted a client-generated idempotency token per `place_round`, network-level retries before outcome generation could be made safe.

## 12. Trust model, real-money gaps, and DevTools tampering

**Decision.** `userId` comes from the query string, `sessionId` lives in per-tab `sessionStorage`, and no authoritative money or outcome state is stored on the client.

**Options.** Generating a random `userId` in `localStorage`; trusting DOM/client state for bet validation.

**Why.** Someone opening DevTools will immediately try changing `?userId=` in the URL, editing the balance or multiplier in the DOM/memory, tweaking `sessionStorage`, or sending raw WebSocket frames (`place_round`, `ack_round`) from the console. Against this client and server, changing `userId` switches accounts because the mock protocol has no auth, while DOM edits and forged frames fail: the server validates bet limits, quote ownership, balance, and open-round state on every request, and its next reply overwrites any tampered UI value. Before handling real money, the **backend** would need signed short-lived auth tokens instead of URL `userId`s, rate/bet limits, idempotency, and audit logging; the **client** would need to pass and refresh that auth token on handshake, clear session state on logout/expiry, and enforce strict CSP.

**Revisit.** Auth token handshakes and refresh flows are outside the mock server contract.

## 13. Testing strategy: fast Node suites at the WebSocket boundary

**Decision.** Unit tests exercise `core/` through an in-memory `FakeSocket` and deterministic clocks, pure tests verify `planFlip()` angle math, and `integration.test.ts` boots the real mock server as a child process to test mid-flip socket drops and fault recovery. Visual layout, PixiJS rendering, and Web Audio output are verified manually rather than unit-tested.

**Options.** Mocking internal classes (`QuoteStore`, `RoundMachine`) in isolation; full browser Playwright suites for every state transition.

**Why.** Driving `GameClient` as a unit through `FakeSocket` tests real interactions between session, quote, and round logic in milliseconds in Node without brittle DOM/WebGL mocks, while one real-server integration test proves our wire assumptions match `src/`.

**Revisit.** Adding one headless Playwright test in CI covering page reload mid-flip so DOM wiring regressions are caught automatically.

## 14. Single responsive DOM and History as a drawer

**Decision.** One DOM tree adapts via CSS between mobile portrait (`390×844`, thumb controls pinned at the bottom) and desktop/landscape (`1440×900`, docked side panel). The last 10 settled rounds live in memory only and open in a slide-over drawer on mobile. When balance drops below `BET_MIN`, Flip disables and tells the player to **close this tab and open a new one** rather than just opening a second tab.

**Options.** Separate mobile/desktop component trees; stacking History below the controls with page scroll; saving History in `localStorage`; adding a "Reset Balance" button.

**Why.** Keeping one DOM tree preserves animations across orientation changes. Stacking History below the fold caused accidental scrolling on mobile that pushed the Flip button away from the thumb. Because the mock server binds one active session per `userId`, opening a new tab while the old one is open inherits the broke session; closing the tab first drops the active connection and clears `sessionStorage` so the next tab starts fresh.

**Revisit.** Trapping and restoring keyboard focus when the mobile History drawer opens and closes.

## 15. Working method: AI rejections and what I'm least sure about

**Decision.** I drove AI coding agents through a spec-first, test-first workflow (stress-testing against `src/` before writing specs, slicing vertically, and running separate review passes on every diff) and verified all UI work with real screenshots rather than DOM text dumps.

**Options.** Letting the agent iterate freely from the prompt; trusting automated accessibility-tree snapshots for UI checks.

**Why (two concrete rejections).**
1. *Skipping a rendering engine:* When asked to pick a stack, the agent recommended CSS 3D transforms with no engine. I rejected that because growing to ten casino games on CSS transforms is a dead end, and asked for actual Vite bundle measurements first, which showed PixiJS WebGL (`88 kB` main chunk) fit far better than Phaser (`354 kB`).
2. *DOM snapshots as visual proof:* During browser checks, the agent reported the layout was healthy based on accessibility snapshots (`BALANCE 1000.00`, `Connected`). I rejected text snapshots and demanded real screenshots, which immediately exposed that the PixiJS `<canvas>` had been appended *after* the HUD and painted solid black over the controls, along with four mobile scroll and overlap bugs.

**Least sure about (and how to verify).** The one thing in this repo I am least sure about is whether the fixed `5 s` request timeout and `10 s` missed-pong threshold (`core/transport.ts`) are right for real cellular networks. They work cleanly against the mock server's fixed `2 s` latency fault, but real mobile connections suffer bursty packet loss and radio state transitions where killing the socket at `5 s` could trigger unnecessary reconnect loops. To find out if I got it right, I would log client-side timeout rates, RTT distributions on `ping`/`pong`, and how often a reconnect immediately finds an already-decided `welcome.openRound` in staging/production telemetry, then adjust the timeout above real p99 latency.
