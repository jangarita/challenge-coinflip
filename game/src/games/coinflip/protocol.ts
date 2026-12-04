/**
 * The coin flip contract: what the player picks and what the server decides.
 *
 * This is the game's own vocabulary. The core knows that a round exists and that it has an
 * id, and nothing else about it.
 */

export type Pick = 'heads' | 'tails';

export type Round = {
  id: string;
  bet: number;
  pick: Pick;
  result: Pick;
  multiplier: number;
  payout: number;
  streak?: { offered: boolean; multiplier: number };
  state: 'open' | 'acked';
  createdAt?: string;
};

export type Contract = {
  Pick: Pick;
  Round: Round;
};
