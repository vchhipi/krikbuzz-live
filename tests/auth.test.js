process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'admin12345';

const { test } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { createApp } = require('../server/app');
const { seedAdmin } = require('../server/auth');

const app = createApp();
seedAdmin();

test('GET /api/health returns ok', async () => {
  const res = await request(app).get('/api/health');
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(res.body, { status: 'ok' });
});

test('signup returns a token and a fan user without the password', async () => {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ email: 'fan1@test.local', password: 'cricket123', name: 'Asha' });

  assert.strictEqual(res.status, 201);
  assert.ok(res.body.token);
  assert.strictEqual(res.body.user.email, 'fan1@test.local');
  assert.strictEqual(res.body.user.role, 'fan');
  assert.strictEqual(res.body.user.password_hash, undefined);
  assert.strictEqual(res.body.user.password, undefined);
});

test('signup with a taken email returns 409', async () => {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ email: 'fan1@test.local', password: 'cricket123', name: 'Again' });
  assert.strictEqual(res.status, 409);
});

test('signup rejects a short password', async () => {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ email: 'short@test.local', password: '123', name: 'Short' });
  assert.strictEqual(res.status, 400);
});

test('login with the right password returns a token', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'fan1@test.local', password: 'cricket123' });

  assert.strictEqual(res.status, 200);
  assert.ok(res.body.token);
  assert.strictEqual(res.body.user.name, 'Asha');
});

test('login with a wrong password returns 401', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'fan1@test.local', password: 'wrong-password' });
  assert.strictEqual(res.status, 401);
});

test('seeded admin logs in with the admin role', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@test.local', password: 'admin12345' });

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.user.role, 'admin');
});

test('invalid JSON body returns 400, not a stack trace', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .set('Content-Type', 'application/json')
    .send('{"email": ');
  assert.strictEqual(res.status, 400);
});
