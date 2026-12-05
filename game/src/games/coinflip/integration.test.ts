/**
 * The client against the real mock server.
 *
 * One run, one fixed seed and one fixed fixture: the client connects, quotes, places a Round,
 * acknowledges it, and then loses its Socket in the middle of the next Round and gets the
 * Open round back from the welcome. The client code is the code the browser runs; only the
 * Socket and the presenter are different.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { Backoff } from '../../core/backoff.ts';
import { GameClient, type ConnectionState } from '../../core/client.ts';
import { FakePresenter } from '../../core/testing/fakePresenter.ts';
import { RealServer, type ServerLine } from '../../core/testing/realServer.ts';
import type { SocketLike } from '../../core/socket.ts';
import type { Contract } from './protocol.ts';

/**
 * The fixture the server runs on. Its seed is `coinflip-integration`, and the seed decides
 * the Results: the first Round is tails, the second is heads.
 */
const FIXTURE = fileURLToPath(new URL('./integration.fixture.json', import.meta.url));
/** Where the Session id is kept. */
const SESSION_KEY = 'integration.sessionId';
/** The player the client is. */
const USER_ID = 'player';
/** The Bet the client plays with, and the tier it falls in. */
const BET = 10;
/** The multiplier of that tier: the Quote and the Applied multiplier are both this. */
const TIER_MULTIPLIER = 1.95;
/** The Payout a winning Round of that Bet pays. */
const PAYOUT = 19.5;
/** The Balance the Session starts with. */
const STARTING_BALANCE = 1000;
/** The Balance after the first Round: 1000 - 10 + 19.50. */
const BALANCE_AFTER_FIRST = 1009.5;
/** The Balance after the second Round: 1009.50 - 10 + 19.50. */
const BALANCE_AFTER_SECOND = 1019;
/** How long the test waits for the server to say something. */
const TIMEOUT = 5000;

/** Waits for the client to get there, and fails the test when it does not. */
async function until(check: () => void): Promise<void> {
  await vi.waitFor(check, { timeout: TIMEOUT });
}

describe('the client against the real server', () => {
  it('plays the whole loop and survives a drop in the middle of a Round', async () => {
    const server = await RealServer.start({ fixture: FIXTURE });
    const presenter = new FakePresenter<Contract>();
    /** Every Socket the client opened. */
    const sockets: SocketLike[] = [];
    /** The url of every Socket the client opened. */
    const opened: string[] = [];
    const sessions = new Map<string, string>();
    /** The connection states the client went through. */
    const states: ConnectionState[] = [];

    const client = new GameClient<Contract>({
      baseUrl: server.url,
      sessionKey: SESSION_KEY,
      socketFactory: (url) => {
        opened.push(url);
        const socket = new WebSocket(url) as SocketLike;
        sockets.push(socket);
        return socket;
      },
      presenter,
      storage: {
        getItem: (key) => sessions.get(key) ?? null,
        setItem: (key, value) => {
          sessions.set(key, value);
        },
      },
      userId: USER_ID,
      // The wait between attempts is short and fixed, so the test does not read a clock.
      backoff: new Backoff({ baseMs: 100, random: () => 0 }),
    });

    /** The log lines of one kind of frame. */
    function frames(direction: 'in' | 'out', type: string): ServerLine[] {
      return server.lines.filter((line) => line.direction === direction && line.type === type);
    }

    try {
      client.on((state) => states.push(state.connection.state));
      client.connect();

      // The Session is open, and the Balance is the one the server reported.
      await until(() => expect(client.snapshot.connection.state).toBe('ready'));
      expect(client.snapshot.connection.balance).toBe(STARTING_BALANCE);

      // The Quote for the Bet is live, with the multiplier the server sent.
      await until(() => expect(client.snapshot.quote.live).toBe(true));
      expect(client.snapshot.quote.quote?.bet).toBe(BET);
      expect(client.snapshot.quote.quote?.multiplier).toBe(TIER_MULTIPLIER);
      expect(client.snapshot.quote.canPlaceRound).toBe(true);

      // The Round is placed, played back with the Result the server decided, and acknowledged.
      client.placeRound('tails');
      await until(() => expect(presenter.presented).toHaveLength(1));
      const first = presenter.presented[0];
      expect(first?.result).toBe('tails');
      expect(first?.multiplier).toBe(TIER_MULTIPLIER);
      expect(first?.payout).toBe(PAYOUT);

      // The Ack waits for the playback, and the Balance follows the server.
      presenter.end();
      await until(() => expect(client.snapshot.round.phase).toBe('settled'));
      expect(client.snapshot.connection.balance).toBe(BALANCE_AFTER_FIRST);

      // The next Round: the Socket drops while its Reply is on its way. The server has
      // taken the Round when it logs it, and the Reply it owes is half a second late.
      await until(() => expect(client.snapshot.quote.live).toBe(true));
      client.placeRound('heads');
      await until(() => expect(frames('in', 'place_round')).toHaveLength(2));
      sockets.at(-1)?.close();

      // The client comes back on the same Session, and the welcome carries the Open round.
      await until(() => expect(opened).toHaveLength(2));
      expect(states).toContain('recovering');
      await until(() => expect(client.snapshot.connection.state).toBe('ready'));
      expect(opened[1]).toContain('sessionId=');

      await until(() => expect(presenter.presented).toHaveLength(2));
      const recovered = presenter.presented[1];
      expect(recovered?.result).toBe('heads');
      expect(recovered?.multiplier).toBe(TIER_MULTIPLIER);
      expect(recovered?.payout).toBe(PAYOUT);
      // The Round came back through the welcome, so the client had no Quoted multiplier for
      // it: the replayed Reply belongs to the dead connection and is dropped.
      expect(presenter.quotedMultipliers).toEqual([TIER_MULTIPLIER, null]);

      // The Round is acknowledged, and the Balance is the server's again.
      presenter.end();
      await until(() => expect(client.snapshot.round.phase).toBe('settled'));
      expect(client.snapshot.connection.balance).toBe(BALANCE_AFTER_SECOND);

      expect(client.snapshot.history.map((round) => round.result)).toEqual(['heads', 'tails']);

      // The client never resent a request: one Round, one request, one Ack. The recovery
      // went through the welcome alone.
      expect(frames('in', 'place_round')).toHaveLength(2);
      expect(frames('in', 'ack_round')).toHaveLength(2);

      // The second Round's Reply is a Replay: the server never wrote it on the dead
      // Socket, so the only copy of it the client could read is the one that belongs to
      // the dead connection, and the client drops it.
      const replies = frames('out', 'round');
      expect(replies).toHaveLength(2);
      expect(
        replies.map((line) => line.replayed === true),
        'the Socket went down after the server wrote the Reply: the fixture is too slow to lose one',
      ).toEqual([false, true]);
    } finally {
      client.close();
      await server.stop();
    }
  }, 20_000);
});
