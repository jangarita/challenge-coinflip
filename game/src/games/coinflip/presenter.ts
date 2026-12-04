import type { RoundPresenter } from '../../core/round.ts';
import { Coin } from './coin.ts';
import type { Contract, Round } from './protocol.ts';
import { ResultCard } from './result.ts';

/**
 * How the coin flip plays a Round back.
 *
 * The coin leaves the moment the player presses Flip, it comes to rest on the Result the
 * server decided, and the card counts the Payout up. The presentation ends when the count
 * is over, and that is when the Round is acknowledged.
 */
export class CoinFlipPresenter implements RoundPresenter<Contract> {
  private readonly coin: Coin;
  private readonly card: ResultCard;

  constructor(coin: Coin, card: ResultCard) {
    this.coin = coin;
    this.card = card;
  }

  launch(): void {
    this.card.hide();
    this.coin.launch();
  }

  async present(round: Round, quotedMultiplier: number | null): Promise<void> {
    await this.coin.land(round.result);
    await this.card.show(round, quotedMultiplier);
  }

  recall(): void {
    this.coin.recall();
  }
}
