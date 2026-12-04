import { Application } from 'pixi.js';
import { createCoinScene } from './games/coinflip/coin.ts';
import './style.css';

/**
 * The composition root: it boots the engine and mounts the scenes.
 *
 * Everything else is a module with a single job. The client core owns the Session and the
 * round, the game folder owns the coin, and the ui folder owns the DOM.
 */
async function boot(): Promise<void> {
  const host = document.querySelector<HTMLElement>('#app');
  if (!host) {
    throw new Error('missing #app');
  }

  const app = new Application();
  await app.init({
    background: '#14141a',
    resizeTo: host,
    autoDensity: true,
    resolution: window.devicePixelRatio,
    // Ship one renderer only: the WebGPU chunk would be dead weight on the phones we target.
    preference: 'webgl',
    antialias: true,
  });
  host.append(app.canvas);

  createCoinScene(app);
}

void boot();
