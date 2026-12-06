# 09: Layouts and history

**What to build:** The game fits a phone in portrait and in landscape, and also a desktop. The
player can see the last settled rounds, so they can see what just happened. And a player who
runs out of money is told why the Flip is dead and how to get back in.

**Blocked by:** 04 — Flip, land and settle

**Status:** resolved

- [x] Portrait fits a 390×844 viewport, with the controls reachable with one thumb and without scrolling. The game area is one screen tall and the controls sit at its bottom, in the thumb's reach. Checked in the browser at a 390×844 viewport: the Balance is at the top of the stage, the status is in the topbar, the coin is in the stage, the controls are at the bottom, and the page does not scroll to reach them.
- [x] Landscape and desktop keep the coin, the Bet, the Pick and the Balance visible together. The layout becomes a grid: the stage on one side, the controls and the History in a column on the other. The Balance sits at the top of the stage and the status in the topbar of the column, so the four live together. Checked at a 1440×900 viewport and at a 768×1024 one, which stays in portrait.
- [x] The history shows the last 10 settled rounds with the Result, a Win or Loss badge, the Bet, the Applied multiplier and the Payout. It is a drawer opened from a button in the topbar in portrait, and the column next to the stage on a wide screen. The page never scrolls: the game area is exactly one screen tall and the History opens over it on demand. Checked in the browser at a 390×844 viewport and a 1440×900 one.
- [x] The history is empty after a reload, and the game says so instead of pretending otherwise. The server keeps no history, so the list is empty until a Round settles, and the panel says so: "No settled rounds yet. The server keeps no history, so a reload starts a new one."
- [x] The layout survives a rotation while a Round is in flight, without losing the Round. Checked in the browser: a Round placed in portrait and resized to landscape while the coin was in the air settled normally, credited the Payout and joined the History. The Round lives in the client's state and not in the layout, and the canvas follows its box through a ResizeObserver, so a rotation moves the coin and nothing else.
- [x] The Flip says why it is disabled when the Balance does not cover the Bet, and the player is told how to get back into the game: the contract has no top-up, so a new Session is the only way out. The button reads "Balance too low" instead of "Flip", and a line above the controls says what happened and what the way out is.

## Comments

The layout is one DOM and two shapes of CSS. The app holds the game and the History: the
game is the stage and the controls, and the History comes after it. In portrait the game is
exactly one screen tall, so the History starts below the fold and the page scrolls to it; the
controls are at the bottom of the screen, where a thumb reaches them. In landscape the same
DOM becomes a grid, with the stage on one side and the controls and the History in a column
on the other, and the History scrolls on its own next to the coin.

The Balance and the status live in the panel, not in the stage. In portrait they float over
the game from a zero-height box at the top of it, and in landscape they sit at the top of the
controls column, where the Bet and the Pick are. That is the only reason they moved: in
landscape a Balance pinned to the top-right of the stage would land in the middle of the
screen.

The History is in the core and the coin flip folder draws it. The core keeps the last ten
settled rounds, newest first, and it does not look inside a Round: it holds the rounds the
server settled and the game decides what a round shows. A Round joins the History when the
phase machine reaches Settled, which is when the server has answered the Ack, so the list
never shows a Round whose Payout was not credited. The cap of ten and the "never the same
round twice" rule are in `core/history.ts`, with a test.

The spec says the History holds the creation time too, and it does: the client keeps the
whole Round, and `createdAt` is in it. The panel shows the five fields this ticket names,
because a sixth column does not fit a phone and the time of a round is the one thing about it
the player does not read.

The rule has two edges, and both of them are the client's own. A Round whose Ack the client
never confirmed does not join the list: the client cannot tell an Ack that was lost from an
Ack the server never got, and it will not show a Payout it does not know was credited. And a
welcome that starts a new Session settles nothing: the Session that held the Round is gone,
so the Round died with it.

The out-of-balance case is a HUD question, and it is the client's own: the Flip is disabled
before the Round is sent, so the server never gets to refuse it. The client raises the state
out of the Balance the server sent, and it says two things: that the Bet does not fit in the
Balance, and that the way out is a new Session. The `sessionId` lives in session storage,
which is per tab, so a tab without one reaches the server without one and the server makes a
new Session with the fixture's starting balance. There is no button for it: in a casino client
that is a button that gives money away, and the storage seam would grow a `removeItem` for
it. The trick goes in the README of the client, which is a ticket of its own.

The way out has a wrinkle the client cannot see from here, and it was found by opening a second
tab against the mock server: the server binds one Session to one player, so a tab opened while
the old one is still open takes the Session over, with its Balance, and ends the old tab with
`session_replaced`. The new Session needs the old Socket gone, so the HUD tells the player to
close the tab and open a new one.

The canvas follows its box through a ResizeObserver, because the engine only hears about the
window: a Notice that appears, a panel that grows and a rotation all change the size of the
stage without a window resize, and a coin drawn on a canvas of the wrong size is a coin in
the wrong place. The coin rests where the stage puts it, and a rotation moves it.

The History moved after the ticket was written. It was below the fold in portrait, with the page
scrolling to it, and playing it on a phone showed why that was wrong: the page scrolled, and a
game that scrolls while the player is playing moves the controls out from under the thumb. The
History is a drawer now, opened from a button in the topbar, and the page never scrolls. On a
screen with room for it, the same drawer is the column next to the stage. The row shows the
Result, a Win or Loss badge, the Bet with the Applied multiplier and the Payout; the Pick is
not on the row, because a Win or Loss badge already says which side was picked. The decision
log carries the reasoning, and the AI log carries the correction.
