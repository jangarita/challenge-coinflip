import { describe, expect, it } from 'vitest';
import type { StorageLike } from '../../core/client.ts';
import { Playback } from './playback.ts';

/** The storage the settings live in, as the browser keeps it. */
function storage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('the playback settings', () => {
  it('keeps Turbo across reloads', () => {
    const store = storage();

    const playback = new Playback(store);
    expect(playback.turbo).toBe(false);

    playback.setTurbo(true);

    // A reload builds the playback again from the same storage.
    expect(new Playback(store).turbo).toBe(true);
  });

  it('turns Turbo off again', () => {
    const store = storage();
    const playback = new Playback(store);

    playback.setTurbo(true);
    playback.setTurbo(false);

    expect(new Playback(store).turbo).toBe(false);
  });
});
