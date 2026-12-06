import type { Playback } from './playback.ts';

const BOLT_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>';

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
    this.button.className = 'icon-btn';
    this.button.innerHTML = `${BOLT_ICON}<span>Turbo</span>`;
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
