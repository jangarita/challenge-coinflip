import { FACE_LABEL, type Round } from './protocol.ts';

/** The columns of the history: what the player reads about each settled round. */
const COLUMNS = ['Pick', 'Result', 'Bet', 'Applied', 'Payout'];

function cell(text: string, modifier?: string): HTMLElement {
  const element = document.createElement('span');
  element.className =
    modifier === undefined ? 'history__cell' : `history__cell history__cell--${modifier}`;
  element.textContent = text;
  return element;
}

/** One settled round: the Pick, the Result, the Bet, the Applied multiplier and the Payout. */
function row(round: Round): HTMLElement {
  const element = document.createElement('div');
  element.className = 'history__row';
  element.dataset['tone'] = round.result === round.pick ? 'win' : 'loss';
  element.append(
    cell(FACE_LABEL[round.pick]),
    cell(FACE_LABEL[round.result]),
    cell(round.bet.toFixed(2), 'number'),
    cell(`${round.multiplier.toFixed(2)}x`, 'number'),
    cell(round.payout.toFixed(2), 'number'),
  );
  return element;
}

/**
 * The History: the last settled rounds, newest first.
 *
 * It shows what the server decided and nothing else. The list is empty until a Round
 * settles, and the server keeps no history of its own, so a reload starts a new one: the
 * game says so instead of pretending the rounds never happened.
 */
export class HistoryView {
  private readonly head: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly empty: HTMLParagraphElement;
  /** The rounds on screen, so the list is only rebuilt when it changes. */
  private shown: string | null = null;

  constructor(host: HTMLElement) {
    const title = document.createElement('h2');
    title.className = 'history__title';
    title.textContent = 'History';

    this.head = document.createElement('div');
    this.head.className = 'history__row history__row--head';
    for (const column of COLUMNS) {
      this.head.append(cell(column));
    }

    this.rows = document.createElement('div');
    this.rows.className = 'history__rows';

    this.empty = document.createElement('p');
    this.empty.className = 'history__empty';
    this.empty.textContent =
      'No settled rounds yet. The server keeps no history, so a reload starts a new one.';

    const table = document.createElement('div');
    table.className = 'history__table';
    table.append(this.head, this.rows);

    host.append(title, table, this.empty);
  }

  update(rounds: Round[]): void {
    const signature = rounds.map((round) => round.id).join(',');
    if (signature === this.shown) {
      return;
    }
    this.shown = signature;

    this.head.hidden = rounds.length === 0;
    this.empty.hidden = rounds.length > 0;
    this.rows.replaceChildren(...rounds.map(row));
  }
}
