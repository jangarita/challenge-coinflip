import { BET_MIN } from '../core/protocol.ts';

/** The Balance does not cover the Bet, but the Session still has money. */
const SHORTFALL =
  'Your balance does not cover this bet. Lower it to play on, or open a new tab for a new session.';

/** The Session has no money left, and the contract cannot give it any. */
const OUT_OF_MONEY =
  'This session has no money left. Open a new tab for a new session: the session id lives in this tab only.';

/**
 * What the client says when the Balance does not cover the Bet.
 *
 * The Flip is dead in that state, and the player deserves to know why. The contract has no
 * top-up, so the client cannot invent money: the only way back into the game is another
 * Session, and the session id lives in this tab only.
 */
export class InsufficientBalanceView {
  private readonly root: HTMLParagraphElement;

  constructor(host: HTMLElement) {
    this.root = document.createElement('p');
    this.root.className = 'insufficient';
    this.root.setAttribute('role', 'status');
    this.root.hidden = true;
    host.append(this.root);
  }

  update(outOfBalance: boolean, balance: number | null): void {
    this.root.hidden = !outOfBalance;
    if (!outOfBalance) {
      return;
    }
    this.root.textContent = balance !== null && balance < BET_MIN ? OUT_OF_MONEY : SHORTFALL;
  }
}
