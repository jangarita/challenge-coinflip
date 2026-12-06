# Architecture

The client in `game/` is a single-page app split into three folders: a game-agnostic `core/`, shared DOM controls in `ui/`, and the coin-flip implementation in `games/coinflip/`. The WebSocket inside `core/transport.ts` is the only connection to the server.

## Layers

- `game/src/core/`: Reusable game runtime. Owns the WebSocket wire, session and reconnect rules, round lifecycle, quote refresh, Web Audio synthesis, and the single `ClientState` snapshot. Contains zero coin-flip logic.
- `game/src/ui/`: Shared DOM views (balance, bet selector, quote bar, action button, connection status, notices, mute button, loading bar), one small class per screen region, with no coin-flip terms.
- `game/src/games/coinflip/`: Everything specific to this game: `Pick` and `Round` types, PixiJS coin animation, landing angle math, sprite sheet, result card, Turbo toggle, round history drawer, and the `main.ts` entry point that wires them together.
- `game/src/style.css`: Responsive portrait and landscape layout.

## Diagram

```mermaid
flowchart TB
  subgraph page["Client (game/src)"]
    main["games/coinflip/main.ts<br/>game entry point"]
    ui["ui/<br/>shared DOM HUD"]
    flip["games/coinflip/<br/>PixiJS coin & result card"]
    core["core/<br/>session, round, quotes, transport"]
  end

  server["Mock server<br/>/games/coinflip"]

  flip -->|"implements RoundPresenter:<br/>launch, present, recall, skip"| core
  core -->|"ClientState snapshots"| main
  main --> ui
  main --> flip
  core -->|"WebSocket frames (reqId)"| server
  server -->|"replies & pushes"| core

  classDef house fill:#f5eddb,stroke:#faaf0f,color:#000000
  class server house
```

## Where the server boundary sits

1. **Wire (`core/transport.ts`):** Opens the socket, attaches a `reqId` to each outgoing message, pairs replies by `reqId`, drops duplicates or replies from closed sockets, and sends `ping` every 5 s because the server never initiates heartbeats.
2. **Generic game types (`core/protocol.ts`):** `core/` only requires a game's `Pick` to be a string and its `Round` to carry an `id` (see [ADR 0005](docs/adr/0005-the-core-is-generic-over-the-game-contract.md)). Fields like `'heads'`, `'tails'`, `result`, and `payout` are defined in `games/coinflip/protocol.ts` and read only by the presenter and views.
3. **Server-owned numbers:** `core/` never computes outcomes, multipliers, or balances. It stores the latest balance and quote received from the server, and only calculates `bet * quotedMultiplier` (in integer cents) to preview potential payout on screen.

## Framework vs. game-specific modules

| Path | Reusable? | Role in a second game |
| --- | --- | --- |
| `core/socket.ts` | Yes | Thin `WebSocket` wrapper so Node tests can pass an in-memory socket |
| `core/protocol.ts`, `transport.ts` | Yes | House framing, `reqId` matching, and `ping`/`pong` |
| `core/client.ts` | Yes | Session storage, reconnect backoff, and per-code error handling |
| `core/round.ts` | Yes | 5-phase round machine; drives the game's `RoundPresenter` |
| `core/quotes.ts` | Yes | Bet debounce, 25 s quote refresh, and `quote_changed` updates |
| `core/audio.ts` | Yes | Web Audio cues, gesture unlock, mute persistence, and Android haptics |
| `core/history.ts`, `notice.ts`, `backoff.ts`, `stage.ts`, `emitter.ts` | Yes | Shared state helpers and PixiJS canvas host |
| `ui/*` | Mostly | Reused directly; a game with extra controls adds its own view modules |
| `games/coinflip/*` | No | Coin sprite sheet, angle math, PixiJS scene, pick buttons, result card, history drawer |

## How a second game reuses it

Adding another game (for example `games/dice/`) leaves `core/` and `games/coinflip/` untouched (see [ADR 0002](docs/adr/0002-core-games-and-ui.md)):

1. **Define types:** Declare its `Pick` and `Round` shapes in `games/dice/protocol.ts`.
2. **Implement `RoundPresenter`:** Provide four methods: `launch()` when the bet goes out, `present(round, quotedMultiplier)` when the server answers, `recall()` if the request errors or times out, and `skip(round)` to cut playback short. `core/round.ts` sends `ack_round` only after `present` or `skip` resolves.
3. **Wire `main.ts`:** Mount the stage and HUD views, then instantiate `GameClient` with the new endpoint (`/games/dice`) and its own `sessionStorage` key.
4. **Add an HTML entry:** Register the new page in Vite's build config.

We intentionally skipped building a plugin or game-registry layer for one game. Four methods on `RoundPresenter` are enough to keep money and session rules out of the visuals without guessing what game #2 will look like.
