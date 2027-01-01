// The protocol between the two online players. Knows nothing about the page or the relay.
// The match here runs ahead of the picture: the page shows only what is in `queue`.

import { playableRound } from './bot.ts';
import { type Match, nextRound, otherPlayer, rematch, startMatch, takeThrow, type Throw } from './match.ts';
import { checksum, type Message, readMessage, type State, stateOf, VERSION, writeMessage } from './net.ts';
import { createRound, launch, type Player, type Round, type Velocity } from './sim.ts';

// Milliseconds.
const SILENCE = 90_000;
const SIGN_OF_LIFE = 20_000;

const MISFIT = 'The two games no longer fit together, so the match has stopped. Reload the page on both computers before you play again.';
const STRANGER = 'The player who joined could not be understood and probably has another version of the game.';

export interface Wire {
  send(text: string): void;
  close(): void;
}

// The match as it was at that moment, after the throw if there is one.
export interface Step {
  match: Match;
  thrown: Throw | null;
}

export class Online {
  // The host is player 0.
  readonly me: Player;
  // Name of the other player.
  other = 'The other player';
  match: Match | null = null;
  // What the page still has to show. It removes a step when that has been shown.
  readonly queue: Step[] = [];
  readonly wantsRematch: [boolean, boolean] = [false, false];
  // Why it is over, in words for the player.
  end: string | null = null;

  readonly #wire: Wire;
  readonly #name: string;
  #target: number | undefined;
  #names: [string, string] | null = null;
  readonly #newSeed: () => number;
  readonly #changed: () => void;
  // Number of the last throw, and the checksum and the score that belong to it.
  #throws = 0;
  #sum = 0;
  #scoreBefore: [number, number] = [0, 0];
  // waiting: for the other checksum. differs: the host's state is on its way to the guest, or the answer to it.
  #sync: 'settled' | 'waiting' | 'differs' = 'settled';
  #heard = performance.now();
  #signed = performance.now();

  // Create it when the other player is there. Only the host gives the hits to win.
  // changed is called whenever the page has to look again.
  constructor(wire: Wire, me: Player, name: string, target: number | undefined, newSeed: () => number, changed: () => void) {
    this.#wire = wire;
    this.me = me;
    this.#name = name;
    this.#target = target;
    this.#newSeed = newSeed;
    this.#changed = changed;
    this.#send({ type: 'hello', version: VERSION, name, target });
  }

  // This player may throw now.
  get open(): boolean {
    const { match } = this;
    return match !== null && this.end === null && this.queue.length === 0 && this.#sync === 'settled'
      && !match.roundOver && match.turn === this.me;
  }

  // The match has a winner and both sides know it, or can no longer ask each other.
  get decided(): boolean {
    return this.match !== null && this.match.winner !== null && this.#sync === 'settled';
  }

  throw(angle: number, speed: number): void {
    if (!this.open) return;
    const { vx, vy } = launch(this.me, angle, speed);
    this.#send({ type: 'throw', number: this.#throws + 1, angle, speed, vx, vy });
    this.#take({ vx, vy });
    this.#changed();
  }

  again(): void {
    if (!this.decided || this.end !== null || this.wantsRematch[this.me]) return;
    this.wantsRematch[this.me] = true;
    this.#send({ type: 'again' });
    if (this.me === 0 && this.#bothWantRematch) this.#deal();
    this.#changed();
  }

  leave(): void {
    if (this.end !== null) return;
    this.#send({ type: 'bye' });
    this.end = 'You left the game.';
    this.#wire.close();
  }

  // The connection has ended.
  lost(): void {
    if (this.end !== null) return;
    const other = this.#names === null ? 'the other player' : this.other;
    this.#finish(`The connection to ${other} was lost.`);
    this.#changed();
  }

  // Call this about every second. Hidden tabs do so far less often, so only the clock counts.
  tick(): void {
    if (this.end !== null) return;
    const now = performance.now();
    if (now - this.#heard >= SILENCE) return this.lost();
    if (now - this.#signed < SIGN_OF_LIFE) return;
    this.#signed = now;
    this.#send({ type: 'alive' });
  }

  receive(text: string): void {
    if (this.end !== null) return;
    this.#heard = performance.now();
    const message = readMessage(text, otherPlayer(this.me));
    // Nothing changes for the page, and the player may be typing.
    if (message?.type === 'alive') return;
    if (message === null || !this.#accept(message)) {
      this.#send({ type: 'invalid' });
      this.#finish(this.#misfit, false);
    }
    this.#changed();
  }

  #send(message: Message): void {
    this.#wire.send(writeMessage(message));
  }

  // Before the match only the guest can have sent something wrong to the host.
  get #misfit(): string {
    return this.me === 0 && this.match === null ? STRANGER : MISFIT;
  }

  // trusted: a victory that only misses the other side's confirmation counts.
  #finish(reason: string, trusted = true): void {
    this.end = reason;
    const confirmed = this.#sync === 'settled' || (trusted && (this.me === 0 || this.#sync === 'waiting'));
    if (confirmed && this.match !== null && this.match.winner !== null) this.#sync = 'settled';
    else this.queue.length = 0;
    // Before the match the host's connection stays open, for the next guest.
    if (this.match !== null || this.me === 1) this.#wire.close();
  }

  // Returns false if the message does not belong here.
  #accept(message: NonNullable<ReturnType<typeof readMessage>>): boolean {
    const { match, me } = this;
    switch (message.type) {
      case 'hello':
        if (this.#names !== null) return false;
        this.other = message.name;
        this.#names = me === 0 ? [this.#name, message.name] : [message.name, this.#name];
        this.#target ??= message.target;
        if (me === 0) this.#deal();
        return true;
      case 'other version':
        if (this.#names !== null) return false;
        this.#finish('The other player has a different version of the game. Both need the same version: use the same file, or reload the page.');
        return true;
      case 'bye':
        this.#finish(`${this.other} left the game.`);
        return true;
      case 'invalid':
        this.#finish(this.#misfit, false);
        return true;
      case 'round':
        if (me === 0 || this.#names === null || this.#sync !== 'settled') return false;
        if (match !== null && !(match.winner === null ? match.roundOver : this.#bothWantRematch)) return false;
        this.#begin(createRound(message.seed));
        return true;
      case 'throw':
        if (match === null || this.#sync !== 'settled' || match.roundOver || match.turn === me) return false;
        if (message.number !== this.#throws + 1) return false;
        this.#take(message);
        return true;
      case 'check':
        if (this.#sync === 'settled' || message.number !== this.#throws) return false;
        if (message.sum === this.#sum) this.#settle();
        // The host compares once more, after the guest has taken over its state.
        else if (this.#sync === 'differs') return false;
        else {
          this.#sync = 'differs';
          if (me === 0) this.#send({ type: 'state', number: this.#throws, state: stateOf(match!) });
        }
        return true;
      case 'state':
        if (me === 0 || this.#sync !== 'differs' || message.number !== this.#throws || !this.#follows(message.state)) return false;
        Object.assign(match!, message.state);
        this.#show(null);
        this.#sendChecksum();
        this.#settle();
        return true;
      case 'again':
        if (!this.decided || this.wantsRematch[otherPlayer(me)]) return false;
        this.wantsRematch[otherPlayer(me)] = true;
        if (me === 0 && this.#bothWantRematch) this.#deal();
        return true;
    }
    return false;
  }

  get #bothWantRematch(): boolean {
    return this.wantsRematch[0] && this.wantsRematch[1];
  }

  // Both sides know the last throw, so only its result can be in dispute.
  #follows({ turn, score, roundOver, winner }: State): boolean {
    const [left, right] = score.map((points, i) => points - this.#scoreBefore[i]);
    const scored = (left === 1 && right === 0) || (left === 0 && right === 1);
    const first = score.indexOf(this.#target!);
    return turn === this.match!.turn && roundOver === scored && (scored || (left === 0 && right === 0))
      && winner === (first === -1 ? null : first);
  }

  #take(velocity: Velocity): void {
    const match = this.match!;
    this.#scoreBefore = [...match.score];
    const thrown = takeThrow(match, velocity);
    this.#throws++;
    this.#sync = 'waiting';
    this.#sendChecksum();
    this.#show(thrown);
  }

  #sendChecksum(): void {
    this.#sum = checksum(this.match!);
    this.#send({ type: 'check', number: this.#throws, sum: this.#sum });
  }

  #settle(): void {
    this.#sync = 'settled';
    if (this.me === 0 && this.match!.roundOver && this.match!.winner === null) this.#deal();
  }

  // Host: picks the city. The guest does not search for one, as its browser might find another.
  #deal(): void {
    const { round, seed } = playableRound(this.#newSeed());
    this.#send({ type: 'round', seed });
    this.#begin(round);
  }

  // Starts the first match, the next round or the rematch, whichever is due.
  #begin(round: Round): void {
    const { match } = this;
    if (match === null) this.match = startMatch(this.#names!, this.#target!, round);
    else if (match.winner === null) nextRound(match, round);
    else {
      this.match = rematch(match, round);
      this.wantsRematch.fill(false);
    }
    this.#show(null);
  }

  #show(thrown: Throw | null): void {
    this.queue.push({ match: structuredClone(this.match!), thrown });
  }
}
