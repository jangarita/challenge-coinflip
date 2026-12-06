# 11: Performance

**What to build:** The game is usable within 3 seconds on a throttled mobile connection, and we
know the numbers: the first-load size and the time to First interactive, measured rather than
assumed.

**Blocked by:** 09 — Layouts and history

**Status:** resolved

- [x] The first-load size is measured on a production build and written down. **191,1 kB** over the
  wire on the production build, served with gzip: 0,5 kB of html, 151,7 kB of JavaScript, 3,4 kB
  of CSS and 35,3 kB of image. Written down in `PERFORMANCE.md`.
- [ ] First interactive is measured with the mobile throttling profile (1.6 Mbps down, 750 kbps up,
  150 ms latency) and is under 3 s. Measured four ways: **4,0 s to 4,3 s** with Chrome's
  emulation of the profile, **3,0 s to 3,1 s** with the profile applied to the bytes on the wire,
  **2,5 s** with nothing throttled at all, and **0,50 s to 0,62 s** for the second visit with the
  cache on. Against the server that injects faults, the first visit is under 3 s in **0 of 20**
  runs (median 3 815 ms) and the Flip comes about two seconds late in seven of the twenty,
  because the fixture delays the `welcome` or refuses the Quote. Accepted rather than chased: the
  missing time is the engine's own two rounds of imports, seven round trips' worth of latency on
  a 150 ms link, and the change that would flatten them makes the first chunk bigger.
- [x] Whatever the measurement shows is fixed or explicitly accepted, and each change is written
  down with its reason. Fixed: the loading overlay is now the first thing the app creates, so the
  player sees the milestones instead of an empty page for four seconds, and the sprite sheet went
  from fifteen frames to seven, which took 110 kB off the load and made it 36% lighter. Accepted
  and written down: the engine's two rounds of imports, the second visit's 128,8 kB that the cache
  could have kept, and the page being blank until the bundle arrives. All of it is in
  `PERFORMANCE.md` with the reasons.
- [x] The milestones on the loading screen are the real ones the measurement observed. The
  measurement showed that only `Warming up` and `Connecting` were ever seen, because the overlay
  was built after the engine and the sheet were ready. The overlay is created first now and
  updated as each milestone happens: `Starting` at 2 124 ms, `Warming up` at 3 827 ms,
  `Connecting` at 4 030 ms and the overlay lifts at 4 030 ms.
- [x] The engine is loaded with the renderer we intend to ship, so the measured size is the size
  we ship. `Stage` asks for `preference: 'webgl'`, and the measurement confirms it: the load
  fetches `WebGLRenderer` and never fetches `WebGPURenderer`, so the 60,6 kB WebGPU chunk is in
  the build and not on the wire.

## Comments

The measurement is a tool, not a browser panel: `game/scripts/measure.mjs` builds the client,
serves the build the way a host serves it, drives a headless Chrome through the DevTools
Protocol and reads the network and the DOM from the outside. It has one mode per question: the
default one is Chrome's emulation of the profile, `--wire` applies the profile to the bytes on the
wire, `--warm` measures the second visit with the cache on and `--faults` runs twenty times
against the server that injects faults. It can also take a picture of the game, because the
canvas cannot be asserted in a test.

Three things had to be built before the numbers meant anything.

**The host.** The client talks to its own origin, so the game server has to answer on it too. The
Vite 8 preview server proxies the WebSocket handshake and then drops the frames, so the harness
serves the build itself and pipes the WebSocket through raw. The same host counts the bytes it
writes, because that is the number the player's network pays for: Chrome reports the size of a
response after it is decoded, which is not what travels over the wire.

**The engine's sheet.** PixiJS loads images in a worker, and a worker has its own network, so the
sprite sheet never showed up in the page's network events: 144,8 kB of the first load were
missing from the first report. The harness attaches to the worker's target and turns its network
on before it is allowed to run.

**The probe.** Chrome's throttling counts the bytes after they are decoded, and the harness
proves it after every load: the main chunk is 95 578 bytes on the wire and 310 219 bytes decoded,
and it takes the time of the decoded size. The default mode is therefore a worst case, and the
wire mode is the right number of bytes with a browser that compiles the bundle more slowly than it
does when Chrome throttles it. Both numbers are upper bounds, each for a different reason, and
neither of them is a number for a phone.

The load is 191,1 kB and the first visit takes 3,0 s to 3,1 s with the profile on the wire, and
half a second on the second visit. The measurement found two things that were wrong, and both were
fixed. The loading screen was built after the engine and the sheet were ready, so the player saw
an empty page for the whole first load and then a bar that jumped from half to full; the overlay
is the first thing the app creates now, and the milestones on it are the ones the measurement
observed. And the sprite sheet was fifteen frames of a 184 px coin, 144,8 kB and the last thing to
arrive in every run: seven frames are 34,7 kB, the sheet arrives before the engine does, and the
load is 36% lighter.

What the measurement left alone is the engine's own loading: two rounds of imports, because
PixiJS asks for its renderer in a chain, and each round pays the latency of the profile again.
Flattening them would put the whole of PixiJS in the main chunk and make the first load slower.
The part that no harness can measure is the CPU: the browser compiles the 519 kB of JavaScript
the phone receives, 155 kB of it gzipped, and on a low-end Android that costs more than the 188 ms
this machine spends on it.
