// Starts `wrangler dev` on a free local port and drives the relay with Node's own WebSocket.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let server, port;
const sockets = [];
// The limiter's counters are stored on disk; a fresh folder keeps one run from counting against the next.
const state = mkdtempSync(join(tmpdir(), 'gorillas-relay-'));

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// Own process group, so workerd goes down with wrangler.
function stop() {
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
}
process.on('exit', () => rmSync(state, { recursive: true, force: true }));
// Its own group also means Ctrl-C does not reach wrangler by itself.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

before(async () => {
  port = await freePort();
  server = spawn('node_modules/.bin/wrangler', ['dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', state],
    { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  process.on('exit', stop);
  let out = '';
  server.stdout.on('data', (d) => (out += d));
  server.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 300; i++) {
    if (server.exitCode !== null) break;
    try { await fetch(`http://127.0.0.1:${port}/`); return; } catch { await sleep(100); }
  }
  throw new Error(`wrangler dev did not start:\n${out}`);
}, { timeout: 60_000 });

after(async () => {
  for (const s of sockets) s.close();
  const gone = server.exitCode !== null || new Promise((r) => server.on('exit', r));
  stop();
  await gone;
});

let n = 0; // a fresh room per test
const newCode = () => `TEST${'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[n++]}`;

// Every connection comes from its own address unless a test names one, so only those tests reach the limit.
let addresses = 0;
const newAddress = () => `10.0.${addresses >> 8}.${addresses++ & 255}`;

// Every event goes into one queue, so a test reads them in order.
function open(code, role, address = newAddress()) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/room/${code}?role=${role}`, { headers: { 'CF-Connecting-IP': address } });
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

async function pair(code = newCode()) {
  const host = open(code, 'host');
  await host.opened;
  const guest = open(code, 'guest');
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
  // The close frame comes at once, but local workerd drops the TCP connection (what Node waits for) ~10 s later.
  assert.deepEqual(await guest.next(20_000), { closed: 1000 });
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

// The local limiter counts in windows that start on the full minute; do not begin close to the end of one.
async function freshWindow() {
  const left = 60_000 - (Date.now() % 60_000);
  if (left < 20_000) await sleep(left + 100);
}

async function useUp(address) {
  for (let i = 1; i <= 30; i++) assert.equal(await attempt(address), 4004, `connection ${i} from ${address}`);
}

test('the 31st connection of one address is closed with 4029', { timeout: 60_000 }, async () => {
  await freshWindow();
  const { code, host, guest } = await (async () => {
    const code = newCode();
    const host = open(code, 'host', '192.0.2.1');
    await host.opened;
    const guest = open(code, 'guest', '192.0.2.1');
    assert.equal(await host.next(), READY);
    assert.equal(await guest.next(), READY);
    return { code, host, guest };
  })();
  for (let i = 3; i <= 30; i++) assert.equal(await attempt('192.0.2.1'), 4004, `connection ${i}`);
  assert.equal(await attempt('192.0.2.1'), 4029);
  assert.deepEqual(await open(code, 'host', '192.0.2.1').next(), { closed: 4029 }); // the room is not reached
  guest.send('still here');
  assert.equal(await host.next(), 'still here');
  assert.equal(await attempt('192.0.2.2'), 4004);
});

test('IPv6 addresses in one /64 share the limit', { timeout: 60_000 }, async () => {
  await freshWindow();
  await useUp('2001:db8::1');
  assert.equal(await attempt('2001:0DB8:0:0:ffff::2'), 4029);
  assert.equal(await attempt('2001:db8:0:1::1'), 4004);
});

test('IPv4 written inside IPv6 is the IPv4 address', { timeout: 60_000 }, async () => {
  await freshWindow();
  await useUp('198.51.100.7');
  assert.equal(await attempt('::ffff:198.51.100.7'), 4029);
  assert.equal(await attempt('::ffff:c633:6407'), 4029);
  assert.equal(await attempt('::ffff:198.51.100.8'), 4004);
});

test('the relay serves the game', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const page = await res.text();
  assert.match(page, /<title>Gorillas<\/title>/);
  assert.ok(page.includes(`Version ${readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim()} · Created by natcraft.studio<`));
  // An invite link.
  const invite = await fetch(`http://127.0.0.1:${port}/?join=ABC29`);
  assert.equal(invite.status, 200);
  assert.equal(await invite.text(), page);
  // Outside #menu, which is hidden on every other page.
  assert.match(page, /<\/div>\s*(<!--.*?-->\s*)?<p id="version">/);
});

test('a shared link has a picture', async () => {
  const base = `http://127.0.0.1:${port}`;
  const html = await (await fetch(`${base}/`)).text();
  const meta = (key) => html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`))?.[1];
  // No og:url: it would send an invite link to the home page, without its code.
  assert.equal(meta('og:url'), undefined);
  assert.equal(meta('og:image'), 'https://gorillas-relay.bjorkgard.workers.dev/og.png');
  assert.equal(meta('og:title'), 'Gorillas');
  assert.ok(meta('description'), 'no description');
  assert.equal(meta('og:description'), meta('description'));
  const res = await fetch(base + new URL(meta('og:image')).pathname);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  const png = Buffer.from(await res.arrayBuffer());
  assert.equal(png.readUInt32BE(16), Number(meta('og:image:width')));
  assert.equal(png.readUInt32BE(20), Number(meta('og:image:height')));
});

test('the page has icons', async () => {
  const base = `http://127.0.0.1:${port}/`;
  const html = await (await fetch(base)).text();
  const link = (rel) => html.match(new RegExp(`<link rel="${rel}"[^>]*? href="([^"]*)"`))?.[1];
  const png = async (href, size) => {
    const res = await fetch(new URL(href, base));
    assert.equal(res.status, 200, href);
    assert.equal(res.headers.get('content-type'), 'image/png', href);
    const data = Buffer.from(await res.arrayBuffer());
    assert.equal(`${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`, size, href);
  };
  assert.ok(link('icon')?.startsWith('data:image/svg+xml,'), 'no inline tab icon');
  assert.ok(link('apple-touch-icon'), 'no touch icon');
  await png(link('apple-touch-icon'), '180x180');
  assert.ok(link('manifest'), 'no manifest');
  const res = await fetch(new URL(link('manifest'), base));
  assert.equal(res.status, 200);
  const manifest = await res.json();
  for (const key of ['name', 'start_url', 'display']) assert.ok(manifest[key], `no ${key}`);
  for (const size of ['192x192', '512x512']) assert.ok(manifest.icons.some((i) => i.sizes === size && !i.purpose), `no ${size} icon`);
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'), 'no maskable icon');
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png');
    await png(new URL(icon.src, res.url).href, icon.sizes);
  }
});
