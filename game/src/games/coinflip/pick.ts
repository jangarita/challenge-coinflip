import { FACE_LABEL, type Pick } from './protocol.ts';

/** The sides the player can pick. */
const FACES: Pick[] = ['heads', 'tails'];

/**
 * The Pick: the side the player chooses for the Round.
 *
 * One tap, one side, and the chosen one stays chosen.
 */
export class PickView {
  private readonly buttons = new Map<Pick, HTMLButtonElement>();
  private pick: Pick = 'heads';

  constructor(host: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'pick';

    for (const face of FACES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pick__face';
      button.textContent = FACE_LABEL[face];
      button.addEventListener('click', () => {
        this.pick = face;
        this.render();
      });
      this.buttons.set(face, button);
      root.append(button);
    }

    host.append(root);
    this.render();
  }

  /** The side the player picked. */
  get value(): Pick {
    return this.pick;
  }

  private render(): void {
    for (const [face, button] of this.buttons) {
      button.setAttribute('aria-pressed', String(face === this.pick));
    }
  }
}
