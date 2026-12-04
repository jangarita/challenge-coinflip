# 05: Turbo and Skip

**What to build:** Turbo and Skip make the playback shorter without changing what happened. The
Turbo toggle persists, a tap on the stage ends the current playback, and the reduced-motion
preference replaces the flight with a short crossfade.

**Blocked by:** 04 — Flip, land and settle

**Status:** ready-for-agent

- [ ] Turbo shortens the flight, skips the Payout count-up and the long celebration, and its setting persists across reloads.
- [ ] A tap on the stage ends the playback in progress, lands on the same Result and sends the Ack right away.
- [ ] With the reduced-motion preference set, the flight is replaced by a short crossfade and the same Result is shown.
- [ ] Turbo and Skip never change the Result, the Applied multiplier or the Payout.
- [ ] Unit tests: skipping lands on the same face and sends a single Ack.
