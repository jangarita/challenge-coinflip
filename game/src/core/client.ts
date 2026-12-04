import { Emitter } from './emitter.ts';
import type { GameContract, Quote, ServerMessage } from './protocol.ts';
import type { SocketFactory } from './socket.ts';
import { Transport, type TransportEvent } from './transport.ts';

export type ConnectionState = 'idle' | 'connecting' | 'ready' | 'recovering' | 'terminal';

export type RoundPhase = 'idle' | 'requesting' | 'presenting' | 'acknowledging' | 'settled';

export type Connection = {
  socket: 'closed' | 'open';
  state: ConnectionState;
  sessionId: string | null;
  balance: number | null;
  error: string | null;
};

export type ClientState<C extends GameContract> = {
  connection: Connection;
  round: {
    phase: RoundPhase;
    round: C['Round'] | null;
  };
  quote: {
    bet: number;
    quote: Quote | null;
  };
};

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type ClientOptions = {
  /** The game endpoint, without query parameters. */
  baseUrl: string;
  /** Where the Session id is kept. Each game names its own, so two games never share one. */
  sessionKey: string;
  socketFactory: SocketFactory;
  storage?: StorageLike;
  userId?: string;
  clientVersion?: string;
  pingIntervalMs?: number;
  requestTimeoutMs?: number;
};

const DEFAULT_USER_ID = 'player';

/**
 * The client the game plays: it opens a Session, it keeps the Balance the server reported, and
 * it never decides anything about a Round.
 *
 * The state is one nested snapshot, and the views read it. The reconnection policy lives
 * here, because this is where the Session and the policy live; the transport is only the wire.
 */
export class GameClient<C extends GameContract> {
  private readonly events = new Emitter<ClientState<C>>();
  private readonly options: ClientOptions;
  private state: ClientState<C>;
  private transport: Transport<C> | null = null;

  constructor(options: ClientOptions) {
    this.options = options;
    this.state = {
      connection: { socket: 'closed', state: 'idle', sessionId: null, balance: null, error: null },
      round: { phase: 'idle', round: null },
      quote: { bet: 0, quote: null },
    };
  }

  get snapshot(): ClientState<C> {
    return this.state;
  }

  on(listener: (state: ClientState<C>) => void): () => void {
    return this.events.on(listener);
  }

  connect(): void {
    const transport = new Transport<C>({
      url: this.buildUrl(),
      socketFactory: this.options.socketFactory,
      pingIntervalMs: this.options.pingIntervalMs,
      requestTimeoutMs: this.options.requestTimeoutMs,
    });

    this.transport = transport;
    transport.events.on((event) => this.onTransportEvent(event));
    transport.open();
    this.patchConnection({ state: 'connecting' });
  }

  close(): void {
    this.transport?.close();
  }

  private buildUrl(): string {
    const url = new URL(this.options.baseUrl);
    url.searchParams.set('userId', this.options.userId ?? DEFAULT_USER_ID);

    const sessionId = this.options.storage?.getItem(this.options.sessionKey) ?? null;
    if (sessionId) {
      url.searchParams.set('sessionId', sessionId);
    }

    return url.toString();
  }

  private onTransportEvent(event: TransportEvent<C>): void {
    switch (event.type) {
      case 'open':
        this.patchConnection({ socket: 'open', state: 'connecting' });
        void this.handshake();
        break;
      case 'frame':
        this.onPush(event.message);
        break;
      case 'dead':
        this.patchConnection({ state: 'recovering' });
        break;
      case 'closed':
        this.patchConnection({ socket: 'closed', state: 'recovering' });
        break;
      case 'error':
        this.patchConnection({ error: event.message });
        break;
    }
  }

  private async handshake(): Promise<void> {
    try {
      const reply = await this.transport?.request({
        type: 'hello',
        clientVersion: this.options.clientVersion ?? 'web',
      });

      if (reply?.type === 'welcome') {
        this.options.storage?.setItem(this.options.sessionKey, reply.sessionId);
        this.patchConnection({
          state: 'ready',
          sessionId: reply.sessionId,
          balance: reply.balance,
          error: null,
        });
        return;
      }

      if (reply?.type === 'error') {
        this.patchConnection({ error: reply.message });
      }
    } catch (error) {
      this.patchConnection({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private onPush(message: ServerMessage<C>): void {
    switch (message.type) {
      case 'balance_changed':
        this.patchConnection({ balance: message.balance });
        break;
      case 'session_replaced':
        this.patchConnection({
          state: 'terminal',
          error: 'This session moved to another tab.',
        });
        break;
      default:
        break;
    }
  }

  private patchConnection(change: Partial<ClientState<C>['connection']>): void {
    this.state = {
      ...this.state,
      connection: { ...this.state.connection, ...change },
    };
    this.events.emit(this.state);
  }
}
