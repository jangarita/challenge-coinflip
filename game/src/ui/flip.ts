/**
 * The Flip.
 *
 * It says whether the player may place a Round: a live Quote for the current Bet, and a
 * Balance that covers it. The Round itself is placed by the client, and the Pick comes
 * with it.
 */
export class FlipButton {
  private readonly button: HTMLButtonElement;

  constructor(host: HTMLElement, onFlip: () => void) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'flip';
    this.button.textContent = 'Flip';
    this.button.disabled = true;
    this.button.addEventListener('click', () => onFlip());
    host.append(this.button);
  }

  update(canPlaceRound: boolean): void {
    this.button.disabled = !canPlaceRound;
  }
}
