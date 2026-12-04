/**
 * The round machine.
 *
 * It walks a Round through the phases the glossary names, and it is the only place that
 * sends `place_round`, `get_open_round` and `ack_round`. The game decides how a Round is
 * played back: the machine asks the presenter to launch the coin when the player presses
 * Flip, to present the Round the server decided, and to recall the coin when no Round
 * arrives.
 *
 * A refusal is not a Round: the coin comes back, the machine goes back to Idle and the
 * client is told what happened. A Round that is already open is a Round to present, so it
 * is requested and played back.
 *
 * The machine never decides an outcome. It only moves what the server said.
 */
import { Emitter } from './emitter.ts';
import type { NoticeCode } from './notice.ts';
import type { ClientMessage, GameContract, ServerMessage } from './protocol.ts';

export type RoundPhase = 'idle' | 'requesting' | 'presenting' | 'acknowledging' | 'settled';

export type RoundState<C extends GameContract> = {
  phase: RoundPhase;
  round: C['Round'] | null;
};

/** How a game plays a Round back to the player. */
export type RoundPresenter<C extends GameContract> = {
  /** The player pressed Flip: the coin leaves now, before the server answers. */
  launch(): void;
  /** The server decided the Round: play it back. Settles when the playback ends. */
  present(round: C['Round'], quotedMultiplier: number | null): Promise<void>;
  /** The Round never arrived: bring the coin back without landing on anything. */
  recall(): void;
  /** The player skipped the playback: it ends now, on the same Round. */
  skip(round: C['Round']): void;
};

/** What the player pressed Flip with. */
export type Placement<C extends GameContract> = {
  bet: number;
  pick: C['Pick'];
  quoteId: string;
  /** The multiplier the player saw when they pressed Flip. */
  quotedMultiplier: number | null;
};

export type RoundMachineOptions<C extends GameContract> = {
  presenter: RoundPresenter<C>;
  /** Sends one request and waits for its reply. */
  send: (message: ClientMessage<C>) => Promise<ServerMessage<C>>;
  /** The Balance the server reported with the Ack. */
  onBalance: (balance: number) => void;
  /** The server decided the Round, so it spent the Quote for this Bet. */
  onQuoteSpent: (bet: number) => void;
  /** The server refused, or stayed silent: the client says what happened and how to get out. */
  onNotice: (code: NoticeCode, bet: number) => void;
};

export class RoundMachine<C extends GameContract> {
  readonly events = new Emitter<RoundState<C>>();

  private readonly options: RoundMachineOptions<C>;
  private state: RoundState<C> = { phase: 'idle', round: null };
  /** The player skipped while the Round was still on its way. */
  private skipRequested = false;

  constructor(options: RoundMachineOptions<C>) {
    this.options = options;
  }

  get snapshot(): RoundState<C> {
    return this.state;
  }

  /** The player pressed Flip. True when the Round was placed. */
  place(placement: Placement<C>): boolean {
    if (
      this.state.phase === 'requesting' ||
      this.state.phase === 'presenting' ||
      this.state.phase === 'acknowledging'
    ) {
      // A Round is in flight: the player does not place a second one.
      return false;
    }

    this.options.presenter.launch();
    this.patch({ phase: 'requesting', round: null });
    void this.run(placement);
    return true;
  }

  /**
   * The player tapped the stage: the playback in progress ends as soon as it can.
   *
   * It ends on the Round the server decided: the skip changes the duration, never the
   * outcome, and the Round is acknowledged as soon as the playback is over.
   */
  skip(): void {
    if (this.state.phase === 'requesting') {
      // The coin is in the air and the server has not answered: the playback ends the
      // moment the Round arrives.
      this.skipRequested = true;
      return;
    }

    if (this.state.phase === 'presenting' && this.state.round !== null) {
      this.options.presenter.skip(this.state.round);
    }
  }

  private async run(placement: Placement<C>): Promise<void> {
    const { bet, pick, quoteId, quotedMultiplier } = placement;

    const reply = await this.ask({ type: 'place_round', bet, pick, quoteId });

    if (reply === null) {
      // The server did not answer: the coin comes back and no Result is invented.
      this.refuse('TIMEOUT', bet);
      return;
    }

    if (reply.type === 'error') {
      if (reply.code === 'ROUND_OPEN') {
        // A Round is already open: it is a Round to present, not a failure.
        this.options.onNotice('ROUND_OPEN', bet);
        await this.playOpenRound();
        return;
      }
      this.refuse(reply.code, bet);
      return;
    }

    if (reply.type !== 'round') {
      this.idle();
      return;
    }

    // The server spent the Quote with the Round. A refusal spends nothing, so the Quote
    // the player was looking at is still theirs.
    this.options.onQuoteSpent(bet);
    await this.present(reply.round, quotedMultiplier);
  }

  /** A Round is already open on the server: it is requested and played back. */
  private async playOpenRound(): Promise<void> {
    const reply = await this.ask({ type: 'get_open_round' });
    if (reply?.type !== 'open_round' || reply.round === null) {
      // The server said a Round was open and then said none was: there is nothing to play.
      this.idle();
      return;
    }
    // This client never quoted that Round, so there is no Quoted multiplier to show.
    await this.present(reply.round, null);
  }

  /** Plays the Round the server decided, and settles it. */
  private async present(round: C['Round'], quotedMultiplier: number | null): Promise<void> {
    this.patch({ phase: 'presenting', round });

    try {
      const playback = this.options.presenter.present(round, quotedMultiplier);
      if (this.skipRequested) {
        // The player tapped while the Round was still on its way.
        this.skipRequested = false;
        this.options.presenter.skip(round);
      }
      await playback;
    } catch {
      this.idle();
      return;
    }

    this.patch({ phase: 'acknowledging', round });
    const acked = await this.ask({ type: 'ack_round', roundId: round.id });
    if (acked?.type !== 'acked') {
      // The Round was played back; settling it is the server's business, and the
      // reconnect finds it again. The machine goes back to Idle.
      this.idle();
      return;
    }

    this.options.onBalance(acked.balance);
    this.patch({ phase: 'settled', round });
  }

  /** One request, or nothing when the server did not answer. */
  private async ask(message: ClientMessage<C>): Promise<ServerMessage<C> | null> {
    try {
      return await this.options.send(message);
    } catch {
      return null;
    }
  }

  /** The machine is at Idle again: the coin goes back to where it was. */
  private idle(): void {
    // A Round that never arrived is not played back, so a skip asked for it is dropped.
    this.skipRequested = false;
    this.options.presenter.recall();
    this.patch({ phase: 'idle', round: null });
  }

  /** The server refused or stayed silent: the coin comes back and the client says so. */
  private refuse(code: NoticeCode, bet: number): void {
    this.idle();
    this.options.onNotice(code, bet);
  }

  private patch(change: RoundState<C>): void {
    this.state = change;
    this.events.emit(this.state);
  }
}
