# PixiJS for the coin, the DOM for the HUD

The client renders the coin in a PixiJS canvas and everything else in plain DOM and CSS. A coin
flip does not need a game engine, but this client is meant to grow into ten games, and the engine
is the part of that framework that is expensive to add later. The choice was made on numbers
rather than on taste: PixiJS 8.23 builds to a main chunk of 88 KB gzip, about 150 KB gzip in the
worst case with the WebGL renderer, while Phaser 4.2.1 is a single 354 KB gzip chunk, which is
about 1.8 s of transfer at 1.6 Mbps before the HTML, the handshake or the parse on a low-end
Android.

**Considered Options**

- No engine, with the coin in CSS 3D transforms. The smallest option, and it would have met the
  3 s first interactive budget on its own.
- Phaser 3 or 4, a full game stack with scenes, tweens and audio.
- React or Preact for the HUD.

**Consequences**

- The client ships one renderer, the WebGL one. The WebGPU chunk is never fetched, and the
  renderer preference is set so that it cannot be.
- The HUD stays real HTML, so a numeric input, a focus ring and a landscape layout are free.
- The engine does one thing, so the boundary between the canvas and the DOM is the thing worth
  keeping clean.
