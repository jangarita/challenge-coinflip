/** The smallest contract the core tests can carry. */
export type TestContract = {
  Pick: 'heads' | 'tails';
  Round: {
    id: string;
    bet: number;
    pick: 'heads' | 'tails';
    result: 'heads' | 'tails';
    multiplier: number;
    payout: number;
    state: 'open' | 'acked';
  };
};
