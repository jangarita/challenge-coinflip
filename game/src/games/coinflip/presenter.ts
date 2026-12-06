import type { SoundBoard } from '../../core/audio.ts';
import type { RoundPresenter } from '../../core/round.ts';
import { Coin } from './coin.ts';
import type { Playback } from './playback.ts';
import type { Contract, Round } from './protocol.ts';
import { ResultCard } from './result.ts';

/**
 * How the coin flip plays a Round back.
 *
 * The coin leaves the moment the player presses Flip, it comes to rest on the Result the
 * server decided, and the card counts the Payout up. The presentation ends when the count
 * is over, and that is when the Round is acknowledged.
 *
 * Turbo and the Skip end it earlier, and neither of them changes the Result: the coin
 * comes to rest on the face the server decided either way.
 */
export class CoinFlipPresenter implements RoundPresenter<Contract> {
  private readonly coin: Coin;
  private readonly card: ResultCard;
  private readonly playback: Playback;
  private readonly sounds: SoundBoard;
  /** True when the player skipped the playback in progress. */
  private skipped = false;

  constructor(coin: Coin, card: ResultCard, playback: Playback, sounds: SoundBoard) {
    this.coin = coin;
    this.card = card;
    this.playback = playback;
    this.sounds = sounds;
  }

  launch(): void {
    this.card.hide();
    this.sounds.launch();
    this.coin.launch();
  }

  async present(round: Round, quotedMultiplier: number | null): Promise<void> {
    this.skipped = false;
    await this.coin.land(round.result);
    // The coin is at rest: the landing is marked, and the vibration goes with it.
    this.sounds.land();
    if (round.result === round.pick) {
      this.coin.celebrate();
    }
    await this.card.show(round, quotedMultiplier, !this.playback.turbo && !this.skipped);
  }

  recall(): void {
    this.coin.recall();
  }

  skip(round: Round): void {
    this.skipped = true;
    this.coin.skip(round.result);
    this.card.skip();
  }
}
