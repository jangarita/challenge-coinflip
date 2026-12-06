import { BET_MIN } from '../core/protocol.ts';

/** The Balance does not cover the Bet, but the Session still has money. */
const SHORTFALL =
  'Your balance does not cover this bet. Lower it to play on, or close this tab and open a new one.';

/** The Session has no money left, and the contract cannot give it any. */
const OUT_OF_MONEY =
  'This session has no money left. Close this tab and open a new one to start a new session.';

/**
 * What the client says when the Balance does not cover the Bet.
 *
 * The Flip is dead in that state, and the player deserves to know why. The contract has no
 * top-up, so the client cannot invent money: the only way back into the game is another
 * Session, and the session id lives in this tab only.
 *
 * The way out is to close this tab first. The server binds one Session to one player, so a
 * tab opened while this one is still open takes the Session over, with its Balance, and
 * ends this tab instead of starting a new one.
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
