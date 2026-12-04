# The client is a core, a game folder and a folder of views

The client is laid out as three folders plus a composition root: `core/` holds what any game
would need (the transport, the Session, the round lifecycle, the quotes), `games/<game>/` holds
the game itself, `ui/` holds the DOM in one module per region, and `main.ts` only composes them.
The coin flip is the first game, and it is the only one that exists.

**Considered Options**

- Everything in one folder, with the game and the core mixed.
- A core and a coinflip folder, without a games level, so the boundary rests on a directory
  name alone.
- A registry of games with plugins and theming, which is what a framework for ten games looks
  like from the outside.

**Consequences**

- A second game means a folder under `games/` and a new presenter, and nothing else changes in
  the core.
- The registry was rejected: it is a guess about a second game, and one implementation is not
  enough to design an interface for ten. The seam is one small interface that the game folder
  implements, and the registry can wait until there is a second game to register.
- The presenter interface is what keeps the game out of the core: the core announces the round
  and the game decides how it looks.
