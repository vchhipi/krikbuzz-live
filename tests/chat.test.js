process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret';
process.env.GROQ_API_KEY = '';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { createApp } = require('../server/app');
const { createLimiter } = require('../server/limits');
const ai = require('../server/ai');
const simulator = require('../server/simulator');

const app = createApp();

async function signup(email, name) {
  const res = await request(app).post('/api/auth/signup')
    .send({ email, password: 'cricket123', name });
  return res.body.token;
}

function send(token, text) {
  return request(app)
    .post('/api/matches/demo/chat')
    .set('Authorization', `Bearer ${token}`)
    .send({ text });
}

before(async () => {
  simulator.ensureDemoMatch();
});

after(() => {
  ai.setModelClient(null);
});

test('the limiter allows 5 hits per window and reports when to retry', () => {
  const check = createLimiter(5, 10000);
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i += 1) assert.strictEqual(check('u', t0 + i).ok, true);

  const blocked = check('u', t0 + 6000);
  assert.strictEqual(blocked.ok, false);
  assert.ok(blocked.retryAfter >= 1 && blocked.retryAfter <= 5);

  assert.strictEqual(check('u', t0 + 10001).ok, true, 'hits fall out of the window');
});

test('chat needs a login', async () => {
  const res = await request(app).post('/api/matches/demo/chat').send({ text: 'hello' });
  assert.strictEqual(res.status, 401);
});

test('empty and overlong messages are rejected', async () => {
  const token = await signup('chat-validate@test.local', 'Validator');
  assert.strictEqual((await send(token, '   ')).status, 400);
  assert.strictEqual((await send(token, 'x'.repeat(281))).status, 400);
});

test('a fan can post up to 5 messages in 10 seconds, the sixth is refused with 429', async () => {
  const token = await signup('chat-rate@test.local', 'Rater');
  for (let i = 1; i <= 5; i += 1) {
    const res = await send(token, `message ${i}`);
    assert.strictEqual(res.status, 201, `message ${i} is accepted`);
  }
  const blocked = await send(token, 'message 6');
  assert.strictEqual(blocked.status, 429);
  assert.ok(blocked.body.retryAfter >= 1);
  assert.ok(blocked.headers['retry-after']);
});

test('abusive text is blocked with 422 and not stored', async () => {
  const token = await signup('chat-abuse@test.local', 'Abuser');
  const res = await send(token, 'this is fucking terrible');
  assert.strictEqual(res.status, 422);

  const list = await request(app).get('/api/matches/demo/chat');
  assert.ok(!list.body.messages.some((m) => m.text.includes('fucking')));
});

test('the model decides when it is configured: BLOCK gives 422', async () => {
  ai.setModelClient(async (system, user) => (user.includes('hateful') ? 'BLOCK' : 'ALLOW'));
  const token = await signup('chat-model@test.local', 'Modelled');
  assert.strictEqual((await send(token, 'a hateful remark')).status, 422);
  assert.strictEqual((await send(token, 'Locked 11+ for this over')).status, 201);
  ai.setModelClient(null);
});

test('if moderation is unavailable, the message is refused with 503, not approved', async () => {
  ai.setModelClient(async () => { throw new Error('provider down'); });
  const token = await signup('chat-down@test.local', 'Waiting');
  const res = await send(token, 'a perfectly normal message');
  assert.strictEqual(res.status, 503);

  const list = await request(app).get('/api/matches/demo/chat');
  assert.ok(!list.body.messages.some((m) => m.text === 'a perfectly normal message'));
  ai.setModelClient(null);
});

test('chat history comes back oldest first with names attached', async () => {
  const res = await request(app).get('/api/matches/demo/chat');
  assert.strictEqual(res.status, 200);
  const ids = res.body.messages.map((m) => m.id);
  for (let i = 1; i < ids.length; i += 1) assert.ok(ids[i] > ids[i - 1]);
  assert.ok(res.body.messages.every((m) => typeof m.name === 'string'));
});
