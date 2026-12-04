import type { Playback } from './playback.ts';

/**
 * The Turbo toggle.
 *
 * A player who plays fast stays fast: the button says whether the playback is short, and
 * the playback keeps the setting.
 */
export class TurboToggle {
  private readonly button: HTMLButtonElement;
  private readonly playback: Playback;

  constructor(host: HTMLElement, playback: Playback) {
    this.playback = playback;
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'toggle';
    this.button.textContent = 'Turbo';
    this.button.addEventListener('click', () => {
      playback.setTurbo(!playback.turbo);
      this.render();
    });
    host.append(this.button);
    this.render();
  }

  private render(): void {
    this.button.setAttribute('aria-pressed', String(this.playback.turbo));
  }
}
