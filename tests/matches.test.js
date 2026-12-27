process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'admin12345';

const { test, before } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { createApp } = require('../server/app');
const { seedAdmin } = require('../server/auth');
const simulator = require('../server/simulator');

const app = createApp();
let fanToken;
let adminToken;

before(async () => {
  seedAdmin();
  simulator.ensureDemoMatch();
  for (let i = 0; i < 5; i += 1) simulator.tick();

  const fan = await request(app)
    .post('/api/auth/signup')
    .send({ email: 'viewer@test.local', password: 'cricket123', name: 'Viewer' });
  fanToken = fan.body.token;

  const admin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@test.local', password: 'admin12345' });
  adminToken = admin.body.token;
});

test('GET /api/matches lists the demo match', async () => {
  const res = await request(app).get('/api/matches');
  assert.strictEqual(res.status, 200);
  const demo = res.body.matches.find((m) => m.id === 'demo');
  assert.ok(demo, 'demo match is listed');
  assert.ok(demo.latest_seq >= 5);
});

test('GET balls returns every delivery in ascending seq order', async () => {
  const res = await request(app).get('/api/matches/demo/balls?since=0');
  assert.strictEqual(res.status, 200);
  const seqs = res.body.balls.map((b) => b.seq);
  assert.ok(seqs.length >= 5);
  for (let i = 1; i < seqs.length; i += 1) assert.ok(seqs[i] > seqs[i - 1]);
});

test('GET balls with since returns only deliveries after that seq', async () => {
  const all = (await request(app).get('/api/matches/demo/balls')).body.balls;
  const cut = all[2].seq;
  const res = await request(app).get(`/api/matches/demo/balls?since=${cut}`);
  assert.deepStrictEqual(res.body.balls.map((b) => b.seq), all.slice(3).map((b) => b.seq));
});

test('GET balls rejects a bad since value', async () => {
  const res = await request(app).get('/api/matches/demo/balls?since=-1');
  assert.strictEqual(res.status, 400);
});

test('GET balls for an unknown match returns 404', async () => {
  const res = await request(app).get('/api/matches/nope/balls');
  assert.strictEqual(res.status, 404);
});

test('simulate without a token returns 401', async () => {
  const res = await request(app).post('/api/matches/demo/simulate').send({ action: 'pause' });
  assert.strictEqual(res.status, 401);
});

test('simulate with a fan token returns 403', async () => {
  const res = await request(app)
    .post('/api/matches/demo/simulate')
    .set('Authorization', `Bearer ${fanToken}`)
    .send({ action: 'pause' });
  assert.strictEqual(res.status, 403);
  assert.strictEqual(simulator.status().paused, false);
});

test('admin can force a delivery with simulate next', async () => {
  const before = (await request(app).get('/api/matches/demo/balls')).body.balls.length;
  const res = await request(app)
    .post('/api/matches/demo/simulate')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'next' });
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.ball.seq);

  const after = (await request(app).get('/api/matches/demo/balls')).body.balls.length;
  assert.strictEqual(after, before + 1);
});

test('admin can pause and resume the simulator', async () => {
  const paused = await request(app)
    .post('/api/matches/demo/simulate')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'pause' });
  assert.strictEqual(paused.body.paused, true);

  const resumed = await request(app)
    .post('/api/matches/demo/simulate')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'resume' });
  assert.strictEqual(resumed.body.paused, false);
});

test('simulate rejects an unknown action', async () => {
  const res = await request(app)
    .post('/api/matches/demo/simulate')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'explode' });
  assert.strictEqual(res.status, 400);
});

test('GET scoreboard returns the current innings', async () => {
  const res = await request(app).get('/api/matches/demo/scoreboard');
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.scoreboard.battingTeam);
  assert.ok(res.body.scoreboard.overs);
});
