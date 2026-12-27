// Demo match driver. Every tick stores one delivery, scores any finished over, and broadcasts.
// Each tick reads the state from the database, so a restart carries on from the last ball.
const db = require('./db');
const balls = require('./balls');
const hub = require('./hub');
const ai = require('./ai');
const predictions = require('./predictions');
const innings = require('./innings');

const MATCH_ID = 'demo';
const TICK_MS = 3000;
const { TEAMS } = innings;

// Weights add up to 100, so each weight is a rough percentage.
const OUTCOMES = [
  { weight: 34, kind: 'bat', runs: 0 },
  { weight: 30, kind: 'bat', runs: 1 },
  { weight: 8, kind: 'bat', runs: 2 },
  { weight: 2, kind: 'bat', runs: 3 },
  { weight: 12, kind: 'bat', runs: 4 },
  { weight: 4, kind: 'bat', runs: 6 },
  { weight: 3, kind: 'wide' },
  { weight: 2, kind: 'noball' },
  { weight: 1, kind: 'bye', runs: 1 },
  { weight: 1, kind: 'legbye', runs: 1 },
  { weight: 3, kind: 'wicket' },
];
const WICKET_KINDS = ['bowled', 'caught', 'lbw', 'stumped'];

let timer = null;
let paused = false;

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function pickOutcome() {
  const total = OUTCOMES.reduce((sum, o) => sum + o.weight, 0);
  let roll = Math.random() * total;
  for (const o of OUTCOMES) {
    roll -= o.weight;
    if (roll < 0) return o;
  }
  return OUTCOMES[0];
}

function delivery(fields) {
  return {
    runs_off_bat: 0,
    extra_type: null,
    extra_runs: 0,
    is_legal: true,
    wicket_kind: null,
    ...fields,
  };
}

function makeDelivery() {
  const o = pickOutcome();
  switch (o.kind) {
    case 'wide':
      return delivery({ extra_type: 'wide', extra_runs: 1, is_legal: false });
    case 'noball':
      return delivery({ extra_type: 'noball', extra_runs: 1, is_legal: false });
    case 'bye':
    case 'legbye':
      return delivery({ extra_type: o.kind, extra_runs: o.runs });
    case 'wicket':
      return delivery({ wicket_kind: pick(WICKET_KINDS) });
    default:
      return delivery({ runs_off_bat: o.runs });
  }
}

// Stores one delivery, scores the over if it just finished, and broadcasts. Returns the stored row.
function tick() {
  // Catches up on an over that was finished but not yet scored, e.g. if the process stopped in between.
  predictions.scoreLastOver(MATCH_ID);

  const last = balls.lastBall(MATCH_ID);
  const ctx = last
    ? innings.contextAfter(last, balls.inningsBalls(MATCH_ID, last.innings))
    : innings.openingContext(1);

  const d = makeDelivery();
  const row = balls.insertBall({
    match_id: MATCH_ID,
    innings: ctx.innings,
    over: ctx.over,
    batter: ctx.batter,
    non_striker: ctx.nonStriker,
    bowler: ctx.bowler,
    batting_team: ctx.battingTeam.name,
    bowling_team: ctx.bowlingTeam.name,
    ...d,
    dismissed: d.wicket_kind ? ctx.batter : null,
  });

  // Scoring happens before the broadcast, so a fan who refetches on the new ball sees the updated leaderboard.
  predictions.scoreLastOver(MATCH_ID);
  hub.broadcastBall(row);
  ai.queueCommentary(row);
  return row;
}

function ensureDemoMatch() {
  db.prepare('INSERT OR IGNORE INTO matches (id, title, series, venue) VALUES (?, ?, ?, ?)')
    .run(MATCH_ID, `${TEAMS[0].name} vs ${TEAMS[1].name}`, 'Demo T20 Series', 'Simulated Stadium');
}

function start() {
  if (timer) return;
  timer = setInterval(() => {
    if (paused) return;
    try {
      tick();
    } catch (err) {
      // A failed tick should not stop the match loop.
      console.error('Simulator tick failed:', err);
    }
  }, TICK_MS);
}

function status() {
  return { running: timer !== null, paused };
}

module.exports = {
  MATCH_ID,
  tick,
  start,
  status,
  ensureDemoMatch,
  pause: () => { paused = true; },
  resume: () => { paused = false; },
};
