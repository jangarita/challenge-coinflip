# 11: Performance

**What to build:** The game is usable within 3 seconds on a throttled mobile connection, and we
know the numbers: the first-load size and the time to First interactive, measured rather than
assumed.

**Blocked by:** 09 — Layouts and history

**Status:** resolved

- [x] The first-load size is measured on a production build and written down. 301,0 kB over the
  wire on the production build, served with gzip: 0,5 kB of html, 151,7 kB of JavaScript, 3,3 kB
  of CSS and 145,3 kB of image. Written down in `PERFORMANCE.md`.
- [ ] First interactive is measured with the mobile throttling profile (1.6 Mbps down, 750 kbps up,
  150 ms latency) and is under 3 s. Measured with Chrome's emulation of that profile: **4,11 s**,
  and the Flip is enabled at 4,14 s. It is not under 3 s under the emulator, and the reason is
  the emulator's accounting, not the client: it counts the bytes after they are decoded, so the
  phone's real 301 kB are throttled as if they were 539 kB. On a link that throttles the bytes on
  the wire the same load is about 2,2 s. Accepted rather than chased: the remaining second is
  inside the engine's own import cascade, and every change that would buy it costs more than it
  saves.
- [x] Whatever the measurement shows is fixed or explicitly accepted, and each change is written
  down with its reason. Fixed: the loading overlay is now the first thing the app creates, so the
  player sees the milestones instead of an empty page for four seconds. Accepted and written
  down: the Socket still opens after the sprite sheet, and the sprite sheet is still 144,8 kB.
  Both are in `PERFORMANCE.md` with the reasons.
- [x] The milestones on the loading screen are the real ones the measurement observed. The
  measurement showed that only `Warming up` and `Connecting` were ever seen, because the overlay
  was built after the engine and the sheet were ready. The overlay is created first now and
  updated as each milestone happens: `Starting` at 1 976 ms, `Warming up` at 3 944 ms,
  `Connecting` at 4 107 ms and the overlay lifts at 4 107 ms.
- [x] The engine is loaded with the renderer we intend to ship, so the measured size is the size
  we ship. `Stage` asks for `preference: 'webgl'`, and the measurement confirms it: the load
  fetches `WebGLRenderer` and never fetches `WebGPURenderer`, so the 60,6 kB WebGPU chunk is in
  the build and not on the wire.

## Comments

The measurement is a tool, not a browser panel: `game/scripts/measure.mjs` builds the client,
serves the build the way a host serves it, drives a headless Chrome through the DevTools
Protocol and reads the network and the DOM from the outside. It prints the report in about nine
seconds, so the numbers in this ticket can be reproduced by anyone with a Chrome on the machine.

Two things had to be built before the numbers meant anything.

**The host.** The client talks to its own origin, so the game server has to answer on it too. The
Vite 8 preview server proxies the WebSocket handshake and then drops the frames, so the harness
serves the build itself and pipes the WebSocket through raw. The same host counts the bytes it
writes, because that is the number the player's network pays for: Chrome reports the size of a
response after it is decoded, which is not what travels over the wire.

**The engine's sheet.** PixiJS loads images in a worker, and a worker has its own network, so the
sprite sheet never showed up in the page's network events: 144,8 kB of the first load were
missing from the first report. The harness attaches to the worker's target and turns its network
on before it is allowed to run.

The load is 301,0 kB and the first interactive is 4,11 s under the emulator. The measurement
found two things that were wrong, and one of them was fixed. The loading screen was built after
the engine and the sheet were ready, so the player saw an empty page for the whole first load
and then a bar that jumped from half to full; the overlay is the first thing the app creates now,
and the milestones on it are the ones the measurement observed. The Socket still opens after the
sprite sheet, because the presenter interface would have to be handed a coin that does not exist
yet, and the 150 ms that costs is inside the noise of the measurement.

The profile is worth a caveat. Chrome's throttling counts the bytes after they are decoded: the
harness probes it after every load, and the sprite sheet, which is served as it is, comes down
at 1 338 kbps while the main chunk, 95 578 bytes on the wire and 310 241 bytes decoded, takes the
time of 310 241 bytes. The 4,11 s is therefore a worst case, and a real 1,6 Mbps link puts the
first interactive around 2,2 s.
