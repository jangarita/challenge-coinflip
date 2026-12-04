import { Application, Container, Graphics, Text } from 'pixi.js';
import { easeInOut, planFlip } from './flip.ts';
import type { Pick } from './protocol.ts';

/** The radius of the coin, in pixels. */
const RADIUS = 76;

/** How fast the coin tumbles while it is in the air, in radians per second. */
const SPIN_RATE = Math.PI * 6;

/** The shortest flight the coin ever makes, in milliseconds. */
const MIN_FLIGHT_MS = 1100;

/** How long the landing takes, in milliseconds. */
const LAND_MS = 400;

/** How long the coin takes to come back when no Round arrives, in milliseconds. */
const RECALL_MS = 300;

/** How high the coin flies, in pixels. */
const HOVER = 70;

/** How long the coin takes to reach its height, in milliseconds. */
const RISE_MS = 260;

/** Where the coin sits: in the space the controls leave free, above them. */
const HEIGHT_RATIO = 0.28;

function coinFace(label: string): Container {
  const root = new Container();

  const disc = new Graphics().circle(0, 0, RADIUS).fill('#e0b64a');
  const rim = new Graphics().circle(0, 0, RADIUS - 9).stroke({ width: 5, color: '#a8813a' });
  const text = new Text({
    text: label,
    style: {
      fontFamily: 'Georgia, "Times New Roman", serif',
      fontSize: 74,
      fontWeight: '700',
      fill: '#4a3512',
    },
    anchor: 0.5,
  });

  root.addChild(disc, rim, text);
  return root;
}

/**
 * The coin.
 *
 * The coin leaves when the player presses Flip, before the server answers, and it comes to
 * rest on the Result the server decided. The landing plan is derived from the Round before
 * the landing starts, so the coin can never come to rest on a face the server did not decide.
 *
 * A slow Reply leaves the coin spinning in the air, and the landing starts when the Result
 * arrives. A fast Reply is held back until the shortest flight is over, so every flip has
 * the same weight.
 */
export class Coin extends Container {
  private readonly coin: Container;
  private readonly heads: Container;
  private readonly tails: Container;

  private tumble = 0;
  private lift = 0;
  private mode: 'idle' | 'flying' | 'landing' | 'recalling' = 'idle';
  private startedAt = 0;
  private launchAngle = 0;
  private landStart: number | null = null;
  private landingAt = 0;
  private landingFrom = 0;
  private targetAngle = 0;
  private recallAt = 0;
  private recallFrom = 0;
  private onLanded: (() => void) | null = null;
  private onRecalled: ((error: Error) => void) | null = null;

  constructor(app: Application) {
    super();

    this.coin = new Container();
    this.heads = coinFace('H');
    this.tails = coinFace('T');
    this.coin.addChild(this.heads, this.tails);
    this.addChild(this.coin);

    const center = (): void => {
      this.position.set(app.renderer.width / 2, app.renderer.height * HEIGHT_RATIO);
    };
    app.renderer.on('resize', center);
    center();

    app.ticker.add(() => this.tick());
    this.render();
  }

  /** The player pressed Flip: the coin leaves now, before the server answers. */
  launch(): void {
    this.mode = 'flying';
    this.startedAt = performance.now();
    this.launchAngle = this.tumble;
    this.landStart = null;
  }

  /** The server decided the Round: the coin lands on its Result. */
  land(result: Pick): Promise<void> {
    if (this.mode === 'idle') {
      // A Round that arrived without a Flip, a replay after a reconnect: the coin leaves now.
      this.launch();
    }

    const now = performance.now();
    // The landing waits for the shortest flight, and starts as soon as the Result is here.
    this.landStart = Math.max(now, this.startedAt + MIN_FLIGHT_MS - LAND_MS);
    this.targetAngle = planFlip(this.angleAt(this.landStart), result).targetAngle;

    return new Promise((resolve, reject) => {
      this.onLanded = () => resolve();
      this.onRecalled = reject;
    });
  }

  /** No Round arrived: the coin comes back without landing on anything. */
  recall(): void {
    if (this.mode === 'idle') {
      return;
    }

    this.mode = 'recalling';
    this.recallAt = performance.now();
    this.recallFrom = this.tumble;
    this.onRecalled?.(new Error('the coin was recalled'));
    this.onRecalled = null;
    this.onLanded = null;
  }

  /** Where the coin is at a moment of the flight. */
  private angleAt(time: number): number {
    return this.launchAngle + SPIN_RATE * ((time - this.startedAt) / 1000);
  }

  /** How high the coin flies: it rises, and then it waits up there. */
  private flightHeight(elapsed: number): number {
    const rise = Math.min(1, elapsed / RISE_MS);
    return HOVER * easeInOut(rise) + Math.sin(elapsed / 260) * 5 * rise;
  }

  private tick(): void {
    const now = performance.now();

    if (this.mode === 'flying') {
      const until = this.landStart === null ? now : Math.min(now, this.landStart);
      this.tumble = this.angleAt(until);
      this.lift = this.flightHeight(now - this.startedAt);

      if (this.landStart !== null && now >= this.landStart) {
        this.mode = 'landing';
        this.landingAt = now;
        this.landingFrom = this.tumble;
      }
    } else if (this.mode === 'landing') {
      const progress = Math.min(1, (now - this.landingAt) / LAND_MS);
      const eased = easeInOut(progress);
      this.tumble = this.landingFrom + (this.targetAngle - this.landingFrom) * eased;
      this.lift = this.flightHeight(now - this.startedAt) * (1 - eased);

      if (progress >= 1) {
        this.tumble = this.targetAngle;
        this.lift = 0;
        this.mode = 'idle';
        this.onLanded?.();
        this.onLanded = null;
        this.onRecalled = null;
      }
    } else if (this.mode === 'recalling') {
      const progress = Math.min(1, (now - this.recallAt) / RECALL_MS);
      this.tumble = this.recallFrom * (1 - easeInOut(progress));
      this.lift = 0;

      if (progress >= 1) {
        this.tumble = 0;
        this.mode = 'idle';
      }
    }

    this.render();
  }

  private render(): void {
    const facing = Math.cos(this.tumble);
    this.coin.scale.y = Math.max(0.04, Math.abs(facing));
    this.heads.visible = facing >= 0;
    this.tails.visible = facing < 0;
    this.coin.y = -this.lift;
  }
}
