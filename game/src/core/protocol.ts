/**
 * The house protocol, parameterized by the game.
 *
 * The frames belong to the server: every game in the family speaks them. What belongs to a
 * game is what a **Round** contains and what a **Pick** can be, and the core never looks
 * inside either. A game declares its contract and the core works with it.
 */

export type ErrorCode =
  'INVALID_BET' | 'QUOTE_EXPIRED' | 'ROUND_OPEN' | 'INSUFFICIENT_BALANCE' | 'INTERNAL';

/** The close codes the house uses. */
export const CLOSE_MISSING_USER = 4001;
export const CLOSE_UNKNOWN_GAME = 4004;
export const CLOSE_SESSION_REPLACED = 4009;

/** The Bet range the house accepts. */
export const BET_MIN = 1;
export const BET_MAX = 5000;

/** The Bet the client sends: one of the integers the house accepts. */
export function clampBet(bet: number): number {
  return Math.min(Math.max(Math.round(bet), BET_MIN), BET_MAX);
}

export type Quote = {
  quoteId: string;
  bet: number;
  multiplier: number;
  /** Server time. The client never reads it: a Quote's lifetime is measured from the request. */
  expiresAt: string;
};

/** What a game declares to the core: the side the player picks, and the round the server decides. */
export type GameContract = {
  Pick: string;
  /** The core never looks inside a Round, but it acknowledges it, so it needs its id. */
  Round: { id: string };
};

export type ClientMessage<C extends GameContract> =
  | { type: 'hello'; clientVersion: string }
  | { type: 'get_balance' }
  | { type: 'get_quote'; bet: number }
  | { type: 'get_open_round' }
  | { type: 'place_round'; bet: number; pick: C['Pick']; quoteId: string }
  | { type: 'ack_round'; roundId: string }
  | { type: 'ping' };

export type ServerReply<C extends GameContract> =
  | {
      type: 'welcome';
      sessionId: string;
      gameId: string;
      userId: string;
      balance: number;
      openRound: C['Round'] | null;
      resumed?: boolean;
    }
  | { type: 'balance'; balance: number }
  | ({ type: 'quote' } & Quote)
  | { type: 'open_round'; round: C['Round'] | null }
  | { type: 'round'; round: C['Round'] }
  | { type: 'acked'; roundId: string; balance: number }
  | { type: 'pong' }
  | { type: 'error'; code: ErrorCode; message: string };

export type QuoteChangedPush = {
  type: 'quote_changed';
  quoteId: string;
  bet: number;
  multiplier: number;
};

export type ServerPush =
  { type: 'balance_changed'; balance: number } | QuoteChangedPush | { type: 'session_replaced' };

/** A reply carries the reqId of the request it answers; a push carries none. */
export type ServerMessage<C extends GameContract> = (ServerReply<C> | ServerPush) & {
  reqId?: string;
};
