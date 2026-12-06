import type { QuoteSnapshot } from '../core/quotes.ts';
import { formatMoney } from './money.ts';

/**
 * The Quote the server is offering: the multiplier and what the Bet would pay.
 *
 * The countdown is the Quote's lifetime left, measured from the moment it was asked for.
 */
export class QuoteView {
  private readonly multiplier: HTMLElement;
  private readonly payout: HTMLElement;
  private readonly fill: HTMLElement;

  constructor(host: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'quote';

    const row = document.createElement('div');
    row.className = 'quote__row';

    const heading = document.createElement('span');
    heading.className = 'quote__heading';
    heading.textContent = 'Choose Side';

    const metrics = document.createElement('span');
    metrics.className = 'quote__metrics';

    this.multiplier = document.createElement('span');
    this.multiplier.className = 'quote__multiplier';
    this.multiplier.setAttribute('aria-live', 'polite');

    this.payout = document.createElement('span');
    this.payout.className = 'quote__payout';
    this.payout.setAttribute('aria-live', 'polite');

    metrics.append(this.multiplier, this.payout);
    row.append(heading, metrics);

    const life = document.createElement('div');
    life.className = 'quote__life';
    this.fill = document.createElement('div');
    this.fill.className = 'quote__fill';
    life.append(this.fill);

    root.append(row, life);
    host.append(root);
  }

  update(quote: QuoteSnapshot): void {
    const held = quote.quote;
    this.multiplier.textContent = held === null ? '--' : `${held.multiplier.toFixed(2)}x`;
    this.payout.textContent =
      quote.potentialPayoutCents === null
        ? '--'
        : `Payout ${formatMoney(quote.potentialPayoutCents / 100)}`;

    const ratio = quote.remainingMs === null ? 0 : quote.remainingMs / quote.lifetimeMs;
    this.fill.style.width = `${Math.round(ratio * 100)}%`;
  }
}
