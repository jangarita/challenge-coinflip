import type { Notice } from '../core/notice.ts';

/**
 * The Notice the player reads when the server refused or stayed silent.
 *
 * It is a Notice and never a Result: nothing here says what the coin landed on, because
 * the client never saw a Round.
 */
export class NoticeView {
  private readonly root: HTMLParagraphElement;

  constructor(host: HTMLElement) {
    this.root = document.createElement('p');
    this.root.className = 'notice';
    this.root.setAttribute('role', 'status');
    this.root.hidden = true;
    host.append(this.root);
  }

  update(notice: Notice | null): void {
    this.root.hidden = notice === null;
    this.root.textContent = notice?.message ?? '';
    this.root.dataset['tone'] = notice?.tone ?? 'error';
  }
}
