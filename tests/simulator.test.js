process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret';

const { test } = require('node:test');
const assert = require('node:assert');
const simulator = require('../server/simulator');
const balls = require('../server/balls');
const { summarizeInnings } = require('../server/scoring');

simulator.ensureDemoMatch();

test('each tick stores a delivery with the next seq', () => {
  const first = simulator.tick();
  const second = simulator.tick();
  assert.strictEqual(second.seq, first.seq + 1);
  assert.strictEqual(first.match_id, 'demo');
});

test('ensureDemoMatch can run twice without creating a second demo match', () => {
  simulator.ensureDemoMatch();
  assert.strictEqual(balls.matchExists('demo'), true);
});

test('the scoreboard agrees with the stored deliveries after many ticks', () => {
  for (let i = 0; i < 200; i += 1) simulator.tick();

  const all = balls.ballsAfter('demo', 0);
  for (let i = 1; i < all.length; i += 1) {
    assert.ok(all[i].seq > all[i - 1].seq, 'seq must increase');
  }

  const last = balls.lastBall('demo');
  const board = summarizeInnings(balls.inningsBalls('demo', last.innings));
  assert.strictEqual(board.legalBalls, balls.inningsBalls('demo', last.innings).filter((b) => b.is_legal).length);
  assert.ok(board.legalBalls <= 120, 'an innings never has more than 20 overs');
  assert.ok(board.wickets <= 10, 'an innings never has more than 10 wickets');
});

test('an over never has more than six legal deliveries', () => {
  const rows = balls.inningsBalls('demo', balls.lastBall('demo').innings);
  const perOver = new Map();
  for (const b of rows) {
    if (!b.is_legal) continue;
    perOver.set(b.over, (perOver.get(b.over) || 0) + 1);
  }
  for (const count of perOver.values()) assert.ok(count <= 6);
});

test('the simulator continues into the next innings and the batting side changes', () => {
  let guard = 0;
  while (balls.lastBall('demo').innings < 2 && guard < 20000) {
    simulator.tick();
    guard += 1;
  }
  const innings1 = balls.inningsBalls('demo', 1);
  const innings2 = balls.inningsBalls('demo', 2);

  assert.ok(innings1.length > 0, 'innings 1 has deliveries');
  assert.ok(innings2.length > 0, 'innings 2 has started');
  assert.ok(summarizeInnings(innings1).complete, 'innings 1 finished before innings 2 began');
  assert.notStrictEqual(innings1[0].batting_team, innings2[0].batting_team);
});
