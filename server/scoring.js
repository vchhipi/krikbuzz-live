// Scoreboard maths. Pure functions: they take delivery rows and return numbers, nothing else.

const BALLS_PER_OVER = 6;
const OVERS_PER_INNINGS = 20;
const WICKETS_PER_INNINGS = 10;

function oversText(legalBalls) {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

// `balls` must be the deliveries of one innings, in seq order.
function summarizeInnings(balls) {
  if (balls.length === 0) return null;

  let runs = 0;
  let extras = 0;
  let wickets = 0;
  let legalBalls = 0;
  const batterStats = new Map();
  const bowlerStats = new Map();
  const dismissed = new Set();

  for (const b of balls) {
    runs += b.runs_off_bat + b.extra_runs;
    extras += b.extra_runs;
    if (b.is_legal) legalBalls += 1;
    if (b.wicket_kind) {
      wickets += 1;
      dismissed.add(b.dismissed);
    }

    if (!batterStats.has(b.batter)) {
      batterStats.set(b.batter, { name: b.batter, runs: 0, balls: 0 });
    }
    const stats = batterStats.get(b.batter);
    stats.runs += b.runs_off_bat;
    // A wide is not a ball faced by the batter.
    if (b.extra_type !== 'wide') stats.balls += 1;

    // Byes and leg-byes are not charged to the bowler. Wides and no-balls are.
    if (!bowlerStats.has(b.bowler)) {
      bowlerStats.set(b.bowler, { name: b.bowler, legal: 0, runs: 0, wickets: 0 });
    }
    const bowling = bowlerStats.get(b.bowler);
    if (b.is_legal) bowling.legal += 1;
    const byeRuns = b.extra_type === 'bye' || b.extra_type === 'legbye' ? b.extra_runs : 0;
    bowling.runs += b.runs_off_bat + b.extra_runs - byeRuns;
    if (b.wicket_kind) bowling.wickets += 1;
  }

  const last = balls[balls.length - 1];
  const onCrease = [last.batter, last.non_striker];
  // A non-striker who has not faced yet still belongs on the scorecard.
  for (const name of onCrease) {
    if (!batterStats.has(name)) batterStats.set(name, { name, runs: 0, balls: 0 });
  }

  return {
    innings: last.innings,
    battingTeam: last.batting_team,
    bowlingTeam: last.bowling_team,
    runs,
    wickets,
    extras,
    legalBalls,
    overs: oversText(legalBalls),
    runRate: legalBalls === 0 ? 0 : Number((runs / (legalBalls / BALLS_PER_OVER)).toFixed(2)),
    currentOver: Math.floor(legalBalls / BALLS_PER_OVER),
    currentBowler: last.bowler,
    batters: [...batterStats.values()].map((s) => ({
      ...s,
      atCrease: onCrease.includes(s.name) && !dismissed.has(s.name),
    })),
    bowlers: [...bowlerStats.values()].map((s) => ({
      name: s.name,
      overs: oversText(s.legal),
      runs: s.runs,
      wickets: s.wickets,
    })),
    complete: wickets >= WICKETS_PER_INNINGS || legalBalls >= OVERS_PER_INNINGS * BALLS_PER_OVER,
  };
}

module.exports = { summarizeInnings, BALLS_PER_OVER, OVERS_PER_INNINGS, WICKETS_PER_INNINGS };
