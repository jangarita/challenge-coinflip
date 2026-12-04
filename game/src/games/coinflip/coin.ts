import { Application, Container, Graphics } from 'pixi.js';

/**
 * The coin scene.
 *
 * Today it is a placeholder disc, so the render path is visibly working. The coin itself
 * arrives with the round: it has to launch on the Flip and land on the Result the server
 * decided, from whatever angle it was at.
 */
export function createCoinScene(app: Application): Container {
  const stage = new Container();
  app.stage.addChild(stage);

  const placeholder = new Graphics().circle(0, 0, 80).fill('#e0b64a');
  stage.addChild(placeholder);

  const center = (): void => {
    stage.position.set(app.renderer.width / 2, app.renderer.height / 2);
  };
  app.renderer.on('resize', center);
  center();

  app.ticker.add(() => {
    placeholder.rotation += 0.005;
  });

  return stage;
}
