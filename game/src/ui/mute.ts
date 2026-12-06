import type { SoundBoard } from '../core/audio.ts';

const SOUND_ON_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';

const SOUND_OFF_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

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
    this.button.className = 'icon-btn icon-btn--square';
    this.button.addEventListener('click', () => {
      this.sounds.setMuted(!this.sounds.muted);
      this.render();
    });
    host.append(this.button);
    this.render();
  }

  private render(): void {
    const muted = this.sounds.muted;
    this.button.innerHTML = muted ? SOUND_OFF_ICON : SOUND_ON_ICON;
    this.button.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    this.button.setAttribute('aria-pressed', String(muted));
  }
}
