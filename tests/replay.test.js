process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const WebSocket = require('ws');
const { createApp } = require('../server/app');
const hub = require('../server/hub');
const simulator = require('../server/simulator');

simulator.ensureDemoMatch();
for (let i = 0; i < 5; i += 1) simulator.tick();

const server = http.createServer(createApp());
hub.attach(server);

// Resolves once the predicate holds for the collected messages, or rejects after a timeout.
function waitFor(list, predicate, ms = 2000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (predicate(list)) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > ms) {
        clearInterval(timer);
        reject(new Error('timed out waiting for messages'));
      }
    }, 5);
  });
}

function connect(port, since) {
  const ws = new WebSocket(`ws://localhost:${port}/ws?matchId=demo&since=${since}`);
  const messages = [];
  ws.on('message', (raw) => messages.push(JSON.parse(raw)));
  return { ws, messages };
}

before(() => new Promise((resolve) => server.listen(0, resolve)));
after(() => new Promise((resolve) => server.close(resolve)));

test('a reconnecting client gets every missed ball in order, then live balls', async () => {
  const port = server.address().port;
  const lastSeq = simulator.tick().seq; // the client has seen everything up to here
  simulator.tick();
  simulator.tick();
  simulator.tick();

  const since = lastSeq;
  const { ws, messages } = connect(port, since);

  await waitFor(messages, (m) => m.some((x) => x.type === 'scoreboard'));
  const replayed = messages.filter((m) => m.type === 'ball').map((m) => m.seq);
  assert.deepStrictEqual(replayed, [since + 1, since + 2, since + 3]);

  const live = simulator.tick();
  await waitFor(messages, (m) => m.some((x) => x.type === 'ball' && x.seq === live.seq));

  const all = messages.filter((m) => m.type === 'ball').map((m) => m.seq);
  for (let i = 1; i < all.length; i += 1) assert.strictEqual(all[i], all[i - 1] + 1, 'no gaps or repeats');
  ws.terminate();
});

test('a client with since=0 receives the full history from the beginning', async () => {
  const port = server.address().port;
  const { ws, messages } = connect(port, 0);
  await waitFor(messages, (m) => m.some((x) => x.type === 'scoreboard'));

  const seqs = messages.filter((m) => m.type === 'ball').map((m) => m.seq);
  assert.ok(seqs.length >= 5);
  assert.strictEqual(seqs[0], 1);
  ws.terminate();
});

test('a live ball reaches every connected client', async () => {
  const port = server.address().port;
  const a = connect(port, 999999);
  const b = connect(port, 999999);
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'scoreboard'));
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'scoreboard'));

  const ball = simulator.tick();
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'ball' && x.seq === ball.seq));
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'ball' && x.seq === ball.seq));
  a.ws.terminate();
  b.ws.terminate();
});

test('an unknown match closes the socket', async () => {
  const port = server.address().port;
  const ws = new WebSocket(`ws://localhost:${port}/ws?matchId=nope&since=0`);
  const code = await new Promise((resolve) => ws.on('close', (c) => resolve(c)));
  assert.strictEqual(code, 1008);
});
