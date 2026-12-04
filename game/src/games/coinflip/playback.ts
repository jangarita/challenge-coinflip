import type { StorageLike } from '../../core/client.ts';

/** Where the Turbo setting is kept. */
const TURBO_KEY = 'coinflip.turbo';

/**
 * How the playback is played.
 *
 * Turbo shortens it, and it is remembered, because a player who plays fast stays fast. The
 * reduced-motion preference comes from the system and replaces the flight with a
 * crossfade, so it is read every time the playback starts.
 *
 * Nothing here decides an outcome: the playback is how long the player waits, never what
 * the server decided.
 */
export class Playback {
  private readonly storage: StorageLike;
  private turboOn: boolean;

  constructor(storage: StorageLike) {
    this.storage = storage;
    this.turboOn = storage.getItem(TURBO_KEY) === 'true';
  }

  /** True when the player asked for the short playback. */
  get turbo(): boolean {
    return this.turboOn;
  }

  setTurbo(on: boolean): void {
    this.turboOn = on;
    this.storage.setItem(TURBO_KEY, String(on));
  }

  /** True when the system asks for less movement. */
  get reducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
    );
  }
}
