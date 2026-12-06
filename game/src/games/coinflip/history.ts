import { formatMoney } from '../../ui/money.ts';
import { FACE_LABEL, type Round } from './protocol.ts';

const CLOSE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

/** One settled round: the Result, Win/Loss badge, Pick/Bet/Applied meta, and Payout. */
function row(round: Round): HTMLElement {
  const won = round.result === round.pick;

  const element = document.createElement('div');
  element.className = 'history__row';
  element.dataset['tone'] = won ? 'win' : 'loss';

  const left = document.createElement('div');
  left.className = 'history__left';

  const face = document.createElement('span');
  face.className = 'history__face';
  face.textContent = FACE_LABEL[round.result];

  const badge = document.createElement('span');
  badge.className = 'history__badge';
  badge.textContent = won ? 'Win' : 'Loss';

  const meta = document.createElement('span');
  meta.className = 'history__meta';
  meta.textContent = `${round.multiplier.toFixed(2)}x · ${formatMoney(round.bet)}`;

  left.append(face, badge, meta);

  const payout = document.createElement('span');
  payout.className = 'history__payout';
  payout.textContent = won ? `+${formatMoney(round.payout)}` : `-${formatMoney(round.bet)}`;

  element.append(left, payout);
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
  private readonly rows: HTMLElement;
  private readonly empty: HTMLParagraphElement;
  /** The rounds on screen, so the list is only rebuilt when it changes. */
  private shown: string | null = null;

  constructor(host: HTMLElement, onClose?: () => void) {
    const header = document.createElement('div');
    header.className = 'history__header';

    const title = document.createElement('h2');
    title.className = 'history__title';
    title.textContent = 'Recent Rounds';
    header.append(title);

    if (onClose) {
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'icon-btn icon-btn--square history__close';
      close.setAttribute('aria-label', 'Close round history');
      close.innerHTML = CLOSE_ICON;
      close.addEventListener('click', onClose);
      header.append(close);
    }

    const body = document.createElement('div');
    body.className = 'history__body';

    this.rows = document.createElement('div');
    this.rows.className = 'history__rows';

    this.empty = document.createElement('p');
    this.empty.className = 'history__empty';
    this.empty.textContent =
      'No settled rounds yet. The server keeps no history, so a reload starts a new one.';

    body.append(this.rows, this.empty);
    host.append(header, body);
  }

  update(rounds: Round[]): void {
    const signature = rounds.map((round) => round.id).join(',');
    if (signature === this.shown) {
      return;
    }
    this.shown = signature;

    this.empty.hidden = rounds.length > 0;
    this.rows.replaceChildren(...rounds.map(row));
  }
}
