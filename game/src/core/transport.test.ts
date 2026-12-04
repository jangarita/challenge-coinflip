import { afterEach, describe, expect, it, vi } from 'vitest';
import { Transport, type TransportEvent, type TransportOptions } from './transport.ts';
import { FakeSocket } from './testing/fakeSocket.ts';
import type { TestContract } from './testing/testContract.ts';

function setup(options: Partial<TransportOptions> = {}): {
  transport: Transport<TestContract>;
  socket: FakeSocket;
  events: TransportEvent<TestContract>[];
} {
  const socket = new FakeSocket('ws://localhost/games/test');
  const events: TransportEvent<TestContract>[] = [];
  const transport = new Transport<TestContract>({
    url: 'ws://localhost/games/test',
    socketFactory: () => socket,
    reqIdPrefix: 'test',
    ...options,
  });
  transport.events.on((event) => events.push(event));
  return { transport, socket, events };
}

describe('transport', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends a request with a req id and resolves with its reply', async () => {
    const { transport, socket } = setup();
    transport.open();
    socket.open();

    const reply = transport.request({ type: 'hello', clientVersion: 'test' });
    const sent = socket.lastSent();
    expect(sent['type']).toBe('hello');
    expect(typeof sent['reqId']).toBe('string');

    socket.receive({ reqId: sent['reqId'], type: 'welcome', balance: 1000 });
    await expect(reply).resolves.toMatchObject({ type: 'welcome' });
  });

  it('gives every request its own req id', () => {
    const { transport, socket } = setup();
    transport.open();
    socket.open();

    void transport.request({ type: 'get_balance' });
    void transport.request({ type: 'get_balance' });

    const [first, second] = socket.sentMessages();
    expect(first?.['reqId']).not.toBe(second?.['reqId']);
  });

  it('ignores a duplicate of a reply it already handled', async () => {
    const { transport, socket } = setup();
    transport.open();
    socket.open();

    const reply = transport.request({ type: 'get_balance' });
    const sent = socket.lastSent();
    const frame = { reqId: sent['reqId'], type: 'balance', balance: 1000 };

    socket.receive(frame);
    socket.receive(frame);

    await expect(reply).resolves.toMatchObject({ type: 'balance' });
  });

  it('ignores a reply that belongs to no request', async () => {
    const { transport, socket, events } = setup();
    transport.open();
    socket.open();

    socket.receive({ reqId: 'test-99', type: 'balance', balance: 1000 });
    await Promise.resolve();

    expect(events.filter((event) => event.type === 'error')).toHaveLength(0);
  });

  it('gives up on a request that is never answered', async () => {
    vi.useFakeTimers();
    const { transport, socket } = setup({ requestTimeoutMs: 100 });
    transport.open();
    socket.open();

    const reply = transport.request({ type: 'place_round', bet: 10, pick: 'heads', quoteId: 'q1' });
    const assertion = expect(reply).rejects.toThrow(/no reply/);
    vi.advanceTimersByTime(100);
    await assertion;
  });

  it('treats two unanswered pings as a dead connection', () => {
    vi.useFakeTimers();
    const { transport, socket, events } = setup({ pingIntervalMs: 1000 });
    transport.open();
    socket.open();

    vi.advanceTimersByTime(1000);
    vi.advanceTimersByTime(1000);
    expect(events.filter((event) => event.type === 'dead')).toHaveLength(0);

    vi.advanceTimersByTime(1000);
    expect(events.filter((event) => event.type === 'dead')).toHaveLength(1);
  });

  it('keeps the connection alive while the server answers the pings', () => {
    vi.useFakeTimers();
    const { transport, socket, events } = setup({ pingIntervalMs: 1000 });
    transport.open();
    socket.open();

    for (let tick = 0; tick < 5; tick += 1) {
      vi.advanceTimersByTime(1000);
      const ping = socket.lastSent();
      if (ping['type'] === 'ping') {
        socket.receive({ reqId: ping['reqId'], type: 'pong' });
      }
    }

    expect(events.filter((event) => event.type === 'dead')).toHaveLength(0);
  });
});
