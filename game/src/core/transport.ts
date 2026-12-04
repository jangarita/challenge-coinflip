import { Emitter } from './emitter.ts';
import type { ClientMessage, GameContract, ServerMessage } from './protocol.ts';
import type { SocketLike, SocketFactory } from './socket.ts';

export type TransportEvent<C extends GameContract> =
  | { type: 'open' }
  | { type: 'frame'; message: ServerMessage<C> }
  | { type: 'dead'; reason: string }
  | { type: 'closed'; code: number; reason: string }
  | { type: 'error'; message: string };

export type TransportOptions = {
  url: string;
  socketFactory: SocketFactory;
  /** How often the client pings the server, which never pings first. */
  pingIntervalMs?: number;
  /** How long a request waits for its reply before it is given up on. */
  requestTimeoutMs?: number;
  /** Overrides the per page load prefix of the req ids. Tests use it to stay deterministic. */
  reqIdPrefix?: string;
};

const DEFAULT_PING_INTERVAL_MS = 5_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 5_000;

/** Why a request never got its reply. */
export type TransportFailure = 'timeout' | 'closed';

/**
 * The failure of one request.
 *
 * A silence and a lost Socket are different things, and the client treats them differently:
 * a silence closes the Socket and reconnects, a lost Socket is already reconnecting.
 */
export class TransportError extends Error {
  constructor(
    readonly failure: TransportFailure,
    message: string,
  ) {
    super(message);
    this.name = 'TransportError';
  }
}

type Pending<C extends GameContract> = {
  resolve: (message: ServerMessage<C>) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/**
 * The wire: one Socket, one req id per request, one promise per request.
 *
 * The transport never guesses. A reply it cannot match is dropped, whether it is a
 * duplicate of a reply already handled or a reply from a connection that is gone.
 */
export class Transport<C extends GameContract> {
  readonly events = new Emitter<TransportEvent<C>>();

  private socket: SocketLike | null = null;
  private readonly pending = new Map<string, Pending<C>>();
  private readonly outstandingPings = new Set<string>();
  private readonly options: TransportOptions;
  private readonly prefix: string;
  private seq = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private missedPings = 0;

  constructor(options: TransportOptions) {
    this.options = options;
    this.prefix = options.reqIdPrefix ?? Math.random().toString(36).slice(2, 8);
  }

  open(): void {
    this.stopPinging();
    this.missedPings = 0;

    const socket = this.options.socketFactory(this.options.url);
    this.socket = socket;

    socket.onopen = () => {
      this.events.emit({ type: 'open' });
      this.startPinging();
    };
    socket.onmessage = (event) => this.handleFrame(event.data);
    socket.onclose = (event) => this.handleClose(event.code, event.reason);
    socket.onerror = () => this.events.emit({ type: 'error', message: 'socket error' });
  }

  request(message: ClientMessage<C>, timeoutMs?: number): Promise<ServerMessage<C>> {
    const reqId = this.nextReqId();
    const timeout = timeoutMs ?? this.options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;

    return new Promise<ServerMessage<C>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new TransportError('timeout', `no reply for ${message.type}`));
      }, timeout);

      this.pending.set(reqId, { resolve, reject, timer });
      this.write(message, reqId);
    });
  }

  close(): void {
    this.stopPinging();
    this.failPending(new TransportError('closed', 'socket closed'));
    this.socket?.close();
    this.socket = null;
  }

  private write(message: ClientMessage<C>, reqId: string): void {
    this.socket?.send(JSON.stringify({ reqId, ...message }));
  }

  private nextReqId(): string {
    this.seq += 1;
    return `${this.prefix}-${this.seq}`;
  }

  private handleFrame(data: unknown): void {
    if (typeof data !== 'string') {
      return;
    }

    let message: ServerMessage<C>;
    try {
      message = JSON.parse(data) as ServerMessage<C>;
    } catch {
      this.events.emit({ type: 'error', message: 'malformed frame' });
      return;
    }

    const reqId = message.reqId;
    if (reqId === undefined) {
      if (message.type === 'error') {
        this.events.emit({ type: 'error', message: message.message });
        return;
      }
      this.events.emit({ type: 'frame', message });
      return;
    }

    if (this.outstandingPings.delete(reqId)) {
      this.missedPings = 0;
      return;
    }

    const pending = this.pending.get(reqId);
    if (!pending) {
      // A duplicate of a reply already handled, or a reply from a connection that is gone.
      return;
    }

    this.pending.delete(reqId);
    clearTimeout(pending.timer);
    pending.resolve(message);
  }

  private handleClose(code: number, reason: string): void {
    this.stopPinging();
    this.failPending(new TransportError('closed', 'socket closed'));
    this.events.emit({ type: 'closed', code, reason });
  }

  private failPending(error: Error): void {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  private startPinging(): void {
    this.stopPinging();
    this.pingTimer = setInterval(() => {
      if (this.outstandingPings.size > 0) {
        this.missedPings += 1;
        if (this.missedPings >= 2) {
          // The connection is dead: the pings stop, and the client reconnects.
          this.stopPinging();
          this.events.emit({ type: 'dead', reason: 'no pong' });
          return;
        }
      }

      const reqId = this.nextReqId();
      this.outstandingPings.add(reqId);
      this.write({ type: 'ping' }, reqId);
    }, this.options.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS);
  }

  private stopPinging(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.outstandingPings.clear();
  }
}
