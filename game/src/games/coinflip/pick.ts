import { FACE_LABEL, type Pick } from './protocol.ts';

/** The sides the player can pick. */
const FACES: Pick[] = ['heads', 'tails'];

const FACE_ICON: Record<Pick, string> = {
  heads:
    '<svg class="pick__icon" viewBox="0 0 28 28" fill="none" aria-hidden="true"><circle cx="14" cy="14" r="12" fill="#e0b64a" stroke="#4A2C0A" stroke-width="2"/><path d="M9 17L10 11L13 13.5L14 9.5L15 13.5L18 11L19 17H9Z" fill="#4A2C0A"/></svg>',
  tails:
    '<svg class="pick__icon" viewBox="0 0 28 28" fill="none" aria-hidden="true"><circle cx="14" cy="14" r="12" fill="#e0b64a" stroke="#4A2C0A" stroke-width="2"/><path d="M12.5 8H15.5V12.5H20V15.5H15.5V20H12.5V15.5H8V12.5H12.5V8Z" fill="#4A2C0A"/></svg>',
};

/**
 * The Pick: the side the player chooses for the Round.
 *
 * One tap, one side, and the chosen one stays chosen.
 */
export class PickView {
  private readonly buttons = new Map<Pick, HTMLButtonElement>();
  private readonly multipliers: HTMLSpanElement[] = [];
  private pick: Pick = 'heads';

  constructor(host: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'pick';

    for (const face of FACES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pick__face';

      const left = document.createElement('span');
      left.className = 'pick__left';
      left.innerHTML = FACE_ICON[face];

      const label = document.createElement('span');
      label.className = 'pick__label';
      label.textContent = FACE_LABEL[face];
      left.append(label);

      const mult = document.createElement('span');
      mult.className = 'pick__mult';
      mult.textContent = '--';
      this.multipliers.push(mult);

      button.append(left, mult);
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

  updateMultiplier(multiplier: number | null): void {
    const text = multiplier === null ? '--' : `${multiplier.toFixed(2)}x`;
    for (const element of this.multipliers) {
      element.textContent = text;
    }
  }

  private render(): void {
    for (const [face, button] of this.buttons) {
      button.setAttribute('aria-pressed', String(face === this.pick));
    }
  }
}
