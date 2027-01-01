import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { hittingShots, type Shot } from './bot.ts';
import { checksum, stateOf, VERSION, writeMessage } from './net.ts';
import { Online } from './online.ts';
import { fly, launch, type Player } from './sim.ts';

let clock = 0;
mock.method(performance, 'now', () => clock);
beforeEach(() => { clock = 0; });

// Two players without a network: what one sends waits here until the test delivers it. null is a closed connection.
function pair({ target = 2, greet = true } = {}) {
  const wire: { to: Player; text: string | null }[] = [];
  const closed = [false, false];
  const changes = [0, 0];
  const wireOf = (me: Player) => {
    const to = me === 0 ? 1 : 0;
    return {
      send: (text: string) => { if (!closed[me]) wire.push({ to, text }); },
      close: () => { if (!closed[me]) wire.push({ to, text: null }); closed[me] = true; },
    };
  };
  let seed = 100;
  const create = (me: Player, name: string) =>
    new Online(wireOf(me), me, name, me === 0 ? target : undefined, () => seed += 50, () => changes[me]++);
  const host = create(0, 'Anna');
  const guest = create(1, 'Björn');
  const players = [host, guest] as const;
  const step = () => {
    const { to, text } = wire.shift()!;
    if (closed[to]) return;
    if (text === null) { closed[to] = true; players[to].lost(); } else players[to].receive(text);
  };
  const deliver = () => { while (wire.length > 0) step(); };
  // As if everything had been shown.
  const look = () => { for (const { queue } of players) queue.length = 0; };
  if (greet) { deliver(); look(); }
  return { host, guest, players, wire, closed, changes, step, deliver, look };
}
type Pair = ReturnType<typeof pair>;

const hit = ({ match }: Online): Shot => hittingShots(match!.round, match!.turn).next().value!;
function into({ match }: Online, what: 'building' | 'outside'): Shot {
  for (let angle = 20; angle <= 90; angle += 5) {
    for (let speed = 30; speed <= 100; speed += 5) {
      if (fly(match!.round, match!.turn, launch(match!.turn, angle, speed)).hit === what) return { angle, speed };
    }
  }
  throw new Error(`no throw ends at: ${what}`);
}
const playerToMove = ({ players, host }: Pair) => players[host.match!.turn];

function shoot(pair: Pair, pick: (online: Online) => Shot): void {
  const online = playerToMove(pair);
  assert.ok(online.open, 'cannot throw');
  const { angle, speed } = pick(online);
  online.throw(angle, speed);
}
function play(pair: Pair, pick: (online: Online) => Shot): void {
  shoot(pair, pick);
  pair.deliver();
  pair.look();
}
function agree({ host, guest }: Pair): void {
  assert.deepEqual(host.match, guest.match);
  assert.equal(host.end, null);
  assert.equal(guest.end, null);
}
// Who scores is the one who throws. The match ends 2 to 0 or 2 to 1.
function playToVictory(pair: Pair): void {
  for (let i = 0; pair.host.match!.winner === null; i++) {
    assert.ok(i < 20);
    play(pair, hit);
    agree(pair);
  }
}

test('online: both start the same match, with the names and the host\'s hits to win', () => {
  assert.equal(pair({ greet: false }).host.match, null);
  const both = pair({ target: 7 });
  agree(both);
  assert.deepEqual(both.guest.match!.names, ['Anna', 'Björn']);
  assert.equal(both.guest.match!.target, 7);
  assert.ok(both.host.open);
  assert.ok(!both.guest.open);
  assert.equal(both.host.other, 'Björn');
  assert.equal(both.guest.other, 'Anna');
});

test('sync: two players who throw the same shots agree after every throw', () => {
  const both = pair({ target: 3 });
  const picks = [(o: Online) => into(o, 'building'), (o: Online) => into(o, 'outside'), (o: Online) => into(o, 'building'), hit];
  for (let i = 0; both.host.match!.winner === null; i++) {
    assert.ok(i < 60);
    const before = both.host.match!.turn;
    play(both, picks[i % picks.length]);
    agree(both);
    assert.equal(checksum(both.host.match!), checksum(both.guest.match!));
    if (!both.host.match!.roundOver && i % 4 !== 3) assert.equal(both.host.match!.turn, 1 - before);
  }
  assert.ok(both.host.decided && both.guest.decided);
  assert.ok(!both.host.open && !both.guest.open);
});

test('sync: input stays locked on both sides until the checksums have been compared', () => {
  for (const turns of [0, 1]) {
    const both = pair();
    if (turns === 1) play(both, (o) => into(o, 'outside'));
    shoot(both, (o) => into(o, 'building'));
    both.look();
    const thrower = both.players[turns];
    const other = both.players[1 - turns];
    assert.ok(!thrower.open && !other.open);
    // A second throw straight after the first does nothing.
    const sent = both.wire.length;
    thrower.throw(45, 50);
    assert.equal(both.wire.length, sent);
    both.step(); // the throw
    both.look();
    assert.ok(!other.open);
    both.deliver();
    both.look();
    assert.ok(other.open && !thrower.open);
  }
});

test('sync: an altered grid is restored from the host before the next throw is accepted', () => {
  for (const altered of [0, 1]) {
    for (const thrower of [0, 1]) {
      const both = pair();
      if (thrower === 1) play(both, (o) => into(o, 'outside'));
      // A cell at the foot of the last building, far from any hit.
      both.players[altered].match!.round.solid[319] = 0;
      shoot(both, (o) => into(o, 'building'));
      let sawState = false;
      while (both.wire.length > 0) {
        both.look();
        assert.ok(!both.host.open && (!both.guest.open || sawState), 'input opened too early');
        const { text } = both.wire[0];
        const isState = text?.includes('"state"') ?? false;
        both.step();
        if (!isState) continue;
        sawState = true;
        // The guest shows the corrected city after the throw.
        const shown = both.guest.queue.at(-1);
        assert.ok(shown);
        assert.equal(shown.thrown, null);
        assert.deepEqual(shown.match.round, both.host.match!.round);
      }
      assert.ok(sawState);
      agree(both);
      assert.equal(both.guest.match!.round.solid[319], altered === 0 ? 0 : 1);
      both.look();
      assert.ok(playerToMove(both).open);
      play(both, (o) => into(o, 'building'));
      agree(both);
    }
  }
});

test('sync: a victory the other side does not see waits for the host\'s state', () => {
  const both = pair({ target: 1 });
  // The guest's own gorilla stands somewhere else for the guest, so the hit is a miss there.
  both.guest.match!.round.gorillas[1].y = 0;
  shoot(both, hit);
  both.step();
  assert.notEqual(both.guest.match!.winner, 0);
  while (both.host.match!.winner !== null && !both.host.decided) {
    assert.ok(both.wire.length > 0);
    both.step();
  }
  both.deliver();
  agree(both);
  assert.ok(both.host.decided && both.guest.decided);
  assert.equal(both.guest.queue.at(-1)!.match.winner, 0);
});

test('sync: the next round starts while one side has not finished animating', () => {
  const both = pair();
  const { host, guest } = both;
  shoot(both, hit);
  both.deliver();
  // The host still shows the throw. The round after it has started on both sides, and the guest may throw.
  guest.queue.length = 0;
  agree(both);
  assert.deepEqual(host.match!.score, [1, 0]);
  assert.equal(host.match!.roundOver, false);
  assert.ok(guest.open);
  shoot(both, (o) => into(o, 'building'));
  both.deliver();
  agree(both);
  assert.equal(host.queue.length, 3);
  assert.ok(!host.open, 'the host has not seen the guest\'s throw yet');
  // Each step shows its own moment, not what happened since.
  const [first, second, third] = host.queue;
  assert.ok(first.thrown && !second.thrown && third.thrown);
  assert.ok(first.match.roundOver && !second.match.roundOver);
  assert.notDeepEqual(first.match.round.buildings, second.match.round.buildings);
  assert.equal(second.match.turn, 1);
  assert.equal(third.match.turn, 0);
  assert.notDeepEqual(second.match.round.solid, third.match.round.solid);
  host.queue.length = 0;
  assert.ok(host.open);
});

test('online: a rematch needs both, and the other player starts it', () => {
  for (const presser of [0, 1]) {
    const both = pair({ target: 1 });
    playToVictory(both);
    for (const starter of [1, 0, 1]) {
      const first = both.players[presser];
      const second = both.players[1 - presser];
      first.again();
      first.again();
      both.deliver();
      assert.ok(first.wantsRematch[presser] && second.wantsRematch[presser]);
      assert.notEqual(both.host.match!.winner, null);
      second.again();
      both.deliver();
      agree(both);
      assert.deepEqual(both.guest.wantsRematch, [false, false]);
      assert.deepEqual(both.guest.match!.score, [0, 0]);
      assert.equal(both.host.match!.turn, starter);
      assert.equal(both.guest.match!.target, 1);
      both.look();
      playToVictory(both);
    }
  }
});

test('online: both pressing Play again at the same moment start one match', () => {
  const both = pair({ target: 1 });
  playToVictory(both);
  both.host.again();
  both.guest.again();
  both.deliver();
  agree(both);
  assert.equal(both.host.queue.length, 1);
  assert.equal(both.guest.queue.length, 1);
});

test('online: different versions do not start a match and both are told', () => {
  const both = pair({ greet: false });
  both.wire.length = 0;
  for (const online of both.players) online.receive(JSON.stringify({ type: 'hello', version: VERSION + 1, name: 'Zoë' }));
  for (const online of both.players) {
    assert.match(online.end!, /same version/);
    assert.equal(online.match, null);
  }
  // The guest leaves; the host keeps its room.
  assert.deepEqual(both.closed, [false, true]);
});

test('online: a bad message before the match tells the host about the guest, and keeps the room', () => {
  for (const text of ['nonsense', writeMessage({ type: 'invalid' })]) {
    const both = pair({ greet: false });
    both.wire.length = 0;
    both.host.receive(text);
    assert.match(both.host.end!, /player who joined could not be understood.*another version/);
    assert.doesNotMatch(both.host.end!, /stopped|Reload/);
    assert.ok(!both.closed[0]);
  }
});

test('online: a loss before the greeting is a correct sentence', () => {
  const both = pair({ greet: false });
  both.guest.lost();
  assert.equal(both.guest.end, 'The connection to the other player was lost.');
});

test('online: messages out of turn or out of order end the match on both sides', () => {
  const throwOf = (player: Player, number: number) => {
    const { vx, vy } = launch(player, 45, 60);
    return { type: 'throw' as const, number, angle: 45, speed: 60, vx, vy };
  };
  const hello = { type: 'hello' as const, version: VERSION, name: 'Zoë', target: 3 };
  // From the guest to the host; the host has the first turn, the guest the second.
  const wrong: [string, number, Parameters<typeof writeMessage>[0]][] = [
    ['out of turn', 0, throwOf(1, 1)],
    ['repeated number', 1, throwOf(1, 1)],
    ['skipped number', 1, throwOf(1, 3)],
    ['second greeting', 0, hello],
    ['checksum without a throw', 0, { type: 'check', number: 0, sum: 1 }],
    ['checksum twice', 1, { type: 'check', number: 1, sum: 1 }],
    ['round from the guest', 0, { type: 'round', seed: 1 }],
    ['rematch during the match', 0, { type: 'again' }],
  ];
  for (const [what, throws, message] of wrong) {
    const both = pair();
    for (let i = 0; i < throws; i++) play(both, (o) => into(o, 'outside'));
    const before = structuredClone(both.host.match);
    both.host.receive(writeMessage(message));
    assert.match(both.host.end ?? '', /Reload/, what);
    assert.deepEqual(both.host.match, before);
    both.deliver();
    assert.match(both.guest.end ?? '', /Reload/, what);
    assert.ok(!both.host.open && !both.guest.open);
  }
  for (const [what, message] of [
    ['a new round in the middle of one', { type: 'round', seed: 1 }],
    ['a state nobody needs', { type: 'state', number: 0, state: stateOf(pair().host.match!) }],
  ] as const) {
    const both = pair();
    both.guest.receive(writeMessage(message));
    both.deliver();
    for (const { end } of both.players) assert.match(end ?? '', /Reload/, what);
  }
});

test('online: a throw that arrives before the last one is settled is refused', () => {
  const both = pair();
  shoot(both, (o) => into(o, 'outside'));
  const { vx, vy } = launch(1, 45, 60);
  both.host.receive(writeMessage({ type: 'throw', number: 2, angle: 45, speed: 60, vx, vy }));
  assert.match(both.host.end!, /Reload/);
});

test('online: a checksum for another throw is refused, even if it is the right one', () => {
  const both = pair();
  shoot(both, (o) => into(o, 'outside'));
  both.host.receive(writeMessage({ type: 'check', number: 2, sum: checksum(both.host.match!) }));
  assert.match(both.host.end ?? '', /Reload/);
});

test('online: text that is no message ends the match on both sides', () => {
  for (const text of ['', '{}', 'nonsense', '{"type":"throw"}']) {
    const both = pair();
    both.guest.receive(text);
    both.deliver();
    for (const { end } of both.players) assert.match(end!, /Reload/);
  }
});

test('online: a full state that is invalid, or does not follow from the last throw, ends the match', () => {
  const spoil: Record<string, (state: any) => void> = {
    'gap between buildings': (s) => s.round.buildings[1].x++,
    'other turn': (s) => (s.turn = 1 - s.turn),
    'a point out of nowhere': (s) => (s.score = [1, 0]),
    'two points': (s) => { s.score = [1, 1]; s.roundOver = true; },
    'round over without a point': (s) => (s.roundOver = true),
    'winner without the points': (s) => { s.score = [1, 0]; s.roundOver = true; s.winner = 0; },
    'winner while the round goes on': (s) => (s.winner = 1),
    'points taken away': (s) => (s.score = [-1, 0]),
  };
  for (const [what, change] of Object.entries(spoil)) {
    const both = pair();
    both.guest.match!.round.solid[319] = 0;
    shoot(both, (o) => into(o, 'outside'));
    while (!both.wire[0].text!.includes('"state"')) both.step();
    const message = JSON.parse(both.wire[0].text!);
    change(message.state);
    both.wire[0].text = JSON.stringify(message);
    both.step();
    assert.match(both.guest.end ?? '', /Reload/, `taken over: ${what}`);
    both.deliver();
    for (const { end } of both.players) assert.match(end ?? '', /Reload/, what);
  }
  // Enough points to win, but nobody named as the winner.
  const both = pair({ target: 1 });
  both.guest.match!.round.solid[319] = 0;
  shoot(both, hit);
  while (!both.wire[0].text!.includes('"state"')) both.step();
  both.wire[0].text = both.wire[0].text!.replace('"winner":0', '"winner":null');
  both.step();
  assert.match(both.guest.end ?? '', /Reload/);
});

test('online: a guest who does not take over the host\'s state ends the match', () => {
  const both = pair();
  both.guest.match!.round.solid[319] = 0;
  shoot(both, (o) => into(o, 'outside'));
  while (!both.wire[0].text!.includes('"state"')) both.step();
  both.wire.length = 0;
  both.host.receive(writeMessage({ type: 'check', number: 1, sum: 1 }));
  both.deliver();
  for (const { end } of both.players) assert.match(end ?? '', /Reload/);
});

test('online: 90 s of silence end the match; thinking for longer with signs of life does not', () => {
  const both = pair();
  const before = [...both.changes];
  for (let second = 0; second < 600; second++) {
    clock += 1000;
    for (const online of both.players) online.tick();
    both.deliver();
  }
  agree(both);
  // Nothing on the page may move because of a sign of life: the player may be aiming.
  assert.deepEqual(both.changes, before);
  // The guest's computer goes silent without closing anything.
  for (let second = 0; second < 89; second++) { clock += 1000; both.host.tick(); }
  assert.equal(both.host.end, null);
  clock += 2000;
  both.host.tick();
  assert.match(both.host.end!, /connection to Björn was lost/);
  assert.ok(both.closed[0]);
});

test('online: two hidden tabs that wake once a minute stay connected', () => {
  const both = pair();
  for (let minute = 0; minute < 30; minute++) {
    clock += 60_000;
    for (const online of both.players) online.tick();
    both.deliver();
  }
  agree(both);
});

test('online: signs of life go out every 20 s', () => {
  const both = pair();
  for (let second = 0; second < 60; second++) { clock += 1000; both.host.tick(); }
  assert.deepEqual(both.wire.map(({ text }) => text), Array(3).fill('{"type":"alive"}'));
});

test('online: a goodbye and a broken connection each say what happened', () => {
  for (const leaver of [0, 1]) {
    const both = pair();
    both.players[leaver].leave();
    both.deliver();
    const stayer = both.players[1 - leaver];
    assert.match(stayer.end!, new RegExp(`^${stayer.other} left the game`));
    assert.ok(both.closed[1 - leaver]);
    const cut = pair();
    cut.players[leaver].lost();
    assert.match(cut.players[leaver].end!, /was lost/);
    assert.ok(!cut.players[leaver].decided);
  }
});

test('online: the end of a match clears what was still to be shown, a victory is kept', () => {
  const both = pair();
  shoot(both, hit);
  both.deliver();
  assert.equal(both.host.queue.length, 2);
  both.host.lost();
  assert.equal(both.host.queue.length, 0);
  assert.ok(!both.host.decided);

  // Won and compared.
  const won = pair({ target: 1 });
  shoot(won, hit);
  won.deliver();
  won.guest.leave();
  won.deliver();
  assert.ok(won.host.decided);
  assert.equal(won.host.queue.length, 1);
  assert.match(won.host.end!, /left/);
  won.host.again();
  assert.deepEqual(won.host.wantsRematch, [false, false]);
});

test('online: a victory counts although the connection broke before the checksums met', () => {
  for (const side of [0, 1]) {
    const both = pair({ target: 1 });
    shoot(both, hit);
    both.step(); // only the throw arrives
    both.players[side].lost();
    assert.ok(both.players[side].decided);
    assert.equal(both.players[side].queue.length, 1);
  }
  // But not for a guest who knows that the host disagrees.
  const both = pair({ target: 1 });
  both.guest.match!.round.solid[319] = 0;
  shoot(both, hit);
  both.step();
  both.step();
  both.guest.lost();
  assert.ok(!both.guest.decided);
  assert.equal(both.guest.queue.length, 0);
});

test('online: leaving twice, or after the end, sends nothing more', () => {
  const both = pair();
  both.guest.leave();
  const sent = both.wire.length;
  both.guest.leave();
  both.guest.lost();
  both.guest.receive('{}');
  both.guest.tick();
  both.guest.throw(45, 45);
  assert.equal(both.wire.length, sent);
});
