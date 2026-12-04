import { describe, expect, it } from 'vitest';
import { SoundBoard, type SoundName } from './audio.ts';
import type { StorageLike } from './client.ts';

/** The storage the setting lives in, as the browser keeps it. */
function storage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

/** An audio context that counts the resumes it is asked for. */
function audioContext(state: AudioContextState = 'running'): {
  context: AudioContext;
  resumes: { count: number };
} {
  const resumes = { count: 0 };
  const fake = {
    currentTime: 0,
    state,
    resume: () => {
      resumes.count += 1;
      // A real context is running once it has been resumed.
      fake.state = 'running';
      return Promise.resolve();
    },
  };
  return { context: fake as unknown as AudioContext, resumes };
}

/** A page that only listens for the gesture. */
function gestureTarget(): { target: EventTarget; fire: (type: string) => void } {
  const listeners = new Map<string, (() => void)[]>();
  const target = {
    addEventListener: (type: string, listener: () => void) => {
      const known = listeners.get(type) ?? [];
      known.push(listener);
      listeners.set(type, known);
    },
  } as unknown as EventTarget;

  return {
    target,
    fire: (type) => (listeners.get(type) ?? []).forEach((listener) => listener()),
  };
}

describe('the sound board', () => {
  it('keeps the mute across reloads', () => {
    const store = storage();
    const board = new SoundBoard({ storage: store });

    expect(board.muted).toBe(false);
    board.setMuted(true);

    // A reload builds the board again from the same storage.
    expect(new SoundBoard({ storage: store }).muted).toBe(true);
  });

  it('unlocks on the first gesture anywhere', () => {
    const gestures = gestureTarget();
    const played: SoundName[] = [];
    const audio = audioContext();
    const board = new SoundBoard({
      gestureTarget: gestures.target,
      createContext: () => audio.context,
      voice: (_context, name) => {
        played.push(name);
      },
    });

    gestures.fire('pointerup');
    board.launch();

    expect(played).toEqual(['launch']);
  });

  it('plays the sounds once the browser has been tapped', () => {
    const played: SoundName[] = [];
    const audio = audioContext();
    const board = new SoundBoard({
      createContext: () => audio.context,
      voice: (_context, name) => {
        played.push(name);
      },
    });

    // Before the gesture there is no context, so there is nothing to play.
    board.launch();
    expect(played).toEqual([]);

    board.unlock();
    board.launch();
    expect(played).toEqual(['launch']);
  });

  it('makes one context and resumes it once', () => {
    const audio = audioContext('suspended');
    let created = 0;
    const board = new SoundBoard({
      createContext: () => {
        created += 1;
        return audio.context;
      },
    });

    board.unlock();
    board.unlock();

    expect(created).toBe(1);
    expect(audio.resumes.count).toBe(1);
  });

  it('plays nothing while muted', () => {
    const played: SoundName[] = [];
    const audio = audioContext();
    const board = new SoundBoard({
      createContext: () => audio.context,
      voice: (_context, name) => {
        played.push(name);
      },
    });

    board.unlock();
    board.setMuted(true);
    board.outcome(true);

    expect(played).toEqual([]);
  });

  it('marks the landing with a vibration', () => {
    const pulses: (number | number[])[] = [];
    const board = new SoundBoard({
      vibrate: (pattern) => {
        pulses.push(pattern);
        return true;
      },
    });

    board.land();

    expect(pulses.length).toBe(1);
  });

  it('stops the vibration when muted', () => {
    const pulses: (number | number[])[] = [];
    const board = new SoundBoard({
      vibrate: (pattern) => {
        pulses.push(pattern);
        return true;
      },
    });

    board.land();
    board.setMuted(true);
    board.land();

    expect(pulses.length).toBe(1);
  });
});
