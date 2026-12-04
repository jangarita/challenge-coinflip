import type { SocketLike } from '../socket.ts';

/** A Socket that only does what the test tells it to. */
export class FakeSocket implements SocketLike {
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  readonly sent: string[] = [];
  closed: { code?: number; reason?: string } | null = null;

  constructor(readonly url: string) {}

  open(): void {
    this.onopen?.({});
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(code = 1000, reason = ''): void {
    this.closed = { code, reason };
    this.onclose?.({ code, reason });
  }

  /** Delivers a frame the way the server would. */
  receive(frame: unknown): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }

  /** Delivers a frame that is not valid JSON. */
  receiveRaw(data: string): void {
    this.onmessage?.({ data });
  }

  sentMessages(): Record<string, unknown>[] {
    return this.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
  }

  lastSent(): Record<string, unknown> {
    const last = this.sentMessages().at(-1);
    if (!last) {
      throw new Error('nothing was sent');
    }
    return last;
  }
}
