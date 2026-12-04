/**
 * The milestones of the loading screen.
 *
 * They belong to the app, not to the core: a second game would have its own. The core only
 * says whether the socket is open and whether the Session is ready, and the app turns that
 * into the milestones it knows about.
 */
export type Milestone = 'document' | 'script' | 'engine' | 'socket' | 'welcome';

const LABELS: Record<Milestone, string> = {
  document: 'Loading',
  script: 'Starting',
  engine: 'Warming up',
  socket: 'Connecting',
  welcome: 'Ready',
};

/** The overlay lifts as soon as the Socket is open, so `welcome` is not part of the bar. */
const VISIBLE: Milestone[] = ['document', 'script', 'engine', 'socket'];

export class LoadingOverlay {
  private readonly root: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly label: HTMLParagraphElement;
  private lifted = false;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'loading';

    const bar = document.createElement('div');
    bar.className = 'loading__bar';
    this.fill = document.createElement('div');
    this.fill.className = 'loading__fill';
    bar.append(this.fill);

    this.label = document.createElement('p');
    this.label.className = 'loading__label';

    this.root.append(bar, this.label);
    host.append(this.root);
  }

  update(milestones: Milestone[]): void {
    const done = VISIBLE.filter((milestone) => milestones.includes(milestone)).length;
    this.fill.style.width = `${Math.round((done / VISIBLE.length) * 100)}%`;

    const last = milestones.at(-1);
    this.label.textContent = last ? LABELS[last] : 'Starting';

    // The overlay lifts once and stays lifted: a dropped Socket is not a loading screen.
    this.lifted = this.lifted || milestones.includes('socket');
    this.root.classList.toggle('loading--hidden', this.lifted);
  }

  destroy(): void {
    this.root.remove();
  }
}
