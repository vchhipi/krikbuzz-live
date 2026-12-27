process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret';
process.env.GROQ_API_KEY = '';

const { test, before } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { createApp } = require('../server/app');
const simulator = require('../server/simulator');
const predictions = require('../server/predictions');
const balls = require('../server/balls');
const db = require('../server/db');

const app = createApp();
let tokenA;
let tokenB;

// Pure rules first.
test('exact bucket is 10 points, neighbouring bucket 3, the rest 0', () => {
  assert.strictEqual(predictions.pointsFor('0-5', '0-5'), 10);
  assert.strictEqual(predictions.pointsFor('0-5', '6-10'), 3);
  assert.strictEqual(predictions.pointsFor('6-10', '0-5'), 3);
  assert.strictEqual(predictions.pointsFor('6-10', '11+'), 3);
  assert.strictEqual(predictions.pointsFor('0-5', '11+'), 0);
  assert.strictEqual(predictions.pointsFor('11+', '0-5'), 0);
});

test('runs map to buckets at the edges', () => {
  assert.strictEqual(predictions.bucketOf(0), '0-5');
  assert.strictEqual(predictions.bucketOf(5), '0-5');
  assert.strictEqual(predictions.bucketOf(6), '6-10');
  assert.strictEqual(predictions.bucketOf(10), '6-10');
  assert.strictEqual(predictions.bucketOf(11), '11+');
});

before(async () => {
  simulator.ensureDemoMatch();
  const a = await request(app).post('/api/auth/signup')
    .send({ email: 'pred-a@test.local', password: 'cricket123', name: 'Asha' });
  const b = await request(app).post('/api/auth/signup')
    .send({ email: 'pred-b@test.local', password: 'cricket123', name: 'Bilal' });
  tokenA = a.body.token;
  tokenB = b.body.token;
});

test('the open over is over 0 before any ball is bowled', async () => {
  const res = await request(app).get('/api/matches/demo/predictions/current');
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual({ innings: res.body.target.innings, over: res.body.target.over }, { innings: 1, over: 0 });
});

test('a call needs a login', async () => {
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .send({ innings: 1, over: 0, bucket: '0-5' });
  assert.strictEqual(res.status, 401);
});

test('an invalid bucket is rejected', async () => {
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ innings: 1, over: 0, bucket: '12-15' });
  assert.strictEqual(res.status, 400);
});

test('a fan can call the open over once', async () => {
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ innings: 1, over: 0, bucket: '0-5' });
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.prediction.bucket, '0-5');

  const again = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ innings: 1, over: 0, bucket: '11+' });
  assert.strictEqual(again.status, 409);
});

test('a call for a different over is rejected', async () => {
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ innings: 1, over: 5, bucket: '0-5' });
  assert.strictEqual(res.status, 409);
});

test('the over locks once its first ball is bowled', async () => {
  simulator.tick();
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${tokenB}`)
    .send({ innings: 1, over: 0, bucket: '6-10' });
  assert.strictEqual(res.status, 409);

  const current = await request(app).get('/api/matches/demo/predictions/current');
  assert.strictEqual(current.body.target.over, 1);
});

test('when the over finishes, every pick is scored once against the real total', async () => {
  // Keep bowling until over 0 has six legal balls and has been scored.
  const scored = () => db.prepare(
    'SELECT runs FROM scored_overs WHERE match_id = ? AND innings = 1 AND over = 0',
  ).get('demo');
  let guard = 0;
  while (!scored() && guard < 200) {
    simulator.tick();
    guard += 1;
  }
  assert.ok(scored(), 'over 0 was scored');

  const actualRuns = balls.overBalls('demo', 1, 0).reduce((s, b) => s + b.runs_off_bat + b.extra_runs, 0);
  assert.strictEqual(scored().runs, actualRuns);

  const expected = predictions.pointsFor('0-5', predictions.bucketOf(actualRuns));
  const board = (await request(app).get('/api/matches/demo/leaderboard')).body.leaderboard;
  const row = board.find((r) => r.name === 'Asha');
  assert.strictEqual(row.points, expected);
});

test('scoring the same over again changes nothing', async () => {
  const before = (await request(app).get('/api/matches/demo/leaderboard')).body.leaderboard;
  // Re-running the scorer on the same delivery must be a no-op.
  const last = balls.lastBall('demo');
  const again = predictions.scoreLastOver('demo');
  const after = (await request(app).get('/api/matches/demo/leaderboard')).body.leaderboard;
  assert.ok(last);
  assert.strictEqual(again, null);
  assert.deepStrictEqual(after, before);
});

test('the leaderboard orders by points and gives ranks from 1', async () => {
  // Bilal calls over 1, the next open over.
  const call = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${tokenB}`)
    .send({ innings: 1, over: 1, bucket: '6-10' });
  assert.strictEqual(call.status, 201);

  const scored = () => db.prepare(
    'SELECT runs FROM scored_overs WHERE match_id = ? AND innings = 1 AND over = 1',
  ).get('demo');
  let guard = 0;
  while (!scored() && guard < 200) {
    simulator.tick();
    guard += 1;
  }

  const board = (await request(app).get('/api/matches/demo/leaderboard')).body.leaderboard;
  assert.ok(board.length >= 2);
  board.forEach((row, i) => {
    assert.strictEqual(row.rank, i + 1);
    if (i > 0) assert.ok(board[i - 1].points >= row.points, 'sorted by points, highest first');
  });
});
