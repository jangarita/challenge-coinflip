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
import { Coin, COIN_HEIGHT_RATIO, COIN_RADIUS } from './coin.ts';
import coinSheetUrl from './assets/coin_spritesheet.webp';
import { HistoryView } from './history.ts';
import { PickView } from './pick.ts';
import { Playback } from './playback.ts';
import { CoinFlipPresenter } from './presenter.ts';
import { ResultCard } from './result.ts';
import { TurboToggle } from './turbo.ts';
import type { Contract } from './protocol.ts';
import '../../style.css';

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

  // The game is the stage and the controls: one screen, and the History comes after it.
  const game = document.createElement('div');
  game.className = 'game';
  host.append(game);

  const stageElement = document.createElement('div');
  stageElement.className = 'stage';
  // The Result card sits under the coin, so the page needs to know where the coin rests.
  stageElement.style.setProperty('--coin-height', `${COIN_HEIGHT_RATIO * 100}%`);
  stageElement.style.setProperty('--coin-radius', `${COIN_RADIUS}px`);
  game.append(stageElement);

  const panel = document.createElement('div');
  panel.className = 'panel';
  game.append(panel);

  const historyElement = document.createElement('section');
  historyElement.className = 'history';
  host.append(historyElement);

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

  const loading = new LoadingOverlay(host);

  // The Balance and the status float over the game in portrait, and sit at the top of the
  // controls in landscape.
  const hudTop = document.createElement('div');
  hudTop.className = 'hud-top';
  panel.append(hudTop);

  const balance = new BalanceView(hudTop);
  const status = new StatusView(hudTop);
  // The banner says the game is recovering: the shell stays usable while it is up.
  const banner = new BannerView(hudTop);

  // The Balance that does not cover the Bet is said first: it is why the Flip is dead.
  const insufficient = new InsufficientBalanceView(panel);
  // The Notice about a refusal sits above the controls too.
  const notice = new NoticeView(panel);

  // A tap on the stage ends the playback in progress. The controls are not the stage.
  host.addEventListener('pointerdown', (event) => {
    const target = event.target as Node;
    if (panel.contains(target) || historyElement.contains(target)) {
      return;
    }
    client.skipRound();
  });

  // The keyboard reaches the Skip too.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      client.skipRound();
    }
  });

  const bet = new BetView(panel, (value) => client.setBet(value));
  const quote = new QuoteView(panel);
  const pick = new PickView(panel);

  const actions = document.createElement('div');
  actions.className = 'actions';
  panel.append(actions);

  new TurboToggle(actions, playback);
  new MuteToggle(actions, sounds);
  const flip = new FlipButton(actions, () => client.placeRound(pick.value));

  const history = new HistoryView(historyElement);

  const render = (state: ClientState<Contract>): void => {
    loading.update(milestones(state, appMilestones));
    balance.update(state.connection.balance);
    status.update(state.connection);
    banner.update(state.connection);
    notice.update(state.notice);
    insufficient.update(state.quote.outOfBalance, state.connection.balance);
    bet.update(state.quote.bet, state.connection.balance, state.notice?.correctedBet ?? null);
    quote.update(state.quote);
    flip.update(state.quote.canPlaceRound, state.quote.outOfBalance);
    history.update(state.history);
  };

  client.on(render);
  render(client.snapshot);

  client.connect();
}

void boot();
