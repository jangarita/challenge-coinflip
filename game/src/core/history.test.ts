import { describe, expect, it } from 'vitest';
import { History, HISTORY_SIZE } from './history.ts';

type Round = { id: string; bet: number };

function round(id: string): Round {
  return { id, bet: 10 };
}

describe('history', () => {
  it('starts empty', () => {
    expect(new History<Round>().snapshot).toEqual([]);
  });

  it('keeps the rounds newest first', () => {
    const history = new History<Round>();
    history.add(round('r1'));
    history.add(round('r2'));

    expect(history.snapshot.map((held) => held.id)).toEqual(['r2', 'r1']);
  });

  it('keeps the last ten rounds and drops the oldest', () => {
    const history = new History<Round>();
    for (let index = 1; index <= HISTORY_SIZE + 3; index += 1) {
      history.add(round(`r${index}`));
    }

    expect(history.snapshot).toHaveLength(HISTORY_SIZE);
    expect(history.snapshot[0]?.id).toBe(`r${HISTORY_SIZE + 3}`);
    expect(history.snapshot.at(-1)?.id).toBe('r4');
  });

  it('never keeps the same round twice', () => {
    const history = new History<Round>();
    history.add(round('r1'));
    history.add(round('r1'));

    expect(history.snapshot).toHaveLength(1);
  });
});
