import { describe, expect, it, vi } from 'vitest';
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
