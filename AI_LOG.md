# AI Log

I built the client with a coding agent (shell, file, and headless Chrome access), Context7 for current PixiJS 8 and Vite 8 docs, read-only review sub-agents, and Google Stitch for the visual UI pass.

To keep the work disciplined, I followed a spec-driven and test-driven workflow inspired by Matt Pocock's prompt structure: interrogating `src/` before writing a spec, breaking the spec into vertical tickets, implementing one ticket per commit test-first, and running two fresh-context diff reviews (code standards + ticket spec) before each commit. Below is how that played out across the Git history, in commit order.

## 1. Planning, stack benchmark, and vertical slicing (`25cdfc0`)
* **Asked:** Read the brief and `src/`, recommend a mobile stack, stress-test protocol edge cases, write the spec, and split it into vertical tickets.
* **Rejected:** The agent initially suggested CSS 3D transforms with no rendering engine. I rejected that because growing to ten games shouldn't force a rewrite of the stage layer, and asked for minimal Vite builds first: PixiJS 8.23 (`88 kB` gzipped main chunk) beat Phaser 4.2.1 (`354 kB`) for the `3 s` mobile budget while leaving the HUD in plain DOM/CSS.
* **Kept:** Making `welcome` the sole recovery mechanism (reading `src/server.ts` revealed the replay queue holds at most 50 unwritten replies and drops server pushes) and committing one vertical slice at a time.

## 2. Tickets 01–02: Toolchain, handshake, and loading screen (`d4dd6bb`, `36d1e98`)
* **Asked:** Scaffold the `game/` workspace package and implement `hello -> welcome`, server-driven balance, `5 s` `ping` heartbeats, and the loading bar.
* **Rejected:** Keeping the loading overlay up until `welcome` arrives, because the mock server delays 15% of replies by `2 s` and would blow the `3 s` target on roughly 1 in 7 loads.
* **Rejected & corrected:** During headless browser verification, the agent relied on DOM accessibility text dumps (`BALANCE 1000.00`, `Connected`) to claim the UI looked right. Taking an actual screenshot showed the PixiJS `<canvas>` was appended *after* the HUD and painted solid black over the controls. I fixed canvas ordering/z-index and required screenshots on every UI ticket after that.

## 3. Ticket 03: Live quoting and potential payout (`bb77a09`)
* **Asked:** Build `QuoteStore` (`150 ms` bet debounce, pre-expiry refresh, `quote_changed` handling, integer-cent payout preview) and the bet selector controls.
* **Rejected:** Computing quote countdowns from `expiresAt - Date.now()`, which breaks on phones with skewed clocks. Measured elapsed time from the local request instead (`25 s` refresh on a `30 s` server TTL) and marked the current quote `stale` while its replacement is in flight so Flip pauses safely without flickering `--`.

## 4. Ticket 04: Round machine, landing math, and `ack_round` (`44d90d8`)
* **Asked:** Drive the 5-phase round lifecycle in `core/round.ts`, animate the coin flip, show the payout count-up, and acknowledge the round after playback.
* **Changed:** Replaced constant-velocity spin + fixed half-turns (which stopped on tilted edge frames) and reply-time landing plans (which jumped when fast replies waited out the `1.1 s` minimum flight) with `planFlip(startAngle, result)`, evaluated at the moment landing begins so the coin always lands flat on `0` (`heads`) or `π` (`tails`). Kept quotes unspent on failed requests so players don't lose a live quote on an error.

## 5. Ticket 05: Turbo, Skip, and reduced motion (`2062d7b`)
* **Asked:** Add a persisted Turbo toggle (`0.25 s` flight, instant payout), stage-tap / `Escape` Skip, and a `prefers-reduced-motion` crossfade without ever changing the outcome.
* **Corrected:** Diff review caught that the first reduced-motion crossfade faded out the visible face and faded in the *opposite* face, flashing the wrong side whenever the coin already showed the winning face. Fixed it to stay put when already on `round.result`, and queued skips tapped during `requesting` (`skipRequested`) so they snap to `round.result` only once the server replies.

## 6. Ticket 06: Per-code refusal handling and `5 s` timeout (`47eb921`)
* **Asked:** Handle `INTERNAL`, `QUOTE_EXPIRED`, `ROUND_OPEN`, `INVALID_BET`, `INSUFFICIENT_BALANCE`, and `5 s` request silence with explicit recovery paths.
* **Rejected:** Auto-retrying `place_round` on `INTERNAL` or `QUOTE_EXPIRED` (risks double bets or unconfirmed multipliers), and clamping `INSUFFICIENT_BALANCE` against the on-screen balance (changed to call `get_balance` first since our displayed balance may be stale).
* **Corrected:** Review exposed a `QuoteStore.discard(bet)` bug where changing the bet mid-flight cancelled the refresh timer for the *new* bet, plus notice copy that claimed *"The bet was lowered"* before `get_balance` had returned.

## 7. Ticket 07: Session reconnect and `welcome.openRound` replay (`3f664e9`)
* **Asked:** Reconnect with `sessionId` using jittered backoff, show a recovery banner while keeping controls usable, and replay or re-acknowledge `welcome.openRound`.
* **Rejected:** Reusing pre-drop `quoteId`s across reconnects, since missed `quote_changed` pushes are never replayed.
* **Corrected:** Fresh-context diff reviews caught four real bugs before commit: a guard in `beginRecovery()` that stopped retrying altogether if the replacement socket died before `welcome`, `get_quote` timeouts not triggering recovery, re-acks firing while the coin was still in the air, and `welcome` clearing an unread refusal `Notice`.

## 8. Ticket 08: Web Audio synthesis and haptics (`2717068`)
* **Asked:** Implement launch, land, win, and loss audio cues unlocked on the first gesture, plus a persisted mute toggle and landing vibration.
* **Changed:** Synthesized all four cues with Web Audio oscillators (`0 kB` network cost, staying in iOS's ambient session so the hardware silent switch is respected) and unlocked on `keydown` as well as `pointerup` so keyboard users get sound too.

## 9. Ticket 09: Responsive layouts and settled-round History (`63fda15`)
* **Asked:** Lay out portrait (`390×844`) and landscape/desktop (`1440×900`) from a single DOM tree, keep the last 10 settled rounds in memory, and disable Flip cleanly when balance can't cover the bet.
* **Kept & changed:** Kept `core/history.ts` generic over `Round` (recording a round only after `acked` confirms the payout, and ignoring unresumed new sessions) and tracked stage size with a `ResizeObserver` rather than `window.resize` so mid-flip rotations and appearing notices never misplace the coin. Rejected adding a "Reset Balance" button in the UI because in a casino client that amounts to a free-money button.

## 10. Ticket 10: Real-server mid-flip drop integration test (`e78e910`)
* **Asked:** Test the full round loop and mid-flip socket drop against `src/main.ts` as a child process with a fixed seed.
* **Rejected:** Using the server's random ~`180 s` drop timer, which resets on every connection and cannot target an in-flight flip. Instead enabled the latency fault, watched the server's JSON stdout for `place_round`, closed the client socket before `round` was written, and asserted recovery from `welcome.openRound`.

## 11. Playtesting fixes, sprite sheet coin, and Stitch UI pass (`0841594`, `9ad43cd`, `835a551`)
* **Asked:** Test multi-tab broke-session recovery against the live server, swap procedural coin graphics for a sprite sheet, and refine the mobile/desktop shell with Google Stitch.
* **Corrected:** Testing two tabs against `src/server.ts` showed Ticket 09's *"open a new tab"* copy was wrong: an open tab hands its zero-balance session over to the new tab (`session_replaced`), so `0841594` changed it to *"Close this tab and open a new one"* (and I fixed it again when Stitch's copy reintroduced *"open a new tab"*). Mobile screenshot checks also caught below-the-fold History causing accidental page scroll that pushed Flip away from the thumb (fixed in `835a551` by moving History into a slide-over drawer), landscape balance overlap, and CSS overriding `[hidden]` on the History header.

## 12. Ticket 11: Slow 4G harness and first-load cuts (`810304c`)
* **Asked:** Build `game/scripts/measure.mjs` for the `1.6 Mbps / 750 kbps / 150 ms` profile and bring first-load weight down.
* **Corrected:** Caught two measurement bugs in the initial script: it missed the sprite sheet request inside PixiJS's Web Worker, and it didn't separate Chrome CDP's decoded-byte throttling from actual gzipped wire bytes (solved by adding `--wire`).
* **Changed:** Cut the coin sprite sheet from 15 frames (`144.8 kB`) to 7 (`35.3 kB` WebP) and moved `LoadingOverlay` creation to the start of `boot()` so `Starting` and `Warming up` render immediately instead of leaving a ~`4 s` blank screen.
