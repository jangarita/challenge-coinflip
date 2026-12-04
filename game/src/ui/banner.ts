import type { Connection } from '../core/client.ts';
import { CONNECTION_LABEL } from './status.ts';

/**
 * The banner that says the game is recovering.
 *
 * It is not a Notice: a Notice is about a refusal, and this is about the connection. The
 * shell stays usable while it is up, and only the Flip waits for the connection to come
 * back.
 */
export class BannerView {
  private readonly root: HTMLParagraphElement;

  constructor(host: HTMLElement) {
    this.root = document.createElement('p');
    this.root.className = 'banner';
    this.root.setAttribute('role', 'status');
    this.root.hidden = true;
    host.append(this.root);
  }

  update(connection: Connection): void {
    const recovering = connection.state === 'recovering';
    this.root.hidden = !recovering;
    this.root.textContent = recovering ? CONNECTION_LABEL.recovering : '';
  }
}
