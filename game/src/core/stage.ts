import { Application } from 'pixi.js';

/**
 * The engine shell: the canvas every game draws on.
 *
 * It boots the renderer once and hands it over. The renderer preference is the WebGL one, so
 * the client never downloads the WebGPU chunk, and the resolution is capped at 2, because a
 * 3x phone would otherwise render three times the pixels for nothing.
 */
export class Stage {
  readonly app: Application;

  private constructor(app: Application) {
    this.app = app;
  }

  static async create(host: HTMLElement): Promise<Stage> {
    const app = new Application();
    await app.init({
      background: '#14141a',
      resizeTo: host,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio, 2),
      preference: 'webgl',
      antialias: true,
    });
    host.append(app.canvas);
    return new Stage(app);
  }
}
