/**
 * The Flip.
 *
 * Here it only says whether the player is allowed to place a Round: a live Quote for the
 * current Bet, and a Balance that covers it. Placing the Round is the next slice.
 */
export class FlipButton {
  private readonly button: HTMLButtonElement;

  constructor(host: HTMLElement) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'flip';
    this.button.textContent = 'Flip';
    this.button.disabled = true;
    host.append(this.button);
  }

  update(canPlaceRound: boolean): void {
    this.button.disabled = !canPlaceRound;
  }
}
