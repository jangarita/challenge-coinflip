/**
 * The wait before the next connection attempt.
 *
 * A dropped Socket is not the player's fault and it is not the server's either, so the client
 * tries again. The wait grows with every attempt, and it is jittered, so that a server that
 * comes back does not get every player of a dropped network in the same instant.
 */
export type BackoffOptions = {
  /** The wait before the first attempt. */
  baseMs?: number;
  /** The longest wait. */
  maxMs?: number;
  /** The jitter. Tests use it to stay deterministic. */
  random?: () => number;
};

const BASE_MS = 500;
const MAX_MS = 8_000;

/** The backoff the client waits between connection attempts. */
export class Backoff {
  private readonly baseMs: number;
  private readonly maxMs: number;
  private readonly random: () => number;
  private attempt = 0;

  constructor(options: BackoffOptions = {}) {
    this.baseMs = options.baseMs ?? BASE_MS;
    this.maxMs = options.maxMs ?? MAX_MS;
    this.random = options.random ?? Math.random;
  }

  /**
   * How long to wait before the next attempt.
   *
   * The wait grows with every attempt, it never waits less than half of it, and it never
   * waits more than the cap.
   */
  next(): number {
    const ceiling = Math.min(this.maxMs, this.baseMs * 2 ** this.attempt);
    this.attempt += 1;
    return Math.round(ceiling * (0.5 + this.random() * 0.5));
  }

  /** The connection came back: the next wait starts over. */
  reset(): void {
    this.attempt = 0;
  }
}
