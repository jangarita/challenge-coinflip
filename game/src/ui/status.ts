import type { Connection } from '../core/client.ts';

const LABEL: Record<Connection['state'], string> = {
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
    this.root.textContent = connection.error ?? LABEL[connection.state];
    this.root.dataset['tone'] = connection.error ? 'error' : connection.state;
  }
}
