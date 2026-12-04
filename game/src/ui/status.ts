import type { Connection } from '../core/client.ts';

/** What the player reads for each state of the connection. */
export const CONNECTION_LABEL: Record<Connection['state'], string> = {
  idle: 'Starting',
  connecting: 'Connecting…',
  ready: 'Connected',
  recovering: 'Reconnecting…',
  terminal: 'Disconnected',
};

export class StatusView {
  private readonly root: HTMLParagraphElement;

  constructor(host: HTMLElement) {
    this.root = document.createElement('p');
    this.root.className = 'status';
    host.append(this.root);
  }

  update(connection: Connection): void {
    // The Banner says the game is recovering: the status line steps aside.
    this.root.hidden = connection.state === 'recovering';
    this.root.textContent = connection.error ?? CONNECTION_LABEL[connection.state];
    this.root.dataset['tone'] = connection.error ? 'error' : connection.state;
  }
}
