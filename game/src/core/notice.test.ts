import { describe, expect, it } from 'vitest';
import { MESSAGE, notice } from './notice.ts';

describe('notice', () => {
  it('gives every error code its own message', () => {
    const messages = Object.values(MESSAGE);
    expect(new Set(messages).size).toBe(messages.length);
  });

  it('says what happened when the server never answered', () => {
    expect(notice('TIMEOUT').code).toBe('TIMEOUT');
    expect(notice('TIMEOUT').message).toBe(MESSAGE['TIMEOUT']);
  });

  it('keeps the corrected Bet with the Notice', () => {
    expect(notice('INVALID_BET', 25).correctedBet).toBe(25);
    expect(notice('INVALID_BET').correctedBet).toBeNull();
  });

  it('reads a Round that is played back as a word, not as an alarm', () => {
    expect(notice('ROUND_OPEN').tone).toBe('info');
    expect(notice('INTERNAL').tone).toBe('error');
  });
});
