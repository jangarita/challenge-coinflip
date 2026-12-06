import { formatMoney } from './money.ts';

export class BalanceView {
  private readonly value: HTMLSpanElement;

  constructor(host: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'balance';

    this.value = document.createElement('span');
    this.value.className = 'balance__value';
    this.value.textContent = '--';

    const label = document.createElement('span');
    label.className = 'balance__label';
    label.textContent = 'Balance';

    root.append(this.value, label);
    host.append(root);
  }

  update(balance: number | null): void {
    this.value.textContent = balance === null ? '--' : formatMoney(balance);
  }
}
