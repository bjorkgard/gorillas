import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { playableRound } from './bot.ts';
import { type Match, startMatch, takeThrow } from './match.ts';
import { checksum, inviteLink, Link, type Message, readCode, readMessage, stateOf, VERSION, writeMessage } from './net.ts';
import { launch, type Player } from './sim.ts';

// --- Messages

const thrown = (player: Player, change = {}) => {
  const { vx, vy } = launch(player, 45, 60);
  return { type: 'throw', number: 1, angle: 45, speed: 60, vx, vy, ...change };
};
const read = (value: unknown, from: Player = 0) => readMessage(JSON.stringify(value), from);
const refused = (value: unknown, from: Player = 0) =>
  assert.equal(read(value, from), null, JSON.stringify(value)?.slice(0, 200));

function damaged(): Match {
  const match = startMatch(['Anna', 'Björn'], 3, playableRound(5).round);
  takeThrow(match, launch(0, 20, 60));
  takeThrow(match, launch(1, 20, 60));
  return match;
}

// What the host sends, as plain data that a test can spoil.
const plainState = () => JSON.parse(writeMessage({ type: 'state', number: 2, state: stateOf(damaged()) }));

test('messages: every kind is read as it was written', () => {
  const { vx, vy } = launch(1, 12.5, 99.9);
  const messages: [Message, Player][] = [
    [{ type: 'hello', version: VERSION, name: 'Björn', target: 10 }, 0],
    [{ type: 'hello', version: VERSION, name: '🦍'.repeat(16) }, 1],
    [{ type: 'round', seed: 2 ** 32 - 1 }, 0],
    [{ type: 'throw', number: 7, angle: 12.5, speed: 99.9, vx, vy }, 1],
    [{ type: 'check', number: 7, sum: 2 ** 32 - 1 }, 1],
    [{ type: 'again' }, 1],
    [{ type: 'alive' }, 0],
    [{ type: 'bye' }, 0],
    [{ type: 'invalid' }, 1],
  ];
  for (const [message, from] of messages) assert.deepEqual(readMessage(writeMessage(message), from), message);
});

test('messages: what is not a message, or of an unknown kind, is refused', () => {
  for (const text of ['', '{', 'pong', '[object Blob]', 'null', '5', '"bye"', '[]', '{}']) assert.equal(readMessage(text, 0), null, text);
  for (const type of ['', 'Bye', 'constructor', '__proto__', 5, null, ['bye'], undefined]) refused({ type });
});

test('messages: a throw with a wrong type, number or range is refused', () => {
  assert.ok(read(thrown(0)));
  for (const field of ['number', 'angle', 'speed', 'vx', 'vy']) {
    // JSON has no NaN or Infinity: NaN becomes null, 1e999 is read as Infinity.
    for (const wrong of [undefined, null, '45', true, [45], {}, 1e300, -1e300]) refused(thrown(0, { [field]: wrong }));
    assert.equal(readMessage(JSON.stringify(thrown(0, { [field]: '#' })).replace('"#"', '1e999'), 0), null, field);
  }
  for (const number of [0, -1, 1.5]) refused(thrown(0, { number }));
  for (const [angle, speed] of [[-1, 60], [90.1, 60], [45, 0.9], [45, 100.1]]) {
    refused({ ...thrown(0), angle, speed, ...launch(0, angle, speed) });
  }
});

test('messages: velocity components must match angle and velocity to within 0.001 m/s', () => {
  const { vx, vy } = thrown(0);
  assert.ok(read(thrown(0, { vx: vx + 0.0009 })));
  assert.ok(read(thrown(0, { vy: vy - 0.0009 })));
  refused(thrown(0, { vx: vx + 0.0011 }));
  refused(thrown(0, { vy: vy - 0.0011 }));
  // Thrown away from the opponent: right for the one, wrong for the other.
  assert.ok(read(thrown(1), 1));
  refused(thrown(1), 0);
  refused(thrown(0), 1);
});

test('messages: a throw that is read can always be thrown', () => {
  const match = startMatch(['Anna', 'Björn'], 3, playableRound(5).round);
  for (let angle = 0; angle <= 90; angle++) {
    const { vx, vy } = launch(0, angle, 100);
    for (const more of [0.0005, 0.00099, 0.000999999, 0.001]) {
      const part = more / Math.sqrt(vx * vx + vy * vy);
      const message = read(thrown(0, { angle, speed: 100, vx: vx + vx * part, vy: vy + vy * part }));
      if (message?.type === 'throw') takeThrow(structuredClone(match), message);
    }
  }
});

test('messages: names of 1 to 16 characters without outer spaces, hits to win from 1 to 10', () => {
  const hello = { type: 'hello', version: VERSION, name: 'Anna', target: 3 };
  assert.ok(read(hello));
  for (const name of ['', ' ', ' Anna', 'Anna ', 'x'.repeat(17), 5, null, undefined, ['Anna']]) refused({ ...hello, name });
  for (const target of [0, 11, 2.5, '3', null, undefined]) refused({ ...hello, target });
});

test('messages: another version is recognised whatever else is in the greeting', () => {
  for (const version of [VERSION + 1, 0, '1', null, undefined]) {
    assert.deepEqual(read({ type: 'hello', version, nickname: 7 }), { type: 'other version' });
  }
  // Only a greeting can say that.
  refused({ type: 'other version' });
});

test('messages: seeds and checksums are whole numbers in range', () => {
  for (const wrong of [-1, 0.5, 2 ** 54, '1', null, undefined]) {
    refused({ type: 'round', seed: wrong });
    refused({ type: 'check', number: 1, sum: wrong });
    refused({ type: 'check', number: wrong, sum: 1 });
  }
});

test('messages: a full state survives packing and unpacking and stays under 16,384 characters', () => {
  const match = damaged();
  const text = writeMessage({ type: 'state', number: 2, state: stateOf(match) });
  assert.ok(text.length < 16_384, String(text.length));
  const message = readMessage(text, 0);
  assert.ok(message?.type === 'state');
  assert.deepEqual(message.state, stateOf(match));
  assert.equal(checksum({ ...match, ...message.state }), checksum(match));
});

test('messages: a full state with anything wrong in it is refused', () => {
  assert.ok(read(plainState()));
  const spoil: Record<string, (state: any) => void> = {
    'no round': (s) => delete s.round,
    'short grid': (s) => (s.round.solid = s.round.solid.slice(4)),
    'long grid': (s) => (s.round.solid = 'AAAA' + s.round.solid),
    'grid with other characters': (s) => (s.round.solid = '*' + s.round.solid.slice(1)),
    'grid as a list': (s) => (s.round.solid = [1, 0]),
    'no buildings': (s) => (s.round.buildings = []),
    'buildings as text': (s) => (s.round.buildings = 'none'),
    'a building missing': (s) => s.round.buildings.splice(1, 1),
    'the last building missing': (s) => s.round.buildings.pop(),
    'a building too many': (s) => s.round.buildings.push({ x: 320, width: 20, height: 50 }),
    'a gap': (s) => s.round.buildings[1].x++,
    'a building of no width': (s) => s.round.buildings.splice(1, 0, { x: s.round.buildings[1].x, width: 0, height: 50 }),
    'half a metre': (s) => { s.round.buildings[0].width += 0.5; s.round.buildings[1].x += 0.5; s.round.buildings[1].width -= 0.5; },
    'a building too high': (s) => (s.round.buildings[0].height = 111),
    'one gorilla': (s) => s.round.gorillas.pop(),
    'three gorillas': (s) => s.round.gorillas.push(s.round.gorillas[0]),
    'gorillas swapped': (s) => s.round.gorillas.reverse(),
    'gorilla beside its building': (s) => s.round.gorillas[0].x++,
    'gorilla above its building': (s) => (s.round.gorillas[0].y = 111),
    'gorilla under the ground': (s) => (s.round.gorillas[1].y = -1),
    'gorilla between two cells': (s) => (s.round.gorillas[1].y = 0.5),
    'no flag': (s) => (s.round.flag = null),
    'flag outside': (s) => (s.round.flag.x = 400),
    'too much wind': (s) => (s.round.wind = 15.1),
    'wind as text': (s) => (s.round.wind = '3'),
    'no wind': (s) => (s.round.wind = null),
    'unknown player': (s) => (s.turn = 2),
    'negative score': (s) => (s.score = [-1, 0]),
    'three scores': (s) => (s.score = [0, 0, 0]),
    'score too high': (s) => (s.score = [11, 0]),
    'round over as a number': (s) => (s.roundOver = 0),
    'unknown winner': (s) => (s.winner = 2),
    'no winner given': (s) => delete s.winner,
  };
  for (const [what, change] of Object.entries(spoil)) {
    const message = plainState();
    change(message.state);
    assert.equal(read(message), null, what);
  }
});

test('messages: the checksum covers grid, positions, score, turn, round and wind', () => {
  const sum = checksum(damaged());
  assert.equal(checksum(damaged()), sum);
  const changes: ((match: Match) => void)[] = [
    (m) => (m.round.solid[35_199] = 1), (m) => (m.round.solid[0] = 0), (m) => m.round.gorillas[0].y--, (m) => m.round.gorillas[1].x++,
    (m) => m.round.flag.y--, (m) => m.score[1]++, (m) => (m.turn = m.turn === 0 ? 1 : 0), (m) => (m.roundOver = true),
    (m) => (m.winner = 0), (m) => (m.round.wind += 1e-14), (m) => m.round.buildings[0].height--,
  ];
  for (const change of changes) {
    const match = damaged();
    change(match);
    assert.notEqual(checksum(match), sum, String(change));
  }
});

test('code: lower case and spaces around it are accepted, anything else is refused', () => {
  assert.deepEqual(readCode('  abc29 '), { code: 'ABC29' });
  for (const text of ['', 'ABCD', 'ABCDEF', 'AB CD', 'ABCD0', 'ABCD1', 'ABCDO', 'ABCDI', 'ABCDL', 'ABC/D', 'ÄBCDE']) {
    assert.match(String(readCode(text)), /5 letters/, text);
  }
});

test('invite link: the relay address as a web address, with a code that is read back', () => {
  for (const [relay, page] of [['wss://relay.example', 'https://relay.example'], ['ws://localhost:8787', 'http://localhost:8787']]) {
    const link = inviteLink('ABC29', relay);
    assert.equal(link, `${page}/?join=ABC29`);
    assert.deepEqual(readCode(new URL(link).searchParams.get('join')!), { code: 'ABC29' });
  }
});

// --- The connection, with a stand-in for WebSocket and a clock that only the test moves

class FakeSocket {
  static all: FakeSocket[] = [];
  readonly url: string;
  sent: string[] = [];
  // Only a test that cares sets it: 0 is still connecting.
  readyState?: number;
  closed = false;
  onopen!: () => void;
  onmessage!: (event: { data: unknown }) => void;
  onclose!: (event: { code: number }) => void;
  constructor(url: string) { this.url = url; FakeSocket.all.push(this); }
  send(text: string) {
    if (this.readyState === 0) throw new Error('InvalidStateError');
    this.sent.push(text);
  }
  close() { this.closed = true; }
  get code() { return /room\/(.{5})\?/.exec(this.url)![1]; }
  says(...texts: string[]) { for (const data of texts) this.onmessage({ data }); }
  // As the relay lets a host in.
  accept() { this.onopen(); this.says('pong'); }
  // As the relay refuses: it opens first.
  refuse(code: number) { this.onopen(); this.onclose({ code }); }
}
const READY = '{"relay":"ready"}';
const LEFT = '{"relay":"left"}';

let clock = 0;
globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
mock.method(performance, 'now', () => clock);
beforeEach(() => { FakeSocket.all = []; });
const last = () => FakeSocket.all.at(-1)!;

function open(code?: string) {
  const log: string[] = [];
  const link = new Link({
    waiting: (code, note) => log.push(`waiting ${code} ${note}`),
    ready: () => log.push('ready'),
    message: (text) => log.push(`message ${text}`),
    lost: () => log.push('lost'),
    failed: (message, aboutCode) => log.push(`failed ${aboutCode} ${message}`),
  }, code);
  // Lets time pass the way a visible tab notices it.
  const pass = (seconds: number) => { for (let i = 0; i < seconds; i++) { clock += 1000; link.tick(); } };
  return { link, log, pass, take: () => log.splice(0) };
}

function waitingHost() {
  const host = open();
  last().accept();
  assert.match(host.take().join(), /^waiting [A-HJKMNP-Z2-9]{5} $/);
  return host;
}

test('link: the host sees its code only after the relay has let it in', () => {
  const { log } = open();
  assert.match(last().url, /\/room\/[A-HJKMNP-Z2-9]{5}\?role=host$/);
  last().onopen();
  assert.deepEqual(log, []);
  last().says('pong');
  assert.deepEqual(log, [`waiting ${last().code} `]);
});

test('link: a code that is in use is replaced by another one, without endless tries', () => {
  const { log, pass } = open();
  const first = last().code;
  last().refuse(4001);
  pass(5);
  assert.notEqual(last().code, first);
  assert.deepEqual(log, []);
  for (let i = 0; i < 60 && log.length === 0; i++) { if (!last().closed) last().refuse(4001); pass(1); }
  assert.match(log.join(), /^failed false /);
  assert.ok(FakeSocket.all.length < 6, String(FakeSocket.all.length));
});

test('link: the guest is told why it was refused', () => {
  for (const [code, aboutCode, text] of [[4003, true, /two players/], [4004, true, /code/], [4029, false, /minute/], [1006, false, /internet/]] as const) {
    const { log } = open('ABCDE');
    assert.match(last().url, /\/room\/ABCDE\?role=guest$/);
    last().refuse(code);
    assert.equal(log.length, 1);
    assert.ok(log[0].startsWith(`failed ${aboutCode} `), log[0]);
    assert.match(log[0], text);
  }
});

test('link: no connection within 15 s, and a host that never answers, end the attempt', () => {
  for (const code of [undefined, 'ABCDE']) {
    for (const joined of code ? [false, true] : [false]) {
      const { log, pass, take } = open(code);
      if (joined) { last().onopen(); last().says(READY); take(); }
      pass(14);
      assert.deepEqual(log, []);
      pass(1);
      assert.match(log.join(), /^failed false /);
      assert.ok(last().closed);
      last().onclose({ code: 1000 });
      last().onopen();
      assert.equal(log.length, 1);
    }
  }
});

test('link: an attempt that was cancelled says nothing any more', () => {
  for (const code of [undefined, 'ABCDE']) {
    const { link, log, pass } = open(code);
    link.close();
    assert.ok(last().closed);
    last().accept();
    last().says(READY, '{"type":"bye"}', LEFT);
    last().onclose({ code: 1006 });
    pass(120);
    assert.deepEqual(log, []);
    assert.equal(FakeSocket.all.length, 1);
    FakeSocket.all = [];
  }
});

test('link: messages reach the game only while the other player is there', () => {
  const { log, take, link } = waitingHost();
  last().says('{"type":"bye"}', READY, '{"type":"alive"}', 'pong', LEFT, '{"type":"alive"}');
  const code = last().code;
  assert.deepEqual(take(), ['ready', 'message {"type":"alive"}', `waiting ${code} The player who joined has left again.`]);
  last().says(READY);
  link.playing();
  last().says(LEFT);
  assert.deepEqual(log, ['ready', 'lost']);
});

test('link: a refused guest leaves the host waiting with the same code and the reason', () => {
  const { take, link } = waitingHost();
  last().says(READY);
  link.setNote('Other version.');
  last().says(LEFT);
  assert.deepEqual(take(), ['ready', `waiting ${last().code} Other version.`]);
  last().says(READY, LEFT);
  assert.match(take()[1], /has left again/);
  assert.equal(FakeSocket.all.length, 1);
});

test('link: a guest who takes the seat and says nothing costs the code, not the game', () => {
  const { take, pass } = waitingHost();
  const code = last().code;
  last().says(READY);
  pass(20);
  assert.ok(FakeSocket.all[0].closed);
  last().accept();
  assert.notEqual(last().code, code);
  assert.match(take().at(-1)!, /new code/);
});

test('link: the host hears at once that a silent guest has cost the code, and can still send', () => {
  const { take, pass, link } = waitingHost();
  const code = last().code;
  last().says(READY);
  take();
  pass(14);
  assert.deepEqual(take(), []);
  pass(1);
  const gone = take();
  assert.equal(gone.length, 1);
  assert.match(gone[0], /^waiting  .*did not answer/); // no code until the relay has let us in
  last().readyState = 0;
  link.send('{"type":"bye"}');
  assert.deepEqual(last().sent, []);
  last().readyState = 1;
  last().accept();
  assert.notEqual(last().code, code);
  assert.match(take().join(), new RegExp(`^waiting ${last().code} .*did not answer.*new code`));
});

test('link: the waiting host pings every 30 s and a missing pong counts as a lost connection', () => {
  const { take, pass, log } = waitingHost();
  const socket = last();
  for (let i = 0; i < 4; i++) {
    socket.sent = [];
    pass(30);
    assert.deepEqual(socket.sent, ['ping']);
    socket.says('pong');
  }
  assert.deepEqual(log, []);
  pass(60);
  assert.ok(socket.closed);
  assert.match(take()[0], new RegExp(`waiting ${socket.code} .*[Tt]rying again`));
  assert.equal(FakeSocket.all.length, 2);
  assert.equal(last().code, socket.code);
  last().accept();
  assert.deepEqual(take(), [`waiting ${socket.code} `]);
});

test('link: a hidden tab that wakes once a minute still pings and does not give up too early', () => {
  const { link, log } = waitingHost();
  for (let i = 0; i < 5; i++) { clock += 60_000; link.tick(); last().says('pong'); }
  assert.deepEqual(log, []);
  assert.equal(FakeSocket.all.length, 1);
  assert.equal(last().sent.length, 6);
  // The first try fails at once, the next comes a minute later: still with the same code.
  const { code } = last();
  last().onclose({ code: 1006 });
  last().onclose({ code: 1006 });
  clock += 60_000;
  link.tick();
  assert.equal(last().code, code);
  last().accept();
  assert.equal(log.at(-1), `waiting ${code} `);
});

test('link: without the relay for 15 s the host gets a new code, and then gives up', () => {
  const { take, pass, log } = waitingHost();
  const { code } = last();
  const fail = () => { if (!last().closed) { last().closed = true; last().onclose({ code: 1006 }); } };
  fail();
  for (let i = 0; i < 14; i++) { fail(); pass(1); }
  assert.ok(FakeSocket.all.every((socket) => socket.code === code));
  pass(1);
  assert.notEqual(last().code, code);
  // A short break keeps the code. Once it is given up it leaves the screen, before the relay has accepted another.
  assert.deepEqual(take(), [`waiting ${code} The connection was lost. Trying again…`, 'waiting  The connection was lost. Making a new code…']);
  last().accept();
  assert.match(take().at(-1)!, new RegExp(`waiting ${last().code} .*new code`));
  for (let i = 0; i < 60 && !log.at(-1)?.startsWith('failed'); i++) { fail(); pass(1); }
  assert.match(log.at(-1)!, /^failed false /);
  assert.equal(log.filter((line) => line.startsWith('waiting  ')).length, 1);
});

test('link: if the relay still holds the old connection the host gets a new code', () => {
  const { take, pass } = waitingHost();
  const { code } = last();
  pass(10);
  last().onclose({ code: 1006 });
  take();
  last().refuse(4001);
  assert.deepEqual(take(), ['waiting  The connection was lost. Making a new code…']);
  pass(5);
  last().accept();
  assert.notEqual(last().code, code);
  assert.match(take().at(-1)!, /new code/);
});

test('link: a connection that keeps breaking is tried far less than 30 times a minute', () => {
  const { pass } = waitingHost();
  for (let i = 0; i < 60; i++) {
    if (!last().closed) { last().closed = true; last().accept(); last().onclose({ code: 1006 }); }
    pass(1);
  }
  assert.ok(FakeSocket.all.length <= 14, String(FakeSocket.all.length));
});

test('link: during a match a broken connection is lost, not repaired', () => {
  for (const code of [undefined, 'ABCDE']) {
    const { link, log, take, pass } = open(code);
    last().accept();
    last().says(READY);
    take();
    link.playing();
    FakeSocket.all.splice(0, FakeSocket.all.length - 1);
    last().onclose({ code: 1006 });
    pass(120);
    assert.deepEqual(log, ['lost']);
    assert.equal(FakeSocket.all.length, 1);
  }
});
