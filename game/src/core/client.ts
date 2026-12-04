import { Emitter } from './emitter.ts';
import { notice, type Notice, type NoticeCode } from './notice.ts';
import {
  clampBet,
  CLOSE_MISSING_USER,
  CLOSE_SESSION_REPLACED,
  CLOSE_UNKNOWN_GAME,
  type ClientMessage,
  type GameContract,
  type ServerMessage,
} from './protocol.ts';
import { QuoteStore, type QuoteSnapshot } from './quotes.ts';
import { History } from './history.ts';
import { Backoff } from './backoff.ts';
import { RoundMachine, type RoundPresenter, type RoundState } from './round.ts';
import type { SocketFactory } from './socket.ts';
import { Transport, TransportError, type TransportEvent } from './transport.ts';

export type ConnectionState = 'idle' | 'connecting' | 'ready' | 'recovering' | 'terminal';

/** What the player reads when the Session moved to another tab. */
const SESSION_MOVED = 'This session moved to another tab.';

export type Connection = {
  socket: 'closed' | 'open';
  state: ConnectionState;
  sessionId: string | null;
  balance: number | null;
  error: string | null;
};

export type ClientState<C extends GameContract> = {
  connection: Connection;
  round: RoundState<C>;
  quote: QuoteSnapshot & {
    /** True when the player may place a Round: a live Quote for this Bet, and a Balance that covers it. */
    canPlaceRound: boolean;
    /** True when the Balance does not cover the Bet: the Flip is dead, and the player is told why. */
    outOfBalance: boolean;
  };
  /** The last settled rounds, newest first. The server keeps no history. */
  history: C['Round'][];
  /** What the player reads after the server refused or stayed silent. */
  notice: Notice | null;
};

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type ClientOptions<C extends GameContract> = {
  /** The game endpoint, without query parameters. */
  baseUrl: string;
  /** Where the Session id is kept. Each game names its own, so two games never share one. */
  sessionKey: string;
  socketFactory: SocketFactory;
  /** How the game plays a Round back to the player. */
  presenter: RoundPresenter<C>;
  storage?: StorageLike;
  userId?: string;
  clientVersion?: string;
  pingIntervalMs?: number;
  requestTimeoutMs?: number;
  /** The wait between connection attempts. Tests use it to stay deterministic. */
  backoff?: Backoff;
  /** The clock the Quote lifetime is measured against. */
  now?: () => number;
};

const DEFAULT_USER_ID = 'player';
const DEFAULT_BET = 10;

/**
 * The client the game plays: it opens a Session, it keeps the Balance the server reported, and
 * it never decides anything about a Round.
 *
 * The state is one nested snapshot, and the views read it. The reconnection policy lives
 * here, because this is where the Session and the policy live; the transport is only the wire.
 */
export class GameClient<C extends GameContract> {
  private readonly events = new Emitter<ClientState<C>>();
  private readonly options: ClientOptions<C>;
  private readonly quotes: QuoteStore;
  private readonly round: RoundMachine<C>;
  private readonly history = new History<C['Round']>();
  private readonly backoff: Backoff;
  private state: ClientState<C>;
  private transport: Transport<C> | null = null;
  private queuedBet: number | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** True when the client was closed on purpose: no attempt follows. */
  private stopped = false;

  constructor(options: ClientOptions<C>) {
    this.options = options;
    this.backoff = options.backoff ?? new Backoff();
    this.quotes = new QuoteStore(
      {
        now: options.now ?? (() => Date.now()),
        request: (bet) => this.requestQuote(bet),
      },
      DEFAULT_BET,
    );
    this.round = new RoundMachine<C>({
      presenter: options.presenter,
      send: (message) => this.send(message),
      onBalance: (balance) => this.patchConnection({ balance }),
      onQuoteSpent: (bet) => this.quotes.discard(bet),
      onNotice: (code, bet) => this.onNotice(code, bet),
    });
    this.state = {
      connection: { socket: 'closed', state: 'idle', sessionId: null, balance: null, error: null },
      round: this.round.snapshot,
      quote: { ...this.quotes.snapshot, canPlaceRound: false, outOfBalance: false },
      history: this.history.snapshot,
      notice: null,
    };
    this.quotes.events.on(() => this.refreshQuote());
    this.round.events.on((round) => {
      if (round.phase === 'settled' && round.round !== null) {
        // The server settled the Round, so it joins the history.
        this.history.add(round.round);
      }
      this.patchRound(round);
      if (round.phase === 'settled') {
        // The Notice about the last refusal is stale once the Round is over.
        this.patchNotice(null);
      }
    });
    this.quotes.setBet(DEFAULT_BET);
  }

  get snapshot(): ClientState<C> {
    return this.state;
  }

  on(listener: (state: ClientState<C>) => void): () => void {
    return this.events.on(listener);
  }

  /**
   * Opens the Socket and says hello.
   *
   * The Session id goes with it, so the server hands the same Session back: a reload or a
   * drop resumes the Round the server already decided.
   */
  connect(): void {
    this.stopped = false;
    this.cancelReconnect();
    this.backoff.reset();
    this.patchConnecting();
    this.openSocket();
  }

  close(): void {
    this.stopped = true;
    this.cancelReconnect();
    const transport = this.transport;
    this.transport = null;
    transport?.close();
  }

  /** The player changed the Bet. */
  setBet(bet: number): void {
    if (!Number.isFinite(bet)) {
      // A Bet that is not a number is not a change: the Bet stays as it is.
      return;
    }
    this.quotes.setBet(clampBet(bet));
  }

  /** The player pressed Flip: the Round is placed and the coin leaves right away. */
  placeRound(pick: C['Pick']): void {
    const quote = this.state.quote.quote;
    if (!this.state.quote.canPlaceRound || quote === null) {
      return;
    }

    // The Notice about the last refusal is stale once the player tries again.
    this.patchNotice(null);

    // The Quote is spent when the server decides the Round, not now: a refusal leaves it
    // alone, and the player flips again with the same Quote.
    this.round.place({
      bet: quote.bet,
      pick,
      quoteId: quote.quoteId,
      quotedMultiplier: quote.multiplier,
    });
  }

  /** The player tapped the stage: the playback in progress ends now. */
  skipRound(): void {
    this.round.skip();
  }

  private send(message: ClientMessage<C>): Promise<ServerMessage<C>> {
    const transport = this.transport;
    if (transport === null) {
      return Promise.reject(new Error('no socket'));
    }
    return this.ask(transport, message);
  }

  /**
   * One request.
   *
   * A request that gets no answer in time is a dead connection, not a slow one: the Socket
   * is closed and the client reconnects. No request is ever resent.
   */
  private ask(transport: Transport<C>, message: ClientMessage<C>): Promise<ServerMessage<C>> {
    return transport.request(message).catch((error: unknown) => {
      if (error instanceof TransportError && error.failure === 'timeout') {
        this.beginRecovery();
      }
      throw error;
    });
  }

  private openSocket(): void {
    const transport = new Transport<C>({
      url: this.buildUrl(),
      socketFactory: this.options.socketFactory,
      pingIntervalMs: this.options.pingIntervalMs,
      requestTimeoutMs: this.options.requestTimeoutMs,
    });

    this.transport = transport;
    transport.events.on((event) => {
      // A Socket the client abandoned does not speak for the current one.
      if (transport !== this.transport) {
        return;
      }
      this.onTransportEvent(event);
    });
    transport.open();
  }

  /**
   * The first connection says it is connecting; a recovery keeps saying it is recovering.
   *
   * The player is not waiting for a first Socket, they are waiting for the game to come
   * back, and the two are told apart.
   */
  private patchConnecting(): void {
    if (this.state.connection.state !== 'recovering') {
      this.patchConnection({ state: 'connecting' });
    }
  }

  /**
   * The Socket is gone: the client says it is recovering and tries again.
   *
   * Nothing is resent. The Session outlives the Socket, and the welcome that comes with the
   * next one is what rebuilds the state.
   */
  private beginRecovery(): void {
    if (this.stopped || this.state.connection.state === 'terminal') {
      return;
    }

    this.patchConnection({ socket: 'closed', state: 'recovering', error: null });
    // No Quote from before the drop can be trusted: the multiplier may have moved.
    this.quotes.clear();
    // The requests on the dead Socket are void: the welcome says what is really open.
    this.round.connectionLost();

    const transport = this.transport;
    this.transport = null;
    transport?.close();

    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    this.cancelReconnect();
    const delay = this.backoff.next();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.stopped) {
        return;
      }
      this.openSocket();
    }, delay);
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /** The game ends here: the server will not talk to this client again. */
  private terminate(message: string): void {
    this.cancelReconnect();
    this.patchConnection({ socket: 'closed', state: 'terminal', error: message });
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
        this.patchConnection({ socket: 'open' });
        void this.handshake();
        this.flushQueuedBet();
        break;
      case 'frame':
        this.onPush(event.message);
        break;
      case 'dead':
        this.beginRecovery();
        break;
      case 'closed':
        this.onClose(event.code);
        break;
      case 'error':
        this.patchConnection({ error: event.message });
        break;
    }
  }

  /** The Socket closed: some closes end the game, the rest are a drop to recover from. */
  private onClose(code: number): void {
    if (code === CLOSE_SESSION_REPLACED) {
      // Another tab took the Session: the game ends here.
      this.terminate(SESSION_MOVED);
      return;
    }
    if (code === CLOSE_MISSING_USER) {
      // The server never got a player id: the configuration is wrong, not the network.
      this.terminate('The server did not get a player id.');
      return;
    }
    if (code === CLOSE_UNKNOWN_GAME) {
      // The server does not host this game: the configuration is wrong, not the network.
      this.terminate('This server does not host this game.');
      return;
    }
    this.beginRecovery();
  }

  private async handshake(): Promise<void> {
    const transport = this.transport;
    if (transport === null) {
      return;
    }

    try {
      const reply = await this.ask(transport, {
        type: 'hello',
        clientVersion: this.options.clientVersion ?? 'web',
      });

      if (transport !== this.transport) {
        // This Socket is gone: the next one says hello again.
        return;
      }

      if (reply.type === 'welcome') {
        this.onWelcome(reply);
        return;
      }

      if (reply.type === 'error') {
        this.patchConnection({ error: reply.message });
      }
    } catch (error) {
      if (error instanceof TransportError) {
        // The Socket died or the server stayed silent: the client is recovering.
        return;
      }
      this.patchConnection({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  /**
   * The server says who the player is, what they have, and what is open.
   *
   * The welcome is the only thing the server guarantees after a drop: the Balance and the
   * Open round. Nothing is resent to get it.
   */
  private onWelcome(welcome: Extract<ServerMessage<C>, { type: 'welcome' }>): void {
    this.options.storage?.setItem(this.options.sessionKey, welcome.sessionId);
    this.backoff.reset();
    this.patchConnection({
      state: 'ready',
      sessionId: welcome.sessionId,
      balance: welcome.balance,
      error: null,
    });
    // The Notice survives the recovery: the player still has to know what happened.
    // A welcome that starts a new Session says nothing about the Round in flight: that
    // Session is gone, and its Round died with it.
    void this.round.restore(welcome.openRound, welcome.resumed ?? true);
  }

  private onPush(message: ServerMessage<C>): void {
    switch (message.type) {
      case 'balance_changed':
        this.patchConnection({ balance: message.balance });
        break;
      case 'quote_changed':
        this.quotes.applyPush(message);
        break;
      case 'session_replaced':
        this.terminate(SESSION_MOVED);
        break;
      default:
        break;
    }
  }

  private requestQuote(bet: number): void {
    const transport = this.transport;
    if (transport === null || !this.canAsk()) {
      // The Socket is not up: the Quote is asked as soon as it is.
      this.queuedBet = bet;
      return;
    }

    void this.ask(transport, { type: 'get_quote', bet })
      .then((reply) => {
        if (reply.type === 'quote') {
          this.quotes.accept(reply);
        } else {
          this.quotes.refused(bet);
        }
      })
      .catch(() => {
        // The answer never arrived: the Quote in hand is not trustworthy.
        this.quotes.discard(bet);
      });
  }

  private flushQueuedBet(): void {
    if (this.queuedBet === null) {
      return;
    }
    const bet = this.queuedBet;
    this.queuedBet = null;
    this.requestQuote(bet);
  }

  /**
   * The server refused, or stayed silent.
   *
   * Each code has its own way out, and none of them is a retry: the player presses Flip
   * again. The Quote survives a refusal, because the server spends it only with a Round.
   */
  private onNotice(code: NoticeCode, bet: number): void {
    if (code === 'QUOTE_EXPIRED') {
      // The Quote is gone: a fresh one is asked for, and the player flips again.
      this.quotes.discard(bet);
      this.patchNotice(notice(code));
      return;
    }

    if (code === 'INVALID_BET') {
      // The Bet goes back inside the range the house takes.
      this.patchNotice(notice(code, this.correctBet(bet)));
      return;
    }

    if (code === 'INSUFFICIENT_BALANCE') {
      // The Balance on screen may be stale, so the server is asked what it is.
      this.patchNotice(notice(code));
      void this.lowerBet(bet);
      return;
    }

    this.patchNotice(notice(code));
  }

  /**
   * The Bet the client puts back after a refusal.
   *
   * The player may have moved to another Bet while the Round was in flight, and that Bet
   * is theirs: the refusal was about the one they pressed Flip with.
   */
  private correctBet(bet: number): number | null {
    if (this.state.quote.bet !== bet) {
      return null;
    }
    const corrected = clampBet(bet);
    this.setBet(corrected);
    return corrected;
  }

  /** Lowers the Bet to what the Balance covers, with the Balance the server reports. */
  private async lowerBet(bet: number): Promise<void> {
    const balance = await this.askBalance();
    const corrected =
      balance === null || this.state.quote.bet !== bet
        ? null
        : clampBet(Math.min(bet, Math.floor(balance)));
    if (corrected !== null) {
      this.setBet(corrected);
    }
    this.patchNotice(notice('INSUFFICIENT_BALANCE', corrected));
  }

  /** What the Balance is, according to the server. Null when it did not answer. */
  private async askBalance(): Promise<number | null> {
    const transport = this.transport;
    if (transport === null || !this.canAsk()) {
      return null;
    }
    try {
      const reply = await this.ask(transport, { type: 'get_balance' });
      if (reply.type !== 'balance') {
        return null;
      }
      this.patchConnection({ balance: reply.balance });
      return reply.balance;
    } catch {
      // The server did not answer: the Balance on screen stays as it is.
      return null;
    }
  }

  private canAsk(): boolean {
    const { socket, state } = this.state.connection;
    // A recovering client may talk on a Socket that is open: the welcome is on its way.
    return socket === 'open' && state !== 'terminal';
  }

  private patchConnection(change: Partial<ClientState<C>['connection']>): void {
    this.state = {
      ...this.state,
      connection: { ...this.state.connection, ...change },
    };
    this.refreshQuote();
  }

  private patchRound(round: RoundState<C>): void {
    this.state = { ...this.state, round, history: this.history.snapshot };
    this.refreshQuote();
  }

  private patchNotice(next: Notice | null): void {
    if (this.state.notice === next) {
      return;
    }
    this.state = { ...this.state, notice: next };
    this.refreshQuote();
  }

  private refreshQuote(): void {
    const snapshot = this.quotes.snapshot;
    const balance = this.state.connection.balance;
    const phase = this.state.round.phase;
    const phaseReady = phase === 'idle' || phase === 'settled';
    // The Flip waits for a live Quote and a connection the server is talking on.
    const connectionReady = this.state.connection.state === 'ready';
    // The Balance does not cover the Bet: the Flip is dead and the player is told why.
    const outOfBalance = balance !== null && snapshot.bet > balance;
    this.state = {
      ...this.state,
      quote: {
        ...snapshot,
        canPlaceRound:
          connectionReady && snapshot.live && phaseReady && balance !== null && !outOfBalance,
        outOfBalance,
      },
    };
    this.events.emit(this.state);
  }
}
