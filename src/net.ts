/// <reference types="vite/client" />
// Messages between the two online players, and the connection to the relay that passes them on.

import { readName } from './input.ts';
import { isPossible, type Match, MAX_SPEED } from './match.ts';
import { type Building, HEIGHT, launch, type Player, type Round, type Standing, WIDTH } from './sim.ts';

// Raise this when messages or the rules in sim.ts and match.ts change: both players must calculate the same.
export const VERSION = 1;

// --- Messages

// The part of a match that a throw changes.
export type State = Pick<Match, 'turn' | 'score' | 'roundOver' | 'winner' | 'round'>;

export type Message =
  // Only the host says how many hits win.
  | { type: 'hello'; version: number; name: string; target?: number }
  | { type: 'round'; seed: number }
  | { type: 'throw'; number: number; angle: number; speed: number; vx: number; vy: number }
  | { type: 'check'; number: number; sum: number }
  | { type: 'state'; number: number; state: State }
  // invalid: the sender could not accept a message and has ended the match.
  | { type: 'again' | 'alive' | 'bye' | 'invalid' };

// Key order matters: the checksum is taken from the text.
export const stateOf = ({ turn, score, roundOver, winner, round }: Match): State => ({ turn, score, roundOver, winner, round });

// The grid becomes one bit per cell, as base64.
function packGrid(solid: Uint8Array): string {
  const bytes = new Uint8Array(solid.length / 8);
  solid.forEach((cell, i) => (bytes[i >> 3] |= cell << (i & 7)));
  return btoa(String.fromCharCode(...bytes));
}

const write = (value: object) => JSON.stringify(value, (_, part) => (part instanceof Uint8Array ? packGrid(part) : part));

export const writeMessage = (message: Message): string => write(message);

// FNV-1a over the packed state.
export function checksum(match: Match): number {
  let sum = 0x811c9dc5;
  for (const character of write(stateOf(match))) sum = Math.imul(sum ^ character.charCodeAt(0), 0x01000193);
  return sum >>> 0;
}

function demand(ok: boolean): asserts ok {
  if (!ok) throw new Error('Not a valid message');
}

// Both are false for anything that is not a number, NaN included.
const isBetween = (value: unknown, min: number, max: number) => typeof value === 'number' && value >= min && value <= max;
const isWhole = (value: unknown, min: number, max: number) => Number.isInteger(value) && isBetween(value, min, max);

function readGrid(text: unknown): Uint8Array {
  const length = (WIDTH * HEIGHT) / 8;
  demand(typeof text === 'string' && text.length === 4 * Math.ceil(length / 3));
  const bytes = atob(text); // throws if it is not base64
  demand(bytes.length === length);
  return Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => (bytes.charCodeAt(i >> 3) >> (i & 7)) & 1);
}

// Builds new objects, so nothing unknown gets in and the key order is that of createRound.
function readRound({ solid, buildings, gorillas, flag, wind }: any): Round {
  let end = 0;
  const row = Array.from(buildings, ({ x, width, height }: any): Building => {
    demand(x === end && isWhole(width, 20, 36) && isWhole(height, 30, HEIGHT));
    end += width;
    return { x, width, height };
  });
  demand(end === WIDTH);
  // Everyone stands in the middle of a building, on its roof or lower.
  const standing = ({ x, y }: any): Standing => {
    demand(row.some((b) => x === b.x + b.width / 2 && isWhole(y, 0, b.height)));
    return { x, y };
  };
  demand(gorillas.length === 2 && gorillas[0].x < gorillas[1].x && isBetween(wind, -15, 15));
  return {
    solid: readGrid(solid),
    buildings: row,
    gorillas: [standing(gorillas[0]), standing(gorillas[1])],
    flag: standing(flag),
    wind,
  };
}

function readState({ turn, score, roundOver, winner, round }: any): State {
  demand(isWhole(turn, 0, 1) && typeof roundOver === 'boolean' && (winner === null || isWhole(winner, 0, 1)));
  demand(Array.isArray(score) && score.length === 2 && score.every((points) => isWhole(points, 0, 10)));
  return { turn, score: [score[0], score[1]], roundOver, winner, round: readRound(round) };
}

// Turns text from the other player into a message. Returns null if anything in it is wrong.
export function readMessage(text: string, from: Player): Message | { type: 'other version' } | null {
  try {
    const { type, ...rest } = JSON.parse(text);
    switch (type) {
      case 'hello': {
        const { version, name, target } = rest;
        // First, because other versions may greet differently.
        if (version !== VERSION) return { type: 'other version' };
        const read = typeof name === 'string' ? readName(name) : '';
        demand(typeof read === 'object' && read.name === name);
        if (from === 1) return { type, version, name };
        demand(isWhole(target, 1, 10));
        return { type, version, name, target };
      }
      case 'round':
        demand(isWhole(rest.seed, 0, Number.MAX_SAFE_INTEGER));
        return { type, seed: rest.seed };
      case 'throw': {
        const { number, angle, speed, vx, vy } = rest;
        demand(isWhole(number, 1, Number.MAX_SAFE_INTEGER) && isBetween(angle, 0, 90) && isBetween(speed, 1, MAX_SPEED));
        // Math.sin and Math.cos may differ a little between browsers.
        const own = launch(from, angle, speed);
        demand(isBetween(vx, own.vx - 0.001, own.vx + 0.001) && isBetween(vy, own.vy - 0.001, own.vy + 0.001));
        demand(isPossible({ vx, vy }));
        return { type, number, angle, speed, vx, vy };
      }
      case 'check':
        demand(isWhole(rest.number, 1, Number.MAX_SAFE_INTEGER) && isWhole(rest.sum, 0, 2 ** 32 - 1));
        return { type, number: rest.number, sum: rest.sum };
      case 'state':
        demand(isWhole(rest.number, 1, Number.MAX_SAFE_INTEGER));
        return { type, number: rest.number, state: readState(rest.state) };
      case 'again': case 'alive': case 'bye': case 'invalid':
        return { type };
    }
    return null;
  } catch {
    return null;
  }
}

// --- The relay

const RELAY: string = import.meta.env?.VITE_RELAY ?? '';
export const hasRelay = /^wss?:\/\/[^/\s]+$/.test(RELAY);

// The relay also serves the game, at the same address.
export const inviteLink = (code: string, relay = RELAY) => `${relay.replace(/^ws/, 'http')}/?join=${code}`;

// Without characters that look alike. The relay accepts no others.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => ALPHABET[n % ALPHABET.length]).join('');

export function readCode(text: string): { code: string } | string {
  const code = text.trim().toUpperCase();
  return code.length === 5 && [...code].every((character) => ALPHABET.includes(character))
    ? { code }
    : '5 letters and digits, without I, L, O, 0 and 1';
}

// Milliseconds.
const LIMIT = 15_000; // to get connected, and for a player who has joined to start
const RETRY = 5_000; // between two attempts, so at most 12 a minute; the relay allows 30
const PING = 30_000;

const UNREACHABLE = 'The relay could not be reached. Check your internet connection and try again.';

export interface LinkEvents {
  // Host: others can join with this code. The note says what happened, if anything.
  // An empty code: the old one is gone and a new one is being made.
  waiting(code: string, note: string): void;
  // The other player is there.
  ready(): void;
  message(text: string): void;
  // The connection ended during a match.
  lost(): void;
  // The connection ended before a match. aboutCode: another code may help.
  failed(message: string, aboutCode: boolean): void;
}

// One player's place in a room of the relay. Without a code it is the host and makes one.
// Until the match starts, the host keeps the room open and repairs its connection.
export class Link {
  readonly #events: LinkEvents;
  readonly #isHost: boolean;
  #code: string;
  #phase: 'connecting' | 'retrying' | 'waiting' | 'joined' | 'playing' | 'closed' = 'connecting';
  #socket: WebSocket | null = null;
  // Nobody has seen this code yet, or any code at all.
  #fresh = true;
  #shown = false;
  // Start of the time limit, of the last attempt, and of the last ping.
  #since = performance.now();
  #tried = 0;
  #pinged = 0;
  #answered = false;
  #note = '';

  constructor(events: LinkEvents, code?: string) {
    this.#events = events;
    this.#isHost = code === undefined;
    this.#code = code ?? newCode();
    this.#connect();
  }

  send(text: string): void {
    // Only a socket that is still connecting (0) throws.
    if (this.#socket?.readyState !== 0) this.#socket?.send(text);
  }

  // After this, nothing that is still on its way reaches the game.
  close(): void {
    this.#phase = 'closed';
    this.#hangUp();
  }

  // The match has started: from now on a broken connection is final.
  playing(): void {
    if (this.#phase !== 'closed') this.#phase = 'playing';
  }

  // Host: the player who joined cannot play. The note is shown when they have left.
  setNote(note: string): void {
    this.#note = note;
  }

  // Call this about every second. Hidden tabs do so far less often, so only the clock counts.
  tick(): void {
    const now = performance.now();
    const expired = now - this.#since >= LIMIT;
    if (this.#phase === 'connecting' && expired && now - this.#tried >= RETRY) this.#attemptFailed(this.#shown);
    else if (this.#phase === 'joined' && expired) {
      if (!this.#isHost) return this.#fail('The other player does not answer. Ask for a new code and try again.');
      this.#renew('The player who joined did not answer. Making a new code…');
      this.#note = 'The player who joined did not answer, so this is a new code. Send it to the other player.';
      this.#retry();
    } else if (this.#phase === 'retrying') this.#retry();
    else if (this.#phase === 'waiting' && now - this.#pinged >= PING) {
      if (this.#answered) this.#ping();
      else this.#dropped();
    }
  }

  #connect(): void {
    this.#phase = 'connecting';
    this.#tried = performance.now();
    const socket = new WebSocket(`${RELAY}/room/${this.#code}?role=${this.#isHost ? 'host' : 'guest'}`);
    this.#socket = socket;
    // The relay opens a connection before it refuses it, so only an answer proves that the host is in.
    socket.onopen = () => { if (socket === this.#socket && this.#isHost) this.#ping(); };
    socket.onmessage = ({ data }) => { if (socket === this.#socket) this.#receive(String(data)); };
    socket.onclose = ({ code }) => { if (socket === this.#socket) this.#closed(code); };
  }

  #hangUp(): void {
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
  }

  #ping(): void {
    this.#pinged = performance.now();
    this.#answered = false;
    this.send('ping');
  }

  #receive(text: string): void {
    if (text === 'pong') {
      this.#answered = true;
      if (this.#phase === 'connecting') this.#wait();
    } else if (text === '{"relay":"ready"}') {
      this.#phase = 'joined';
      if (this.#isHost) this.#since = performance.now();
      this.#events.ready();
    } else if (text === '{"relay":"left"}') {
      if (this.#phase === 'playing') this.#lost();
      else if (!this.#isHost) this.#fail('The other player has left. Ask for a new code and try again.');
      else if (this.#phase === 'joined') {
        this.#note ||= 'The player who joined has left again.';
        this.#wait();
      }
    } else if (this.#phase === 'joined' || this.#phase === 'playing') this.#events.message(text);
  }

  #closed(code: number): void {
    if (this.#phase === 'playing') return this.#lost();
    if (code === 4029) return this.#fail('Too many connections from your network. Wait a minute and try again.');
    if (!this.#isHost) {
      if (code === 4003) return this.#fail('This game already has two players. Ask for a new code.', true);
      if (code === 4004) return this.#fail('No game has this code. Check it with the other player.', true);
      return this.#fail(UNREACHABLE);
    }
    if (this.#phase !== 'connecting') return this.#dropped();
    // In use: by someone else, or by our own old connection that the relay still holds.
    if (code === 4001) this.#renew();
    this.#attemptFailed(code === 4001 || this.#shown);
  }

  #lost(): void {
    this.close();
    this.#events.lost();
  }

  #fail(message: string, aboutCode = false): void {
    this.close();
    this.#events.failed(message, aboutCode);
  }

  #wait(): void {
    this.#phase = 'waiting';
    this.#fresh = false;
    this.#shown = true;
    this.#events.waiting(this.#code, this.#note);
    this.#note = '';
  }

  // The waiting host has lost the relay. Try the same code first.
  #dropped(): void {
    this.#since = performance.now();
    this.#events.waiting(this.#code, 'The connection was lost. Trying again…');
    this.#retry();
  }

  // The very first attempt is not repeated, so that the player hears about it at once.
  #attemptFailed(again: boolean): void {
    const tooLate = this.#tried + RETRY - this.#since >= LIMIT;
    if (!again || (tooLate && this.#fresh)) return this.#fail(UNREACHABLE);
    if (tooLate) this.#renew();
    this.#retry();
  }

  #renew(notice = 'The connection was lost. Making a new code…'): void {
    this.#code = newCode();
    // Not a fresh start of the time limit if nobody knew the old code, or a relay that always refuses is tried for ever.
    if (this.#fresh) return;
    this.#fresh = true;
    this.#since = performance.now();
    this.#note = 'The connection was lost, so this is a new code. Send it to the other player.';
    // The old code must not stay on screen. Nothing to show until the relay has let us in with the new one.
    this.#events.waiting('', notice);
  }

  #retry(): void {
    this.#hangUp();
    this.#phase = 'retrying';
    if (performance.now() - this.#tried >= RETRY) this.#connect();
  }
}
