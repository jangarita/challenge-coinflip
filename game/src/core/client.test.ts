import { describe, expect, it, afterEach, vi } from 'vitest';
import { GameClient, type ClientState } from './client.ts';
import { FakeSocket } from './testing/fakeSocket.ts';
import type { TestContract } from './testing/testContract.ts';

const SESSION_KEY = 'test.sessionId';

type Harness = {
  client: GameClient<TestContract>;
  sockets: FakeSocket[];
  storage: Map<string, string>;
  states: ClientState<TestContract>[];
};

function setup(): Harness {
  const sockets: FakeSocket[] = [];
  const storage = new Map<string, string>();
  const states: ClientState<TestContract>[] = [];

  const client = new GameClient<TestContract>({
    baseUrl: 'ws://localhost:8080/games/test',
    sessionKey: SESSION_KEY,
    socketFactory: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value);
      },
    },
    userId: 'tester',
  });

  client.on((state) => states.push(state));

  return { client, sockets, storage, states };
}

/** The Bets the client asked the server to quote. */
function quoteRequests(socket: FakeSocket | undefined): number[] {
  return (socket?.sentMessages() ?? [])
    .filter((message) => message['type'] === 'get_quote')
    .map((message) => message['bet'] as number);
}

/** The request the client sent for this Bet. */
function quoteRequestFor(
  socket: FakeSocket | undefined,
  bet: number,
): Record<string, unknown> | undefined {
  return socket
    ?.sentMessages()
    .find((message) => message['type'] === 'get_quote' && message['bet'] === bet);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('client', () => {
  it('sends hello as its first frame', () => {
    const { client, sockets } = setup();
    client.connect();
    sockets[0]?.open();

    expect(sockets[0]?.lastSent()['type']).toBe('hello');
  });

  it('shows the balance the server reported and keeps the session', async () => {
    const { client, sockets, storage } = setup();
    client.connect();
    const socket = sockets[0];
    socket?.open();

    const hello = socket?.lastSent();
    socket?.receive({
      reqId: hello?.['reqId'],
      type: 'welcome',
      sessionId: 'session-1',
      gameId: 'test',
      userId: 'tester',
      balance: 1000,
      openRound: null,
    });

    await vi.waitFor(() => expect(client.snapshot.connection.balance).toBe(1000));
    expect(client.snapshot.connection.state).toBe('ready');
    expect(client.snapshot.connection.sessionId).toBe('session-1');
    expect(storage.get(SESSION_KEY)).toBe('session-1');
  });

  it('ignores a duplicated welcome', async () => {
    const { client, sockets } = setup();
    client.connect();
    const socket = sockets[0];
    socket?.open();

    const welcome = {
      reqId: socket?.lastSent()['reqId'],
      type: 'welcome',
      sessionId: 'session-1',
      gameId: 'test',
      userId: 'tester',
      balance: 1000,
      openRound: null,
    };

    socket?.receive(welcome);
    await vi.waitFor(() => expect(client.snapshot.connection.balance).toBe(1000));
    socket?.receive(welcome);
    await Promise.resolve();

    expect(client.snapshot.connection.balance).toBe(1000);
    expect(client.snapshot.connection.state).toBe('ready');
  });

  it('sends the session back when it connects again', async () => {
    const { client, sockets, storage } = setup();
    storage.set(SESSION_KEY, 'session-1');

    client.connect();
    sockets[0]?.open();

    expect(sockets[0]?.url).toContain('sessionId=session-1');
    expect(sockets[0]?.url).toContain('userId=tester');
  });

  it('stops when another tab takes the session', async () => {
    const { client, sockets } = setup();
    client.connect();
    const socket = sockets[0];
    socket?.open();

    socket?.receive({ type: 'session_replaced' });
    await vi.waitFor(() => expect(client.snapshot.connection.state).toBe('terminal'));
  });

  it('never keeps a balance of its own', async () => {
    const { client, sockets } = setup();
    client.connect();
    const socket = sockets[0];
    socket?.open();

    socket?.receive({
      reqId: socket?.lastSent()['reqId'],
      type: 'welcome',
      sessionId: 's',
      gameId: 'test',
      userId: 'tester',
      balance: 1000,
      openRound: null,
    });
    await vi.waitFor(() => expect(client.snapshot.connection.balance).toBe(1000));

    socket?.receive({ type: 'balance_changed', balance: 990 });
    await vi.waitFor(() => expect(client.snapshot.connection.balance).toBe(990));

    // The balance only ever moves when the server says so.
    expect(client.snapshot.connection.balance).toBe(990);
  });
});

describe('client quotes', () => {
  it('asks the server for a quote when the bet changes', () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.connect();
    sockets[0]?.open();

    vi.advanceTimersByTime(200);
    expect(quoteRequests(sockets[0])).toEqual([10]);

    client.setBet(25);
    vi.advanceTimersByTime(200);

    expect(quoteRequests(sockets[0])).toEqual([10, 25]);
  });

  it('keeps the bet when the change is not a number', () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.connect();
    sockets[0]?.open();
    vi.advanceTimersByTime(200);

    client.setBet(25);
    vi.advanceTimersByTime(200);
    client.setBet(Number.NaN);

    expect(client.snapshot.quote.bet).toBe(25);
    expect(quoteRequests(sockets[0])).toEqual([10, 25]);
  });

  it('shows the multiplier and the potential payout the server sent', async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.connect();
    const socket = sockets[0];
    socket?.open();

    client.setBet(25);
    vi.advanceTimersByTime(200);

    socket?.receive({
      reqId: quoteRequestFor(socket, 25)?.['reqId'],
      type: 'quote',
      quoteId: 'q1',
      bet: 25,
      multiplier: 1.98,
      expiresAt: '2026-01-01T00:00:00.000Z',
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.quote.quote?.multiplier).toBe(1.98);
    expect(client.snapshot.quote.potentialPayoutCents).toBe(4950);
  });

  it('updates the multiplier when the server pushes a change', async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.connect();
    const socket = sockets[0];
    socket?.open();

    client.setBet(25);
    vi.advanceTimersByTime(200);

    socket?.receive({
      reqId: quoteRequestFor(socket, 25)?.['reqId'],
      type: 'quote',
      quoteId: 'q1',
      bet: 25,
      multiplier: 1.98,
      expiresAt: '2026-01-01T00:00:00.000Z',
    });
    await vi.advanceTimersByTimeAsync(0);

    socket?.receive({ type: 'quote_changed', quoteId: 'q1', bet: 25, multiplier: 2.5 });

    expect(client.snapshot.quote.quote?.multiplier).toBe(2.5);
    expect(client.snapshot.quote.potentialPayoutCents).toBe(6250);
  });

  it('drops the quotes when the connection dies', async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.connect();
    const socket = sockets[0];
    socket?.open();

    client.setBet(25);
    vi.advanceTimersByTime(200);
    socket?.receive({
      reqId: quoteRequestFor(socket, 25)?.['reqId'],
      type: 'quote',
      quoteId: 'q1',
      bet: 25,
      multiplier: 1.98,
      expiresAt: '2026-01-01T00:00:00.000Z',
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(client.snapshot.quote.quote?.quoteId).toBe('q1');

    socket?.close(1011, 'simulated drop');

    expect(client.snapshot.quote.quote).toBeNull();
    expect(client.snapshot.quote.canPlaceRound).toBe(false);

    // The next connection asks again: no quote id from before the drop is reused.
    vi.advanceTimersByTime(200);
    client.connect();
    const again = sockets[1];
    again?.open();

    expect(quoteRequests(again)).toEqual([25]);
  });

  it('enables the flip only with a live quote the balance covers', async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.connect();
    const socket = sockets[0];
    socket?.open();

    socket?.receive({
      reqId: socket?.lastSent()['reqId'],
      type: 'welcome',
      sessionId: 'session-1',
      gameId: 'test',
      userId: 'tester',
      balance: 100,
      openRound: null,
    });
    await vi.advanceTimersByTimeAsync(0);

    client.setBet(25);
    vi.advanceTimersByTime(200);
    socket?.receive({
      reqId: quoteRequestFor(socket, 25)?.['reqId'],
      type: 'quote',
      quoteId: 'q1',
      bet: 25,
      multiplier: 1.98,
      expiresAt: '2026-01-01T00:00:00.000Z',
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.quote.canPlaceRound).toBe(true);

    // A Bet the balance does not cover cannot be flipped, quoted or not.
    client.setBet(500);
    vi.advanceTimersByTime(200);
    socket?.receive({
      reqId: quoteRequestFor(socket, 500)?.['reqId'],
      type: 'quote',
      quoteId: 'q2',
      bet: 500,
      multiplier: 1.98,
      expiresAt: '2026-01-01T00:00:00.000Z',
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.quote.quote?.quoteId).toBe('q2');
    expect(client.snapshot.quote.canPlaceRound).toBe(false);
  });
});
