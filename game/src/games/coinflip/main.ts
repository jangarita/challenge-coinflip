import { Assets, Texture } from 'pixi.js';
import { SoundBoard } from '../../core/audio.ts';
import { GameClient, type ClientState } from '../../core/client.ts';
import { browserSocketFactory } from '../../core/socket.ts';
import { Stage } from '../../core/stage.ts';
import { BalanceView } from '../../ui/balance.ts';
import { BannerView } from '../../ui/banner.ts';
import { BetView } from '../../ui/bet.ts';
import { FlipButton } from '../../ui/flip.ts';
import { InsufficientBalanceView } from '../../ui/insufficient.ts';
import { LoadingOverlay, type Milestone } from '../../ui/loading.ts';
import { MuteToggle } from '../../ui/mute.ts';
import { NoticeView } from '../../ui/notice.ts';
import { QuoteView } from '../../ui/quote.ts';
import { StatusView } from '../../ui/status.ts';
import { Coin } from './coin.ts';
import coinSheetUrl from './assets/coin_spritesheet.webp';
import { HistoryView } from './history.ts';
import { PickView } from './pick.ts';
import { Playback } from './playback.ts';
import { CoinFlipPresenter } from './presenter.ts';
import { ResultCard } from './result.ts';
import { TurboToggle } from './turbo.ts';
import type { Contract } from './protocol.ts';
import '../../style.css';

const HISTORY_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>';

function gameUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/games/coinflip`;
}

function userId(): string {
  return new URLSearchParams(window.location.search).get('userId') ?? 'player';
}

/** The milestones the app knows about, plus the two the core reports. */
function milestones(state: ClientState<Contract>, appMilestones: Milestone[]): Milestone[] {
  const known: Milestone[] = [...appMilestones];
  if (state.connection.socket === 'open') {
    known.push('socket');
  }
  if (state.connection.state === 'ready') {
    known.push('welcome');
  }
  return known;
}

/**
 * The composition root of the coin flip.
 *
 * Every game has its own: it boots the stage, creates the client with its own contract and
 * its own endpoint, and wires the views it needs. A second game adds a folder like this one
 * and changes nothing here.
 */
async function boot(): Promise<void> {
  const host = document.querySelector<HTMLElement>('#app');
  if (!host) {
    throw new Error('missing #app');
  }

  const appMilestones: Milestone[] = ['document', 'script'];

  // The overlay is the first thing on the page. It used to be built after the engine and
  // the coin sheet were ready, which meant the player looked at an empty screen for the
  // whole of the first load and then saw a bar that jumped from half to full.
  const loading = new LoadingOverlay(host);
  loading.update(appMilestones);

  const topbar = document.createElement('header');
  topbar.className = 'topbar';

  const stageElement = document.createElement('div');
  stageElement.className = 'stage';

  const panel = document.createElement('section');
  panel.className = 'panel';

  const historyBackdrop = document.createElement('div');
  historyBackdrop.className = 'history-backdrop';

  const historyElement = document.createElement('section');
  historyElement.className = 'history';
  historyElement.setAttribute('aria-label', 'Recent rounds');

  host.append(topbar, stageElement, panel, historyBackdrop, historyElement);

  const brand = document.createElement('div');
  brand.className = 'brand';
  brand.innerHTML =
    '<span class="brand__name">DRAFTEA</span><span class="brand__tag">COIN FLIP</span>';
  stageElement.append(brand);

  // The board makes the sounds and the vibration, and it is muted with one toggle.
  const sounds = new SoundBoard({
    storage: window.localStorage,
    // The browser only lets audio play after a gesture: the first tap anywhere unlocks it.
    gestureTarget: window,
  });

  const [stage, coinSheet] = await Promise.all([
    Stage.create(stageElement),
    Assets.load<Texture>(coinSheetUrl),
  ]);
  const playback = new Playback(window.localStorage);
  const coin = new Coin(stage.app, playback, coinSheet);
  stage.app.stage.addChild(coin);
  appMilestones.push('engine');
  // The engine is ready: the bar says so before the Socket opens, so the last step the
  // player waits for is the one the server is in charge of.
  loading.update(appMilestones);

  const balance = new BalanceView(stageElement);
  // The banner says the game is recovering: the shell stays usable while it is up.
  const banner = new BannerView(stageElement);
  const card = new ResultCard(stageElement, sounds);
  const presenter = new CoinFlipPresenter(coin, card, playback, sounds);

  const client = new GameClient<Contract>({
    baseUrl: gameUrl(),
    sessionKey: 'coinflip.sessionId',
    socketFactory: browserSocketFactory,
    presenter,
    storage: window.sessionStorage,
    userId: userId(),
  });

  const status = new StatusView(topbar);
  const topbarActions = document.createElement('div');
  topbarActions.className = 'topbar__actions';
  topbar.append(topbarActions);

  let historyOpen = false;
  const setHistoryOpen = (open: boolean): void => {
    historyOpen = open;
    historyElement.classList.toggle('history--open', open);
    historyBackdrop.classList.toggle('history-backdrop--open', open);
    historyButton.setAttribute('aria-expanded', String(open));
  };

  const historyButton = document.createElement('button');
  historyButton.type = 'button';
  historyButton.className = 'icon-btn icon-btn--history';
  historyButton.setAttribute('aria-label', 'Open round history');
  historyButton.setAttribute('aria-expanded', 'false');
  historyButton.innerHTML = `${HISTORY_ICON}<span>History</span>`;
  historyButton.addEventListener('click', () => setHistoryOpen(!historyOpen));
  topbarActions.append(historyButton);

  new TurboToggle(topbarActions, playback);
  new MuteToggle(topbarActions, sounds);

  historyBackdrop.addEventListener('click', () => setHistoryOpen(false));

  // The Balance that does not cover the Bet is said first: it is why the Flip is dead.
  const insufficient = new InsufficientBalanceView(panel);
  // The Notice about a refusal sits above the controls too.
  const notice = new NoticeView(panel);

  const quote = new QuoteView(panel);
  const pick = new PickView(panel);
  const bet = new BetView(panel, (value) => client.setBet(value));
  const flip = new FlipButton(panel, () => client.placeRound(pick.value));

  const history = new HistoryView(historyElement, () => setHistoryOpen(false));

  // A tap on the stage ends the playback in progress. The controls and drawer are not the stage.
  stageElement.addEventListener('pointerdown', () => {
    client.skipRound();
  });

  // Escape closes the mobile history drawer first, or skips the playback in progress.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') {
      return;
    }
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    client.skipRound();
  });

  const render = (state: ClientState<Contract>): void => {
    loading.update(milestones(state, appMilestones));
    balance.update(state.connection.balance);
    status.update(state.connection);
    banner.update(state.connection);
    notice.update(state.notice);
    insufficient.update(state.quote.outOfBalance, state.connection.balance);
    bet.update(state.quote.bet, state.connection.balance, state.notice?.correctedBet ?? null);
    quote.update(state.quote);
    pick.updateMultiplier(state.quote.quote?.multiplier ?? null);
    flip.update(state.quote.canPlaceRound, state.quote.outOfBalance);
    history.update(state.history);
  };

  client.on(render);
  render(client.snapshot);

  client.connect();
}

void boot();
