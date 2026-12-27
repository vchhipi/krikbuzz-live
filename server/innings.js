// Teams, batting order and who is on the field. Used by the simulator and the scoreboard,
// so both always agree about the next ball.
const { summarizeInnings } = require('./scoring');

// Demo roster. Names are invented on purpose, so a simulated match is not mistaken for a real one.
const TEAMS = [
  {
    name: 'Northern Kings',
    code: 'NOR',
    players: ['Aarav Sen', 'Dev Malhotra', 'Rohan Pillai', 'Kabir Nair', 'Ishaan Rao', 'Yash Verma',
      'Vikram Shetty', 'Nikhil Joshi', 'Arnav Das', 'Tanmay Kulkarni', 'Siddharth Bose'],
  },
  {
    name: 'Southern Strikers',
    code: 'SOU',
    players: ['Harsh Menon', 'Karan Iyer', 'Pranav Hegde', 'Samar Reddy', 'Mohit Gowda', 'Varun Kamath',
      'Aditya Shenoy', 'Gaurav Naidu', 'Rahul Prabhu', 'Ajay Bhat', 'Suraj Kini'],
  },
];

function battingTeamFor(innings) {
  return TEAMS[(innings - 1) % 2];
}

function bowlingTeamFor(innings) {
  return TEAMS[innings % 2];
}

// Five bowlers rotate through the innings, one per over.
function bowlerFor(innings, over) {
  return bowlingTeamFor(innings).players[6 + (over % 5)];
}

function codeOf(teamName) {
  return TEAMS.find((t) => t.name === teamName)?.code ?? '';
}

function openingContext(innings) {
  const battingTeam = battingTeamFor(innings);
  return {
    innings,
    battingTeam,
    bowlingTeam: bowlingTeamFor(innings),
    over: 0,
    batter: battingTeam.players[0],
    nonStriker: battingTeam.players[1],
    bowler: bowlerFor(innings, 0),
  };
}

// Runs the batters actually ran. Wides and no-balls do not count, so the pair does not swap for them.
function runsRunning(ball) {
  if (ball.extra_type === 'wide') return 0;
  if (ball.extra_type === 'bye' || ball.extra_type === 'legbye') return ball.extra_runs;
  return ball.runs_off_bat;
}

// Works out who is on the field for the next delivery, using the last delivery bowled.
// `inningsRows` are all deliveries of that innings so far.
function contextAfter(last, inningsRows) {
  const summary = summarizeInnings(inningsRows);
  if (summary.complete) return openingContext(last.innings + 1);

  const battingTeam = battingTeamFor(last.innings);
  let batter = last.batter;
  let nonStriker = last.non_striker;

  // Openers are players 0 and 1, so the nth wicket brings in player n + 1.
  if (last.wicket_kind) batter = battingTeam.players[summary.wickets + 1];

  if (runsRunning(last) % 2 === 1) [batter, nonStriker] = [nonStriker, batter];
  // Batters change ends at the end of each over.
  if (last.is_legal && summary.legalBalls % 6 === 0) [batter, nonStriker] = [nonStriker, batter];

  const over = Math.floor(summary.legalBalls / 6);
  return {
    innings: last.innings,
    battingTeam,
    bowlingTeam: bowlingTeamFor(last.innings),
    over,
    batter,
    nonStriker,
    bowler: bowlerFor(last.innings, over),
  };
}

module.exports = {
  TEAMS,
  codeOf,
  openingContext,
  contextAfter,
  bowlerFor,
  battingTeamFor,
  bowlingTeamFor,
};
