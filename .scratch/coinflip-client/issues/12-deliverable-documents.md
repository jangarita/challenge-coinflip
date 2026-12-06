# 12: Deliverable documents

**What to build:** The reasoning is on paper as well as in code. The six deliverables are
complete, and a reader can run the game in under five commands and judge the decisions, not only
the code.

**Blocked by:** 11 — Performance

**Status:** resolved

- [x] The README starts the game in under five commands, and says what the game is and what the
  mock server is. `pnpm install`, `pnpm start`, `pnpm --filter draftea-coinflip-client dev` and
  the browser: three commands and a URL. The README opens with the client and the mock server,
  and the server's own documentation is kept below it.
- [x] The decision log holds 8 to 15 entries, one per meaningful choice, each with the options
  considered, the reason and what to revisit with more time, and it answers every guided question
  in the brief. Fifteen entries, with the working method, the two AI rejections, and the open
  uncertainty in entry 15. Every guided question is answered: the stack, Phaser trade-offs, low-end
  Android, and the twenty games (1), the server boundary (2, 4, 5), the drop and what the client
  refuses to trust (6), the internal error and the lost reply against the slow one (6, 11), the
  identity and DevTools (12), the timing of the flip, anticipation, and celebrations (8), Turbo and
  Skip (8), game-specific against reusable and the asset strategy (2, 9, and the architecture
  page), the two AI rejections (entry 15, plus entries 1 and 2 of the AI log: the engine that was
  not needed and the snapshot that said the page was fine), what was tested (13), and the one
  thing we are least sure about (15: fixed 5 s / 10 s network timeouts on real cellular links).
- [x] The architecture page is one page plus one diagram, and it says where the server boundary
  is, what is game-specific, what is reusable and how a second game would reuse it.
  `ARCHITECTURE.md`: three folders, one diagram, the boundary drawn as the one WebSocket, a table
  of what a second game reuses, and the four things a second game has to bring.
- [x] The AI log records each significant interaction: what was asked, what was kept, changed or
  rejected, and why, with at least two rejections or corrections. Twelve entries in strict
  chronological commit order across tickets 01 to 11, explaining the spec-driven and test-driven
  workflow in the intro and recording what was asked, kept, changed, or rejected at each slice.
- [x] The performance report says what was measured, on which device or emulation, what changed
  because of it, and the first-load size. `PERFORMANCE.md` was re-measured with the harness: the
  first load is 191,1 kB over the wire and the first interactive is 4,0 s to 4,3 s with Chrome's
  emulation of the profile and 3,0 s to 3,1 s with the profile on the bytes on the wire, with the
  device, the browser, the renderer and the profile all named. The one change the measurement
  caused is already in the client: the loading overlay is the first thing the app creates.
- [x] The known-gaps list says what was left out or left rough and why, including the parts of
  the contract the brief does not mention. `KNOWN_GAPS.md` has a section for the contract the
  brief does not describe: the Replay that only covers unwritten replies, the
  `INSUFFICIENT_BALANCE` code, the `resumed` flag, the Quote and Session lifetimes, the close
  codes, the debit the lifecycle diagram hides, and the latency that applies to `pong` too. It
  also lists the rough edge the report does not: the 3 s target missed under the profile the
  brief names.

## Comments

The six documents were written as the work went, and this ticket is where they are read, trimmed
and made to agree with each other.

**The decision log keeps fifteen entries.** Entry 15 holds the working method, the two AI
rejections, and the single open uncertainty (fixed 5 s / 10 s timeouts on real cellular links),
while entries 1–14 cover the stack, server boundary, resilience, presentation, and layout choices
with every guided question answered.

**The AI log follows the Git commit and ticket history chronologically.** Instead of grouping by
thematic buckets or listing internal slash-command names, its twelve entries walk from planning
(`25cdfc0`) through tickets 01–11 (`810304c`) in commit order, focusing on the real design pushes,
review catches, and corrections made at each slice.

**The architecture page is new.** It is the one deliverable that did not exist. It points at the
ADRs instead of repeating them, and it does not argue the seam again: the argument is in the
decision log, and the page says what a second game would have to bring.

**The performance report was re-measured, not re-read.** The harness ran again against the
current client, and the report has one mode per question: the profile as Chrome emulates it, the
profile on the bytes on the wire, the second visit with the cache, and twenty runs against the
server that injects faults. The build sizes were measured: the build is 646,0 kB, of which the
phone downloads 155,0 kB. The report names the browser and the renderer, because "which device or
emulation" is a question a reader should be able to answer without asking. The first interactive
moves by tenths between runs, so the report gives the range and not one number that happens to look
good.

**Two read-only agents read the change against the repo's standards and against the brief, and
six of their findings were real.** The architecture page claimed the client keeps no Balance in
its state, which the code contradicts: it keeps the Balance the server sent, and the point is that
it never derives one. It also claimed a second game changes nothing else, which ADR 0002
contradicts: a second game needs a page of its own. The decision log said "two independent state
machines", which ADR 0003 contradicts: they are two concerns in one snapshot. The known-gaps list
said four close codes end the game, and three do. The performance report claimed the 3 s target is
met on a real link, which is an extrapolation and not a measurement, so the miss is now written
down in the known gaps. And the decision log pointed at the AI log for the two AI rejections the
brief asks for, while naming two questions I had raised myself; it now answers them in its own
words, with the engine that was not needed and the snapshot that said the page was fine.

**One deviation from the plan is left standing.** The plan put separate ADRs out of scope and
said the decision log is the single record, and the repository has six ADRs: the domain rules in
`docs/agents/domain.md` ask for them, and they carry the architectural decisions that the log
only points at. The documents name both, and this is where the difference is written down.

**The phone recording is the next task, not a gap.** It is ticket 13, and it is deliberately not in
the known gaps: a recording that is going to be made is pending work, not something the client
leaves out. The README links it when it lands, which is that ticket's own acceptance criterion.
