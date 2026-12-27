// Ask the Match. Each question maps to a fixed query over the stored deliveries.
// The answer is built from those query results. The model may only reword the facts (see ai.analystLine).
// Anything outside the supported list gets an honest refusal, not a guess.
const db = require('./db');
const balls = require('./balls');

const REFUSAL = "I can't answer that from this match's data. I can tell you the top scorer, "
  + 'the wickets down, the run rate, the last over, who is batting, or the score.';

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function topScorer(matchId) {
  const rows = db.prepare(`
    SELECT batter AS name,
      SUM(runs_off_bat) AS runs,
      SUM(CASE WHEN extra_type IS NULL OR extra_type <> 'wide' THEN 1 ELSE 0 END) AS faced
    FROM balls WHERE match_id = ?
    GROUP BY batter
    ORDER BY runs DESC, faced ASC, name ASC
    LIMIT 2
  `).all(matchId);
  if (rows.length === 0) return null;

  const [top, next] = rows;
  const tied = next && next.runs === top.runs;
  const facts = `${top.name}: ${top.runs} runs off ${top.faced} balls`
    + (next ? `; next: ${next.name}, ${next.runs} runs off ${next.faced} balls` : '');
  const answer = `${top.name} is the top scorer with ${top.runs} runs off ${top.faced} balls`
    + (tied ? `, level with ${next.name}.` : '.');
  return { answer, facts };
}

function wickets(matchId) {
  const s = balls.scoreboard(matchId);
  if (!s) return null;
  const facts = `${s.wickets} wickets, innings ${s.innings}, ${s.overs} overs`;
  return {
    answer: `${plural(s.wickets, 'wicket')} down in innings ${s.innings} (${s.battingTeam}) after ${s.overs} overs.`,
    facts,
  };
}

function runRate(matchId) {
  const s = balls.scoreboard(matchId);
  if (!s) return null;
  const facts = `run rate ${s.runRate}, ${s.runs} runs, ${s.overs} overs`;
  return { answer: `The run rate is ${s.runRate}: ${s.runs} runs off ${s.overs} overs.`, facts };
}

function lastOver(matchId) {
  const row = db.prepare(`
    SELECT innings, over, runs FROM scored_overs
    WHERE match_id = ? ORDER BY innings DESC, over DESC LIMIT 1
  `).get(matchId);
  if (!row) return null;

  const wicketsInOver = db.prepare(`
    SELECT COUNT(*) AS n FROM balls
    WHERE match_id = ? AND innings = ? AND over = ? AND wicket_kind IS NOT NULL
  `).get(matchId, row.innings, row.over).n;
  const facts = `over ${row.over + 1}, innings ${row.innings}: ${row.runs} runs, ${wicketsInOver} wickets`;
  return {
    answer: `Over ${row.over + 1} of innings ${row.innings} went for ${row.runs} runs`
      + ` and ${plural(wicketsInOver, 'wicket')}.`,
    facts,
  };
}

function batting(matchId) {
  const s = balls.scoreboard(matchId);
  if (!s) return null;
  if (s.complete) return { answer: `The innings is over: ${s.battingTeam} finished on ${s.runs}/${s.wickets}.`, facts: `innings over, ${s.runs}/${s.wickets}` };
  const stats = (name) => s.batters.find((b) => b.name === name) || { runs: 0, balls: 0 };
  const a = stats(s.onStrike);
  const b = stats(s.nonStriker);
  const facts = `on strike ${s.onStrike} ${a.runs} (${a.balls}); non-striker ${s.nonStriker} ${b.runs} (${b.balls}); bowler ${s.nextBowler}`;
  return {
    answer: `${s.onStrike} is on strike on ${a.runs} (${a.balls} balls), with ${s.nonStriker} on ${b.runs} (${b.balls}) at the other end. ${s.nextBowler} is bowling.`,
    facts,
  };
}

function score(matchId) {
  const s = balls.scoreboard(matchId);
  if (!s) return null;
  const facts = `${s.battingTeam} ${s.runs}/${s.wickets} in ${s.overs} overs`;
  return { answer: `${s.battingTeam} are ${s.runs}/${s.wickets} after ${s.overs} overs.`, facts };
}

// Order matters: the first pattern that matches wins.
const INTENTS = [
  { test: /top (run )?scorer|highest (run )?scorer|most runs|who scored (the )?most/i, run: topScorer },
  { test: /last over|previous over/i, run: lastOver },
  { test: /run rate|\brr\b|\bcrr\b/i, run: runRate },
  { test: /wicket/i, run: wickets },
  { test: /who('s| is)? (currently )?bat|on strike|batting now|at the crease|non.?striker/i, run: batting },
  { test: /\bscore\b|total|how many runs/i, run: score },
];

// Returns { answer, facts, grounded }. `facts` is the text the analyst line may be built from.
function answer(matchId, question) {
  for (const intent of INTENTS) {
    if (!intent.test.test(question)) continue;
    const result = intent.run(matchId);
    if (result) return { ...result, grounded: true };
    return { answer: 'No deliveries have been bowled yet.', facts: '', grounded: false };
  }
  return { answer: REFUSAL, facts: '', grounded: false };
}

module.exports = { answer, REFUSAL };
