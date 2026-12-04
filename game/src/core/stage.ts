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
  /** The observer that keeps the canvas the size of its box. */
  private readonly observer: ResizeObserver;

  private constructor(app: Application, observer: ResizeObserver) {
    this.app = app;
    this.observer = observer;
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

    // The canvas follows its box. The engine only hears about the window, and the box
    // changes without it: a rotation, a Notice that appears, a panel that grows.
    const observer = new ResizeObserver(() => app.resize());
    observer.observe(host);

    return new Stage(app, observer);
  }

  /** The stage goes away with the page. */
  destroy(): void {
    this.observer.disconnect();
  }
}
