/**
 * The Quotes the client holds.
 *
 * One live Quote per Bet, exactly as the server keeps one. The client never recomputes a
 * multiplier: it shows the one the server sent, and it measures a Quote's lifetime from the
 * moment it asked for it, never from the server's clock.
 */
import { Emitter } from './emitter.ts';
import type { Quote, QuoteChangedPush } from './protocol.ts';

/** A Quote the client holds, with the moment it asked for it. */
export type LiveQuote = {
  quoteId: string;
  bet: number;
  multiplier: number;
  /** The clock reading when the Quote was asked for; the countdown counts from here. */
  requestedAt: number;
  /** True while a replacement Quote is in flight: the server drops this id when it answers. */
  stale: boolean;
};

export type QuoteSnapshot = {
  /** The Bet the player is looking at. */
  bet: number;
  /** The Quote in hand, when there is one. */
  quote: LiveQuote | null;
  /** True when the Quote in hand can still place a Round. */
  live: boolean;
  /** What the Bet would pay at the Quoted multiplier, in whole cents. */
  potentialPayoutCents: number | null;
  /** How much of the Quote's lifetime is left, measured from the request. */
  remainingMs: number | null;
  /** How long a Quote lives, so a view can turn the rest into a share. */
  lifetimeMs: number;
};

/** How long a Quote lives on the server. */
const QUOTE_LIFETIME_MS = 30_000;

const DEBOUNCE_MS = 150;
const REFRESH_MARGIN_MS = 5_000;
const TICK_MS = 1_000;

/** What the Bet pays at the Quoted multiplier, in whole cents, the way the server counts it. */
export function potentialPayoutCents(bet: number, multiplier: number): number {
  return Math.round((Math.round(bet * 100) * Math.round(multiplier * 100)) / 100);
}

export type QuoteStoreOptions = {
  /** The clock the lifetime is measured against. */
  now: () => number;
  /** Asks the server for a Quote for this Bet. */
  request: (bet: number) => void;
  /** How long the Bet has to settle before the Quote is asked for. */
  debounceMs?: number;
  /** How long a Quote lives. */
  lifetimeMs?: number;
  /** How long before the Quote expires the fresh one is asked for. */
  refreshMs?: number;
};

/**
 * The Quote store: one live Quote per Bet, a countdown measured from the request, and a
 * fresh Quote asked for before the old one dies.
 */
export class QuoteStore {
  readonly events = new Emitter<QuoteSnapshot>();

  private readonly options: QuoteStoreOptions;
  private readonly quotes = new Map<number, LiveQuote>();
  private readonly askedAt = new Map<number, number>();
  private readonly debounceMs: number;
  private readonly lifetimeMs: number;
  private readonly refreshMs: number;
  private bet: number;
  private requestTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: QuoteStoreOptions, bet: number) {
    this.options = options;
    this.debounceMs = options.debounceMs ?? DEBOUNCE_MS;
    this.lifetimeMs = options.lifetimeMs ?? QUOTE_LIFETIME_MS;
    this.refreshMs = options.refreshMs ?? this.lifetimeMs - REFRESH_MARGIN_MS;
    this.bet = bet;
  }

  get snapshot(): QuoteSnapshot {
    const quote = this.liveQuote();
    return {
      bet: this.bet,
      quote,
      live: quote !== null && !quote.stale,
      potentialPayoutCents:
        quote === null ? null : potentialPayoutCents(this.bet, quote.multiplier),
      remainingMs:
        quote === null
          ? null
          : Math.max(0, this.lifetimeMs - (this.options.now() - quote.requestedAt)),
      lifetimeMs: this.lifetimeMs,
    };
  }

  /** The player changed the Bet. */
  setBet(bet: number): void {
    this.bet = bet;
    this.prune();

    const held = this.liveQuote(bet);
    if (held !== null) {
      // The Bet already has a Quote: it is kept, and it keeps counting down.
      this.cancelRequest();
      this.startRefresh(held);
      this.startTick();
      this.emit();
      return;
    }

    // The Quote of the Bet left behind has its own refresh, and this Bet needs a new one.
    this.stopRefresh();
    this.scheduleRequest(bet);
    this.emit();
  }

  /** The server answered with a Quote. */
  accept(quote: Quote): void {
    const held = this.quotes.get(quote.bet);
    if (held !== undefined && held.quoteId === quote.quoteId) {
      // A duplicate of a Quote the client already holds: it says the same thing.
      return;
    }

    const requestedAt = this.askedAt.get(quote.bet) ?? this.options.now();
    this.askedAt.delete(quote.bet);

    const live: LiveQuote = {
      quoteId: quote.quoteId,
      bet: quote.bet,
      multiplier: quote.multiplier,
      requestedAt,
      stale: false,
    };
    this.quotes.set(quote.bet, live);

    if (quote.bet === this.bet) {
      this.startRefresh(live);
      this.startTick();
    }
    this.emit();
  }

  /** The server refused the Bet: there is no Quote, and asking again would fail the same way. */
  refused(bet: number): void {
    this.askedAt.delete(bet);
    this.quotes.delete(bet);
    this.emit();
  }

  /**
   * The Quote in hand is not valid any more: the server spent it with a Round, or the
   * answer never arrived. It goes, and a fresh one is asked for.
   */
  discard(bet: number): void {
    this.quotes.delete(bet);
    this.askedAt.delete(bet);
    if (bet === this.bet) {
      // The Bet the player is looking at lost its Quote: a fresh one is asked for.
      this.stopRefresh();
      this.scheduleRequest(bet);
    }
    this.emit();
  }

  /** The server moved the multiplier of a Quote in hand. */
  applyPush(push: QuoteChangedPush): void {
    for (const [bet, quote] of this.quotes) {
      if (quote.quoteId === push.quoteId) {
        this.quotes.set(bet, { ...quote, multiplier: push.multiplier });
        this.emit();
        return;
      }
    }
  }

  /** Every Quote is gone: the connection dropped, so none of them can be trusted. */
  clear(): void {
    this.quotes.clear();
    this.askedAt.clear();
    this.cancelRequest();
    this.stopRefresh();
    this.stopTick();
    this.scheduleRequest(this.bet);
    this.emit();
  }

  private liveQuote(bet: number = this.bet): LiveQuote | null {
    const quote = this.quotes.get(bet);
    if (quote === undefined) {
      return null;
    }
    if (this.options.now() - quote.requestedAt >= this.lifetimeMs) {
      this.quotes.delete(bet);
      return null;
    }
    return quote;
  }

  private prune(): void {
    for (const [bet, quote] of this.quotes) {
      if (this.options.now() - quote.requestedAt >= this.lifetimeMs) {
        this.quotes.delete(bet);
      }
    }
  }

  private scheduleRequest(bet: number): void {
    this.cancelRequest();
    this.requestTimer = setTimeout(() => {
      this.requestTimer = null;
      this.ask(bet);
    }, this.debounceMs);
  }

  private ask(bet: number): void {
    const requestedAt = this.options.now();
    this.askedAt.set(bet, requestedAt);

    const held = this.quotes.get(bet);
    if (held !== undefined) {
      // The server drops the old id as soon as it answers this request, so the
      // Quote in hand cannot place a Round until the new one arrives.
      this.quotes.set(bet, { ...held, stale: true });
    }
    this.options.request(bet);
  }

  private cancelRequest(): void {
    if (this.requestTimer !== null) {
      clearTimeout(this.requestTimer);
      this.requestTimer = null;
    }
  }

  private startRefresh(quote: LiveQuote): void {
    this.stopRefresh();
    const elapsed = this.options.now() - quote.requestedAt;
    this.refreshTimer = setTimeout(
      () => {
        this.refreshTimer = null;
        this.ask(quote.bet);
      },
      Math.max(0, this.refreshMs - elapsed),
    );
  }

  private stopRefresh(): void {
    if (this.refreshTimer !== null) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private startTick(): void {
    if (this.tickTimer !== null) {
      return;
    }
    this.tickTimer = setInterval(() => {
      const held = this.quotes.get(this.bet);
      const expiring =
        held !== undefined &&
        !this.askedAt.has(this.bet) &&
        this.options.now() - held.requestedAt >= this.lifetimeMs - TICK_MS;

      if (expiring) {
        // The Quote is about to die and no other one is on its way: ask for one.
        this.quotes.delete(this.bet);
        this.scheduleRequest(this.bet);
      }
      this.emit();
    }, TICK_MS);
  }

  private stopTick(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private emit(): void {
    this.events.emit(this.snapshot);
  }
}
