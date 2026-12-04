import { describe, expect, it } from 'vitest';
import { Backoff } from './backoff.ts';

describe('backoff', () => {
  it('waits longer after every attempt', () => {
    const backoff = new Backoff({ baseMs: 100, maxMs: 10_000, random: () => 0 });

    expect(backoff.next()).toBe(50);
    expect(backoff.next()).toBe(100);
    expect(backoff.next()).toBe(200);
    expect(backoff.next()).toBe(400);
  });

  it('never waits longer than the cap', () => {
    const backoff = new Backoff({ baseMs: 100, maxMs: 250, random: () => 1 });

    expect(backoff.next()).toBe(100);
    expect(backoff.next()).toBe(200);
    expect(backoff.next()).toBe(250);
    expect(backoff.next()).toBe(250);
  });

  it('jitters the wait', () => {
    const early = new Backoff({ baseMs: 100, random: () => 0 });
    const late = new Backoff({ baseMs: 100, random: () => 1 });

    expect(early.next()).toBe(50);
    expect(late.next()).toBe(100);
  });

  it('starts over when the connection comes back', () => {
    const backoff = new Backoff({ baseMs: 100, random: () => 0 });

    backoff.next();
    backoff.next();
    backoff.reset();

    expect(backoff.next()).toBe(50);
  });
});
