// Starts `php artisan relay:serve` on a free local port and drives the relay with Node's own WebSocket.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { connect, createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port;
const servers = [];
const sockets = [];

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

process.on('exit', () => { for (const server of servers) server.kill(); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

async function start(...options) {
  const port = await freePort();
  const server = spawn('php', ['artisan', 'relay:serve', `--port=${port}`, ...options], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  servers.push(server);
  let out = '';
  server.stdout.on('data', (d) => (out += d));
  server.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 300; i++) {
    if (server.exitCode !== null) break;
    try { await fetch(`http://127.0.0.1:${port}/`); return { port, server }; } catch { await sleep(100); }
  }
  throw new Error(`relay:serve did not start:\n${out}`);
}

// Resolves to the exit code; null means that a signal killed it.
async function stop(server) {
  const exit = new Promise((r) => server.on('exit', r));
  server.kill('SIGTERM');
  return exit;
}

before(async () => { ({ port } = await start()); }, { timeout: 60_000 });

after(async () => {
  for (const s of sockets) s.close();
  await Promise.all(servers.filter((s) => s.exitCode === null).map(stop));
});

let n = 0; // a fresh room per test
const newCode = () => `TEST${'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[n++]}`;

// Every connection comes from its own address unless a test names one, so only those tests reach the limit.
let addresses = 0;
const newAddress = () => `10.0.${addresses >> 8}.${addresses++ & 255}`;

// Every event goes into one queue, so a test reads them in order.
function open(code, role, address = newAddress(), at = port) {
  const ws = new WebSocket(`ws://127.0.0.1:${at}/room/${code}?role=${role}`, { headers: { 'X-Real-IP': address } });
  sockets.push(ws);
  const queue = [];
  let wake;
  const push = (v) => { queue.push(v); wake?.(); };
  ws.onmessage = (e) => push(e.data);
  ws.onclose = (e) => push({ closed: e.code });
  return {
    ws,
    send: (d) => ws.send(d),
    opened: new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('no upgrade')); }),
    async next(ms = 5000) {
      if (!queue.length) await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`nothing received (${role} ${code})`)), ms);
        wake = () => { clearTimeout(t); resolve(); };
      });
      return queue.shift();
    },
  };
}

const READY = '{"relay":"ready"}';
const LEFT = '{"relay":"left"}';

async function pair(code = newCode(), address) {
  const host = open(code, 'host', address);
  await host.opened;
  const guest = open(code, 'guest', address);
  assert.equal(await host.next(), READY);
  assert.equal(await guest.next(), READY);
  return { code, host, guest };
}

test('messages pass both ways, unchanged', async () => {
  const { host, guest } = await pair();
  for (const m of ['hello', '{"t":"ping","n":1}', 'x'.repeat(16_384)]) {
    guest.send(m);
    assert.equal(await host.next(), m);
    host.send(m);
    assert.equal(await guest.next(), m); // also proves the sender got no echo
  }
});

test('refusals: 4001, 4003, 4004', async () => {
  assert.deepEqual(await open(newCode(), 'guest').next(), { closed: 4004 });
  const { code, host, guest } = await pair();
  assert.deepEqual(await open(code, 'host').next(), { closed: 4001 });
  assert.deepEqual(await open(code, 'guest').next(), { closed: 4003 });
  guest.send('still here'); // a refused socket must not disturb the pair
  assert.equal(await host.next(), 'still here');
});

test('wrong code, role or missing upgrade gets a plain 4xx', async () => {
  const status = (path, headers) => new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, headers }, (res) => { res.resume(); resolve(res.statusCode); })
      .on('upgrade', () => resolve(101)).on('error', reject).end();
  });
  const upgrade = { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' };
  assert.equal(await status('/room/ABCDE?role=host', upgrade), 101);
  for (const path of ['/room/ABCD?role=host', '/room/ABCDEF?role=host', '/room/ABCD1?role=host', '/room/abcde?role=host',
    '/room/ABCDE', '/room/ABCDE?role=admin', '/other']) {
    const s = await status(path, upgrade);
    assert.ok(s >= 400 && s < 500, `${path}: ${s}`);
  }
  const s = await status('/room/ABCDE?role=host', {});
  assert.ok(s >= 400 && s < 500, `no upgrade: ${s}`);
});

test('guest leaves, a new one joins', async () => {
  const { code, host, guest } = await pair();
  guest.ws.close();
  assert.equal(await host.next(), LEFT);
  const second = open(code, 'guest');
  assert.equal(await host.next(), READY);
  assert.equal(await second.next(), READY);
  second.send('again');
  assert.equal(await host.next(), 'again');
});

test('host leaves, guest is closed, code is free again', async () => {
  const { code, host, guest } = await pair();
  host.ws.close();
  assert.equal(await guest.next(), LEFT);
  assert.deepEqual(await guest.next(), { closed: 1000 });
  await pair(code);
});

for (const [name, bad] of [
  ['over-long message', 'x'.repeat(16_385)],
  ['binary message', new Uint8Array([1, 2, 3])],
  ['faked relay message', LEFT],
  ['faked relay message with other fields', ' {"a":1,"relay":null}'],
]) {
  test(`${name} closes the sender with 1008`, async () => {
    const { host, guest } = await pair();
    guest.send(bad);
    assert.deepEqual(await guest.next(), { closed: 1008 });
    assert.equal(await host.next(), LEFT); // and the bad message was not passed on
  });
}

test('a message sent while alone is dropped', async () => {
  const code = newCode();
  const host = open(code, 'host');
  await host.opened;
  host.send('early');
  const guest = open(code, 'guest');
  assert.equal(await guest.next(), READY);
  assert.equal(await host.next(), READY);
  host.send('late');
  assert.equal(await guest.next(), 'late');
});

test('ping is answered with pong and not passed on', async () => {
  const { host, guest } = await pair();
  host.send('ping');
  assert.equal(await host.next(), 'pong');
  host.send('after');
  assert.equal(await guest.next(), 'after');
});

// A guest without a host is refused with 4004, so every close code but 4029 means the limit let it in.
const attempt = async (address) => (await open('ABSNT', 'guest', address).next()).closed;

async function useUp(address) {
  for (let i = 1; i <= 30; i++) assert.equal(await attempt(address), 4004, `connection ${i} from ${address}`);
}

let usedUpAt; // when 192.0.2.1 made its first connection

test('the 31st connection of one address is closed with 4029', async () => {
  usedUpAt = Date.now();
  const { code, host, guest } = await pair(undefined, '192.0.2.1');
  for (let i = 3; i <= 30; i++) assert.equal(await attempt('192.0.2.1'), 4004, `connection ${i}`);
  assert.equal(await attempt('192.0.2.1'), 4029);
  assert.deepEqual(await open(code, 'host', '192.0.2.1').next(), { closed: 4029 }); // the room is not reached
  guest.send('still here');
  assert.equal(await host.next(), 'still here');
  assert.equal(await attempt('192.0.2.2'), 4004);
});

test('IPv6 addresses in one /64 share the limit', async () => {
  await useUp('2001:db8::1');
  assert.equal(await attempt('2001:0DB8:0:0:ffff::2'), 4029);
  assert.equal(await attempt('2001:db8:0:1::1'), 4004);
});

test('IPv4 written inside IPv6 is the IPv4 address', async () => {
  await useUp('198.51.100.7');
  assert.equal(await attempt('::ffff:198.51.100.7'), 4029);
  assert.equal(await attempt('::ffff:c633:6407'), 4029);
  assert.equal(await attempt('::ffff:198.51.100.8'), 4004);
});

test('two matches at the same time do not touch each other', async () => {
  const a = await pair();
  const b = await pair();
  for (const [from, to, m] of [[a.host, a.guest, 'a1'], [b.guest, b.host, 'b1'], [b.host, b.guest, 'b2'], [a.guest, a.host, 'a2']]) {
    from.send(m);
    assert.equal(await to.next(), m);
  }
  a.host.ws.close();
  assert.equal(await a.guest.next(), LEFT);
  assert.deepEqual(await a.guest.next(), { closed: 1000 });
  const again = await pair(a.code);
  again.host.send('a3');
  assert.equal(await again.guest.next(), 'a3');
  b.host.send('b3'); // the first thing each of them receives since b2
  assert.equal(await b.guest.next(), 'b3');
  b.guest.send('b4');
  assert.equal(await b.host.next(), 'b4');
});

test('a connection over the limit is refused, and a free place can be taken', async () => {
  const { port: small } = await start('--max-connections=2');
  const host = open('ABCDE', 'host', undefined, small);
  await host.opened;
  const guest = open('ABCDE', 'guest', undefined, small);
  assert.equal(await guest.next(), READY);
  const third = open('FGHJK', 'host', undefined, small);
  await assert.rejects(Promise.race([third.opened, sleep(2000)]), /no upgrade/);
  guest.ws.close();
  assert.equal(await host.next(), READY);
  assert.equal(await host.next(), LEFT);
  const next = open('ABCDE', 'guest', undefined, small);
  assert.equal(await next.next(), READY);
});

test('length counts as in JavaScript, not in bytes', async () => {
  const { host, guest } = await pair();
  for (const m of ['\u20ac'.repeat(16_384), '\u{1F98D}'.repeat(8_192)]) {
    guest.send(m);
    assert.equal(await host.next(), m);
  }
  guest.send('\u{1F98D}'.repeat(8_192) + 'x');
  assert.deepEqual(await guest.next(), { closed: 1008 });
  assert.equal(await host.next(), LEFT);
});

for (const [name, bad] of [
  ['a broken character in it', '{"name":"\\ud800","relay":"left"}'],
  ['an empty name in it', '{"\\u0000":1,"relay":"left"}'],
  ['deep nesting in it', `{"relay":"left","a":${'['.repeat(1_000)}${']'.repeat(1_000)}}`],
]) {
  test(`a faked relay message with ${name} is found`, async () => {
    const { guest } = await pair();
    guest.send(bad);
    assert.deepEqual(await guest.next(), { closed: 1008 });
  });
}

test('a burst arrives whole and in order', async () => {
  const { host, guest } = await pair();
  const burst = Array.from({ length: 90 }, (_, i) => String(i).padEnd(10_000, 'x'));
  for (const m of burst) host.send(m);
  for (const m of burst) assert.equal(await guest.next(), m);
});

test('a receiver that does not read is dropped and holds up nobody', { timeout: 30_000 }, async () => {
  const other = await pair();
  const code = newCode();
  const host = open(code, 'host');
  await host.opened;
  const stuck = connect(port, '127.0.0.1').pause();
  stuck.on('error', () => {});
  stuck.write(`GET /room/${code}?role=guest HTTP/1.1\r\nHost: x\r\nX-Real-IP: ${newAddress()}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n`
    + 'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
  assert.equal(await host.next(), READY);
  for (let i = 0; i < 400; i++) host.send('x'.repeat(16_384));
  other.host.send('still here');
  assert.equal(await other.guest.next(1000), 'still here');
  assert.equal(await host.next(15_000), LEFT);
  stuck.destroy();
});

test('SIGTERM ends the connections and stops the relay', async () => {
  const { port, server } = await start();
  const host = open('ABCDE', 'host', undefined, port);
  await host.opened;
  const started = Date.now();
  assert.equal(await stop(server), 0);
  assert.ok(Date.now() - started < 3000, 'too slow');
  assert.deepEqual(await host.next(), { closed: 1001 });
});

// Last, as the minute has mostly passed by then.
test('an address is forgotten after a minute', { timeout: 70_000 }, async () => {
  await sleep(usedUpAt + 61_000 - Date.now());
  assert.equal(await attempt('192.0.2.1'), 4004);
});
