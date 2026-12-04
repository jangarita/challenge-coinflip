# 08: Audio and vibration

**What to build:** The game talks. A flip whoosh, a landing, a win and a soft loss, all
synthesized at runtime so nothing has to be fetched, and all working after the browser's first
tap. One persisted toggle mutes the game and stops the vibration.

**Blocked by:** 04 — Flip, land and settle

**Status:** resolved

- [x] The audio context is unlocked on the first pointerup anywhere, and the sounds of the flip, the landing, the win and the loss play afterwards. Verified in the browser that the context is created on the first tap, that a Round goes through the whole path without an error, and that the outcome sound is played by the card that shows the outcome. The sound itself is not audible in this environment: it is checked by hand and with the phone recording.
- [x] The sounds are synthesized at runtime, so the client fetches no audio file. The four sounds are oscillators with envelopes, in `core/audio.ts`: a swoosh, a tick on a thud, three notes going up and two going down softly. The client fetches no audio.
- [x] The mute toggle persists across reloads and stops the vibration as well. Verified in the browser: the toggle reads Sound, it turns to Muted, and it still reads Muted after a reload.
- [x] A vibration marks the landing on devices that support it. `navigator.vibrate` is called when the coin comes to rest, and on the devices without it the call is a no-op.
- [x] The system silent switch is respected: the client does not force sound where the platform asks for silence. The sounds go through the Web Audio graph and never through a media element, and the client never sets `navigator.audioSession.type` to `playback`, so the sounds stay in the ambient session that the silent switch silences. What is left is the platform itself, and that needs a phone with the switch on.
- [x] Unit tests: the mute survives a reload, a gesture anywhere unlocks the context, the sounds and the vibration stop while muted, the landing marks itself with a vibration, and the context is made once and resumed once.

## Comments

The board lives in the core, in `core/audio.ts`, because the plan puts audio in the game-agnostic
half of the client: a second game gets the same four cues and the same mute. The game decides
when they play. The presenter makes the launch and the landing, and the result card makes the
outcome, because the card is the one that knows the outcome: the card already asks whether the
Result matches the Pick, and asking it twice would be two answers to the same question.

The board speaks in moments rather than in sound names: `launch()`, `land()` and `outcome(won)`.
The landing is one call and not two, because the board owns the pulse and the presenter should
not have to know that a landing also vibrates. A muted board makes no sound and no vibration,
and it does not open the audio session at all: the context is created on the first gesture after
the player unmutes.

The toggle is a shared HUD part, in `ui/mute.ts`, and it sits in the actions row next to the
Turbo toggle, which stays in the coin-flip folder because Turbo shortens the coin's own
playback. The two buttons share one `.toggle` style, so the second one did not need a second
style. The setting is kept in local storage under `draftea.muted`.

The context is created on the first gesture and not before, so the browser sees the gesture that
unlocks it. The unlock listens for `pointerup` anywhere, as the ticket asks, and for `keydown`
as well: a player who flips with the keyboard never produces a pointerup, and without the key
the game would stay silent for them. The keyboard is a gesture, so it unlocks the context the
same way a tap does.

The sounds are synthesized out of oscillators, because a file is a fetch and this client has a
3 s budget on a throttled connection. They are placeholders: a casino's audio is a design task,
and this is the part of the game that says "something happened".

The silent switch is respected by what the client does not do. The Web Audio graph plays in the
ambient session on iOS, which the switch silences, and the way to leave that session is
`navigator.audioSession.type = 'playback'` or a media element. The client does neither, so a
phone in silent mode stays silent.

The sound is scheduled on the context, and the context's clock does not move while the browser
holds it back, so the first sound is heard the moment the context starts, not before. That is
a few milliseconds after the first tap, and the flight is over a second long.
