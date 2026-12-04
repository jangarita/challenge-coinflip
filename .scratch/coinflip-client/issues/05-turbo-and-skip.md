# 05: Turbo and Skip

**What to build:** Turbo and Skip make the playback shorter without changing what happened. The
Turbo toggle persists, a tap on the stage ends the current playback, and the reduced-motion
preference replaces the flight with a short crossfade.

**Blocked by:** 04 — Flip, land and settle

**Status:** resolved

- [x] Turbo shortens the flight, skips the Payout count-up and the long celebration, and its setting persists across reloads. Verified in the browser: the toggle sits next to the Flip, the flight is 0.25 s instead of 1.1 s, the Payout appears at once, and the setting is still on after a reload. The "long celebration" the ticket names is not in the client yet: the count-up is the only celebration in the result card, and Turbo skips it.
- [x] A tap on the stage ends the playback in progress, lands on the same Result and sends the Ack right away. Verified in the browser: the coin comes to rest flat on the face the server decided and the card is up at once.
- [x] With the reduced-motion preference set, the flight is replaced by a short crossfade and the same Result is shown. Verified in the browser with the preference forced on: the coin does not fly, the two faces fade into each other, and the Result is the server's.
- [x] Turbo and Skip never change the Result, the Applied multiplier or the Payout.
- [x] Unit tests: skipping lands on the same face and sends a single Ack.

## Comments

The Skip needed one new method on the presenter interface, and nothing else. The core owns the
round lifecycle, so the core owns the moment the playback ends: `RoundPresenter` grew a
`skip(round)`, the round machine calls it, and the Ack goes out as soon as the playback is
over. The game still decides what a skip looks like, the same way it decides what a launch
looks like.

A tap while the coin is still waiting for the Reply is remembered rather than dropped: the
machine holds the skip and ends the playback the moment the Round arrives. The Round that
never arrives drops the skip with it, so the next Round is played back in full.

Turbo stayed in the coin-flip folder, next to the flight and the count-up it shortens. It is a
presentation setting, not a session setting, and a second game would shorten its own playback
in its own folder. The reduced-motion preference is read from the system every time the
playback starts, so it follows the player when they change it.

The coin's skip lands it on the pose of the Result, derived with the same plan the landing
uses: `skipPose` is the one line the coin calls, and the unit test walks every starting angle
and both Results and asserts the face and the pose are the ones a full landing would show.

The coin no longer flies with the reduced-motion preference: it stays where it is and the two
faces fade into each other over 0.22 s. The Result is still the Result, and the Ack still
waits for the card.

The fade goes towards the face the server decided, never towards the other one: a coin that
already shows the Result does not fade at all. The first version faded out the face on screen
and faded in the opposite one, so a Result that matched the face already showing spent the
whole fade on the wrong face. The review caught it, and the browser check with the fade
slowed down confirmed it.

The tap on the stage listens on the whole stage and not only on the canvas, so the result
card is part of it: tapping the Payout while it counts up ends the count-up. The controls are
excluded, so the Flip button never counts as a skip. The Escape key does the same, so the
keyboard reaches the Skip too.

The "long celebration" the ticket mentions is not in the client yet: the result card is a bar
with the Result, the outcome, the Payout and the multiplier, and the count-up is the only
celebration in it. Turbo skips the count-up.
