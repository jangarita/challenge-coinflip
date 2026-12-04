# 11: Performance

**What to build:** The game is usable within 3 seconds on a throttled mobile connection, and we
know the numbers: the first-load size and the time to First interactive, measured rather than
assumed.

**Blocked by:** 09 — Layouts and history

**Status:** ready-for-agent

- [ ] The first-load size is measured on a production build and written down.
- [ ] First interactive is measured with the mobile throttling profile (1.6 Mbps down, 750 kbps up, 150 ms latency) and is under 3 s.
- [ ] Whatever the measurement shows is fixed or explicitly accepted, and each change is written down with its reason.
- [ ] The milestones on the loading screen are the real ones the measurement observed.
- [ ] The engine is loaded with the renderer we intend to ship, so the measured size is the size we ship.
