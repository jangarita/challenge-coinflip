import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuoteStore, potentialPayoutCents, type QuoteSnapshot } from './quotes.ts';

function setup(): { store: QuoteStore; asked: number[]; snapshots: QuoteSnapshot[] } {
  const asked: number[] = [];
  const snapshots: QuoteSnapshot[] = [];
  const store = new QuoteStore({ now: () => Date.now(), request: (bet) => asked.push(bet) }, 10);
  store.events.on((snapshot) => snapshots.push(snapshot));
  return { store, asked, snapshots };
}

function quote(bet: number, multiplier = 1.98, quoteId = 'q1') {
  return { quoteId, bet, multiplier, expiresAt: '2026-01-01T00:00:00.000Z' };
}

describe('quote store', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks for a quote once the bet settles', () => {
    vi.useFakeTimers();
    const { store, asked } = setup();

    store.setBet(20);
    store.setBet(30);
    vi.advanceTimersByTime(150);

    expect(asked).toEqual([30]);
  });

  it('keeps one quote per bet', () => {
    vi.useFakeTimers();
    const { store, asked } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    store.setBet(30);
    vi.advanceTimersByTime(150);
    store.accept(quote(30, 2.1, 'q30'));

    store.setBet(20);
    vi.advanceTimersByTime(150);

    expect(asked).toEqual([20, 30]);
    expect(store.snapshot.quote?.quoteId).toBe('q20');
  });

  it('refreshes the quote before it expires', () => {
    vi.useFakeTimers();
    const { store, asked } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    vi.advanceTimersByTime(25_000);

    expect(asked).toEqual([20, 20]);
  });

  it('refreshes the quote of the bet it belongs to', () => {
    vi.useFakeTimers();
    const { store, asked } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    store.setBet(30);
    vi.advanceTimersByTime(150);
    store.accept(quote(30, 2.1, 'q30'));

    vi.advanceTimersByTime(25_000);

    expect(asked).toEqual([20, 30, 30]);
  });

  it('counts the lifetime down from the request', () => {
    vi.useFakeTimers();
    const { store } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    expect(store.snapshot.remainingMs).toBe(30_000);

    vi.advanceTimersByTime(5_000);
    expect(store.snapshot.remainingMs).toBe(25_000);
  });

  it('updates the multiplier when the server pushes a change', () => {
    vi.useFakeTimers();
    const { store } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    store.applyPush({ type: 'quote_changed', quoteId: 'q20', bet: 20, multiplier: 2.5 });

    expect(store.snapshot.quote?.multiplier).toBe(2.5);
    expect(store.snapshot.potentialPayoutCents).toBe(5000);
  });

  it('ignores a push for a quote it does not hold', () => {
    vi.useFakeTimers();
    const { store } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    store.applyPush({ type: 'quote_changed', quoteId: 'other', bet: 20, multiplier: 9 });

    expect(store.snapshot.quote?.multiplier).toBe(1.98);
  });

  it('cannot place a round with a quote the server is replacing', () => {
    vi.useFakeTimers();
    const { store } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));
    expect(store.snapshot.live).toBe(true);

    vi.advanceTimersByTime(25_000);

    expect(store.snapshot.live).toBe(false);
    expect(store.snapshot.quote?.multiplier).toBe(1.98);
  });

  it('keeps counting the quote in hand while its replacement is on its way', () => {
    vi.useFakeTimers();
    const { store } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    vi.advanceTimersByTime(25_000);

    // The Quote in hand keeps its own life, and the replacement gets a fresh one.
    expect(store.snapshot.remainingMs).toBe(5_000);

    store.accept(quote(20, 2.5, 'q21'));

    expect(store.snapshot.live).toBe(true);
    expect(store.snapshot.remainingMs).toBe(30_000);
  });

  it('ignores a duplicate of a quote it already holds', () => {
    vi.useFakeTimers();
    const { store } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    vi.advanceTimersByTime(5_000);
    store.accept(quote(20, 1.98, 'q20'));

    expect(store.snapshot.remainingMs).toBe(25_000);
  });

  it('asks again when the answer never arrives', () => {
    vi.useFakeTimers();
    const { store, asked } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    store.discard(20);
    vi.advanceTimersByTime(150);

    expect(asked).toEqual([20, 20]);
    expect(store.snapshot.quote).toBeNull();
  });

  it('does not ask again when the server refuses the bet', () => {
    vi.useFakeTimers();
    const { store, asked } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.refused(20);
    vi.advanceTimersByTime(1_000);

    expect(asked).toEqual([20]);
    expect(store.snapshot.quote).toBeNull();
  });

  it('leaves the bet of the player alone when another one is discarded', () => {
    vi.useFakeTimers();
    const { store, asked } = setup();

    store.setBet(20);
    vi.advanceTimersByTime(150);
    store.accept(quote(20, 1.98, 'q20'));

    // The player moves on while a Round is in flight, and the server spends the Quote
    // of the Bet they left behind.
    store.setBet(30);
    vi.advanceTimersByTime(150);
    store.accept(quote(30, 2.1, 'q30'));
    store.discard(20);
    vi.advanceTimersByTime(150);

    // The Bet the player is looking at keeps its Quote and its refresh.
    expect(store.snapshot.bet).toBe(30);
    expect(store.snapshot.quote?.quoteId).toBe('q30');
    expect(asked).toEqual([20, 30]);

    vi.advanceTimersByTime(25_000);
    expect(asked).toEqual([20, 30, 30]);
  });

  it('computes the potential payout in whole cents', () => {
    expect(potentialPayoutCents(10, 1.98)).toBe(1980);
    expect(potentialPayoutCents(25, 2)).toBe(5000);
    expect(potentialPayoutCents(100, 1.05)).toBe(10500);
  });
});
