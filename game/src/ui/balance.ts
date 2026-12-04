export class BalanceView {
  private readonly value: HTMLSpanElement;

  constructor(host: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'balance';

    const label = document.createElement('span');
    label.className = 'balance__label';
    label.textContent = 'Balance';

    this.value = document.createElement('span');
    this.value.className = 'balance__value';
    this.value.textContent = '--';

    root.append(label, this.value);
    host.append(root);
  }

  update(balance: number | null): void {
    this.value.textContent = balance === null ? '--' : balance.toFixed(2);
  }
}
