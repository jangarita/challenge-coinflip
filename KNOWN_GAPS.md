# Known Gaps

What I deliberately left out of scope, rough edges I accepted for the 12-hour timebox, and differences found between the brief and the mock server code.

## Deliberately Out of Scope

* **Streak bonus UI:** `Round.streak` appears in the brief's type sketch, but isn't part of the expected feature list and the mock server never populates it.
* **Persisted round history:** Only the last 10 settled rounds are kept in memory. Because the mock server has no history endpoint, storing rounds in `localStorage` would display rounds the server no longer knows about after a session expires.
* **Deposits / balance top-up:** Not in the server contract. When balance falls below the minimum bet (`1`), Flip disables and instructs the player to close the tab and open a new one to start a fresh session.
* **Real-money security & compliance:** No auth tokens, server-side bet limits, idempotency keys, responsible-gaming controls, or audit trail. Moving to real money requires replacing URL `userId`s with short-lived signed tokens on the server and adding token handshake/refresh handling on the client (see [DECISIONS.md](DECISIONS.md#12-trust-model-real-money-gaps-and-devtools-tampering)).

## Accepted Rough Edges

* **Cold first load misses `3 s` on Slow 4G:** Lands at `3.0 s – 3.1 s` under wire-byte throttling and `4.0 s – 4.3 s` under Chrome's CDP throttling, with a ~`2 s` blank window before JS mounts the loading bar. Breakdown and next fixes are in [PERFORMANCE.md](PERFORMANCE.md).
* **Not yet playtested in landscape on physical mobile hardware:** Mobile portrait (`390×844`), landscape, and desktop (`1440×900`) were verified in Chrome with real screenshots, but physical phone testing is still pending alongside the demo recording.
* **Placeholder synth audio and Android-only haptics:** Sounds are Web Audio oscillator tones rather than designed casino audio, and `navigator.vibrate` is ignored on iOS Safari.
* **Fixed 25 s quote refresh timer:** Assumes the mock server's 30 s quote lifetime; if the server shortened quote TTL below 25 s without adding a relative `ttlMs` field, expired quotes would fall back to `QUOTE_EXPIRED` and re-quote manually.
* **Silent `ack_round` drop:** If `ack_round` fails after the player already watched the result, no error notice is shown; the client simply re-acknowledges `welcome.openRound` on reconnect.
* **Unbounded reconnect retries:** Backoff caps at `8 s` and keeps retrying until a terminal close code (`4001`, `4004`, `4009`) rather than giving up after N attempts.
* **Drawer keyboard focus:** Opening/closing the mobile History drawer does not trap focus or return it to the trigger button yet.
* **`vite preview` WebSocket proxy quirk:** Vite 8's `vite preview` drops WebSocket frames after the upgrade handshake; `vite dev` works normally, and `measure.mjs` uses its own small static + raw TCP proxy server.

## Server Constraints the Client Cannot Fix Alone

* **Abandoned mid-flip tabs hold an open round for 30 minutes:** Because `ack_round` is sent after playback (so mid-flip reloads can replay `welcome.openRound`), closing a tab mid-flip and never returning leaves the round open until session TTL expiry. A production server needs an auto-settlement job.
* **Duplicated protocol types:** Since `src/` cannot be modified, client wire types live in `game/src/` rather than a shared workspace package.

## Appendix: Mock Server Details Not Mentioned in the Brief

Reading `src/` directly surfaced several behaviors we coded against:

* **Limited replay buffer:** Replays at most 50 unwritten replies (`seq > writtenSeq`) and never replays server pushes (`quote_changed`, `balance_changed`). That is why the client reconstructs state strictly from `welcome` and discards pre-drop quotes.
* **Balance debit timing:** The server subtracts `bet` immediately on `place_round` and adds `payout` on `ack_round`.
* **Extra fields and error/close codes:** `welcome` carries `resumed: boolean`; `Round` carries `createdAt`; errors include `INSUFFICIENT_BALANCE`; custom close codes are `4001` (missing user), `4002` (`hello` must be first), `4004` (unknown game), `4009` (session replaced), and `1011` (simulated drop).
* **Broad fault scope:** Quotes expire after `30 s`, disconnected sessions expire after `30 min`, and the `2 s` latency fault can also delay `welcome` and `pong`.
