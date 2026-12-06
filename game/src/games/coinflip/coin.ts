import { Application, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { easeInOut, faceAt, frameAt, planFlip, skipPose } from './flip.ts';
import type { Playback } from './playback.ts';
import type { Pick } from './protocol.ts';

/** The radius of the coin, in pixels. */
const COIN_RADIUS = 76;

/** How fast the coin tumbles while it is in the air, in radians per second. */
const SPIN_RATE = Math.PI * 6;

/** The shortest flight the coin ever makes, in milliseconds. */
const MIN_FLIGHT_MS = 1100;

/** The shortest flight when Turbo is on, in milliseconds. */
const TURBO_FLIGHT_MS = 250;

/** How long the landing takes, in milliseconds. */
const LAND_MS = 400;

/** How long the landing takes when Turbo is on, in milliseconds. */
const TURBO_LAND_MS = 200;

/** How long the crossfade takes when the reduced-motion preference is set, in milliseconds. */
const CROSSFADE_MS = 220;

/** How long the coin takes to come back when no Round arrives, in milliseconds. */
const RECALL_MS = 300;

/** How high the coin flies, in pixels. */
const HOVER = 70;

/** How long the coin takes to reach its height, in milliseconds. */
const RISE_MS = 260;

/** Where the coin sits vertically inside the stage. */
const COIN_HEIGHT_RATIO = 0.45;

interface Sparkle {
  gfx: Graphics;
  angle: number;
  dist: number;
  life: number;
}

/** Size of each square frame in the coin spritesheet, in pixels. */
const FRAME_SIZE = 184;

/** Number of frames in the horizontal coin spritesheet. */
const FRAME_COUNT = 15;

const HEADS_FRAME = 0;
const TAILS_FRAME = 8;

function sliceFrames(sheet: Texture): Texture[] {
  return Array.from(
    { length: FRAME_COUNT },
    (_, index) =>
      new Texture({
        source: sheet.source,
        frame: new Rectangle(index * FRAME_SIZE, 0, FRAME_SIZE, FRAME_SIZE),
      }),
  );
}

function coinSprite(texture: Texture): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.scale.set((COIN_RADIUS * 2) / FRAME_SIZE);
  return sprite;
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
 * the same weight. Turbo makes both shorter, and the player can skip the playback at any
 * time: the coin still comes to rest on the Result the server decided.
 *
 * With the reduced-motion preference set, the flight is replaced by a short crossfade
 * between the two faces.
 */
export class Coin extends Container {
  private readonly spotlight: Graphics;
  private readonly arena: Graphics;
  private readonly castShadow: Graphics;
  private readonly coin: Container;
  private readonly sparkles: Sparkle[];
  private readonly frames: Texture[];
  private readonly heads: Sprite;
  private readonly tails: Sprite;
  private readonly playback: Playback;

  private stageScale = 1;
  /** The lift and the scale the cast shadow was drawn at, so it is only redrawn when it moves. */
  private shadowLift = Number.NaN;
  private shadowScale = Number.NaN;
  private tumble = 0;
  private lift = 0;
  private mode: 'idle' | 'flying' | 'landing' | 'recalling' = 'idle';
  private startedAt = 0;
  private launchAngle = 0;
  private landStart: number | null = null;
  private landingAt = 0;
  private landingFrom = 0;
  private landingMs = LAND_MS;
  private targetAngle = 0;
  private recallAt = 0;
  private recallFrom = 0;
  /** The face the coin showed before the crossfade, while the crossfade runs. */
  private crossfadeTo: Pick | null = null;
  /** How far the crossfade has run, from 0 to 1. */
  private crossfade = 1;
  /** True when the reduced-motion preference is set for this playback. */
  private reduced = false;
  private onLanded: (() => void) | null = null;
  private onRecalled: ((error: Error) => void) | null = null;

  constructor(app: Application, playback: Playback, sheet: Texture) {
    super();

    this.frames = sliceFrames(sheet);
    this.spotlight = new Graphics();
    this.arena = new Graphics();
    this.castShadow = new Graphics();
    this.coin = new Container();
    this.heads = coinSprite(this.frames[HEADS_FRAME]!);
    this.tails = coinSprite(this.frames[TAILS_FRAME]!);
    this.coin.addChild(this.heads, this.tails);

    const sparkleLayer = new Container();
    this.sparkles = Array.from({ length: 10 }, (_, index) => {
      const gfx = new Graphics();
      gfx
        .poly([0, -10, 3, -3, 10, 0, 3, 3, 0, 10, -3, 3, -10, 0, -3, -3])
        .fill({ color: index % 2 === 0 ? 0xe0b64a : 0xffdf97 });
      gfx.alpha = 0;
      sparkleLayer.addChild(gfx);
      return { gfx, angle: (Math.PI * 2 * index) / 10, dist: 0, life: 0 };
    });

    this.addChild(this.spotlight, this.arena, this.castShadow, this.coin, sparkleLayer);
    this.playback = playback;

    const layout = (): void => {
      const w = app.renderer.width;
      const h = app.renderer.height;
      this.position.set(w / 2, h * COIN_HEIGHT_RATIO);
      this.stageScale = Math.max(0.82, Math.min(1.22, Math.min(w, h) / 420));
      this.coin.scale.set(this.stageScale);
      this.drawBackdrop(w, h);
      this.drawShadow();
    };
    app.renderer.on('resize', layout);
    layout();

    app.ticker.add((ticker) => this.tick(ticker.deltaTime));
    this.render();
  }

  /** Burst 2D gold sparkles around the coin on a win. */
  celebrate(): void {
    if (this.playback.reducedMotion) {
      return;
    }
    this.sparkles.forEach((sparkle, index) => {
      sparkle.life = 1;
      sparkle.dist = COIN_RADIUS * 0.85 * this.stageScale;
      sparkle.gfx.alpha = 1;
      sparkle.gfx.scale.set((0.85 + (index % 2) * 0.35) * this.stageScale);
    });
  }

  private drawBackdrop(width: number, height: number): void {
    const s = this.stageScale;
    const floorY = COIN_RADIUS * s + 14 * s;

    this.spotlight.clear();
    const maxR = Math.min(width, height) * 0.5;
    for (let r = maxR; r > 14; r -= 18) {
      const t = 1 - r / maxR;
      this.spotlight.circle(0, 20 * s, r).fill({ color: 0x23232e, alpha: 0.13 * t });
    }

    this.arena.clear();
    const innerRx = 148 * s;
    const innerRy = 38 * s;
    const outerRx = 188 * s;
    const outerRy = 49 * s;
    this.arena
      .ellipse(0, floorY, innerRx, innerRy)
      .stroke({ width: 1.5, color: 0x2b2b38, alpha: 1 });
    this.arena
      .ellipse(0, floorY, outerRx, outerRy)
      .stroke({ width: 1.2, color: 0x2b2b38, alpha: 0.7 });

    const ticks = 16;
    for (let i = 0; i < ticks; i++) {
      const angle = (Math.PI * 2 * i) / ticks;
      const x1 = Math.cos(angle) * (innerRx + 14 * s);
      const y1 = floorY + Math.sin(angle) * (innerRy + 3.5 * s);
      const x2 = Math.cos(angle) * (innerRx + 26 * s);
      const y2 = floorY + Math.sin(angle) * (innerRy + 6.5 * s);
      this.arena.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 1.5, color: 0x464650, alpha: 0.75 });
    }
  }

  private drawShadow(): void {
    const s = this.stageScale;
    // Pixi rebuilds the geometry of a Graphics on every draw, so the shadow is only drawn
    // when it moves: a coin at rest would pay for it sixty times a second.
    if (this.lift === this.shadowLift && s === this.shadowScale) {
      return;
    }
    this.shadowLift = this.lift;
    this.shadowScale = s;

    const floorY = COIN_RADIUS * s + 14 * s;
    const jump = Math.min(1, this.lift / HOVER);
    const scale = 1 - jump * 0.42;
    const alpha = 0.52 - jump * 0.28;
    this.castShadow.clear();
    this.castShadow
      .ellipse(0, floorY, 62 * s * scale, 14 * s * scale)
      .fill({ color: 0x09090d, alpha });
  }

  /** The player pressed Flip: the coin leaves now, before the server answers. */
  launch(): void {
    this.startedAt = performance.now();
    this.launchAngle = this.tumble;
    this.landStart = null;
    // The preference is read once per playback: the coin must not change its mind in
    // the middle of a flight.
    this.reduced = this.playback.reducedMotion;

    if (this.reduced) {
      // The reduced-motion preference replaces the flight: the coin waits where it is.
      this.mode = 'idle';
      return;
    }

    this.mode = 'flying';
  }

  /** The server decided the Round: the coin lands on its Result. */
  land(result: Pick): Promise<void> {
    if (this.mode === 'idle') {
      // A Round that arrived without a Flip, a replay after a reconnect: the coin leaves now.
      this.launch();
    }

    const now = performance.now();

    if (this.reduced) {
      // The flight is replaced by a short crossfade: the coin does not tumble, the face
      // the server decided fades in and the other one fades out.
      this.targetAngle = planFlip(this.tumble, result).targetAngle;
      this.landingAt = now;
      this.landingMs = CROSSFADE_MS;

      if (faceAt(this.tumble) === faceAt(this.targetAngle)) {
        // The coin already shows the Result: there is nothing to fade.
        this.tumble = this.targetAngle;
        this.mode = 'idle';
        this.render();
        return Promise.resolve();
      }

      this.crossfadeTo = faceAt(this.targetAngle);
      this.crossfade = 0;
      this.mode = 'landing';
      return this.settle();
    }

    // The landing waits for the shortest flight, and starts as soon as the Result is here.
    const flight = this.playback.turbo ? TURBO_FLIGHT_MS : MIN_FLIGHT_MS;
    this.landingMs = this.playback.turbo ? TURBO_LAND_MS : LAND_MS;
    this.landStart = Math.max(now, this.startedAt + flight - this.landingMs);
    this.targetAngle = planFlip(this.angleAt(this.landStart), result).targetAngle;

    return this.settle();
  }

  /** The player skipped the playback: the coin comes to rest on the Result now. */
  skip(result: Pick): void {
    if (this.mode !== 'flying' && this.mode !== 'landing') {
      // The coin is already at rest: there is nothing left to shorten.
      return;
    }

    this.tumble = skipPose(this.tumble, result);
    this.lift = 0;
    this.crossfadeTo = null;
    this.crossfade = 1;
    this.mode = 'idle';
    this.render();

    this.onLanded?.();
    this.onLanded = null;
    this.onRecalled = null;
  }

  /** No Round arrived: the coin comes back without landing on anything. */
  recall(): void {
    if (this.mode === 'idle') {
      // The coin never left: there is nothing to bring back.
      return;
    }

    this.mode = 'recalling';
    this.recallAt = performance.now();
    this.recallFrom = this.tumble;
    this.onRecalled?.(new Error('the coin was recalled'));
    this.onRecalled = null;
    this.onLanded = null;
  }

  /** The promise the playback waits for. */
  private settle(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.onLanded = () => resolve();
      this.onRecalled = reject;
    });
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

  private tick(delta: number): void {
    const now = performance.now();

    for (const sparkle of this.sparkles) {
      if (sparkle.life > 0) {
        sparkle.life -= 0.032 * delta;
        sparkle.dist += 1.8 * this.stageScale * delta;
        sparkle.gfx.x = Math.cos(sparkle.angle) * sparkle.dist;
        sparkle.gfx.y = Math.sin(sparkle.angle) * sparkle.dist;
        sparkle.gfx.alpha = Math.max(0, sparkle.life);
        sparkle.gfx.rotation += 0.05 * delta;
      }
    }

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
      const progress = Math.min(1, (now - this.landingAt) / this.landingMs);

      if (this.crossfadeTo !== null) {
        // The reduced-motion preference: the coin stays flat and the faces fade.
        this.tumble = this.targetAngle;
        this.lift = 0;
        this.crossfade = progress;
      } else {
        const eased = easeInOut(progress);
        this.tumble = this.landingFrom + (this.targetAngle - this.landingFrom) * eased;
        this.lift = this.flightHeight(now - this.startedAt) * (1 - eased);
      }

      if (progress >= 1) {
        this.tumble = this.targetAngle;
        this.lift = 0;
        this.mode = 'idle';
        this.crossfadeTo = null;
        this.crossfade = 1;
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
    this.coin.y = -this.lift * this.stageScale;
    this.drawShadow();

    if (this.crossfadeTo !== null) {
      // Both faces are on screen while the crossfade runs, and the face the server
      // decided is the one that fades in: the coin never shows the other one whole.
      this.heads.texture = this.frames[HEADS_FRAME]!;
      this.tails.texture = this.frames[TAILS_FRAME]!;
      this.heads.visible = true;
      this.tails.visible = true;
      this.heads.alpha = this.crossfadeTo === 'heads' ? this.crossfade : 1 - this.crossfade;
      this.tails.alpha = this.crossfadeTo === 'tails' ? this.crossfade : 1 - this.crossfade;
    } else {
      this.heads.texture = this.frames[frameAt(this.tumble)]!;
      this.heads.visible = true;
      this.heads.alpha = 1;
      this.tails.visible = false;
      this.tails.alpha = 1;
    }
  }
}
