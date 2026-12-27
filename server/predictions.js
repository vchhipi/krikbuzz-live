// Over predictions: which over is open, placing a pick, scoring a finished over, and the leaderboard.
const db = require('./db');
const balls = require('./balls');
const innings = require('./innings');
const { summarizeInnings } = require('./scoring');

const BUCKETS = ['0-5', '6-10', '11+'];

function bucketOf(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

// 10 for the exact bucket, 3 for a neighbouring bucket (0-5 and 6-10, or 6-10 and 11+), 0 otherwise.
function pointsFor(pick, actual) {
  if (pick === actual) return 10;
  const gap = Math.abs(BUCKETS.indexOf(pick) - BUCKETS.indexOf(actual));
  return gap === 1 ? 3 : 0;
}

// The over fans can predict now: the one after the over in progress.
// It opens as soon as the previous over is scored and locks when its first ball is bowled.
function openTarget(matchId) {
  const last = balls.lastBall(matchId);
  if (!last) return { innings: 1, over: 0 };

  const summary = summarizeInnings(balls.inningsBalls(matchId, last.innings));
  if (summary.complete) return { innings: last.innings + 1, over: 0 };
  return { innings: last.innings, over: last.over + 1 };
}

// Records a pick for the open over. Returns { prediction } or { error, status }.
function place(matchId, userId, innings_, over, bucket) {
  const target = openTarget(matchId);
  if (innings_ !== target.innings || over !== target.over) {
    return { status: 409, error: `Predictions are only open for innings ${target.innings}, over ${target.over + 1}` };
  }

  try {
    const info = db.prepare(`
      INSERT INTO predictions (match_id, user_id, innings, over, bucket)
      VALUES (?, ?, ?, ?, ?)
    `).run(matchId, userId, innings_, over, bucket);
    const prediction = db.prepare('SELECT * FROM predictions WHERE id = ?').get(info.lastInsertRowid);
    return { prediction };
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return { status: 409, error: 'You have already called this over' };
    }
    throw err;
  }
}

// Scores the over of the latest delivery if it has just finished. Safe to call again and again:
// scored_overs has the over's key as its primary key, so a second call does nothing.
// Returns the scored result, or null if there was nothing new to score.
function scoreLastOver(matchId) {
  const last = balls.lastBall(matchId);
  if (!last) return null;

  const rows = balls.overBalls(matchId, last.innings, last.over);
  if (rows.filter((b) => b.is_legal).length < 6) return null;

  const runs = rows.reduce((sum, b) => sum + b.runs_off_bat + b.extra_runs, 0);
  const actual = bucketOf(runs);

  return db.transaction(() => {
    const claimed = db.prepare(`
      INSERT OR IGNORE INTO scored_overs (match_id, innings, over, runs) VALUES (?, ?, ?, ?)
    `).run(matchId, last.innings, last.over, runs);
    if (claimed.changes === 0) return null;

    const picks = db.prepare(`
      SELECT id, bucket FROM predictions WHERE match_id = ? AND innings = ? AND over = ?
    `).all(matchId, last.innings, last.over);
    const setPoints = db.prepare('UPDATE predictions SET points = ? WHERE id = ?');
    for (const pick of picks) setPoints.run(pointsFor(pick.bucket, actual), pick.id);

    return { innings: last.innings, over: last.over, runs, bucket: actual };
  })();
}

function leaderboard(matchId) {
  const rows = db.prepare(`
    SELECT u.id AS user_id, u.name,
      COALESCE(SUM(p.points), 0) AS points,
      SUM(CASE WHEN p.points = 10 THEN 1 ELSE 0 END) AS correct,
      COUNT(p.points) AS scored
    FROM predictions p
    JOIN users u ON u.id = p.user_id
    WHERE p.match_id = ?
    GROUP BY u.id
    ORDER BY points DESC, correct DESC, u.name ASC, u.id ASC
  `).all(matchId);
  return rows.map((row, i) => ({ rank: i + 1, ...row }));
}

// What the predictions panel needs: the open over, the crowd split, the user's own pick, and their last result.
function currentFor(matchId, userId) {
  const target = openTarget(matchId);

  const countRows = db.prepare(`
    SELECT bucket, COUNT(*) AS n FROM predictions
    WHERE match_id = ? AND innings = ? AND over = ?
    GROUP BY bucket
  `).all(matchId, target.innings, target.over);
  const counts = Object.fromEntries(BUCKETS.map((b) => [b, 0]));
  for (const row of countRows) counts[row.bucket] = row.n;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  let mine = null;
  let lastResult = null;
  if (userId) {
    mine = db.prepare(`
      SELECT bucket FROM predictions WHERE match_id = ? AND user_id = ? AND innings = ? AND over = ?
    `).get(matchId, userId, target.innings, target.over)?.bucket ?? null;

    lastResult = db.prepare(`
      SELECT p.innings, p.over, p.bucket, p.points, s.runs
      FROM predictions p
      JOIN scored_overs s ON s.match_id = p.match_id AND s.innings = p.innings AND s.over = p.over
      WHERE p.match_id = ? AND p.user_id = ? AND p.points IS NOT NULL
      ORDER BY p.innings DESC, p.over DESC
      LIMIT 1
    `).get(matchId, userId) || null;
  }

  return {
    target: { ...target, label: `Over ${target.over + 1}`, bowler: innings.bowlerFor(target.innings, target.over) },
    counts,
    total,
    mine,
    lastResult,
  };
}

module.exports = {
  BUCKETS,
  bucketOf,
  pointsFor,
  openTarget,
  place,
  scoreLastOver,
  leaderboard,
  currentFor,
};
