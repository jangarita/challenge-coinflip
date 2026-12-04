import type { RoundPresenter } from '../round.ts';
import type { TestContract } from './testContract.ts';

/** A presenter that plays a Round back only when the test says so. */
export class FakePresenter implements RoundPresenter<TestContract> {
  launched = 0;
  recalled = 0;
  presented: TestContract['Round'][] = [];
  quotedMultipliers: (number | null)[] = [];

  private resolve: (() => void) | null = null;

  launch(): void {
    this.launched += 1;
  }

  present(round: TestContract['Round'], quotedMultiplier: number | null): Promise<void> {
    this.presented.push(round);
    this.quotedMultipliers.push(quotedMultiplier);
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  recall(): void {
    this.recalled += 1;
  }

  /** The playback ends. */
  end(): void {
    this.resolve?.();
    this.resolve = null;
  }
}
