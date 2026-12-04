import type { QuoteSnapshot } from '../core/quotes.ts';

function label(text: string, variant: string): HTMLElement {
  const span = document.createElement('span');
  span.className = `quote__label quote__label--${variant}`;
  span.textContent = text;
  return span;
}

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

    this.multiplier = document.createElement('span');
    this.multiplier.className = 'quote__multiplier';
    this.multiplier.setAttribute('aria-live', 'polite');

    this.payout = document.createElement('span');
    this.payout.className = 'quote__payout';
    this.payout.setAttribute('aria-live', 'polite');

    const life = document.createElement('div');
    life.className = 'quote__life';
    this.fill = document.createElement('div');
    this.fill.className = 'quote__fill';
    life.append(this.fill);

    root.append(
      label('Multiplier', 'multiplier'),
      this.multiplier,
      label('Potential payout', 'payout'),
      this.payout,
      life,
    );
    host.append(root);
  }

  update(quote: QuoteSnapshot): void {
    const held = quote.quote;
    this.multiplier.textContent = held === null ? '--' : `${held.multiplier.toFixed(2)}x`;
    this.payout.textContent =
      quote.potentialPayoutCents === null ? '--' : (quote.potentialPayoutCents / 100).toFixed(2);

    const ratio = quote.remainingMs === null ? 0 : quote.remainingMs / quote.lifetimeMs;
    this.fill.style.width = `${Math.round(ratio * 100)}%`;
  }
}
