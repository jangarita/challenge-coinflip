import { describe, expect, it, afterEach, vi } from 'vitest';
import { Backoff } from './backoff.ts';
import { GameClient, type ClientState } from './client.ts';
import { FakePresenter } from './testing/fakePresenter.ts';
import { FakeSocket } from './testing/fakeSocket.ts';
import type { TestContract } from './testing/testContract.ts';

const SESSION_KEY = 'test.sessionId';
/** The wait the client uses between connection attempts: half of its base, with no jitter. */
const RECONNECT_MS = 500;

type Harness = {
  client: GameClient<TestContract>;
  sockets: FakeSocket[];
  storage: Map<string, string>;
  states: ClientState<TestContract>[];
  presenter: FakePresenter;
};

function setup(): Harness {
  const sockets: FakeSocket[] = [];
  const storage = new Map<string, string>();
  const states: ClientState<TestContract>[] = [];
  const presenter = new FakePresenter();

  const client = new GameClient<TestContract>({
    baseUrl: 'ws://localhost:8080/games/test',
    sessionKey: SESSION_KEY,
    socketFactory: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    presenter,
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value);
      },
    },
    userId: 'tester',
    backoff: new Backoff({ baseMs: 1000, random: () => 0 }),
  });

  client.on((state) => states.push(state));

  return { client, sockets, storage, states, presenter };
}

/** The Bets the client asked the server to quote. */
function quoteRequests(socket: FakeSocket | undefined): number[] {
  return (socket?.sentMessages() ?? [])
    .filter((message) => message['type'] === 'get_quote')
    .map((message) => message['bet'] as number);
}

/** The last request the client sent for this Bet. */
function quoteRequestFor(
  socket: FakeSocket | undefined,
  bet: number,
): Record<string, unknown> | undefined {
  return socket
    ?.sentMessages()
    .filter((message) => message['type'] === 'get_quote' && message['bet'] === bet)
    .at(-1);
}

/** Every message of one kind the client sent. */
function sentOfType(socket: FakeSocket | undefined, type: string): Record<string, unknown>[] {
  return (socket?.sentMessages() ?? []).filter((message) => message['type'] === type);
}

/** The welcome the server answers the hello with. */
function welcome(
  socket: FakeSocket | undefined,
  reply: { balance: number; openRound: TestContract['Round'] | null },
): void {
  socket?.receive({
    reqId: sentOfType(socket, 'hello').at(-1)?.['reqId'],
    type: 'welcome',
    sessionId: 'session-1',
    gameId: 'test',
    userId: 'tester',
    balance: reply.balance,
    openRound: reply.openRound,
  });
}

/** The phases the round went through, in order, without the repeats. */
function phases(states: ClientState<TestContract>[]): string[] {
  const seen: string[] = [];
  for (const state of states) {
    if (seen.at(-1) !== state.round.phase) {
      seen.push(state.round.phase);
    }
  }
  return seen;
}

const ROUND: TestContract['Round'] = {
  id: 'r1',
  bet: 10,
  pick: 'heads',
  result: 'heads',
  multiplier: 1.98,
  payout: 19.8,
  state: 'open',
};

const SECOND_ROUND: TestContract['Round'] = { ...ROUND, id: 'r2', pick: 'tails', result: 'tails' };

/** A client that is ready to flip: connected, with a live Quote for the Bet. */
async function ready(): Promise<Harness> {
  vi.useFakeTimers();
  const harness = setup();
  harness.client.connect();
  const socket = harness.sockets[0];
  socket?.open();

  socket?.receive({
    reqId: socket?.lastSent()['reqId'],
    type: 'welcome',
    sessionId: 'session-1',
    gameId: 'test',
    userId: 'tester',
    balance: 1000,
    openRound: null,
  });
  await vi.advanceTimersByTimeAsync(0);

  vi.advanceTimersByTime(200);
  socket?.receive({
    reqId: quoteRequestFor(socket, 10)?.['reqId'],
    type: 'quote',
    quoteId: 'q1',
    bet: 10,
    multiplier: 1.98,
    expiresAt: '2026-01-01T00:00:00.000Z',
  });
  await vi.advanceTimersByTimeAsync(0);

  return harness;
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
    expect(client.snapshot.quote.outOfBalance).toBe(false);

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
    // The client says why the Flip is dead.
    expect(client.snapshot.quote.outOfBalance).toBe(true);
  });
});

describe('client rounds', () => {
  it('places the Round with the Bet, the Pick and the live Quote', async () => {
    const { client, sockets } = await ready();

    client.placeRound('tails');

    const placed = sentOfType(sockets[0], 'place_round')[0];
    expect(placed?.['bet']).toBe(10);
    expect(placed?.['pick']).toBe('tails');
    expect(placed?.['quoteId']).toBe('q1');
  });

  it('launches the coin without waiting for the Reply', async () => {
    const { client, presenter } = await ready();

    client.placeRound('heads');

    expect(presenter.launched).toBe(1);
    expect(presenter.presented).toEqual([]);
  });

  it('walks the round through its phases and acknowledges it once', async () => {
    const { client, sockets, states, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    expect(phases(states)).toEqual(['idle', 'requesting']);

    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.presented).toEqual([ROUND]);
    expect(presenter.quotedMultipliers).toEqual([1.98]);
    expect(phases(states)).toEqual(['idle', 'requesting', 'presenting']);

    // The Ack waits for the playback to end.
    presenter.end();
    await vi.advanceTimersByTimeAsync(0);

    expect(phases(states)).toEqual(['idle', 'requesting', 'presenting', 'acknowledging']);
    expect(sentOfType(socket, 'ack_round')).toHaveLength(1);

    socket?.receive({
      reqId: sentOfType(socket, 'ack_round')[0]?.['reqId'],
      type: 'acked',
      roundId: ROUND.id,
      balance: 1048,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(phases(states)).toEqual([
      'idle',
      'requesting',
      'presenting',
      'acknowledging',
      'settled',
    ]);
    expect(client.snapshot.connection.balance).toBe(1048);
    expect(sentOfType(socket, 'ack_round')).toHaveLength(1);
  });

  it('does not place a second Round while one is in flight', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    client.placeRound('tails');

    expect(sentOfType(socket, 'place_round')).toHaveLength(1);
  });

  it('recalls the coin and shows no Round when the server refuses', async () => {
    const { client, sockets, states, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'error',
      code: 'INTERNAL',
      message: 'simulated failure',
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.recalled).toBe(1);
    expect(client.snapshot.round.round).toBeNull();
    expect(phases(states)).toEqual(['idle', 'requesting', 'idle']);
    expect(sentOfType(socket, 'ack_round')).toHaveLength(0);
  });

  it('skips the playback and acknowledges the Round once', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.presented).toEqual([ROUND]);

    client.skipRound();
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.skipped).toBe(1);
    expect(sentOfType(socket, 'ack_round')).toHaveLength(1);

    // The skip changes the playback, never what the server decided.
    expect(presenter.skippedRounds).toEqual([ROUND]);
    expect(client.snapshot.round.round).toEqual(ROUND);
  });

  it('skips the playback that is still waiting for the Reply', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    client.skipRound();

    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.skipped).toBe(1);
    expect(sentOfType(socket, 'ack_round')).toHaveLength(1);
    expect(presenter.skippedRounds).toEqual([ROUND]);
    expect(client.snapshot.round.round).toEqual(ROUND);
  });

  it('ignores a skip when no playback is running', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.skipRound();
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.skipped).toBe(0);
    expect(sentOfType(socket, 'ack_round')).toHaveLength(0);
  });

  it('drops a skip when the Round never arrives', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    client.skipRound();

    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'error',
      code: 'INTERNAL',
      message: 'simulated failure',
    });
    await vi.advanceTimersByTimeAsync(0);

    // The next Round is played back in full: the skip was for a Round that never came.
    client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round').at(-1)?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.skipped).toBe(0);
    expect(sentOfType(socket, 'ack_round')).toHaveLength(0);
  });

  it('keeps the Quote when the server refuses, and spends it when it decides', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];

    // A refusal creates no Round, so the server does not spend the Quote.
    client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'error',
      code: 'INTERNAL',
      message: 'simulated failure',
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.quote.quote?.quoteId).toBe('q1');

    // The Round is decided, so the Quote is spent and a fresh one is asked for.
    client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round').at(-1)?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.quote.quote).toBeNull();

    vi.advanceTimersByTime(200);
    expect(quoteRequests(socket)).toEqual([10, 10]);
  });
});

describe('client history', () => {
  /** The quotes the test hands out, so every one of them is a new id. */
  let quotes = 1;

  /** Makes sure the client holds a live Quote, so the Flip is alive. */
  async function liveQuote(harness: Harness): Promise<void> {
    if (harness.client.snapshot.quote.live) {
      return;
    }
    const socket = harness.sockets[0];
    vi.advanceTimersByTime(200);
    quotes += 1;
    socket?.receive({
      reqId: quoteRequestFor(socket, 10)?.['reqId'],
      type: 'quote',
      quoteId: `q${quotes}`,
      bet: 10,
      multiplier: 1.98,
      expiresAt: '2026-01-01T00:00:00.000Z',
    });
    await vi.advanceTimersByTimeAsync(0);
  }

  /** Places a Round, plays it back and lets the server settle it. */
  async function settle(harness: Harness, round: TestContract['Round']): Promise<void> {
    const socket = harness.sockets[0];
    await liveQuote(harness);
    harness.client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round').at(-1)?.['reqId'],
      type: 'round',
      round,
    });
    await vi.advanceTimersByTimeAsync(0);
    harness.presenter.end();
    await vi.advanceTimersByTimeAsync(0);
    socket?.receive({
      reqId: sentOfType(socket, 'ack_round').at(-1)?.['reqId'],
      type: 'acked',
      roundId: round.id,
      balance: 1048,
    });
    await vi.advanceTimersByTimeAsync(0);
  }

  it('starts with an empty history', () => {
    const { client } = setup();

    expect(client.snapshot.history).toEqual([]);
  });

  it('keeps a settled round, newest first', async () => {
    const harness = await ready();

    await settle(harness, ROUND);
    await settle(harness, SECOND_ROUND);

    expect(harness.client.snapshot.history.map((round) => round.id)).toEqual(['r2', 'r1']);
  });

  it('keeps no round the server never settled', async () => {
    const harness = await ready();
    const socket = harness.sockets[0];

    harness.client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round').at(-1)?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);
    harness.presenter.end();
    await vi.advanceTimersByTimeAsync(0);

    // The Ack never comes: the server did not settle the Round, so it is not history.
    socket?.close(1011, 'simulated drop');
    await vi.advanceTimersByTimeAsync(0);

    expect(harness.client.snapshot.history).toEqual([]);
  });

  it('keeps no round from a Session that is gone', async () => {
    const harness = await ready();
    const socket = harness.sockets[0];

    harness.client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round').at(-1)?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);
    harness.presenter.end();
    await vi.advanceTimersByTimeAsync(0);

    // The Session expired while the client was away: the reconnect gets a new one.
    socket?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = harness.sockets[1];
    again?.open();
    again?.receive({
      reqId: sentOfType(again, 'hello').at(-1)?.['reqId'],
      type: 'welcome',
      sessionId: 'session-2',
      gameId: 'test',
      userId: 'tester',
      balance: 1000,
      openRound: null,
      resumed: false,
    });
    await vi.advanceTimersByTimeAsync(0);

    // The Round died with the Session that held it: it is not history.
    expect(harness.client.snapshot.history).toEqual([]);
  });
});

describe('client refusals', () => {
  /** The error the server answers a Flip with. */
  function refuse(socket: FakeSocket | undefined, code: string, message = 'refused'): void {
    socket?.receive({
      reqId: sentOfType(socket, 'place_round').at(-1)?.['reqId'],
      type: 'error',
      code,
      message,
    });
  }

  it('keeps the Flip and the Quote when the server fails internally', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    refuse(socket, 'INTERNAL', 'simulated failure');
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.notice?.code).toBe('INTERNAL');
    expect(client.snapshot.notice?.message).toContain('could not be completed');
    expect(presenter.recalled).toBe(1);

    // The server created no Round, so the Quote survives and the Flip comes back.
    expect(client.snapshot.quote.quote?.quoteId).toBe('q1');
    expect(client.snapshot.quote.canPlaceRound).toBe(true);
    expect(client.snapshot.round.round).toBeNull();

    // The connection is untouched, and nothing is placed on the player's behalf.
    expect(client.snapshot.connection.state).toBe('ready');
    expect(sentOfType(socket, 'place_round')).toHaveLength(1);
  });

  it('re-quotes by itself when the Quote expired', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    refuse(socket, 'QUOTE_EXPIRED');
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.notice?.code).toBe('QUOTE_EXPIRED');
    expect(presenter.recalled).toBe(1);

    // The expired Quote is gone, so the Flip waits for a fresh one.
    expect(client.snapshot.quote.quote).toBeNull();
    expect(client.snapshot.quote.canPlaceRound).toBe(false);

    // The fresh Quote is asked for without the player doing anything.
    vi.advanceTimersByTime(200);
    expect(quoteRequests(socket)).toEqual([10, 10]);

    socket?.receive({
      reqId: quoteRequestFor(socket, 10)?.['reqId'],
      type: 'quote',
      quoteId: 'q2',
      bet: 10,
      multiplier: 1.98,
      expiresAt: '2026-01-01T00:00:00.000Z',
    });
    await vi.advanceTimersByTimeAsync(0);

    // With the new Quote in hand, the player can flip again.
    expect(client.snapshot.quote.canPlaceRound).toBe(true);
  });

  it('plays the Round that was already open', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    refuse(socket, 'ROUND_OPEN', 'round r1 is still open; ack it first');
    await vi.advanceTimersByTimeAsync(0);

    // The open Round is asked for, not reported as a failure.
    expect(sentOfType(socket, 'get_open_round')).toHaveLength(1);
    expect(client.snapshot.notice?.code).toBe('ROUND_OPEN');

    socket?.receive({
      reqId: sentOfType(socket, 'get_open_round')[0]?.['reqId'],
      type: 'open_round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.presented).toEqual([ROUND]);
    // This client never quoted that Round, so there is no Quoted multiplier to show.
    expect(presenter.quotedMultipliers).toEqual([null]);

    presenter.end();
    await vi.advanceTimersByTimeAsync(0);

    expect(sentOfType(socket, 'ack_round')).toHaveLength(1);
    expect(client.snapshot.round.round).toEqual(ROUND);
  });

  it('lowers the Bet the Balance does not cover', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    refuse(socket, 'INSUFFICIENT_BALANCE', 'bet 10 exceeds balance 5');
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.notice?.code).toBe('INSUFFICIENT_BALANCE');

    // The Balance on screen may be stale, so the server is asked what it is.
    expect(sentOfType(socket, 'get_balance')).toHaveLength(1);

    socket?.receive({
      reqId: sentOfType(socket, 'get_balance')[0]?.['reqId'],
      type: 'balance',
      balance: 5,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.connection.balance).toBe(5);
    expect(client.snapshot.notice?.correctedBet).toBe(5);
    expect(client.snapshot.quote.bet).toBe(5);
  });

  it('leaves the Bet the player chose while the refusal is on its way', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');

    // The player moves on while the Round is in flight.
    client.setBet(50);
    await vi.advanceTimersByTimeAsync(0);

    refuse(socket, 'INSUFFICIENT_BALANCE', 'bet 10 exceeds balance 5');
    await vi.advanceTimersByTimeAsync(0);

    socket?.receive({
      reqId: sentOfType(socket, 'get_balance')[0]?.['reqId'],
      type: 'balance',
      balance: 5,
    });
    await vi.advanceTimersByTimeAsync(0);

    // The refusal was about the Bet of the Round, not about the one on screen.
    expect(client.snapshot.quote.bet).toBe(50);
    expect(client.snapshot.notice?.correctedBet).toBeNull();
  });

  it('puts an invalid Bet back inside the range the house takes', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    refuse(socket, 'INVALID_BET', 'bet must be an integer between 1 and 5000');
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.notice?.code).toBe('INVALID_BET');
    expect(client.snapshot.notice?.correctedBet).toBe(10);
    expect(client.snapshot.quote.bet).toBe(10);
  });

  it('recalls the coin when the server does not answer', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    expect(presenter.launched).toBe(1);

    // No reply in five seconds.
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.recalled).toBe(1);
    expect(presenter.presented).toEqual([]);
    expect(client.snapshot.notice?.code).toBe('TIMEOUT');

    // No Result is shown and the machine is back at Idle.
    expect(client.snapshot.round.round).toBeNull();
    expect(client.snapshot.round.phase).toBe('idle');
    expect(sentOfType(socket, 'ack_round')).toHaveLength(0);
  });

  it('drops the Notice once the player tries again', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    refuse(socket, 'INTERNAL');
    await vi.advanceTimersByTimeAsync(0);
    expect(client.snapshot.notice).not.toBeNull();

    client.placeRound('heads');
    expect(client.snapshot.notice).toBeNull();
  });
});

describe('client recovery', () => {
  it('reconnects with the session id after the socket drops', async () => {
    const { client, sockets } = await ready();

    sockets[0]?.close(1011, 'simulated drop');

    expect(client.snapshot.connection.state).toBe('recovering');

    vi.advanceTimersByTime(RECONNECT_MS);

    expect(sockets).toHaveLength(2);
    expect(sockets[1]?.url).toContain('sessionId=session-1');
  });

  it('keeps the bet usable while it recovers, and only the Flip waiting', async () => {
    const { client, sockets } = await ready();

    sockets[0]?.close(1011, 'simulated drop');
    client.setBet(25);

    expect(client.snapshot.quote.bet).toBe(25);
    expect(client.snapshot.quote.canPlaceRound).toBe(false);
  });

  it('never resends a request after a drop', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    socket?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    // The recovery goes through the welcome, never through a request of its own.
    expect(sentOfType(again, 'place_round')).toHaveLength(0);
    expect(sentOfType(again, 'ack_round')).toHaveLength(0);
  });

  it('asks for a fresh quote after every reconnect', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];
    expect(client.snapshot.quote.quote?.quoteId).toBe('q1');

    socket?.close(1011, 'simulated drop');

    // The quote from before the drop is not trustworthy: the multiplier may have moved.
    expect(client.snapshot.quote.quote).toBeNull();

    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    expect(quoteRequests(again)).toEqual([10]);
  });

  it('keeps saying it is recovering until the welcome comes', async () => {
    const { client, sockets } = await ready();
    sockets[0]?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    // The Socket is open, but the game is not back until the welcome says so.
    expect(client.snapshot.connection.state).toBe('recovering');

    welcome(again, { balance: 1000, openRound: null });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.connection.state).toBe('ready');
  });

  it('keeps the notice about the refusal while it recovers', async () => {
    const { client, sockets } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'error',
      code: 'INSUFFICIENT_BALANCE',
      message: 'bet 10 exceeds balance 5',
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(client.snapshot.notice?.code).toBe('INSUFFICIENT_BALANCE');

    socket?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    welcome(again, { balance: 1000, openRound: null });
    await vi.advanceTimersByTimeAsync(0);

    // The player still has to know what the server refused.
    expect(client.snapshot.notice?.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('keeps trying when the socket dies before the welcome', async () => {
    const { client, sockets } = await ready();

    sockets[0]?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);

    // The second Socket dies before the welcome: the client tries again, and it waits
    // longer, because the connection is not coming back.
    sockets[1]?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS * 2);

    expect(sockets).toHaveLength(3);
    expect(client.snapshot.connection.state).toBe('recovering');
  });

  it('closes the socket and recovers when a quote times out', async () => {
    const { client, sockets } = await ready();

    client.setBet(25);
    await vi.advanceTimersByTimeAsync(200);
    expect(quoteRequests(sockets[0])).toEqual([10, 25]);

    // The server does not answer the Quote: the connection is dead, not slow.
    await vi.advanceTimersByTimeAsync(5000);

    expect(client.snapshot.connection.state).toBe('recovering');

    vi.advanceTimersByTime(RECONNECT_MS);
    expect(sockets).toHaveLength(2);
  });

  it('plays back the open round the welcome carries', async () => {
    const { client, sockets, presenter } = await ready();
    sockets[0]?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    welcome(again, { balance: 990, openRound: ROUND });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.connection.state).toBe('ready');
    expect(client.snapshot.connection.balance).toBe(990);
    expect(presenter.presented).toEqual([ROUND]);
    // This client never quoted that Round, so there is no Quoted multiplier to show.
    expect(presenter.quotedMultipliers).toEqual([null]);
  });

  it('returns to idle when the welcome carries no open round', async () => {
    const { client, sockets, presenter } = await ready();
    client.placeRound('heads');
    sockets[0]?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    welcome(again, { balance: 1000, openRound: null });
    await vi.advanceTimersByTimeAsync(0);

    expect(client.snapshot.round.phase).toBe('idle');
    expect(client.snapshot.round.round).toBeNull();
    expect(client.snapshot.connection.balance).toBe(1000);
    expect(presenter.presented).toEqual([]);
  });

  it('drops a reply that predates the current connection', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];
    client.placeRound('heads');
    const stale = sentOfType(socket, 'place_round')[0]?.['reqId'];

    socket?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    // The server replays the reply it never wrote: it belongs to the dead connection.
    again?.receive({ reqId: stale, type: 'round', round: ROUND });
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.presented).toEqual([]);

    // The welcome carries the Open round: it is played back once.
    welcome(again, { balance: 990, openRound: ROUND });
    await vi.advanceTimersByTimeAsync(0);

    expect(presenter.presented).toEqual([ROUND]);
  });

  it('acknowledges a round it already played back instead of playing it again', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(presenter.presented).toEqual([ROUND]);

    // The playback ends and the Ack goes out, but the socket drops before the answer.
    presenter.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(sentOfType(socket, 'ack_round')).toHaveLength(1);

    socket?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    welcome(again, { balance: 990, openRound: ROUND });
    await vi.advanceTimersByTimeAsync(0);

    // The Round was played back in this page load: it is acknowledged again, not played again.
    expect(presenter.presented).toEqual([ROUND]);
    expect(sentOfType(again, 'ack_round')).toHaveLength(1);
  });

  it('waits for the playback to end before it acknowledges the round again', async () => {
    const { client, sockets, presenter } = await ready();
    const socket = sockets[0];

    client.placeRound('heads');
    socket?.receive({
      reqId: sentOfType(socket, 'place_round')[0]?.['reqId'],
      type: 'round',
      round: ROUND,
    });
    await vi.advanceTimersByTimeAsync(0);

    // The socket drops while the coin is still in the air.
    socket?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    welcome(again, { balance: 990, openRound: ROUND });
    await vi.advanceTimersByTimeAsync(0);

    // The player sees the Result before the Payout is credited.
    expect(sentOfType(again, 'ack_round')).toHaveLength(0);

    presenter.end();
    await vi.advanceTimersByTimeAsync(0);

    expect(sentOfType(again, 'ack_round')).toHaveLength(1);
  });

  it('closes the socket and recovers when a request times out', async () => {
    const { client, sockets } = await ready();

    client.placeRound('heads');
    await vi.advanceTimersByTimeAsync(5000);

    expect(client.snapshot.connection.state).toBe('recovering');

    vi.advanceTimersByTime(RECONNECT_MS);
    expect(sockets).toHaveLength(2);
  });

  it('ends the game when another tab takes the session', async () => {
    const { client, sockets } = await ready();

    sockets[0]?.close(4009, 'SESSION_REPLACED');

    expect(client.snapshot.connection.state).toBe('terminal');

    // A terminal game does not try again.
    vi.advanceTimersByTime(RECONNECT_MS);
    expect(sockets).toHaveLength(1);
  });

  it('shows a configuration error instead of trying again', async () => {
    const { client, sockets } = await ready();

    sockets[0]?.close(4004, 'UNKNOWN_GAME');

    expect(client.snapshot.connection.state).toBe('terminal');
    expect(client.snapshot.connection.error).toContain('does not host');

    vi.advanceTimersByTime(RECONNECT_MS);
    expect(sockets).toHaveLength(1);
  });

  it('shows a configuration error when the server never got a player id', async () => {
    const { client, sockets } = await ready();

    sockets[0]?.close(4001, 'MISSING_USER');

    expect(client.snapshot.connection.state).toBe('terminal');
    expect(client.snapshot.connection.error).toContain('player id');

    vi.advanceTimersByTime(RECONNECT_MS);
    expect(sockets).toHaveLength(1);
  });

  it('ends the game only when the session notice comes from the current socket', async () => {
    const { client, sockets } = await ready();
    const stale = sockets[0];

    stale?.close(1011, 'simulated drop');
    vi.advanceTimersByTime(RECONNECT_MS);
    const again = sockets[1];
    again?.open();

    // The abandoned socket speaks up: it does not speak for the current one.
    stale?.close(4009, 'SESSION_REPLACED');
    expect(client.snapshot.connection.state).toBe('recovering');

    again?.close(4009, 'SESSION_REPLACED');
    expect(client.snapshot.connection.state).toBe('terminal');
  });
});
