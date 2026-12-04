import type { SoundBoard } from '../core/audio.ts';

/**
 * The mute toggle.
 *
 * One switch for the sounds and the vibration: a player who plays in public wants both
 * off, and two switches are one thing too many to find.
 */
export class MuteToggle {
  private readonly button: HTMLButtonElement;
  private readonly sounds: SoundBoard;

  constructor(host: HTMLElement, sounds: SoundBoard) {
    this.sounds = sounds;
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'toggle';
    this.button.addEventListener('click', () => {
      this.sounds.setMuted(!this.sounds.muted);
      this.render();
    });
    host.append(this.button);
    this.render();
  }

  private render(): void {
    this.button.textContent = this.sounds.muted ? 'Muted' : 'Sound';
    this.button.setAttribute('aria-pressed', String(this.sounds.muted));
  }
}
