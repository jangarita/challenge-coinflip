import { GameClient, type ClientState } from '../../core/client.ts';
import { browserSocketFactory } from '../../core/socket.ts';
import { Stage } from '../../core/stage.ts';
import { BalanceView } from '../../ui/balance.ts';
import { BetView } from '../../ui/bet.ts';
import { FlipButton } from '../../ui/flip.ts';
import { LoadingOverlay, type Milestone } from '../../ui/loading.ts';
import { QuoteView } from '../../ui/quote.ts';
import { StatusView } from '../../ui/status.ts';
import { Coin } from './coin.ts';
import { PickView } from './pick.ts';
import { CoinFlipPresenter } from './presenter.ts';
import { ResultCard } from './result.ts';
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

  const stage = await Stage.create(host);
  const coin = new Coin(stage.app);
  stage.app.stage.addChild(coin);
  appMilestones.push('engine');

  const card = new ResultCard(host);
  const presenter = new CoinFlipPresenter(coin, card);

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

  const panel = document.createElement('div');
  panel.className = 'panel';
  host.append(panel);

  const bet = new BetView(panel, (value) => client.setBet(value));
  const quote = new QuoteView(panel);
  const pick = new PickView(panel);
  const flip = new FlipButton(panel, () => client.placeRound(pick.value));

  const render = (state: ClientState<Contract>): void => {
    loading.update(milestones(state, appMilestones));
    balance.update(state.connection.balance);
    status.update(state.connection);
    bet.update(state.quote.bet, state.connection.balance);
    quote.update(state.quote);
    flip.update(state.quote.canPlaceRound);
  };

  client.on(render);
  render(client.snapshot);

  client.connect();
}

void boot();
