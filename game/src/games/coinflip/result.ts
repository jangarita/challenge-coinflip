import type { SoundBoard } from '../../core/audio.ts';
import { FACE_LABEL, type Round } from './protocol.ts';

/** How long the Payout takes to count up, in milliseconds. */
const COUNT_MS = 600;

function line(className: string): HTMLElement {
  const element = document.createElement('p');
  element.className = className;
  return element;
}

/**
 * The result card: what the server decided, and what it pays.
 *
 * The card is driven by the playback and not by the state: it appears when the coin comes
 * to rest, and its count-up is part of the presentation, so the Round is acknowledged only
 * once the player has seen the number.
 *
 * The card is also what knows whether the Round was won, so it is what makes the sound of
 * it.
 */
export class ResultCard {
  private readonly root: HTMLElement;
  private readonly face: HTMLElement;
  private readonly outcome: HTMLElement;
  private readonly payout: HTMLElement;
  private readonly multiplier: HTMLElement;
  private readonly sounds: SoundBoard;
  /** Finishes the count-up when the player skips it. */
  private finishCounting: (() => void) | null = null;

  constructor(host: HTMLElement, sounds: SoundBoard) {
    this.root = document.createElement('div');
    this.root.className = 'result';
    this.root.hidden = true;

    this.face = line('result__face');
    this.outcome = line('result__outcome');
    this.outcome.setAttribute('role', 'status');
    this.payout = line('result__payout');
    this.multiplier = line('result__multiplier');

    this.root.append(this.face, this.outcome, this.payout, this.multiplier);
    host.append(this.root);
    this.sounds = sounds;
  }

  /**
   * Shows the Round the server decided, and counts the Payout up on a win.
   *
   * Turbo and the Skip show the Payout at once: the number is the server's either way.
   */
  async show(round: Round, quotedMultiplier: number | null, countUp = true): Promise<void> {
    const won = round.result === round.pick;

    this.sounds.outcome(won);
    this.face.textContent = FACE_LABEL[round.result];
    this.outcome.textContent = won ? 'You won' : 'You lost';
    this.root.dataset['tone'] = won ? 'win' : 'loss';
    this.multiplier.textContent = this.multiplierText(round.multiplier, quotedMultiplier);
    this.root.hidden = false;

    if (round.payout > 0 && countUp) {
      this.payout.textContent = (0).toFixed(2);
      await this.runCountUp(round.payout);
    } else {
      this.payout.textContent = round.payout.toFixed(2);
    }
  }

  hide(): void {
    this.root.hidden = true;
  }

  /** The player skipped the playback: the count-up ends now. */
  skip(): void {
    this.finishCounting?.();
  }

  /** The Applied multiplier, and the Quoted one next to it when they differ. */
  private multiplierText(applied: number, quoted: number | null): string {
    const appliedText = `Applied ${applied.toFixed(2)}x`;
    if (quoted === null || Math.abs(quoted - applied) < 0.005) {
      return appliedText;
    }
    return `${appliedText} · Quoted ${quoted.toFixed(2)}x`;
  }

  private runCountUp(to: number): Promise<void> {
    return new Promise((resolve) => {
      const startedAt = performance.now();
      let done = false;

      const finish = (): void => {
        if (done) {
          return;
        }
        done = true;
        this.payout.textContent = to.toFixed(2);
        this.finishCounting = null;
        resolve();
      };

      this.finishCounting = finish;

      const step = (now: number): void => {
        if (done) {
          return;
        }
        const progress = Math.min(1, (now - startedAt) / COUNT_MS);
        const eased = 1 - (1 - progress) * (1 - progress);
        this.payout.textContent = (to * eased).toFixed(2);

        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          finish();
        }
      };
      requestAnimationFrame(step);
    });
  }
}
