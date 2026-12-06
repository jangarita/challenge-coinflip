/**
 * An amount of money, as the player reads it: a dollar sign and two decimals.
 *
 * Every amount on the screen goes through here, so the Balance, the Bet, the Payout and
 * the potential payout are written the same way.
 */
export function formatMoney(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
