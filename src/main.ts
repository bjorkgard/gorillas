import { botThrow, playableRound } from './bot.ts';
import { type Graphics, graphicsCookie, isSaved, readGraphics } from './graphics.ts';
import { type Match, nextRound, otherPlayer, rematch, startMatch, takeThrow } from './match.ts';
import { Link } from './net.ts';
import { Online } from './online.ts';
import { modern } from './render/modern/index.ts';
import { old } from './render/old.ts';
import { GameScene } from './render/scene.ts';
import { launch, type Player } from './sim.ts';
import { nextMatch, recordWin, startTournament, type Tournament } from './tournament.ts';
import * as ui from './ui.ts';

const newSeed = () => Math.floor(Math.random() * 2 ** 32);
const newRound = () => playableRound(newSeed()).round;

// A browser may refuse cookies with an error. Then the choice lasts until the page closes.
function readCookies(): string {
  try {
    return document.cookie;
  } catch {
    return '';
  }
}

function saveGraphics(): void {
  try {
    document.cookie = graphicsCookie(graphics);
  } catch {}
}

// Falls back to Old school, and says so in `graphics`, where Modern cannot start.
function createScene(): GameScene {
  try {
    return new GameScene(document.getElementById('marker')!, graphics === 'modern' ? modern : old);
  } catch (error) {
    if (graphics === 'modern') {
      console.error(error);
      graphics = 'old';
      return createScene();
    }
    document.body.replaceChildren(
      'This game needs WebGL, which this browser does not support or has turned off.', document.getElementById('version')!);
    throw error;
  }
}

const cookies = readCookies();
// The look on screen.
let graphics: Graphics = readGraphics(cookies);
// Again at each visit, so that it does not run out for a player who returns.
if (isSaved(cookies)) saveGraphics();
let scene = createScene();
// Online this is a copy: the match as the page shows it.
let match: Match | null = null;

// --- On one computer: two players, the bot, or a tournament

const BOT: Player = 1;
const AIMING_TIME = 1000;

let againstBot = false;
// How often the bot has missed in this round.
let misses = 0;
let aiming: ReturnType<typeof setTimeout> | undefined;
// Set from its start until the players leave it.
let tournament: Tournament | null = null;

function begin(next: Match): void {
  clearTimeout(aiming);
  match = next;
  misses = 0;
  scene.show(match.round);
  takeTurn(match);
}

function takeTurn(match: Match): void {
  if (!againstBot || match.turn !== BOT) return ui.showTurn(match);
  ui.showTurn(match, 'Bot is aiming…');
  aiming = setTimeout(() => {
    const { angle, speed } = botThrow(match.round, BOT, misses, Math.random);
    throwHere(match, angle, speed);
  }, AIMING_TIME);
}

function startNext(): void {
  begin(startMatch(nextMatch(tournament!)!, tournament!.target, newRound()));
}

function throwHere(match: Match, angle: number, velocity: number): void {
  const thrown = takeThrow(match, launch(match.turn, angle, velocity));
  ui.showThrowing();
  scene.play(thrown, () => ui.showImpact(match, thrown), () => {
    if (match.winner !== null) {
      if (tournament !== null) recordWin(tournament, match.winner);
      scene.celebrate(match.winner);
      ui.showVictory(match, tournament !== null);
      return;
    }
    if (match.roundOver) {
      nextRound(match, newRound());
      misses = 0;
      scene.show(match.round);
    } else if (thrown.player === BOT) misses++;
    takeTurn(match);
  });
}

// --- Online

// Set from the first attempt to connect until the player leaves.
let link: Link | null = null;
// Set while the other player is there.
let online: Online | null = null;
let animating = false;

function connect(name: string, target?: number, joinCode?: string): void {
  // A second click.
  if (link !== null) return;
  ui.showConnecting();
  const own = new Link({
    waiting(code, note) {
      online = null;
      ui.showWaiting(code, note);
    },
    ready: () => (online = new Online(own, joinCode === undefined ? 0 : 1, name, target, newSeed, showOnlineMatch)),
    message: (text) => online?.receive(text),
    lost: () => online?.lost(),
    failed: backToOnline,
  }, joinCode);
  link = own;
}

function backToOnline(message: string, aboutCode = false): void {
  online = link = null;
  ui.showOnlineProblem(message, aboutCode);
}

// Shows what is next in the queue, or what the player can do now.
function showOnlineMatch(): void {
  const game = online!;
  if (game.match === null) {
    if (game.end === null) return;
    if (game.me === 1) return backToOnline(game.end);
    link!.setNote(game.end);
    online = null;
    return;
  }
  link!.playing();
  if (game.end !== null && !game.decided) {
    animating = false;
    if (match !== null) scene.show(match.round);
    ui.showEnded(game.end);
    return;
  }
  if (animating) return;

  const step = game.queue[0];
  if (step === undefined) {
    if (!game.decided) ui.showTurn(match!, game.open ? undefined : `Waiting for ${game.other}`);
    else showOnlineVictory(game, match!);
    return;
  }
  match = step.match;
  if (step.thrown !== null) {
    const { match, thrown } = step;
    animating = true;
    ui.showThrowing();
    scene.play(thrown, () => ui.showImpact(match, thrown), () => {
      animating = false;
      game.queue.shift();
      showOnlineMatch();
    });
    return;
  }
  game.queue.shift();
  scene.show(match.round);
  // Names, score and wind, also if a throw follows at once.
  if (game.queue.length > 0) ui.showTurn(match, `Waiting for ${game.other}`);
  showOnlineMatch();
}

function showOnlineVictory({ me, other, end, wantsRematch }: Online, match: Match): void {
  scene.celebrate(match.winner!);
  ui.showVictory(match);
  if (end !== null) {
    ui.showRematch(`${end} To play again, start a new game from the home screen.`, false);
    document.getElementById('home')!.focus();
  }
  else if (wantsRematch[me]) ui.showRematch(`Waiting for ${other}`, true);
  else if (wantsRematch[otherPlayer(me)]) ui.showRematch(`${other} wants to play again`, true);
}

// Only for the start page: the new scene knows nothing of a match.
function switchGraphics(): void {
  const wanted = graphics === 'modern' ? 'old' : 'modern';
  graphics = wanted;
  scene.dispose();
  scene = createScene();
  if (graphics === wanted) saveGraphics();
  ui.showGraphics(graphics);
}

function goHome(): void {
  online?.leave();
  link?.close();
  online = link = tournament = null;
  animating = againstBot = false;
  clearTimeout(aiming);
  scene.showHome(); // also stops a throw that is still playing
  ui.showHome();
}

setInterval(() => {
  link?.tick();
  online?.tick();
}, 1000);
addEventListener('beforeunload', (event) => {
  const playingOnline = online?.match && online.match.winner === null && online.end === null;
  if (playingOnline || tournament?.winner === null) event.preventDefault();
});
// Says goodbye. The browser may also keep this page and show it again later.
addEventListener('pagehide', () => {
  if (link !== null) goHome();
});

ui.connect({
  start: (names, target) => begin(startMatch(names, target, newRound())),
  startBot(name, target) {
    againstBot = true;
    begin(startMatch([name, 'Bot'], target, newRound()));
  },
  startTournament(names, target) {
    tournament = startTournament(names, target);
    ui.showStandings(tournament);
  },
  startNext,
  showStandings() {
    scene.show(match!.round); // the last city, without the victory
    ui.showStandings(tournament!);
  },
  create: (name, target) => connect(name, target),
  join: (name, code) => connect(name, undefined, code),
  cancel() {
    goHome();
    ui.showOnline();
  },
  throw: (angle, velocity) => (online !== null ? online.throw(angle, velocity) : throwHere(match!, angle, velocity)),
  exit: () => (online !== null || tournament !== null ? ui.askToLeave(tournament !== null) : goHome()),
  again: () => (online !== null ? online.again() : begin(rematch(match!, newRound()))),
  home: goHome,
  switchGraphics,
});
ui.showGraphics(graphics);
ui.showHome();

// An invite link. Its code leaves the address, so that a reload does not try an old game again.
const address = new URL(location.href);
const invited = address.searchParams.get('join');
if (invited !== null) {
  address.searchParams.delete('join');
  history.replaceState(null, '', address);
  ui.showInvite(invited);
}
