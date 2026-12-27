const { test } = require('node:test');
const assert = require('node:assert');
const { summarizeInnings } = require('../server/scoring');

// Builds a delivery row with the same field names the database returns.
function ball(fields = {}) {
  return {
    innings: 1,
    over: 0,
    batter: 'Batter A',
    non_striker: 'Batter B',
    bowler: 'Bowler X',
    batting_team: 'Team One',
    bowling_team: 'Team Two',
    runs_off_bat: 0,
    extra_type: null,
    extra_runs: 0,
    is_legal: true,
    wicket_kind: null,
    dismissed: null,
    ...fields,
  };
}

test('six legal dot balls make exactly one over', () => {
  const balls = Array.from({ length: 6 }, () => ball());
  const s = summarizeInnings(balls);
  assert.strictEqual(s.legalBalls, 6);
  assert.strictEqual(s.overs, '1.0');
  assert.strictEqual(s.currentOver, 1);
});

test('wides and no-balls do not count as legal deliveries', () => {
  const balls = [
    ball({ extra_type: 'wide', extra_runs: 1, is_legal: false }),
    ball({ extra_type: 'noball', extra_runs: 1, is_legal: false }),
    ball({ runs_off_bat: 1 }),
  ];
  const s = summarizeInnings(balls);
  assert.strictEqual(s.legalBalls, 1);
  assert.strictEqual(s.overs, '0.1');
  assert.strictEqual(s.runs, 3);
  assert.strictEqual(s.extras, 2);
});

test('a wide is not a ball faced, but a no-ball is', () => {
  const balls = [
    ball({ extra_type: 'wide', extra_runs: 1, is_legal: false }),
    ball({ extra_type: 'noball', extra_runs: 1, is_legal: false, runs_off_bat: 4 }),
  ];
  const s = summarizeInnings(balls);
  const batter = s.batters.find((b) => b.name === 'Batter A');
  assert.strictEqual(batter.balls, 1);
  assert.strictEqual(batter.runs, 4);
});

test('byes and leg-byes are legal and go to the total but not the batter', () => {
  const balls = [
    ball({ extra_type: 'bye', extra_runs: 2 }),
    ball({ extra_type: 'legbye', extra_runs: 1 }),
  ];
  const s = summarizeInnings(balls);
  assert.strictEqual(s.legalBalls, 2);
  assert.strictEqual(s.runs, 3);
  assert.strictEqual(s.extras, 3);
  assert.strictEqual(s.batters[0].runs, 0);
  assert.strictEqual(s.batters[0].balls, 2);
});

test('run rate uses legal balls, not total deliveries', () => {
  // 9 runs off 4 legal balls, plus a wide. Rate is 9 / (4/6) = 13.5, not 9 / 5 deliveries.
  const balls = [
    ball({ runs_off_bat: 4 }),
    ball({ runs_off_bat: 1 }),
    ball({ extra_type: 'wide', extra_runs: 1, is_legal: false }),
    ball({ runs_off_bat: 4 }),
    ball({ runs_off_bat: 0 }),
  ];
  const s = summarizeInnings(balls);
  assert.strictEqual(s.legalBalls, 4);
  assert.strictEqual(s.runs, 10);
  assert.strictEqual(s.runRate, 15);
});

test('wickets are counted and the dismissed batter is no longer at the crease', () => {
  const balls = [
    ball({ wicket_kind: 'bowled', dismissed: 'Batter A' }),
  ];
  const s = summarizeInnings(balls);
  assert.strictEqual(s.wickets, 1);
  const out = s.batters.find((b) => b.name === 'Batter A');
  assert.strictEqual(out.atCrease, false);
  const stays = s.batters.find((b) => b.name === 'Batter B');
  assert.strictEqual(stays.atCrease, true);
});

test('innings is complete after 10 wickets', () => {
  const balls = Array.from({ length: 10 }, (_, i) =>
    ball({ wicket_kind: 'caught', dismissed: `Out ${i}`, batter: `Out ${i}` }));
  assert.strictEqual(summarizeInnings(balls).complete, true);
});

test('innings is complete after 120 legal balls', () => {
  const balls = Array.from({ length: 120 }, () => ball());
  const s = summarizeInnings(balls);
  assert.strictEqual(s.overs, '20.0');
  assert.strictEqual(s.complete, true);
});
