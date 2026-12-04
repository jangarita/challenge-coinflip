import { SoundBoard } from '../../core/audio.ts';
import { GameClient, type ClientState } from '../../core/client.ts';
import { browserSocketFactory } from '../../core/socket.ts';
import { Stage } from '../../core/stage.ts';
import { BalanceView } from '../../ui/balance.ts';
import { BannerView } from '../../ui/banner.ts';
import { BetView } from '../../ui/bet.ts';
import { FlipButton } from '../../ui/flip.ts';
import { LoadingOverlay, type Milestone } from '../../ui/loading.ts';
import { MuteToggle } from '../../ui/mute.ts';
import { NoticeView } from '../../ui/notice.ts';
import { QuoteView } from '../../ui/quote.ts';
import { StatusView } from '../../ui/status.ts';
import { Coin } from './coin.ts';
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

  // The board makes the sounds and the vibration, and it is muted with one toggle.
  const sounds = new SoundBoard({
    storage: window.localStorage,
    // The browser only lets audio play after a gesture: the first tap anywhere unlocks it.
    gestureTarget: window,
  });

  const stage = await Stage.create(host);
  const playback = new Playback(window.localStorage);
  const coin = new Coin(stage.app, playback);
  stage.app.stage.addChild(coin);
  appMilestones.push('engine');

  const card = new ResultCard(host, sounds);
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
  const balance = new BalanceView(host);
  const status = new StatusView(host);
  // The banner says the game is recovering: the shell stays usable while it is up.
  const banner = new BannerView(host);

  const panel = document.createElement('div');
  panel.className = 'panel';
  host.append(panel);

  // The Notice about a refusal sits above the controls: it is the first thing to read.
  const notice = new NoticeView(panel);

  // A tap on the stage ends the playback in progress. The controls are not the stage.
  host.addEventListener('pointerdown', (event) => {
    if (panel.contains(event.target as Node)) {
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

  const render = (state: ClientState<Contract>): void => {
    loading.update(milestones(state, appMilestones));
    balance.update(state.connection.balance);
    status.update(state.connection);
    banner.update(state.connection);
    notice.update(state.notice);
    bet.update(state.quote.bet, state.connection.balance, state.notice?.correctedBet ?? null);
    quote.update(state.quote);
    flip.update(state.quote.canPlaceRound);
  };

  client.on(render);
  render(client.snapshot);

  client.connect();
}

void boot();
