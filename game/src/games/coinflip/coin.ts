import { Application, Container, Graphics } from 'pixi.js';

/**
 * The coin scene.
 *
 * Today it is a placeholder disc, so the render path is visibly working. The coin itself
 * arrives with the round: it has to launch on the Flip and land on the Result the server
 * decided, from whatever angle it was at.
 */
export class CoinScene extends Container {
  private readonly placeholder: Graphics;

  constructor(app: Application) {
    super();

    this.placeholder = new Graphics().circle(0, 0, 80).fill('#e0b64a');
    this.addChild(this.placeholder);

    const center = (): void => {
      this.position.set(app.renderer.width / 2, app.renderer.height / 2);
    };
    app.renderer.on('resize', center);
    center();

    app.ticker.add(() => {
      this.placeholder.rotation += 0.005;
    });
  }
}
