# 08: Audio and vibration

**What to build:** The game talks. A flip whoosh, a landing, a win and a soft loss, all
synthesized at runtime so nothing has to be fetched, and all working after the browser's first
tap. One persisted toggle mutes the game and stops the vibration.

**Blocked by:** 04 — Flip, land and settle

**Status:** ready-for-agent

- [ ] The audio context is unlocked on the first pointerup anywhere, and the sounds of the flip, the landing, the win and the loss play afterwards.
- [ ] The sounds are synthesized at runtime, so the client fetches no audio file.
- [ ] The mute toggle persists across reloads and stops the vibration as well.
- [ ] A vibration marks the landing on devices that support it.
- [ ] The system silent switch is respected: the client does not force sound where the platform asks for silence.
