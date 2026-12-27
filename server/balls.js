// All database access for deliveries. Other modules go through these functions.
const db = require('./db');
const { summarizeInnings } = require('./scoring');
const innings = require('./innings');

const insert = db.prepare(`
  INSERT INTO balls (match_id, innings, over, batter, non_striker, bowler,
    batting_team, bowling_team, runs_off_bat, extra_type, extra_runs,
    is_legal, wicket_kind, dismissed)
  VALUES (@match_id, @innings, @over, @batter, @non_striker, @bowler,
    @batting_team, @bowling_team, @runs_off_bat, @extra_type, @extra_runs,
    @is_legal, @wicket_kind, @dismissed)
`);
// legal_in_over: how many legal deliveries of this over have been bowled up to and including this one.
// It lets the UI label "18.4" correctly even when the window it shows starts in the middle of an over.
const LEGAL_IN_OVER = `(SELECT COUNT(*) FROM balls x
  WHERE x.match_id = b.match_id AND x.innings = b.innings AND x.over = b.over
    AND x.is_legal = 1 AND x.seq <= b.seq) AS legal_in_over`;
const byId = db.prepare(`SELECT b.*, ${LEGAL_IN_OVER} FROM balls b WHERE b.seq = ?`);
const afterSeq = db.prepare(`
  SELECT b.*, c.text AS commentary, c.source AS commentary_source, ${LEGAL_IN_OVER}
  FROM balls b
  LEFT JOIN commentary c ON c.seq = b.seq
  WHERE b.match_id = ? AND b.seq > ?
  ORDER BY b.seq
`);
const latest = db.prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq DESC LIMIT 1');
const inningsRows = db.prepare('SELECT * FROM balls WHERE match_id = ? AND innings = ? ORDER BY seq');
const overRows = db.prepare('SELECT * FROM balls WHERE match_id = ? AND innings = ? AND over = ? ORDER BY seq');
const latestSeqRow = db.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM balls WHERE match_id = ?');
const matchById = db.prepare('SELECT id, title, series, venue, status FROM matches WHERE id = ?');

// SQLite gives booleans as 0/1, so turn is_legal back into true/false.
function toBall(row) {
  return row && { commentary: null, commentary_source: null, legal_in_over: null, ...row, is_legal: row.is_legal === 1 };
}

function insertBall(b) {
  const info = insert.run({
    match_id: b.match_id,
    innings: b.innings,
    over: b.over,
    batter: b.batter,
    non_striker: b.non_striker,
    bowler: b.bowler,
    batting_team: b.batting_team,
    bowling_team: b.bowling_team,
    runs_off_bat: b.runs_off_bat,
    extra_type: b.extra_type ?? null,
    extra_runs: b.extra_runs,
    is_legal: b.is_legal ? 1 : 0,
    wicket_kind: b.wicket_kind ?? null,
    dismissed: b.dismissed ?? null,
  });
  return toBall(byId.get(info.lastInsertRowid));
}

function ballsAfter(matchId, since) {
  return afterSeq.all(matchId, since).map(toBall);
}

function lastBall(matchId) {
  return toBall(latest.get(matchId));
}

function inningsBalls(matchId, innings_) {
  return inningsRows.all(matchId, innings_).map(toBall);
}

function overBalls(matchId, innings_, over) {
  return overRows.all(matchId, innings_, over).map(toBall);
}

function latestSeq(matchId) {
  return latestSeqRow.get(matchId).seq;
}

function matchMeta(matchId) {
  return matchById.get(matchId) || null;
}

// The scoreboard as a fan sees it right now: who is on strike and who bowls next,
// which can be different from the batters in the last delivery after a wicket or a change of ends.
function scoreboard(matchId) {
  const last = lastBall(matchId);
  if (!last) return null;

  const rows = inningsBalls(matchId, last.innings);
  const s = summarizeInnings(rows);
  s.battingCode = innings.codeOf(s.battingTeam);
  s.bowlingCode = innings.codeOf(s.bowlingTeam);

  if (!s.complete) {
    const next = innings.contextAfter(last, rows);
    s.onStrike = next.batter;
    s.nonStriker = next.nonStriker;
    s.nextBowler = next.bowler;
    s.projectedTotal = Math.round(s.runRate * 20);
    s.nextBowlerFigures = s.bowlers.find((b) => b.name === next.bowler)
      || { name: next.bowler, overs: '0.0', runs: 0, wickets: 0 };

    for (const name of [next.batter, next.nonStriker]) {
      if (!s.batters.some((b) => b.name === name)) s.batters.push({ name, runs: 0, balls: 0 });
    }
    s.batters = s.batters.map((b) => ({
      ...b,
      atCrease: b.name === next.batter || b.name === next.nonStriker,
    }));
  }
  return s;
}

function matchExists(matchId) {
  return Boolean(matchById.get(matchId));
}

module.exports = {
  insertBall,
  ballsAfter,
  lastBall,
  inningsBalls,
  overBalls,
  latestSeq,
  matchMeta,
  scoreboard,
  matchExists,
};
