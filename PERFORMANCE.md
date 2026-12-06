# Performance Report

Measured against a gzipped production build (`vite build`) using `game/scripts/measure.mjs`, which serves `game/dist/` and drives headless Chrome 158 (Windows, ANGLE/D3D11) over CDP at a `390×844` (`2x` DPR) mobile viewport.

* **Network profile:** `1.6 Mbps` down, `750 kbps` up, `150 ms` RTT (Slow 4G from the brief).
* **First interactive definition:** When the loading overlay lifts (`Stage` + sprite sheet ready and WebSocket open) so pick and bet controls respond. It does not wait for `welcome`, since the mock server delays 15% of replies by `2 s`.

## Summary

| Mode | First interactive | Wire transfer | Command |
| --- | --- | --- | --- |
| Chrome CDP throttling (default) | **4.0 s – 4.3 s** | `191.1 kB` | `pnpm --filter draftea-coinflip-client measure` |
| Server wire throttling (`--wire`) | **3.0 s – 3.1 s** | `191.1 kB` | `pnpm --filter draftea-coinflip-client measure:wire` |
| Unthrottled local (`--local`) | `2.5 s` | `191.1 kB` | `node game/scripts/measure.mjs --local` |
| Warm repeat visit (`--warm`) | **0.50 s – 0.62 s** | `128.8 kB` | `pnpm --filter draftea-coinflip-client measure:warm` |

* **First-load wire size:** **`191.1 kB`** (`0.5 kB` HTML, `3.4 kB` CSS, `151.7 kB` JS across entry + WebGL chunks, `35.3 kB` WebP coin sprite sheet; ~`0.2 kB` difference from per-file rounding). Uncompressed build output on disk is `646.0 kB` of code plus the `35.3 kB` image; the `60.6 kB` WebGPU chunk is never downloaded because WebGL is forced.
* **With server fault injection (`--faults`, 20 runs under CDP throttle):** `0 / 20` runs beat `3 s` (`3,815 ms` median, `4,043 ms` worst; Flip button enabled at `3,968 ms` median, `5,974 ms` worst when the `2 s` delay hit `welcome` or `get_quote`).
* **Why two throttling modes are shown:** Chrome's CDP network emulation throttles *decoded* asset sizes rather than gzipped wire bytes (`310,219 B` vs `95,578 B` on the main JS chunk), overstating download time. `--wire` throttles actual gzipped bytes at the HTTP server, though local runs showed ~`1 s` of desktop JS compile variance. Real low-end Android CPU parse/compile times still need testing on physical hardware.

## Sample Cold-Load Timeline (CDP default)

| Time | Event |
| --- | --- |
| `191 ms` | HTML arrives |
| `500 ms` | CSS arrives |
| `1,962 ms` | Main JS chunk arrives and starts executing |
| `2,124 ms` | Loading overlay mounts (`Starting`) |
| `2,982 ms` | 7-frame WebP coin sprite sheet finishes downloading |
| `3,827 ms` | PixiJS WebGL stage ready (`Warming up`) |
| `4,030 ms` | WebSocket opens; loading overlay lifts (interactive) |
| `4,087 ms` | `welcome` arrives; balance renders |
| `4,092 ms` | Initial quote arrives; Flip button enables |

## What Changed Because of Measurement

1. **Cut the coin sprite sheet from 15 frames to 7 (`144.8 kB` -> `35.3 kB`):** Saved `109.5 kB` (`301.0 kB` -> `191.1 kB` total wire size), brought `--wire` first interactive down from `3.3 s – 3.7 s` to `3.0 s – 3.1 s`, and stopped the image from being the slowest asset on load (`3,931 ms` -> `2,574 ms`).
2. **Mounted the loading overlay before booting PixiJS:** Originally the overlay was created after `Stage.create()` and asset loading resolved, leaving a blank screen for nearly `4 s`. Mounting it at the start of `boot()` shows `Starting` and `Warming up` progress as soon as the entry JS runs.

## Remaining Bottlenecks Left as Known Rough Edges

* **Cold load misses the `3 s` target by `0.1 s – 1.3 s`:** Two sequential steps account for the gap: PixiJS dynamically imports its WebGL renderer across two RTTs, and `main.ts` currently opens the WebSocket *after* `Stage.create()` finishes (`3,827 ms` -> `4,030 ms`). Starting the WebSocket handshake in parallel with `Stage.create()` would save ~`200 ms` and push `--wire` under `3.0 s`.
* **Blank screen for the first ~`2 s` on Slow 4G:** Because `LoadingOverlay` is built in JS, nothing renders while the main bundle downloads (`500 ms` -> `2,124 ms`). Inlining a small HTML/CSS progress shell in `index.html` would give immediate visual feedback.
* **Warm visits still transfer `128.8 kB`:** The test server in `measure.mjs` does not set `immutable` cache headers on hashed Vite assets yet; warm loads already finish in ~`0.5 s`, so this was left alone.
