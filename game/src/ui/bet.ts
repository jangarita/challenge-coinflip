import { BET_MAX, BET_MIN, clampBet } from '../core/protocol.ts';

/** The quick Bets a player reaches for. */
const CHIPS = [5, 10, 25, 50];

function stepButton(label: string, aria: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'bet__step';
  button.textContent = label;
  button.setAttribute('aria-label', aria);
  return button;
}

/**
 * The Bet selector: half/double steppers, quick chips and an editable field.
 *
 * The field only accepts the integers the server accepts, so a Bet that would be refused
 * never leaves the client. "Max" is the smaller of the last known Balance and the maximum
 * the server takes.
 */
export class BetView {
  private readonly input: HTMLInputElement;
  private readonly chips = new Map<number, HTMLButtonElement>();
  private readonly max: HTMLButtonElement;
  private bet = BET_MIN;
  private balance: number | null = null;

  constructor(host: HTMLElement, onChange: (bet: number) => void) {
    const root = document.createElement('div');
    root.className = 'bet';

    const row = document.createElement('div');
    row.className = 'bet__row';

    const label = document.createElement('span');
    label.className = 'bet__label';
    label.textContent = 'Bet Amount';

    const controls = document.createElement('div');
    controls.className = 'bet__controls';

    const half = stepButton('1/2', 'Half bet');
    half.addEventListener('click', () => onChange(clampBet(Math.floor(this.bet / 2))));

    this.input = document.createElement('input');
    this.input.className = 'bet__field';
    this.input.type = 'text';
    this.input.inputMode = 'numeric';
    this.input.setAttribute('aria-label', 'Bet amount');
    this.input.addEventListener('input', () => {
      const raw = this.input.value.trim();
      if (raw === '') {
        // The field is empty on its way to a new Bet: nothing to report yet.
        delete this.input.dataset['invalid'];
        return;
      }
      if (!/^\d+$/.test(raw)) {
        this.input.dataset['invalid'] = 'true';
        return;
      }
      const value = Number.parseInt(raw, 10);
      if (value < BET_MIN || value > BET_MAX) {
        this.input.dataset['invalid'] = 'true';
        return;
      }
      delete this.input.dataset['invalid'];
      onChange(value);
    });
    this.input.addEventListener('change', () => {
      const raw = this.input.value.trim();
      const value = /^\d+$/.test(raw) ? clampBet(Number.parseInt(raw, 10)) : this.bet;
      this.input.value = String(value);
      delete this.input.dataset['invalid'];
      onChange(value);
    });

    const double = stepButton('2x', 'Double bet');
    double.addEventListener('click', () => onChange(clampBet(this.bet * 2)));

    controls.append(half, this.input, double);
    row.append(label, controls);

    const chips = document.createElement('div');
    chips.className = 'bet__chips';
    for (const chip of CHIPS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'bet__chip';
      button.textContent = `$${chip}`;
      button.addEventListener('click', () => onChange(chip));
      this.chips.set(chip, button);
      chips.append(button);
    }

    this.max = document.createElement('button');
    this.max.type = 'button';
    this.max.className = 'bet__chip bet__chip--max';
    this.max.textContent = 'Max';
    this.max.addEventListener('click', () => onChange(this.maxBet()));
    chips.append(this.max);

    root.append(row, chips);
    host.append(root);
  }

  update(bet: number, balance: number | null, corrected: number | null): void {
    this.bet = bet;
    this.balance = balance;

    const shows = this.input.value.trim() === String(bet);
    if (!shows && (corrected !== null || document.activeElement !== this.input)) {
      // The field follows the Bet the client holds. After a refusal it follows it even
      // when the player has the field focused: the number they typed is not one the
      // house takes.
      this.input.value = String(bet);
      if (corrected !== null) {
        delete this.input.dataset['invalid'];
      }
    }

    for (const [value, button] of this.chips) {
      button.setAttribute('aria-pressed', String(value === bet));
    }

    this.max.disabled = balance === null;
  }

  /** The largest Bet the player can afford, capped by what the server takes. */
  private maxBet(): number {
    return this.balance === null ? BET_MIN : Math.min(Math.floor(this.balance), BET_MAX);
  }
}
