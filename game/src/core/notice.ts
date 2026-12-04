/**
 * What the server did that the player has to know about.
 *
 * The house names what went wrong, and the client answers with one message per code: an
 * internal error, an expired Quote and a Balance that does not cover the Bet are three
 * different things, and the player deserves to know which one it was.
 *
 * Nothing here is ever retried on the player's behalf. The only way out is the player
 * pressing Flip again, with the Quote the client still holds.
 */
import type { ErrorCode } from './protocol.ts';

/** The codes the house uses, plus the one the client invents for a silence. */
export type NoticeCode = ErrorCode | 'TIMEOUT';

/** What the game shows the player after the server refused or stayed silent. */
export type Notice = {
  code: NoticeCode;
  /** What the player reads. */
  message: string;
  /** The Bet the client put back, when the refusal was about the Bet. */
  correctedBet: number | null;
  /** A Round that is played back is worth a word, not an alarm. */
  tone: 'error' | 'info';
};

/** One message per code. The messages say what happened, never what the client will do. */
export const MESSAGE: Record<NoticeCode, string> = {
  INTERNAL:
    'The flip could not be completed. Your quote is still good, so press Flip to try again.',
  QUOTE_EXPIRED: 'The quote expired. A new one is on its way: press Flip when it arrives.',
  ROUND_OPEN: 'A round was already open. It is being played back.',
  INSUFFICIENT_BALANCE: 'That bet is more than your balance.',
  INVALID_BET: 'That bet is not one the house takes.',
  TIMEOUT: 'The server did not answer. The coin came back: press Flip to try again.',
};

/** The notice for one code, with the Bet the client put back, if any. */
export function notice(code: NoticeCode, correctedBet: number | null = null): Notice {
  return {
    code,
    message: MESSAGE[code],
    correctedBet,
    tone: code === 'ROUND_OPEN' ? 'info' : 'error',
  };
}
