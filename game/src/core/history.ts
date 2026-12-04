/**
 * The History: the last settled rounds the client keeps.
 *
 * The server keeps no history, so this list is the only record of what happened in this
 * page load, and a reload starts a new one. The core holds the rounds without looking
 * inside them: what a round shows is the game's business.
 */

/** How many rounds the client keeps. */
export const HISTORY_SIZE = 10;

export class History<R extends { id: string }> {
  private rounds: R[] = [];

  /** The rounds, newest first. */
  get snapshot(): R[] {
    return this.rounds;
  }

  /** One settled round joins the history. The same round never joins it twice. */
  add(round: R): void {
    if (this.rounds.some((held) => held.id === round.id)) {
      return;
    }
    this.rounds = [round, ...this.rounds].slice(0, HISTORY_SIZE);
  }
}
