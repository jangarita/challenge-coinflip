import { describe, expect, it, afterEach, vi } from 'vitest';
import { GameClient, type ClientState } from './client.ts';
import { FakePresenter } from './testing/fakePresenter.ts';
import { FakeSocket } from './testing/fakeSocket.ts';
import type { TestContract } from './testing/testContract.ts';

const SESSION_KEY = 'test.sessionId';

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

    // No Result is shown, the machine is back at Idle, and the connection is untouched.
    expect(client.snapshot.round.round).toBeNull();
    expect(client.snapshot.round.phase).toBe('idle');
    expect(client.snapshot.connection.state).toBe('ready');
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
