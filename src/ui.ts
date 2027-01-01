// Forms and text on the page. Knows nothing about drawing.

import type { Graphics } from './graphics.ts';
import { readName, readNameAgainstBot, readNames } from './input.ts';
import type { Match, Throw } from './match.ts';
import { hasRelay, inviteLink, readCode } from './net.ts';
import { countMatches, MAX_PLAYERS, MIN_PLAYERS, nextMatch, ranking, type Stage, type Tournament } from './tournament.ts';

interface Actions {
  start(names: [string, string], target: number): void;
  startBot(name: string, target: number): void;
  startTournament(names: string[], target: number): void;
  startNext(): void;
  showStandings(): void;
  create(name: string, target: number): void;
  join(name: string, code: string): void;
  cancel(): void;
  throw(angle: number, velocity: number): void;
  exit(): void;
  again(): void;
  home(): void;
  switchGraphics(): void;
}

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const screens = ['menu', 'setup', 'players-setup', 'standings', 'online', 'waiting', 'game', 'victory', 'ended'].map((id) => get(id));
const nameFields = [get<HTMLInputElement>('name0'), get<HTMLInputElement>('name1')] as const;
const playerCount = get<HTMLSelectElement>('player-count');
// Always all of them, so that a hidden one keeps its name.
const playerFields = Array.from({ length: MAX_PLAYERS }, (_, i) => createPlayerField(i + 1));
const onlineName = get<HTMLInputElement>('online-name');
const code = get<HTMLInputElement>('code');
const inviteLinkField = get<HTMLInputElement>('invite-link');
const leave = get<HTMLDialogElement>('leave');
const help = get<HTMLDialogElement>('help');
// From a change of screen until the next frame: a second Enter would still reach a button of the old screen, or press
// one of the new screen that nobody has seen yet.
let isNewScreen = false;
const throwForm = get<HTMLFormElement>('throw');
const angle = get<HTMLInputElement>('angle');
const velocity = get<HTMLInputElement>('velocity');
// The setup form serves both the bot and two players.
let againstBot = false;

function copyTemplate(id: string): HTMLElement {
  return get<HTMLTemplateElement>(id).content.firstElementChild!.cloneNode(true) as HTMLElement;
}

function createPlayerField(number: number): HTMLInputElement {
  const element = copyTemplate('player');
  const label = element.querySelector('label')!;
  const field = element.querySelector('input')!;
  field.id = label.htmlFor = `player${number}`;
  label.textContent = `Player ${number}`;
  const error = element.querySelector('p')!;
  error.id = `${field.id}-error`;
  field.setAttribute('aria-describedby', error.id);
  get('players').append(element);
  return field;
}

function show(screen: string): void {
  // Its question makes no sense on another screen.
  if (screen !== 'game') leave.close();
  if (get(screen).hidden) {
    isNewScreen = true;
    requestAnimationFrame(() => (isNewScreen = false));
  }
  for (const element of screens) element.hidden = element.id !== screen;
}

// Shows a problem at the field and moves there. An empty problem clears the last one.
function mark(field: HTMLInputElement, problem: string): void {
  get(`${field.id}-error`).textContent = problem;
  field.setAttribute('aria-invalid', String(problem !== ''));
  if (problem !== '') field.focus();
}

// Writes where a slider stands into the number above it, and into what a screen reader says.
function showValue(slider: HTMLInputElement): void {
  const text = `${slider.value}${slider === angle ? '°' : ' m/s'}`;
  get(`${slider.id}-value`).textContent = text;
  slider.ariaValueText = text;
}

// Reads a field. Shows the problem there and returns null if there is one.
function check<T extends object>(field: HTMLInputElement, read: (text: string) => T | string): T | null {
  const result = read(field.value);
  mark(field, typeof result === 'string' ? result : '');
  return typeof result === 'string' ? null : result;
}

export function connect(actions: Actions): void {
  addEventListener('keydown', (event) => {
    if (isNewScreen && event.key === 'Enter') event.preventDefault();
  }, true);
  get('bot').addEventListener('click', () => showSetup(true));
  get('local').addEventListener('click', () => showSetup(false));
  get('play-online').addEventListener('click', showOnline);
  get('tournament').addEventListener('click', showPlayersSetup);
  get('how-to-play').addEventListener('click', () => help.showModal());
  get('graphics').addEventListener('click', actions.switchGraphics);
  // A held Enter key would switch many times a second.
  get('graphics').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.repeat) event.preventDefault();
  });
  get('help-close').addEventListener('click', () => help.close());
  get('setup').addEventListener('submit', (event) => {
    event.preventDefault();
    const target = Number(get<HTMLSelectElement>('target').value);
    if (againstBot) {
      const own = check(nameFields[0], readNameAgainstBot);
      if (own !== null) actions.startBot(own.name, target);
      return;
    }
    // Right first, so that the focus ends at the first wrong field and both show their problem.
    const right = check(nameFields[1], readName);
    const left = check(nameFields[0], readName);
    if (left === null || right === null) return;
    actions.start([left.name, right.name], target);
  });
  for (const id of ['target', 'tournament-target', 'online-target']) {
    const list = get<HTMLSelectElement>(id);
    for (let hits = 1; hits <= 10; hits++) list.add(new Option(String(hits), String(hits), hits === 3, hits === 3));
  }
  for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count++) playerCount.add(new Option(String(count)));
  playerCount.addEventListener('change', showPlayerFields);
  get('players-setup').addEventListener('submit', (event) => {
    event.preventDefault();
    const fields = playerFields.slice(0, Number(playerCount.value));
    const results = readNames(fields.map((field) => field.value));
    // Last first, so that the focus ends at the first wrong field and all show their problem.
    for (let i = fields.length - 1; i >= 0; i--) {
      const result = results[i];
      mark(fields[i], typeof result === 'string' ? result : '');
    }
    const names = results.flatMap((result) => (typeof result === 'string' ? [] : result.name));
    if (names.length < fields.length) return;
    actions.startTournament(names, Number(get<HTMLSelectElement>('tournament-target').value));
  });
  get('start-match').addEventListener('click', actions.startNext);
  get('to-standings').addEventListener('click', actions.showStandings);
  get('create').addEventListener('submit', (event) => {
    event.preventDefault();
    const own = check(onlineName, readName);
    if (own !== null) actions.create(own.name, Number(get<HTMLSelectElement>('online-target').value));
  });
  get('join').addEventListener('submit', (event) => {
    event.preventDefault();
    // Name last, so that the focus ends at the first wrong field and both show their problem.
    const room = check(code, readCode);
    const own = check(onlineName, readName);
    if (room !== null && own !== null) actions.join(own.name, room.code);
  });
  get('cancel').addEventListener('click', actions.cancel);
  get('copy').addEventListener('click', copyInvite);
  // Enter held since Create must not copy, or cancel the game.
  get('waiting').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.repeat) event.preventDefault();
  });
  for (const [slider, next] of [[angle, () => velocity.focus()], [velocity, () => throwForm.requestSubmit()]] as const) {
    slider.addEventListener('input', () => showValue(slider));
    // Browsers differ in what Enter does on a slider, so we do it ourselves. A held Enter must not go on from angle to
    // velocity, or throw, and one that is already stopped belongs to the screen before.
    slider.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      const ignored = event.repeat || event.defaultPrevented;
      event.preventDefault();
      if (!ignored) next();
    });
  }
  // A held Enter key must not press Throw.
  throwForm.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.repeat) event.preventDefault();
  });
  throwForm.addEventListener('submit', (event) => {
    event.preventDefault();
    // The focus stays in the form until the next frame, so a second Enter can still arrive.
    if (throwForm.hidden) return;
    actions.throw(angle.valueAsNumber, velocity.valueAsNumber);
  });
  for (const id of ['exit', 'standings-exit']) get(id).addEventListener('click', actions.exit);
  get('again').addEventListener('click', actions.again);
  for (const id of ['setup-back', 'players-back', 'online-back', 'home', 'ended-home', 'standings-home', 'leave-yes']) {
    get(id).addEventListener('click', actions.home);
  }
  get('leave-no').addEventListener('click', () => leave.close());
}

export function showHome(): void {
  show('menu');
  get('bot').focus();
}

export function showGraphics(graphics: Graphics): void {
  document.body.dataset.graphics = graphics;
  get('graphics').textContent = `Graphics: ${graphics === 'modern' ? 'Modern' : 'Old school'}`;
}

function showSetup(bot: boolean): void {
  againstBot = bot;
  show('setup');
  get('name0-label').textContent = bot ? 'Your name' : 'Left player';
  get('right-player').hidden = bot;
  for (const field of nameFields) mark(field, '');
  nameFields[0].focus();
}

function showPlayersSetup(): void {
  show('players-setup');
  showPlayerFields();
  playerCount.focus();
}

function showPlayerFields(): void {
  const count = Number(playerCount.value);
  playerFields.forEach((field, i) => (field.parentElement!.hidden = i >= count));
  get('match-count').textContent = `${countMatches(count)} matches, plus tiebreaks if needed`;
}

export function showStandings(tournament: Tournament): void {
  const { stages: [main, ...tiebreaks], winner } = tournament;
  const next = nextMatch(tournament);
  show('standings');
  get('standings').classList.toggle('tied', tiebreaks.length > 0);
  get('standings-title').textContent = winner === null ? 'Tournament' : `${winner} wins the tournament`;
  get('main-stage').replaceChildren(createTable(main, `Match ${main.played} of ${main.matches.length} played`));
  get('tiebreaks').hidden = tiebreaks.length === 0;
  // The latest on top, where it can be seen without scrolling.
  get('tiebreaks').replaceChildren(...tiebreaks.map((stage, i) =>
    createTable(stage, `Tiebreak ${i + 1}: match ${stage.played} of ${stage.matches.length} played`)).reverse());
  get('tiebreaks').scrollTop = 0;
  get('next').textContent = next === null ? '' : `Next: ${next[0]} vs ${next[1]}`;
  for (const id of ['start-match', 'standings-exit']) get(id).hidden = winner !== null;
  get('standings-home').hidden = winner === null;
  get(winner === null ? 'start-match' : 'standings-home').focus();
}

function createTable(stage: Stage, title: string): HTMLElement {
  const element = copyTemplate('stage');
  const heading = element.querySelector('h2')!;
  heading.textContent = title;
  const table = element.querySelector('table')!;
  table.ariaLabel = title;
  for (const { name, played, wins } of ranking(stage)) {
    const row = table.tBodies[0].insertRow();
    const header = document.createElement('th');
    header.scope = 'row';
    header.textContent = header.title = name;
    row.append(header);
    for (const number of [played, wins]) row.insertCell().textContent = String(number);
  }
  return element;
}

export function showOnline(): void {
  show('online');
  get('create').hidden = false;
  onlineName.removeAttribute('form');
  showConnecting('');
  get('no-relay').hidden = hasRelay;
  get('online-forms').hidden = !hasRelay;
  (hasRelay ? onlineName : get('online-back')).focus();
}

// An invite link was opened: only joining is offered, so that Create is not pressed by mistake.
export function showInvite(text: string): void {
  showOnline();
  get('create').hidden = true;
  // The name field is outside the forms: this makes Enter in it join.
  onlineName.setAttribute('form', 'join');
  code.value = text;
  check(code, readCode);
}

// Also clears what went wrong before.
export function showConnecting(text = 'Connecting…'): void {
  for (const field of [onlineName, code]) mark(field, '');
  get('online-error').textContent = '';
  get('online-status').textContent = text;
}

export function showOnlineProblem(message: string, aboutCode: boolean): void {
  // The focused Cancel button of the waiting screen is about to disappear.
  const wasWaiting = !get('waiting').hidden;
  show('online');
  get('online-status').textContent = '';
  if (aboutCode) mark(code, message);
  else {
    get('online-error').textContent = message;
    if (wasWaiting) onlineName.focus();
  }
}

export function showWaiting(room: string, note: string): void {
  get('room').textContent = room;
  get('waiting-note').textContent = note;
  inviteLinkField.value = room && inviteLink(room);
  get('copied').textContent = '';
  // No code while a new one is being made, so nothing to send.
  const parts = [get('invite'), get('or-code'), get('copy')];
  if (room === '' && parts.some((part) => part.contains(document.activeElement))) get('cancel').focus();
  for (const part of parts) part.hidden = room === '';
  if (!get('waiting').hidden) return;
  show('waiting');
  get('copy').focus();
}

async function copyInvite(): Promise<void> {
  const text = inviteLinkField.value;
  // Emptied first, so that screen readers hear a second copy too.
  get('copied').textContent = '';
  let copied = true;
  try {
    // Throws also where there is no clipboard.
    await navigator.clipboard.writeText(text);
  } catch {
    copied = false;
  }
  // The code has changed in the meantime.
  if (inviteLinkField.value !== text) return;
  if (!copied) inviteLinkField.select();
  get('copied').textContent = copied ? 'Link copied' : 'Copy the selected link yourself.';
}

export function askToLeave(tournament: boolean): void {
  get('leave-title').textContent = tournament ? 'Leave the tournament?' : 'Leave the match?';
  get('leave-text').textContent = tournament
    ? 'The whole tournament ends, with all its results, and cannot be resumed.'
    : 'It ends for both players and cannot be resumed.';
  leave.showModal();
}

// waiting is the status while this player cannot throw: online, or against the bot.
export function showTurn({ names, target, score, turn, round }: Match, waiting?: string): void {
  show('game');
  get('left-name').textContent = names[0];
  get('right-name').textContent = names[1];
  showScore(score);
  get('first-to').textContent = String(target);
  get('wind').textContent = Math.abs(round.wind).toFixed(1);
  get('arrow').textContent = round.wind < 0 ? '←' : '→';
  get('arrow').ariaLabel = round.wind < 0 ? 'to the left' : 'to the right';
  // The wind is on screen already; only screen readers get it with the turn.
  const spoken = document.createElement('span');
  spoken.className = 'sr-only';
  spoken.textContent = `, wind ${Math.abs(round.wind).toFixed(1)} m/s ${get('arrow').ariaLabel}`;
  get('status').replaceChildren(waiting ?? `${names[turn]}'s turn`, spoken);

  throwForm.dataset.player = String(turn);
  throwForm.hidden = waiting !== undefined;
  if (throwForm.hidden) return;
  throwForm.reset();
  showValue(angle);
  showValue(velocity);
  angle.focus();
}

// Takes the input away while a throw is playing.
export function showThrowing(): void {
  throwForm.hidden = true;
  get('status').textContent = '';
}

function showScore(score: Match['score']): void {
  get('left-score').textContent = String(score[0]);
  get('right-score').textContent = String(score[1]);
}

export function showImpact({ names, score }: Match, { player, point, flight }: Throw): void {
  showScore(score);
  get('status').textContent =
    point !== null ? `${point === player ? 'Hit!' : 'Own goal!'} Point for ${names[point]}`
    : flight.hit === 'building' ? 'Hit a building'
    : 'Missed';
}

export function showVictory({ names, score, winner }: Match, inTournament = false): void {
  const isNew = get('victory').hidden;
  show('victory');
  get('victory').dataset.winner = String(winner);
  showRematch('', !inTournament);
  get('home').hidden = inTournament;
  get('to-standings').hidden = !inTournament;
  get('winner').textContent = `${names[winner!]} wins`;
  get('final').textContent = `${names[0]} ${score[0]} – ${score[1]} ${names[1]}`;
  // Online this runs again when the other player does something; the focus must not move then.
  if (isNew) get(inTournament ? 'to-standings' : 'again').focus();
}

// What the other player is doing about a rematch, if anything.
export function showRematch(text: string, possible: boolean): void {
  get('rematch').textContent = text;
  get('again').hidden = !possible;
}

export function showEnded(reason: string): void {
  show('ended');
  get('ended-text').textContent = reason;
  get('ended-home').focus();
}
