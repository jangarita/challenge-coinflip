/**
 * The Flip.
 *
 * It says whether the player may place a Round: a live Quote for the current Bet, and a
 * Balance that covers it. The Round itself is placed by the client, and the Pick comes
 * with it.
 *
 * A disabled button says nothing on its own, so when the Balance does not cover the Bet
 * the button says that instead of "Flip".
 */
export class FlipButton {
  private readonly button: HTMLButtonElement;

  constructor(host: HTMLElement, onFlip: () => void) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'flip';
    this.button.textContent = 'Flip Coin';
    this.button.disabled = true;
    this.button.addEventListener('click', () => onFlip());
    host.append(this.button);
  }

  update(canPlaceRound: boolean, outOfBalance: boolean): void {
    this.button.disabled = !canPlaceRound;
    this.button.textContent = outOfBalance ? 'Balance too low' : 'Flip Coin';
    if (outOfBalance) {
      this.button.dataset['blocked'] = 'true';
    } else {
      delete this.button.dataset['blocked'];
    }
  }
}
