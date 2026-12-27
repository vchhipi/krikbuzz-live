process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret';
process.env.GROQ_API_KEY = '';
process.env.AI_TIMEOUT_MS = '60';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { createApp } = require('../server/app');
const simulator = require('../server/simulator');
const balls = require('../server/balls');
const ai = require('../server/ai');
const ask = require('../server/ask');
const { summarizeInnings } = require('../server/scoring');

const app = createApp();

function ask_(question) {
  return request(app).post('/api/matches/demo/ask').send({ question });
}

// Independent recount from the stored deliveries, so the tests do not trust the code under test.
function recount() {
  const last = balls.lastBall('demo');
  const summary = summarizeInnings(balls.inningsBalls('demo', last.innings));
  const byBatter = new Map();
  for (const b of balls.ballsAfter('demo', 0)) {
    byBatter.set(b.batter, (byBatter.get(b.batter) || 0) + b.runs_off_bat);
  }
  const topRuns = Math.max(...byBatter.values());
  const topNames = [...byBatter.entries()].filter(([, runs]) => runs === topRuns).map(([name]) => name);
  return { summary, topRuns, topNames };
}

before(async () => {
  simulator.ensureDemoMatch();
  for (let i = 0; i < 40; i += 1) simulator.tick();
  await new Promise((r) => setTimeout(r, 50));
});

after(() => ai.setModelClient(null));

test('the score answer matches the stored deliveries', async () => {
  const { summary } = recount();
  const res = await ask_('What is the score?');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.grounded, true);
  assert.ok(res.body.answer.includes(`${summary.runs}/${summary.wickets}`), res.body.answer);
  assert.ok(res.body.answer.includes(summary.overs), res.body.answer);
});

test('the wickets answer matches the stored deliveries', async () => {
  const { summary } = recount();
  const res = await ask_('How many wickets have fallen?');
  assert.ok(res.body.answer.startsWith(`${summary.wickets} wicket`), res.body.answer);
});

test('the top scorer is a batter with the most runs in the stored deliveries', async () => {
  const { topRuns, topNames } = recount();
  const res = await ask_('Who is the top scorer?');
  assert.ok(topNames.some((name) => res.body.answer.startsWith(name)), res.body.answer);
  assert.ok(res.body.answer.includes(`${topRuns} runs`), res.body.answer);
});

test('a question the data cannot answer is refused, not guessed', async () => {
  const res = await ask_('What will the weather be in Mumbai tomorrow?');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.grounded, false);
  assert.strictEqual(res.body.answer, ask.REFUSAL);
});

test('an empty or overlong question is a 400', async () => {
  assert.strictEqual((await ask_('   ')).status, 400);
  assert.strictEqual((await ask_('x'.repeat(201))).status, 400);
});

test('the analyst line is dropped when the model invents a number', async () => {
  ai.setModelClient(async () => 'Suryakumar has scored 999 runs against the spinners.');
  const res = await ask_('What is the score?');
  assert.strictEqual(res.body.analysis, null);
  ai.setModelClient(null);
});

test('the analyst line is kept when it only uses numbers we already have', async () => {
  ai.setModelClient(async () => 'Steady scoring keeps the innings on track.');
  const res = await ask_('What is the score?');
  assert.strictEqual(res.body.analysis, 'Steady scoring keeps the innings on track.');
  ai.setModelClient(null);
});

test('commentary exists for every delivery, from the template when no model is set', async () => {
  simulator.tick();
  await new Promise((r) => setTimeout(r, 30));
  const last = balls.lastBall('demo');
  const row = db_commentary(last.seq);
  assert.ok(row, 'a commentary row exists');
  assert.strictEqual(row.source, 'template');
  assert.ok(row.text.includes(last.bowler), row.text);
});

test('a model line with an invented number is replaced by the template', async () => {
  ai.setModelClient(async (system, user) => {
    if (system.includes('commentary')) return 'That ball went 42 metres.';
    return 'ALLOW';
  });
  simulator.tick();
  await new Promise((r) => setTimeout(r, 30));
  const last = balls.lastBall('demo');
  assert.strictEqual(db_commentary(last.seq).source, 'template');
  ai.setModelClient(null);
});

test('a slow model never holds up the live feed, and commentary falls back to the template', async () => {
  ai.setModelClient(() => new Promise(() => {})); // never answers
  const started = Date.now();
  const row = simulator.tick();
  assert.ok(Date.now() - started < 50, 'the tick returned straight away');
  assert.ok(row.seq > 0, 'the delivery was stored');

  await new Promise((r) => setTimeout(r, 150));
  assert.strictEqual(db_commentary(row.seq).source, 'template');
  ai.setModelClient(null);
});

function db_commentary(seq) {
  return require('../server/db').prepare('SELECT text, source FROM commentary WHERE seq = ?').get(seq);
}
